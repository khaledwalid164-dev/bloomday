import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import worker, { runDueNudges } from '../worker/src/index.mjs';
import { syncRemindersQueueForUser } from '../worker/src/push-scheduler.mjs';
import {
  recordBloomProviderUse,
  resetBloomAiLoadBalancerForTest,
  selectBloomAiProviderOrder,
} from '../worker/src/ai-load-balancer.mjs';
import {
  checkIsolateRateLimit,
  getRateLimitMapSizeForTest,
  resetIsolateQuotaCachesForTest,
} from '../worker/src/cf-quota-shield.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMigratedSqlite() {
  const db = new DatabaseSync(':memory:');
  for (const name of ['0001_init.sql', '0002_companion_and_push.sql', '0003_v6_extended.sql', '0004_v7_vault_and_telemetry.sql']) {
    db.exec(read(`worker/migrations/${name}`));
  }
  return db;
}

function createTrackedD1(sqlite, { supportBatch = true } = {}) {
  const stats = {
    reads: 0,
    writes: 0,
    batches: [],
    batchSqls: [],
    sqls: [],
  };
  const wrap = (sql, params = []) => ({
    sql,
    bind: (...p) => wrap(sql, p),
    first: async () => {
      await Promise.resolve();
      stats.reads++;
      stats.sqls.push(sql.trim());
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    all: async () => {
      await Promise.resolve();
      stats.reads++;
      stats.sqls.push(sql.trim());
      return { results: sqlite.prepare(sql).all(...params) };
    },
    run: async () => {
      await Promise.resolve();
      stats.writes++;
      stats.sqls.push(sql.trim());
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
    _execRaw: () => {
      const trimmed = sql.trim();
      if (trimmed.toUpperCase().startsWith('SELECT')) {
        stats.reads++;
        stats.sqls.push(trimmed);
        return { results: sqlite.prepare(sql).all(...params) };
      }
      stats.writes++;
      stats.sqls.push(trimmed);
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
  });
  const d1 = {
    stats,
    prepare: sql => wrap(sql),
  };
  if (supportBatch) {
    d1.batch = async stmts => {
      await Promise.resolve();
      stats.batches.push(stmts.length);
      stats.batchSqls.push(stmts.map(s => s.sql.trim()));
      return stmts.map(s => s._execRaw());
    };
  }
  return d1;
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

test('w39 stress 1: 1,000 concurrent AI load-balancer selections under 429 spikes (<40% share, 0 throws)', async () => {
  resetBloomAiLoadBalancerForTest();
  const pool = ['gemini', 'groq', 'freellmapi', 'openrouter', 'zai', 'cohere'];
  const counts = Object.fromEntries(pool.map(id => [id, 0]));
  const baseNow = 1_750_000_000_000;
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  let throws = 0;
  const tasks = Array.from({ length: 1000 }, (_, i) => (async () => {
    try {
      await Promise.resolve();
      const now = baseNow + i * 20;
      const order = selectBloomAiProviderOrder(pool, { now, deterministicFirst: i === 0, random: rng });
      assert.equal(order.length, pool.length);
      const chosen = order[0];
      counts[chosen]++;
      const isSpike429 = (i % 5 === 0 && (chosen === 'gemini' || chosen === 'openrouter')) || (i >= 200 && i < 240 && chosen === 'groq');
      recordBloomProviderUse(chosen, {
        now,
        ok: !isSpike429,
        status: isSpike429 ? 429 : 200,
        latencyMs: isSpike429 ? 1800 : 120 + (i % 7) * 40,
      });
    } catch {
      throws++;
    }
  })());
  await Promise.all(tasks);

  assert.equal(throws, 0, 'zero cascade failures or throws allowed');
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  assert.equal(total, 1000);
  const maxShare = Math.max(...Object.values(counts)) / total;
  assert.ok(maxShare < 0.40, `max provider share must be < 40%, got ${(maxShare * 100).toFixed(2)}% (${JSON.stringify(counts)})`);
  for (const id of pool) {
    assert.ok(counts[id] > 0, `expected provider ${id} to receive traffic: ${JSON.stringify(counts)}`);
  }
});

test('w39 stress 2: 2,000+ distinct client IPs keep isolate rate-limit Map strictly <= 2048', () => {
  resetIsolateQuotaCachesForTest();
  const baseNow = 1_750_000_000_000;
  let maxObserved = 0;

  // 2,000 distinct IPs in bucket 'ai' plus 500 more distinct IPs in bucket 'sync' inside one 60s window.
  for (let i = 0; i < 2000; i++) {
    const o2 = Math.floor(i / 250);
    const o3 = i % 250;
    const req = new Request('https://bloomday.test/api/ai', {
      headers: { 'cf-connecting-ip': `198.51.${o2}.${o3}` },
    });
    const r = checkIsolateRateLimit(req, 'ai', {}, { limit: 20, windowMs: 60_000, nowMs: baseNow + (i % 1000) });
    assert.equal(r.allowed, true);
    maxObserved = Math.max(maxObserved, getRateLimitMapSizeForTest());
    assert.ok(getRateLimitMapSizeForTest() <= 2048, `Map exceeded 2048 at i=${i}`);
  }
  for (let i = 0; i < 500; i++) {
    const req = new Request('https://bloomday.test/api/sync/push', {
      headers: { 'cf-connecting-ip': `203.0.${Math.floor(i / 250)}.${i % 250}` },
    });
    checkIsolateRateLimit(req, 'sync', {}, { limit: 40, windowMs: 60_000, nowMs: baseNow + 2000 + i });
    maxObserved = Math.max(maxObserved, getRateLimitMapSizeForTest());
    assert.ok(getRateLimitMapSizeForTest() <= 2048, `Map exceeded 2048 during overflow at i=${i}`);
  }

  assert.equal(maxObserved, 2048, 'expected Map cap to saturate cleanly at 2048');
  assert.ok(getRateLimitMapSizeForTest() <= 2048);
  resetIsolateQuotaCachesForTest();
});

test('w39 stress 3: 200 concurrent runDueNudges ticks (idle + overlapping S1 race + batched D1)', async () => {
  const sq = createMigratedSqlite();
  try {
    // 3A. 200 concurrent idle ticks (cold DB) -> 0 writes, 1 batched prefetch per tick, <= 2 round-trips/tick (schema check + batched prefetch).
    const idleDb = createTrackedD1(sq);
    const idleResults = await Promise.all(
      Array.from({ length: 200 }, () => runDueNudges({ DB: idleDb }, { now: new Date('2026-12-30T12:00:00Z') })),
    );
    assert.equal(idleResults.reduce((a, r) => a + r.checked, 0), 0);
    assert.equal(idleResults.reduce((a, r) => a + r.sent, 0), 0);
    assert.equal(idleDb.stats.writes, 0, `idle ticks must perform 0 writes, got ${idleDb.stats.writes}`);
    const cursorRowsIdle = sq.prepare('SELECT COUNT(*) AS n FROM push_scheduler_cursor').get().n;
    assert.equal(Number(cursorRowsIdle), 0);
    const emptyPrefetchBatches = idleDb.stats.batchSqls.filter(
      arr => arr.length === 2 && arr[0].includes('push_scheduler_cursor') && arr[1].includes('push_subscriptions'),
    );
    assert.equal(emptyPrefetchBatches.length, 200, 'each empty-cursor tick must batch cursor + first page in 1 round-trip');
    const coldRoundTrips = idleDb.stats.batches.length + (idleDb.stats.reads + idleDb.stats.writes - idleDb.stats.batches.reduce((a, b) => a + b, 0));
    assert.ok(coldRoundTrips <= 400, `expected <= 400 cold D1 round-trips (<=2/tick), got ${coldRoundTrips}`);

    // Warm idle ticks (schema already cached in WeakSet) -> strictly 1 batched round-trip per tick, 0 writes.
    const readsAfterCold = idleDb.stats.reads;
    const batchesAfterCold = idleDb.stats.batches.length;
    await Promise.all(
      Array.from({ length: 200 }, () => runDueNudges({ DB: idleDb }, { now: new Date('2026-12-30T12:00:00Z') })),
    );
    assert.equal(idleDb.stats.writes, 0);
    assert.equal(idleDb.stats.batches.length - batchesAfterCold, 200);
    const warmExtraReads = (idleDb.stats.reads - readsAfterCold) - 400;
    assert.equal(warmExtraReads, 0, `warm idle ticks must execute 0 extra unbatched reads, got ${warmExtraReads}`);

    // 3B. Seed 1 due subscription + run 200 overlapping ticks -> strictly 1 send (0 S1 double-send races).
    sq.prepare(`INSERT INTO push_subscriptions
      (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
      VALUES ('sub-race-1', 'hash-race-1', 'telegram', '', '', '', '99887766', 'UTC', 'en', '', '[]', 0, '23:00', '07:30', 1000)`).run();
    sq.prepare(`INSERT INTO push_reminders_queue
      (sub_id, sync_id_hash, reminder_id, reminder_json, time_hhmm, enabled, updated_at)
      VALUES ('sub-race-1', 'hash-race-1', 'rem-1', ?, '12:00', 1, 1000)`)
      .run(JSON.stringify({ id: 'rem-1', time: '12:00', enabled: true }));

    const raceDb = createTrackedD1(sq);
    let sendCalls = 0;
    const mockFetch = async () => {
      sendCalls++;
      await new Promise(r => setTimeout(r, 15));
      return Response.json({ ok: true, result: { message_id: 1 } });
    };
    const raceResults = await Promise.all(
      Array.from({ length: 200 }, () => runDueNudges(
        { DB: raceDb, TELEGRAM_BOT_TOKEN: 'tg-fixture-token' },
        { now: new Date('2026-12-30T12:05:00Z'), fetchImpl: mockFetch },
      )),
    );
    const totalSent = raceResults.reduce((a, r) => a + r.sent, 0);
    assert.equal(totalSent, 1, `expected strictly 1 sent notification across 200 overlapping ticks, got ${totalSent}`);
    assert.equal(sendCalls, 1, `expected strictly 1 Telegram HTTP send, got ${sendCalls}`);
    const slotRow = sq.prepare('SELECT COUNT(*) AS n, MAX(status) AS st FROM push_dispatch_slots').get();
    assert.equal(Number(slotRow.n), 1);
    assert.equal(slotRow.st, 'sent');
    const nudgeRow = sq.prepare('SELECT COUNT(*) AS n, MAX(status) AS st FROM proactive_nudges').get();
    assert.equal(Number(nudgeRow.n), 1);
    assert.equal(nudgeRow.st, 'sent');
    const postSendBatches = raceDb.stats.batchSqls.filter(
      arr => arr.length >= 2 && arr[0].includes('UPDATE push_dispatch_slots') && arr[1].includes('proactive_nudges'),
    );
    assert.equal(postSendBatches.length, 1, 'successful send must batch post-send completion writes');

    // 3C. Concurrent syncRemindersQueueForUser writes stay bounded & consistent.
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => syncRemindersQueueForUser(
        raceDb,
        'hash-race-1',
        [{ id: 'rem-1', time: '12:00', enabled: true }, { id: `rem-extra-${i % 3}`, time: '14:00', enabled: true }],
        2000 + i,
      )),
    );
    const qCount = sq.prepare('SELECT COUNT(*) AS n FROM push_reminders_queue WHERE sub_id = ?').get('sub-race-1').n;
    assert.equal(Number(qCount), 2, 'concurrent queue syncs must leave a clean 2-row reminder set');
  } finally {
    sq.close();
  }
});

test('w39 edge: /api/health & /api/push/vapid-public-key Edge Cache reuse, secret-free keys, sequential fallback', async () => {
  resetIsolateQuotaCachesForTest();
  const origCaches = globalThis.caches;
  const mockCache = createMockEdgeCache();
  Object.defineProperty(globalThis, 'caches', { value: { default: mockCache }, configurable: true, writable: true });
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p) };
  try {
    const env1 = {
      BLOOM_LOCAL_ONLY: 'true',
      GEMINI_API_KEY: 'SUPER_SECRET_GEMINI_123456',
      VAPID_PUBLIC_KEY: 'PUB_KEY_ONE',
      VAPID_PRIVATE_KEY: 'SECRET_VAPID_PRIV_999',
      TELEGRAM_BOT_TOKEN: 'SECRET_TG_BOT_888',
    };
    const h1 = await worker.fetch(new Request('https://bloomday.test/api/health'), env1, ctx);
    await Promise.all(waits);
    assert.equal(h1.status, 200);
    assert.equal(h1.headers.get('Cache-Control'), 'public, max-age=60');
    const h2 = await worker.fetch(new Request('https://bloomday.test/api/health'), env1, ctx);
    assert.equal(h2.headers.get('X-Bloom-Edge-Cache'), 'HIT');
    // Different secret value with identical presence/policy flags must still HIT.
    const h3 = await worker.fetch(
      new Request('https://bloomday.test/api/health'),
      { ...env1, GEMINI_API_KEY: 'OTHER_SECRET_GEMINI_7890' },
      ctx,
    );
    assert.equal(h3.headers.get('X-Bloom-Edge-Cache'), 'HIT');
    // Policy flag flip must miss and produce a separate cache entry.
    const h4 = await worker.fetch(
      new Request('https://bloomday.test/api/health'),
      { ...env1, BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true' },
      ctx,
    );
    await Promise.all(waits);
    assert.equal(h4.headers.get('X-Bloom-Edge-Cache'), null);

    const v1 = await worker.fetch(new Request('https://bloomday.test/api/push/vapid-public-key'), env1, ctx);
    await Promise.all(waits);
    assert.equal(v1.status, 200);
    assert.equal(v1.headers.get('Cache-Control'), 'public, max-age=3600');
    const v2 = await worker.fetch(new Request('https://bloomday.test/api/push/vapid-public-key'), env1, ctx);
    assert.equal(v2.headers.get('X-Bloom-Edge-Cache'), 'HIT');

    for (const keyUrl of mockCache.store.keys()) {
      assert.ok(!keyUrl.includes('SUPER_SECRET_GEMINI_123456'));
      assert.ok(!keyUrl.includes('SECRET_VAPID_PRIV_999'));
      assert.ok(!keyUrl.includes('SECRET_TG_BOT_888'));
      assert.ok(!keyUrl.includes('PUB_KEY_ONE'));
    }
  } finally {
    if (origCaches === undefined) delete globalThis.caches;
    else Object.defineProperty(globalThis, 'caches', { value: origCaches, configurable: true, writable: true });
  }

  // Minimal mocked DB without .batch must still execute runDueNudges cleanly (sequential fallback).
  const sq = createMigratedSqlite();
  try {
    sq.prepare(`INSERT INTO push_subscriptions
      (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
      VALUES ('sub-seq-1', 'hash-seq-1', 'telegram', '', '', '', '112233', 'UTC', 'en', '', '[]', 0, '23:00', '07:30', 1000)`).run();
    sq.prepare(`INSERT INTO push_reminders_queue
      (sub_id, sync_id_hash, reminder_id, reminder_json, time_hhmm, enabled, updated_at)
      VALUES ('sub-seq-1', 'hash-seq-1', 'rem-seq', ?, '12:00', 1, 1000)`)
      .run(JSON.stringify({ id: 'rem-seq', time: '12:00', enabled: true }));
    const seqDb = createTrackedD1(sq, { supportBatch: false });
    const res = await runDueNudges(
      { DB: seqDb, TELEGRAM_BOT_TOKEN: 'tg-seq-token' },
      { now: new Date('2026-12-30T12:05:00Z'), fetchImpl: async () => Response.json({ ok: true }) },
    );
    assert.deepEqual(res, { checked: 1, sent: 1 });
    assert.equal(seqDb.stats.batches.length, 0);
  } finally {
    sq.close();
  }
});
