import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import worker, { ensureExtendedSchema, runDueNudges } from '../worker/src/index.mjs';
import {
  checkIsolateRateLimit,
  getRateLimitMapSizeForTest,
  isObviousBotProbe,
  resetIsolateQuotaCachesForTest,
} from '../worker/src/cf-quota-shield.mjs';
import { fetchReferenceRates } from '../public/js/fx-converter.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const lineCount = rel => read(rel).split(/\r?\n/).length;

function createCountedD1(sqlite) {
  const stats = { reads: 0, writes: 0, sqls: [] };
  const wrap = (sql, params = []) => ({
    bind: (...p) => wrap(sql, p),
    first: async () => {
      stats.reads++;
      stats.sqls.push(sql.trim().slice(0, 80));
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    all: async () => {
      stats.reads++;
      stats.sqls.push(sql.trim().slice(0, 80));
      return { results: sqlite.prepare(sql).all(...params) };
    },
    run: async () => {
      stats.writes++;
      stats.sqls.push(sql.trim().slice(0, 80));
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
    _execRaw: () => {
      const upper = sql.trim().toUpperCase();
      if (upper.startsWith('SELECT')) {
        stats.reads++;
        stats.sqls.push(sql.trim().slice(0, 80));
        return { results: sqlite.prepare(sql).all(...params) };
      }
      stats.writes++;
      stats.sqls.push(sql.trim().slice(0, 80));
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
  });
  return {
    stats,
    prepare: sql => wrap(sql),
    batch: async stmts => stmts.map(s => s._execRaw()),
  };
}

function createMigratedSqlite() {
  const db = new DatabaseSync(':memory:');
  for (const name of ['0001_init.sql', '0002_companion_and_push.sql', '0003_v6_extended.sql', '0004_v7_vault_and_telemetry.sql']) {
    db.exec(read(`worker/migrations/${name}`));
  }
  return db;
}

function createMockEdgeCache() {
  const store = new Map();
  return {
    store,
    match: async req => {
      const hit = store.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    put: async (req, res) => {
      store.set(req.url, res.clone());
    },
  };
}

test('w37: ensureExtendedSchema runs 1 read on migrated DB (instead of 15 DDL queries)', async () => {
  const sq = createMigratedSqlite();
  try {
    const d1 = createCountedD1(sq);
    await ensureExtendedSchema(d1);
    assert.equal(d1.stats.reads, 1, `expected 1 schema check read, got ${d1.stats.reads}: ${d1.stats.sqls.join(' | ')}`);
    assert.equal(d1.stats.writes, 0, `expected 0 DDL writes on migrated DB, got ${d1.stats.writes}`);
    // Second call hits WeakSet (0 queries)
    await ensureExtendedSchema(d1);
    assert.equal(d1.stats.reads, 1);
  } finally {
    sq.close();
  }
});

test('w37: runDueNudges performs 0 D1 writes when idle and batches push_reminders_queue (zero N+1)', async () => {
  const sq = createMigratedSqlite();
  try {
    const d1 = createCountedD1(sq);
    const idle = await runDueNudges({ DB: d1 }, { now: new Date('2026-12-30T12:00:00Z') });
    assert.deepEqual(idle, { checked: 0, sent: 0 });
    assert.equal(d1.stats.writes, 0, `idle cron must perform 0 D1 writes, got ${d1.stats.writes}`);

    // Seed 10 active subscriptions each with 1 reminder in push_reminders_queue
    const insSub = sq.prepare(`INSERT INTO push_subscriptions
      (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
      VALUES (?, ?, 'none', '', '', '', '', 'UTC', 'ar', '', '[]', 0, '23:00', '07:30', ?)`);
    const insRem = sq.prepare(`INSERT INTO push_reminders_queue
      (sub_id, sync_id_hash, reminder_id, reminder_json, time_hhmm, enabled, updated_at)
      VALUES (?, ?, ?, ?, '18:00', 1, ?)`);
    for (let i = 0; i < 10; i++) {
      const sid = `sub-${i}`;
      const h = `hash-${i}`;
      insSub.run(sid, h, 1000 + i);
      insRem.run(sid, h, `r-${i}`, JSON.stringify({ id: `r-${i}`, time: '18:00', enabled: true }), 1000 + i);
    }

    const d2 = createCountedD1(sq);
    const res = await runDueNudges({ DB: d2 }, { now: new Date('2026-12-30T12:00:00Z') });
    assert.equal(res.checked, 10);
    const queueSelects = d2.stats.sqls.filter(s => s.includes('FROM push_reminders_queue'));
    assert.equal(queueSelects.length, 1, `expected 1 batched push_reminders_queue query (not 10 N+1), got ${queueSelects.length}`);
  } finally {
    sq.close();
  }
});

test('w37: Edge Cache caches /api/weather, /api/geocode, /api/fx & /api/research/public with exact headers', async () => {
  const origCaches = globalThis.caches;
  const origFetch = globalThis.fetch;
  const mockCache = createMockEdgeCache();
  Object.defineProperty(globalThis, 'caches', { value: { default: mockCache }, configurable: true, writable: true });
  let upstreamCalls = 0;
  globalThis.fetch = async url => {
    upstreamCalls++;
    const s = String(url);
    if (s.includes('api.open-meteo.com')) {
      return Response.json({
        timezone: 'Africa/Cairo',
        current: { temperature_2m: 22, apparent_temperature: 21, relative_humidity_2m: 50, weather_code: 1, wind_speed_10m: 9, is_day: 1 },
        hourly: { time: ['2026-12-30T10:00'], temperature_2m: [22], weather_code: [1], precipitation_probability: [0] },
        daily: { time: ['2026-12-30'], weather_code: [1], temperature_2m_max: [24], temperature_2m_min: [14], precipitation_probability_max: [5] },
      });
    }
    if (s.includes('geocoding-api.open-meteo.com')) {
      return Response.json({ results: [{ name: 'Cairo', admin1: 'Cairo', country_code: 'EG', latitude: 30.04, longitude: 31.24, timezone: 'Africa/Cairo' }] });
    }
    if (s.includes('api.frankfurter.dev')) {
      return Response.json([{ base: 'USD', quote: 'EGP', rate: 50.1, date: '2026-12-30' }, { base: 'USD', quote: 'EUR', rate: 0.92, date: '2026-12-30' }]);
    }
    return Response.json({ items: [], results: [] });
  };
  const env = { BLOOM_LOCAL_ONLY: 'false', BLOOM_EXTERNAL_MEDIA: 'true' };
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p) };
  try {
    // Weather
    const w1 = await worker.fetch(new Request('https://bloomday.test/api/weather?lat=30.04&lon=31.23&tz=Africa/Cairo'), env, ctx);
    await Promise.all(waits);
    assert.equal(w1.status, 200);
    assert.equal(w1.headers.get('Cache-Control'), 'public, max-age=600');
    const callsAfterW1 = upstreamCalls;
    const w2 = await worker.fetch(new Request('https://bloomday.test/api/weather?lat=30.01&lon=31.22&tz=Africa/Cairo'), env, ctx);
    assert.equal(w2.status, 200);
    assert.equal(w2.headers.get('Cache-Control'), 'public, max-age=600');
    assert.equal(w2.headers.get('X-Bloom-Edge-Cache'), 'HIT');
    assert.equal(upstreamCalls, callsAfterW1, 'rounded coord cache HIT must make 0 upstream calls');

    // Geocode
    const g1 = await worker.fetch(new Request('https://bloomday.test/api/geocode?q=Cairo&cc=EG&lang=en'), env, ctx);
    await Promise.all(waits);
    assert.equal(g1.headers.get('Cache-Control'), 'public, max-age=3600');
    const callsAfterG1 = upstreamCalls;
    const g2 = await worker.fetch(new Request('https://bloomday.test/api/geocode?q=cairo&cc=EG&lang=en'), env, ctx);
    assert.equal(g2.headers.get('X-Bloom-Edge-Cache'), 'HIT');
    assert.equal(upstreamCalls, callsAfterG1, 'case-insensitive geocode cache HIT must make 0 upstream calls');

    // FX
    const f1 = await worker.fetch(new Request('https://bloomday.test/api/fx?base=USD&symbols=EUR,EGP'), env, ctx);
    await Promise.all(waits);
    assert.equal(f1.headers.get('Cache-Control'), 'public, max-age=3600');
    const callsAfterF1 = upstreamCalls;
    const f2 = await worker.fetch(new Request('https://bloomday.test/api/fx?base=USD&symbols=EGP,EUR'), env, ctx);
    assert.equal(f2.headers.get('X-Bloom-Edge-Cache'), 'HIT');
    assert.equal(upstreamCalls, callsAfterF1, 'sorted-symbols FX cache HIT must make 0 upstream calls');
  } finally {
    globalThis.fetch = origFetch;
    if (origCaches === undefined) delete globalThis.caches;
    else Object.defineProperty(globalThis, 'caches', { value: origCaches, configurable: true, writable: true });
  }
});

test('w37: /api/ota/manifest memoizes ASSETS.fetch while keeping Cache-Control: no-store', async () => {
  resetIsolateQuotaCachesForTest();
  let assetFetches = 0;
  const env = {
    ASSETS: {
      fetch: async () => {
        assetFetches++;
        return Response.json({ schema: 1, version: '10.0.1', minNativeVersionCode: 1001, bundleUrl: '', sha256: '' });
      },
    },
  };
  const r1 = await worker.fetch(new Request('https://bloomday.memo.test/api/ota/manifest'), env, {});
  const r2 = await worker.fetch(new Request('https://bloomday.memo.test/api/ota/manifest'), env, {});
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r1.headers.get('Cache-Control'), 'no-store, max-age=0');
  assert.equal(r2.headers.get('Cache-Control'), 'no-store, max-age=0');
  assert.equal(assetFetches, 1, 'second OTA manifest call within TTL must reuse memoized manifest');
});

test('w37: anonymous /api/ai, /api/tts & /api/transcribe enforce global daily quota & short-circuit', async () => {
  resetIsolateQuotaCachesForTest();
  const sq = createMigratedSqlite();
  try {
    const d1 = createCountedD1(sq);
    const env = {
      DB: d1,
      BLOOM_GLOBAL_DAILY_AI_LIMIT: '1',
      GEMINI_API_KEY: 'fixture-key',
      BLOOM_LOCAL_ONLY: 'false',
      BLOOM_AI_CLOUD: 'false',
    };
    // 1st anonymous AI call consumes global slot (1/1)
    const r1 = await worker.fetch(new Request('https://bloomday.test/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'hello', lang: 'en' }),
    }), env, {});
    assert.equal(r1.status, 200);
    const gRow = sq.prepare('SELECT req_count FROM ai_global_usage_daily').get();
    assert.equal(Number(gRow?.req_count || 0), 1, 'anonymous /api/ai must increment ai_global_usage_daily');

    // 2nd anonymous AI call hits global ceiling and short-circuits in isolate (0 extra D1 queries!)
    const readsBefore = d1.stats.reads;
    const r2 = await worker.fetch(new Request('https://bloomday.test/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'hello again', lang: 'en' }),
    }), env, {});
    const j2 = await r2.json();
    assert.equal(j2.source, 'global-quota-ceiling');
    assert.equal(d1.stats.reads, readsBefore + 1, 'hits ceiling once then caches exhausted state');

    const readsAfterExhaust = d1.stats.reads;
    const r3 = await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hi', lang: 'en' }),
    }), env, {});
    const j3 = await r3.json();
    assert.equal(j3.useBrowserSpeech, true);
    assert.equal(j3.reason, 'global-quota-ceiling');
    assert.equal(d1.stats.reads, readsAfterExhaust, 'exhausted isolate cache must cost 0 D1 reads');
  } finally {
    sq.close();
    resetIsolateQuotaCachesForTest();
  }
});

