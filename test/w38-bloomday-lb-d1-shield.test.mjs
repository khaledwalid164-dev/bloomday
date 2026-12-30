import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import worker from '../worker/src/index.mjs';
import {
  BLOOM_PROVIDER_SOFT_RPM,
  getBloomProviderLoadSnapshot,
  recordBloomProviderUse,
  resetBloomAiLoadBalancerForTest,
  selectBloomAiProviderOrder,
} from '../worker/src/ai-load-balancer.mjs';
import { callFreeAiCascade } from '../worker/src/ai-engine.mjs';
import {
  getMemoizedEligibilitySummary,
  resetIsolateQuotaCachesForTest,
} from '../worker/src/cf-quota-shield.mjs';
import { buildEligibilityReport } from '../worker/src/provider-registry.mjs';
import { hashSyncId } from '../worker/src/classifier.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const lineCount = rel => read(rel).split(/\r?\n/).length;

function createMigratedSqlite() {
  const db = new DatabaseSync(':memory:');
  for (const name of ['0001_init.sql', '0002_companion_and_push.sql', '0003_v6_extended.sql', '0004_v7_vault_and_telemetry.sql']) {
    db.exec(read(`worker/migrations/${name}`));
  }
  return db;
}

function createTrackedD1(sqlite) {
  const stats = {
    reads: 0,
    writes: 0,
    batches: [],
    sqls: [],
    directRunSqls: [],
  };
  const wrap = (sql, params = []) => ({
    bind: (...p) => wrap(sql, p),
    first: async () => {
      stats.reads++;
      stats.sqls.push(sql);
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    all: async () => {
      stats.reads++;
      stats.sqls.push(sql);
      return { results: sqlite.prepare(sql).all(...params) };
    },
    run: async () => {
      stats.writes++;
      stats.sqls.push(sql);
      stats.directRunSqls.push(sql);
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
    _execRaw: () => {
      const upper = sql.trim().toUpperCase();
      if (upper.startsWith('SELECT')) {
        stats.reads++;
        stats.sqls.push(sql);
        return { results: sqlite.prepare(sql).all(...params) };
      }
      stats.writes++;
      stats.sqls.push(sql);
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
  });
  return {
    stats,
    prepare: sql => wrap(sql),
    batch: async stmts => {
      stats.batches.push(stmts.length);
      return stmts.map(s => s._execRaw());
    },
  };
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

function makeFakeWavBase64() {
  const wav = new Uint8Array(48);
  wav.set([0x52, 0x49, 0x46, 0x46], 0);
  wav.set([0x57, 0x41, 0x56, 0x45], 8);
  return Buffer.from(wav).toString('base64');
}

test('w38: BD-06 load balancer is deterministic first, spreads 100 calls (<45% max), yields at >=85% soft RPM', () => {
  resetBloomAiLoadBalancerForTest();
  assert.equal(BLOOM_PROVIDER_SOFT_RPM.gemini, 12);
  assert.equal(BLOOM_PROVIDER_SOFT_RPM.groq, 24);
  assert.equal(BLOOM_PROVIDER_SOFT_RPM.freellmapi, 20);
  assert.equal(BLOOM_PROVIDER_SOFT_RPM.openrouter, 16);
  assert.equal(BLOOM_PROVIDER_SOFT_RPM.zai, 20);
  assert.equal(BLOOM_PROVIDER_SOFT_RPM.cohere, 14);

  const pool = ['gemini', 'groq', 'freellmapi', 'openrouter'];
  const base = 1_700_000_000_000;
  assert.deepEqual(selectBloomAiProviderOrder(pool, { now: base, deterministicFirst: true }), pool);

  // Simulate 100 calls with deterministic pseudo-random generator
  const counts = { gemini: 0, groq: 0, freellmapi: 0, openrouter: 0 };
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < 100; i++) {
    const order = selectBloomAiProviderOrder(pool, { now: base + i * 10, deterministicFirst: true, random: rng });
    const chosen = order[0];
    counts[chosen]++;
    recordBloomProviderUse(chosen, { now: base + i * 10, ok: true, status: 200, latencyMs: 120 });
  }
  const maxShare = Math.max(...Object.values(counts)) / 100;
  assert.ok(maxShare < 0.45, `expected balanced spread (max < 45%), got ${JSON.stringify(counts)}`);
  assert.ok(counts.groq > counts.gemini, `higher soft RPM groq should take more load than gemini: ${JSON.stringify(counts)}`);

  // Soft-RPM backpressure: push gemini to >= 85% (11/12) -> must yield behind healthy idle providers
  resetBloomAiLoadBalancerForTest();
  for (let i = 0; i < 11; i++) {
    recordBloomProviderUse('gemini', { now: base + i, ok: true, status: 200, latencyMs: 100 });
  }
  const backpressured = selectBloomAiProviderOrder(['gemini', 'groq'], { now: base + 20, deterministicFirst: true, random: () => 0 });
  assert.equal(backpressured[0], 'groq', 'provider at >=85% soft RPM must yield to healthy peer');
  const snap = getBloomProviderLoadSnapshot(base + 20);
  assert.equal(snap.gemini.count60s, 11);
  // Entries > 60s old prune cleanly
  const pruned = getBloomProviderLoadSnapshot(base + 61_000);
  assert.equal(pruned.gemini.count60s, 0);
});

test('w38: callFreeAiCascade never bypasses BD-06 minor/private gates even when load balancer is active', async () => {
  resetBloomAiLoadBalancerForTest();
  let called = 0;
  const res = await callFreeAiCascade({
    prompt: 'hello',
    lang: 'en',
    dataClass: 'private',
    audienceAge: 'minor_or_unknown',
    strictEligibility: true,
    env: {
      BLOOM_LOCAL_ONLY: 'false',
      BLOOM_AI_CLOUD: 'true',
      GEMINI_API_KEY: 'g-key',
      GROQ_API_KEY: 'q-key',
      OPENROUTER_API_KEY: 'o-key',
    },
    fetchImpl: async () => {
      called++;
      return Response.json({});
    },
  });
  assert.equal(res, null);
  assert.equal(called, 0, 'BD-06 minor/private request must make 0 external AI calls');
});

test('w38: handleSyncOps batches applied_ops dedup into 1 IN(...) query and keeps 1 atomic DB.batch', async () => {
  const sq = createMigratedSqlite();
  try {
    const d1 = createTrackedD1(sq);
    const req = new Request('https://bloomday.test/api/sync/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId: 'BD-W38A-1001-ABCD',
        ops: [
          { opId: 'op_1', entity: 'setting', entityId: 'a', operation: 'set', value: 1 },
          { opId: 'op_2', entity: 'setting', entityId: 'b', operation: 'set', value: 2 },
          { opId: 'op_3', entity: 'setting', entityId: 'c', operation: 'set', value: 3 },
          { opId: 'op_2', entity: 'setting', entityId: 'b', operation: 'set', value: 2 },
        ],
      }),
    });
    const res = await worker.fetch(req, { DB: d1 }, {});
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.deepEqual(body.deduplicatedOpIds, ['op_2']);
    const appliedSelects = d1.stats.sqls.filter(s => /SELECT\s+op_id,\s*revision\s+FROM\s+applied_ops/i.test(s));
    assert.equal(appliedSelects.length, 1, `expected 1 batched IN(...) query on applied_ops, got ${appliedSelects.length}`);
    assert.match(appliedSelects[0], /\bIN\s*\(/i);
    assert.deepEqual(d1.stats.batches, [7], 'must run 1 atomic DB.batch of 1 + 2*3 unique ops');
    const writeRuns = d1.stats.directRunSqls.filter(s => /INSERT|UPDATE|DELETE/i.test(s) && /user_states|applied_ops|sync_changes/i.test(s));
    assert.equal(writeRuns.length, 0);
  } finally {
    sq.close();
  }
});

test('w38: handleSyncPush batches initial reads, prunes at revision boundaries, skips no-op understanding', async () => {
  const sq = createMigratedSqlite();
  try {
    const syncId = 'BD-W38P-1002-WXYZ';
    const hash = await hashSyncId(syncId);
    // Seed 21 complete revisions in sync_changes (rev 1 has 3 multi-op rows, rev 2..21 have 1 row)
    const insCh = sq.prepare('INSERT INTO sync_changes (sync_id_hash, revision, op_id, kind, body_json, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    insCh.run(hash, 1, 'op_a', 'state', '{}', 1);
    insCh.run(hash, 1, 'op_b', 'state', '{}', 1);
    insCh.run(hash, 1, 'op_c', 'state', '{}', 1);
    for (let rev = 2; rev <= 21; rev++) {
      insCh.run(hash, rev, `op_${rev}`, 'state', '{}', rev);
    }
    const insPh = sq.prepare('INSERT INTO sync_payload_hashes (sync_id_hash, payload_sha256, revision, updated_at, response_json) VALUES (?, ?, ?, ?, ?)');
    for (let rev = 1; rev <= 21; rev++) {
      insPh.run(hash, `sha_${rev}`, rev, rev, '{}');
    }
    sq.prepare('INSERT INTO user_states (sync_id_hash, revision, updated_at, payload_json, lang, country_code, city) VALUES (?, 21, 1000, ?, ?, ?, ?)').run(hash, JSON.stringify({ lang: 'ar', name: 'Nour', profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' } }), 'ar', 'EG', 'Cairo');

    const d1 = createTrackedD1(sq);
    const baseState = { lang: 'ar', name: 'Nour', profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' }, updatedAt: 2000 };
    const r1 = await worker.fetch(new Request('https://bloomday.test/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, state: baseState }),
    }), { DB: d1 }, {});
    assert.equal(r1.status, 200);
    // Initial read batch (3 statements) + core write batch (3 inserts + 2 boundary deletes = 5 statements)
    assert.equal(d1.stats.batches[0], 3, 'initial precondition reads must be batched in 1 DB.batch(3)');
    assert.equal(d1.stats.batches[1], 5, 'core writes + 2 revision-boundary prunes must be batched in 1 DB.batch(5)');

    // nextRev = 22 -> sync_changes retains rev 3..22 (complete revisions only, rev 1 & 2 fully pruned)
    const minChangeRev = sq.prepare('SELECT MIN(revision) AS m FROM sync_changes WHERE sync_id_hash = ?').get(hash).m;
    assert.equal(Number(minChangeRev), 3);
    const minHashRev = sq.prepare('SELECT MIN(revision) AS m FROM sync_payload_hashes WHERE sync_id_hash = ?').get(hash).m;
    assert.equal(Number(minHashRev), 18);

    // Second push with new day note (same understanding profile fields) must skip user_understanding write!
    const d2 = createTrackedD1(sq);
    const r2 = await worker.fetch(new Request('https://bloomday.test/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, state: { ...baseState, updatedAt: 3000, note: 'unchanged profile' } }),
    }), { DB: d2 }, {});
    assert.equal(r2.status, 200);
    const uWrites = d2.stats.directRunSqls.filter(s => /INSERT INTO user_understanding/i.test(s));
    assert.equal(uWrites.length, 0, 'no-op understanding profile must skip upsertUnderstanding');
  } finally {
    sq.close();
  }
});

test('w38: handleGetUnderstanding batches reads and emits Cache-Control: private, max-age=120', async () => {
  const sq = createMigratedSqlite();
  try {
    const d1 = createTrackedD1(sq);
    const res = await worker.fetch(
      new Request('https://bloomday.test/api/profile/understanding?id=BD-W38U-1003-JKLM'),
      { DB: d1 },
      {},
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Cache-Control'), 'private, max-age=120');
    assert.deepEqual(d1.stats.batches, [2], 'user_understanding + emotional_checkins must batch in 1 DB.batch(2)');
  } finally {
    sq.close();
  }
});

test('w38: /api/health uses getMemoizedEligibilitySummary, caches repeats, flips on env flags, stores no secrets', () => {
  resetIsolateQuotaCachesForTest();
  let calls = 0;
  const countedBuild = args => {
    calls++;
    return buildEligibilityReport(args);
  };
  const envA = { BLOOM_LOCAL_ONLY: 'true', GEMINI_API_KEY: 'SECRET_TOKEN_ONE_123456' };
  const envACloned = { BLOOM_LOCAL_ONLY: 'true', GEMINI_API_KEY: 'DIFFERENT_SECRET_999999' };
  const s1 = getMemoizedEligibilitySummary(envA, countedBuild);
  const s2 = getMemoizedEligibilitySummary(envACloned, countedBuild);
  assert.equal(calls, 1, 'cloned env with identical policy flags & key presence must hit memo cache');
  assert.deepEqual(s1, s2);

  const envB = {
    BLOOM_LOCAL_ONLY: 'false',
    BLOOM_AI_CLOUD: 'true',
    BLOOM_DATA_CLASS: 'public',
    BLOOM_AUDIENCE_AGE: 'adult_18_plus',
    GEMINI_API_KEY: 'SECRET_TOKEN_ONE_123456',
  };
  const s3 = getMemoizedEligibilitySummary(envB, countedBuild);
  assert.equal(calls, 2, 'policy flag flip must miss cache and recompute');
  assert.notEqual(s3.allowedCount, s1.allowedCount);
});

test('w38: /api/tts Edge Cache HIT skips quota & upstream, isolates keys, bypasses local/private/syncId/long text', async () => {
  resetIsolateQuotaCachesForTest();
  const sq = createMigratedSqlite();
  const origCaches = globalThis.caches;
  const origFetch = globalThis.fetch;
  const mockCache = createMockEdgeCache();
  Object.defineProperty(globalThis, 'caches', { value: { default: mockCache }, configurable: true, writable: true });
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls++;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: makeFakeWavBase64() } }] } }],
    }), { status: 200 });
  };
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p) };
  try {
    const d1 = createTrackedD1(sq);
    const publicEnv = {
      DB: d1,
      GEMINI_API_KEY: 'gk-fixture',
      BLOOM_LOCAL_ONLY: 'false',
      BLOOM_AI_CLOUD: 'true',
      BLOOM_DATA_CLASS: 'public',
      BLOOM_AUDIENCE_AGE: 'adult_18_plus',
    };
    // 1. Public cacheable MISS -> populates Edge Cache
    const r1 = await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', lang: 'en', gender: 'female', voiceName: 'Kore', dataClass: 'public', audienceAge: 'adult_18_plus' }),
    }), publicEnv, ctx);
    await Promise.all(waits);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('Cache-Control'), 'public, max-age=86400');
    assert.equal(upstreamCalls, 1);

    // 2. Identical request (case-normalized voiceName) -> HIT with 0 D1 reads/writes & 0 upstream calls
    const readsBefore = d1.stats.reads;
    const writesBefore = d1.stats.writes;
    const r2 = await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', lang: 'en', gender: 'female', voiceName: 'kore', dataClass: 'public', audienceAge: 'adult_18_plus' }),
    }), publicEnv, ctx);
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get('X-Bloom-Edge-Cache'), 'HIT');
    assert.equal(upstreamCalls, 1);
    assert.equal(d1.stats.reads, readsBefore);
    assert.equal(d1.stats.writes, writesBefore);

    // 3. Different voiceName -> MISS (isolated key)
    const r3 = await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', lang: 'en', gender: 'female', voiceName: 'Aoede', dataClass: 'public', audienceAge: 'adult_18_plus' }),
    }), publicEnv, ctx);
    await Promise.all(waits);
    assert.equal(r3.status, 200);
    assert.equal(r3.headers.get('X-Bloom-Edge-Cache'), null);
    assert.equal(upstreamCalls, 2);

    // 4. Bypass cases: BLOOM_LOCAL_ONLY=true, dataClass='private', syncId present, text > 240 chars
    const cacheSizeBeforeBypass = mockCache.store.size;
    await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', lang: 'en', gender: 'female', voiceName: 'Kore', dataClass: 'public', audienceAge: 'adult_18_plus' }),
    }), { ...publicEnv, BLOOM_LOCAL_ONLY: 'true' }, ctx);
    await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', lang: 'en', gender: 'female', voiceName: 'Kore', dataClass: 'private', audienceAge: 'adult_18_plus' }),
    }), publicEnv, ctx);
    const rSync = await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', lang: 'en', gender: 'female', voiceName: 'Kore', syncId: 'BD-W38T-1004-ABCD', dataClass: 'public', audienceAge: 'adult_18_plus' }),
    }), publicEnv, ctx);
    assert.equal(rSync.headers.get('X-Bloom-Edge-Cache'), null);
    const rLong = await worker.fetch(new Request('https://bloomday.test/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'a'.repeat(241), lang: 'en', gender: 'female', voiceName: 'Kore', dataClass: 'public', audienceAge: 'adult_18_plus' }),
    }), publicEnv, ctx);
    await Promise.all(waits);
    assert.equal(rLong.headers.get('X-Bloom-Edge-Cache'), null);
    assert.equal(mockCache.store.size, cacheSizeBeforeBypass, 'bypass cases must never write into Edge Cache');
  } finally {
    sq.close();
    globalThis.fetch = origFetch;
    if (origCaches === undefined) delete globalThis.caches;
    else Object.defineProperty(globalThis, 'caches', { value: origCaches, configurable: true, writable: true });
  }
});