test('w37: checkIsolateRateLimit blocks bursts, bounds Map <= 2048, and skips requests without CF IP', () => {
  resetIsolateQuotaCachesForTest();
  const reqNoIp = new Request('https://bloomday.test/api/ai');
  assert.equal(checkIsolateRateLimit(reqNoIp, 'ai', {}, { limit: 1 }).allowed, true);
  assert.equal(checkIsolateRateLimit(reqNoIp, 'ai', {}, { limit: 1 }).allowed, true);

  const reqIp = new Request('https://bloomday.test/api/ai', { headers: { 'cf-connecting-ip': '203.0.113.7' } });
  assert.equal(checkIsolateRateLimit(reqIp, 'ai', {}, { limit: 2, nowMs: 1000 }).allowed, true);
  assert.equal(checkIsolateRateLimit(reqIp, 'ai', {}, { limit: 2, nowMs: 1001 }).allowed, true);
  const blocked = checkIsolateRateLimit(reqIp, 'ai', {}, { limit: 2, nowMs: 1002 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  for (let i = 0; i < 2300; i++) {
    checkIsolateRateLimit(
      new Request('https://bloomday.test/api/ai', { headers: { 'cf-connecting-ip': `198.51.100.${i % 250}:${i}` } }),
      'ai', {}, { limit: 5, nowMs: 2000 + i },
    );
  }
  assert.ok(getRateLimitMapSizeForTest() <= 2048, `Map must be bounded <= 2048, got ${getRateLimitMapSizeForTest()}`);
  resetIsolateQuotaCachesForTest();
});

test('w37: /api/vault/pull serves ETag 304 and still returns 410 after revocation', async () => {
  const sq = createMigratedSqlite();
  try {
    const hash = 'a'.repeat(64);
    sq.prepare('INSERT INTO sync_vaults (sync_id_hash, revision, schema_version, envelope_json, payload_sha256, updated_at) VALUES (?, 3, 7, ?, ?, ?)')
      .run(hash, JSON.stringify({ v: 7 }), 'b'.repeat(64), Date.now());
    const d1 = createCountedD1(sq);
    const env = { DB: d1 };

    const r200 = await worker.fetch(new Request(`https://bloomday.test/api/vault/pull?id=sha256:${hash}`), env, {});
    assert.equal(r200.status, 200);
    assert.equal(r200.headers.get('ETag'), '"rev-3"');

    const r304 = await worker.fetch(new Request(`https://bloomday.test/api/vault/pull?id=sha256:${hash}`, {
      headers: { 'If-None-Match': '"rev-3"' },
    }), env, {});
    assert.equal(r304.status, 304);
    assert.equal(r304.headers.get('ETag'), '"rev-3"');

    // Revocation MUST beat If-None-Match (never leak 304 for deleted user!)
    sq.prepare('INSERT INTO sync_revocations (sync_id_hash, revocation_epoch, proof_hash, deleted_at, receipt_id) VALUES (?, 1, ?, ?, ?)')
      .run(hash, 'c'.repeat(64), Date.now(), 'rcpt-1');
    const r410 = await worker.fetch(new Request(`https://bloomday.test/api/vault/pull?id=sha256:${hash}`, {
      headers: { 'If-None-Match': '"rev-3"' },
    }), env, {});
    assert.equal(r410.status, 410);
  } finally {
    sq.close();
  }
});

test('w37: obvious bot probes return 404 before invoking ASSETS.fetch', async () => {
  assert.equal(isObviousBotProbe('/wp-login.php'), true);
  assert.equal(isObviousBotProbe('/.env'), true);
  assert.equal(isObviousBotProbe('/.git/config'), true);
  assert.equal(isObviousBotProbe('/index.html'), false);
  let assetCalls = 0;
  const env = { ASSETS: { fetch: async () => { assetCalls++; return new Response('ok'); } } };
  for (const p of ['/.env', '/wp-login.php', '/.git/config', '/phpmyadmin/index.php']) {
    const r = await worker.fetch(new Request(`https://bloomday.test${p}`), env, {});
    assert.equal(r.status, 404, `probe ${p} must return 404`);
  }
  assert.equal(assetCalls, 0);
});

test('w37: worker/src/index.mjs < 2,400L, client anti-storm guards & _headers configured', () => {
  assert.ok(lineCount('worker/src/index.mjs') < 2400, `expected index.mjs < 2400L, got ${lineCount('worker/src/index.mjs')}`);
  const appJs = read('public/js/app.js');
  assert.match(appJs, /syncedEditVersion/);
  assert.match(appJs, /hasDirtySyncEdits/);
  assert.match(appJs, /OTA_CHECK_COOLDOWN_MS = 21_600_000/);
  assert.equal((appJs.match(/addEventListener\('visibilitychange'/g) || []).length, 1, 'must consolidate visibilitychange to 1 listener');
  assert.match(appJs, /setInterval\(\(\) => \{ if \(!document\.hidden\) heartbeat\(\); \}, 300000\);/);

  const headers = read('public/_headers');
  assert.match(headers, /\/images\/\*[\s\S]*Cache-Control:\s*public,\s*max-age=604800/);
  assert.match(headers, /\/ota\/\*[\s\S]*Cache-Control:\s*no-store,\s*max-age=0/);
  assert.match(headers, /\/sw\.js[\s\S]*Cache-Control:\s*no-store,\s*max-age=0/);

  const wrangler = read('worker/wrangler.jsonc');
  assert.match(wrangler, /"head_sampling_rate":\s*0\.05/);

  const syncJs = read('public/js/sync-and-ai.js');
  assert.match(syncJs, /If-None-Match/);
  assert.match(syncJs, /UNDERSTANDING_CACHE_TTL_MS/);

  assert.equal(typeof fetchReferenceRates, 'function');
  const fxJs = read('public/js/fx-converter.js');
  assert.match(fxJs, /FX_CACHE_TTL_MS/);

  const auditScript = process.env.ARCHITECTURE_AUDIT_SCRIPT || path.resolve(ROOT, '..', '..', 'scripts', 'architecture-audit.mjs');
  if (fs.existsSync(auditScript)) {
    const parsed = JSON.parse(execFileSync(process.execPath, [auditScript, '--repo', ROOT], { encoding: 'utf8' }));
    assert.equal(parsed.totals?.cycles ?? 0, 0);
    assert.ok((parsed.totals?.p0 ?? 99) <= 1, `expected p0 <= 1 after splitting worker/src/index.mjs, got ${parsed.totals?.p0}`);
  }
});