test('w38: dual-index parity, module size budgets, and zero circular imports in worker/src/', () => {
  const sql0003 = read('worker/migrations/0003_v6_extended.sql');
  const shield = read('worker/src/cf-quota-shield.mjs');
  for (const idx of ['idx_push_reminders_sync', 'idx_push_slots_day']) {
    assert.ok(sql0003.includes(idx), `0003_v6_extended.sql missing ${idx}`);
    assert.ok(shield.includes(idx), `cf-quota-shield.mjs missing ${idx}`);
  }
  assert.ok(lineCount('worker/src/index.mjs') < 1000, `index.mjs must be < 1000L, got ${lineCount('worker/src/index.mjs')}`);
  assert.ok(lineCount('worker/src/ai-engine.mjs') < 1400, `ai-engine.mjs must be < 1400L, got ${lineCount('worker/src/ai-engine.mjs')}`);

  const workerDir = path.join(ROOT, 'worker/src');
  const files = fs.readdirSync(workerDir).filter(f => f.endsWith('.mjs'));
  const graph = new Map();
  for (const f of files) {
    const txt = fs.readFileSync(path.join(workerDir, f), 'utf8');
    const deps = [];
    for (const m of txt.matchAll(/(?:import|export)\s+[^'"]*?from\s+['"]\.\/([^'"]+\.mjs)['"]/g)) {
      deps.push(m[1]);
    }
    graph.set(f, deps);
  }
  const color = new Map();
  const dfs = (node, stack) => {
    color.set(node, 1);
    for (const next of graph.get(node) || []) {
      const c = color.get(next) || 0;
      if (c === 1) assert.fail(`circular import in worker/src: ${[...stack, node, next].join(' -> ')}`);
      if (c === 0 && graph.has(next)) dfs(next, [...stack, node]);
    }
    color.set(node, 2);
  };
  for (const f of files) if (!color.get(f)) dfs(f, []);
});
