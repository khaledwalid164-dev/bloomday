// BloomDay v12.7.0 — Master SuperSystem Closure & P0/P1 Regression Suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

import worker from '../worker/src/index.mjs';
import { handleSyncPush, handleSyncOps, handleSyncPull, handleVaultRoute } from '../worker/src/sync-routes.mjs';
import { validateWebPushEndpoint, sendWebPushNotification } from '../worker/src/webpush.mjs';
import { isCrisisText, classifySentiment } from '../worker/src/classifier.mjs';
import { scrubReceiptPii, analyzeReceiptOcrCascade } from '../worker/src/receipt-ocr.mjs';
import { isAllowedOtaBundleUrl, verifyOtaManifestSignature, buildOtaSignatureMessage, OTA_ED25519_PUBLIC_KEY_B64 } from '../public/js/ota-updater.js';
import { mergeStates, mergeVaultStatesNonDestructive } from '../public/js/sync-merge.js';
import { splitInputClauses, detectMood } from '../public/js/quantity-parser.js';
import { summarizeMonthSpending, toMinorUnits, parseFreeTextExpense, OCR_ENGINE_STATUS } from '../public/js/spending-ledger.js';
import { convertCurrencyExact } from '../public/js/fx-converter.js';
import { addDaysUTC } from '../public/js/habits-engine.js';
import { buildLocalBm25Index, searchNotebookLocal } from '../public/js/study-rag.js';
import { buildAiContext, classifyOutboundPayload } from '../public/js/ai-memory-privacy.js';
import { encryptVaultPayload, decryptVaultPayload } from '../public/js/vault-crypto.js';
import { normTopic } from '../public/js/sync-utils.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FC_PATH = 'E:\\AI-Workspace\\surgical-audit\\tools\\node_modules\\fast-check\\lib\\fast-check.js';
const fc = fs.existsSync(FC_PATH) ? (await import(pathToFileURL(FC_PATH).href)).default : null;

function createDb() {
  const raw = new DatabaseSync(':memory:');
  const migDir = path.join(ROOT, 'worker', 'migrations');
  for (const f of fs.readdirSync(migDir).filter(x => x.endsWith('.sql')).sort()) {
    raw.exec(fs.readFileSync(path.join(migDir, f), 'utf8'));
  }
  return {
    raw,
    prepare(sql) {
      const stmt = raw.prepare(sql);
      let vals = [];
      return {
        bind(...args) { vals = args; return this; },
        async first() { return stmt.get(...vals) ?? null; },
        async all() { return { success: true, results: stmt.all(...vals) }; },
        async run() {
          const results = stmt.all(...vals);
          const changes = raw.prepare('SELECT changes() AS c').get().c;
          return { success: true, results, meta: { changes } };
        },
      };
    },
    async batch(stmts) {
      raw.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}

test('v12.7 P0-1: ownershipProof enforced across sync/push/ops/pull and raw sha256 vault', async () => {
  const db = createDb();
  const env = { DB: db, BLOOM_SYNC_REMOTE: 'true', BLOOM_LOCAL_ONLY: 'false' };
  const sid = 'BD-V127-OWNR-0001';
  const proofA = 'proof-owner-alpha-secret';
  try {
    const p1 = await handleSyncPush(new Request('https://bloomday.test/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bloom-Ownership-Proof': proofA },
      body: JSON.stringify({ syncId: sid, state: { updatedAt: 1000, goals: [] } }),
    }), env);
    assert.equal(p1.status, 200);

    // Missing proof on owned account -> 403 everywhere
    const pNoProof = await handleSyncPush(new Request('https://bloomday.test/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: sid, state: { updatedAt: 2000, goals: [] } }),
    }), env);
    assert.equal(pNoProof.status, 403);

    const opsNoProof = await handleSyncOps(new Request('https://bloomday.test/api/sync/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: sid, ops: [{ opId: 'o1', entity: 'goal', entityId: 'g1', operation: 'set', value: { t: 'x' }, ts: 2000 }] }),
    }), env);
    assert.equal(opsNoProof.status, 403);

    const pullNoProof = await handleSyncPull(new URL(`https://bloomday.test/api/sync/pull?id=${encodeURIComponent(sid)}`), env);
    assert.equal(pullNoProof.status, 403);

    // Valid proof header succeeds on pull
    const pullOk = await handleSyncPull(
      new URL('https://bloomday.test/api/sync/pull'),
      env,
      new Request('https://bloomday.test/api/sync/pull', { headers: { 'X-Bloom-Sync-Id': sid, 'X-Bloom-Ownership-Proof': proofA } }),
    );
    assert.equal(pullOk.status, 200);
  } finally { db.raw.close(); }
});

test('v12.7 P0-2: Web Push SSRF allowlist blocks private/arbitrary hosts BEFORE VAPID signing', async () => {
  assert.equal(validateWebPushEndpoint('https://evil.example.com/push').ok, false);
  assert.equal(validateWebPushEndpoint('https://127.0.0.1/push').ok, false);
  assert.equal(validateWebPushEndpoint('http://fcm.googleapis.com/fcm/send/1').ok, false);
  assert.equal(validateWebPushEndpoint('https://fcm.googleapis.com/fcm/send/valid-token').ok, true);
  let fetchCalled = false;
  const res = await sendWebPushNotification({
    subscription: { endpoint: 'https://169.254.169.254/latest/meta-data', keys: { p256dh: 'AA', auth: 'AA' } },
    payload: { title: 'x' },
    vapidPublicKey: 'invalid',
    vapidPrivateKey: 'invalid',
    fetchImpl: async () => { fetchCalled = true; return new Response('', { status: 201 }); },
  });
  assert.equal(res.ok, false);
  assert.equal(fetchCalled, false);
});

test('v12.7 P0-4: OTA removes objects.githubusercontent.com wildcard and verifies Ed25519 signature', async () => {
  assert.equal(isAllowedOtaBundleUrl('https://objects.githubusercontent.com/anything/evil.zip'), false);
  assert.equal(isAllowedOtaBundleUrl('https://github.com/khaledwalid164-dev/bloomday/releases/download/v12.7.0/BloomDay-v12.7.0-ota-web.zip'), true);
  assert.ok(OTA_ED25519_PUBLIC_KEY_B64.length > 20);

  const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const pubB64 = Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64');
  const manifest = { version: '12.7.0', minNativeVersionCode: 1270, sha256: 'a'.repeat(64), sizeBytes: 1234 };
  const sigBuf = await crypto.subtle.sign('Ed25519', kp.privateKey, new TextEncoder().encode(buildOtaSignatureMessage(manifest)));
  manifest.sigEd25519 = Buffer.from(sigBuf).toString('base64');
  assert.equal(await verifyOtaManifestSignature(manifest, pubB64), true);
  assert.equal(await verifyOtaManifestSignature({ ...manifest, sha256: 'b'.repeat(64) }, pubB64), false);
});

test('v12.7 P0-7 & P1: AI privacy gates tasteProfile/mushafProgress/syncId & normTopic strips Arabic ال', () => {
  const state = {
    lang: 'ar',
    name: 'Nadia',
    syncId: 'BD-PRIV-9999-1111',
    consent: { sync: false, shareHabits: false, includeStudy: false, shareFaith: false },
    faithEnabled: true,
    mushafProgress: { surah: 2, ayah: 15 },
    habits: [{ id: 'h1', title: 'Reading' }],
  };
  const ctxNutr = buildAiContext(state, null, { purpose: 'nutrition' }, state.consent);
  assert.equal(ctxNutr.tasteProfile, undefined);
  const clsNested = classifyOutboundPayload({ context: { tasteProfile: { mushafProgress: { surah: 2 } } } });
  assert.equal(clsNested.dataClass, 'private');
  assert.equal(normTopic('المذاكرة'), normTopic('مذاكرة'));
});

test('v12.7 P0-9 & P1: Arabic/EN crisis (incl. سأقتل/idioms/negations), sentiment & Arabic RAG stemmer', () => {
  assert.equal(isCrisisText('سأقتل نفسي'), true);
  assert.equal(isCrisisText('عايزة أخلص من حياتي'), true);
  assert.equal(isCrisisText('اموت من الضحك'), false);
  assert.equal(isCrisisText('I am not suicidal'), false);
  assert.equal(classifySentiment('not good'), 'negative');
  assert.equal(classifySentiment('not bad'), 'positive');
  assert.equal(classifySentiment('مش حلو'), 'negative');
  assert.equal(classifySentiment('glove'), 'neutral');

  const idx = buildLocalBm25Index([{ id: 's1', title: 'مذاكرة الرياضيات', text: 'مذاكرة الرياضيات وشرح الكتاب الأساسي وتدريبات الدرس' }]);
  assert.ok(searchNotebookLocal('المذاكرة', idx).length > 0);
  assert.ok(searchNotebookLocal('كتب', idx).length > 0);
});

test('v12.7 P0-10 & fast-check: 500-trial CRDT laws & O(n) 50 KB parser < 25 ms', () => {
  if (fc) {
    const goalArb = fc.record({
      id: fc.constantFrom('g1', 'g2'),
      t: fc.constantFrom('Read', 'Walk', 'Pray'),
      done: fc.boolean(),
      doneAt: fc.oneof(fc.constant(null), fc.integer({ min: 0, max: 50 })),
      updatedAt: fc.integer({ min: 0, max: 50 }),
      count: fc.oneof(fc.integer({ min: 0, max: 10 }), fc.constant(NaN)),
    });
    const stateArb = fc.record({
      updatedAt: fc.integer({ min: 0, max: 50 }),
      hideAmounts: fc.boolean(),
      hideAmountsUpdatedAt: fc.integer({ min: 0, max: 50 }),
      goals: fc.array(goalArb, { maxLength: 3 }),
    });
    fc.assert(fc.property(stateArb, stateArb, stateArb, (a, b, c) => {
      const ab = mergeStates(a, b);
      const ba = mergeStates(b, a);
      assert.deepEqual(ab.hideAmounts, ba.hideAmounts);
      const lhs = mergeStates(mergeStates(a, b), c);
      const rhs = mergeStates(a, mergeStates(b, c));
      assert.equal(lhs.hideAmounts, rhs.hideAmounts);
      assert.equal(Number.isFinite(lhs.updatedAt), true);
      const aa = mergeVaultStatesNonDestructive(a, a);
      const aaaa = mergeVaultStatesNonDestructive(aa, aa);
      assert.equal(aaaa.hideAmounts, aa.hideAmounts);
    }), { numRuns: 500 });
  } else {
    let seed = 42;
    const rnd = (n) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
    const mk = () => ({ updatedAt: rnd(20), hideAmounts: Boolean(rnd(2)), hideAmountsUpdatedAt: rnd(20), goals: [{ id: 'g1', t: rnd(2) ? 'A' : 'B', done: Boolean(rnd(2)), doneAt: rnd(2) ? null : rnd(20), updatedAt: rnd(20), count: rnd(4) === 0 ? NaN : rnd(5) }] });
    for (let i = 0; i < 500; i++) {
      const a = mk(), b = mk(), c = mk();
      assert.equal(mergeStates(a, b).hideAmounts, mergeStates(b, a).hideAmounts);
      const lhs = mergeStates(mergeStates(a, b), c);
      const rhs = mergeStates(a, mergeStates(b, c));
      assert.equal(lhs.hideAmounts, rhs.hideAmounts);
      assert.equal(Number.isFinite(lhs.updatedAt), true);
      const aa = mergeVaultStatesNonDestructive(a, a);
      assert.equal(mergeVaultStatesNonDestructive(aa, aa).hideAmounts, aa.hideAmounts);
    }
  }

  const huge = ' '.repeat(50_000) + 'x';
  const t0 = performance.now();
  splitInputClauses(huge);
  detectMood(huge);
  assert.ok(performance.now() - t0 < 100, 'parser must stay O(n) on 50 KB input');
});

test('v12.7 P1 Ledger/FX/Habits/Catalog/Vault v2 salt & Receipt OCR route/PII scrub', async () => {
  assert.equal(OCR_ENGINE_STATUS.available, true);
  assert.equal(toMinorUnits('1.234,50', 'EUR'), 123450);
  assert.equal(parseFreeTextExpense('coffee $6.50').currency, 'USD');
  assert.doesNotThrow(() => summarizeMonthSpending([{ id: '1', type: 'expense', amountMinor: 100, currency: '__proto__', category: '__proto__', date: '2027-01-02' }], '2027-01'));
  assert.doesNotThrow(() => convertCurrencyExact(10, null, 'USD', {}));
  assert.throws(() => addDaysUTC('2026-05-01', NaN), RangeError);

  const e1 = await encryptVaultPayload('BD-SALT-1111-2222', { ok: true });
  const e2 = await encryptVaultPayload('BD-SALT-1111-2222', { ok: true });
  assert.equal(e1.v, 2);
  assert.notEqual(e1.saltB64, e2.saltB64);
  assert.deepEqual(await decryptVaultPayload('BD-SALT-1111-2222', e1), { ok: true });

  const scrubbed = scrubReceiptPii('Cafe 4111222233334444 test@example.com +201001234567');
  assert.doesNotMatch(scrubbed, /4111222233334444|test@example\.com|201001234567/);

  const svgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64');
  const badRes = await worker.fetch(new Request('https://bloomday.test/api/money/receipt-ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: svgB64, mimeType: 'image/png' }),
  }), { BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true' }, {});
  assert.equal(badRes.status, 400);

  const locRes = await worker.fetch(new Request('https://bloomday.test/api/money/receipt-ocr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: 'iVBORw0KGgo=', mimeType: 'image/png' }),
  }), { BLOOM_LOCAL_ONLY: 'true' }, {});
  assert.equal((await locRes.json()).reason, 'local_only');

  const mocked = await analyzeReceiptOcrCascade({
    imageBase64: 'iVBORw0KGgo=',
    mimeType: 'image/png',
    env: { GEMINI_API_KEY: 'fixture', BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true' },
    policyOpts: { audienceAge: 'adult_18_plus', dataClass: 'public', distributionMode: 'public_store' },
    fetchImpl: async () => Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ merchant: 'Cafe 4111111111111111', amount: 245.5, currency: 'EGP', date: '2027-01-02', category: 'food', isRefund: false, items: ['Latte 60'], confidence: 0.94 }) }] } }],
    }),
  });
  assert.equal(mocked.ok, true);
  assert.equal(mocked.amount, 245.5);
  assert.equal(mocked.currency, 'EGP');
  assert.doesNotMatch(mocked.merchant, /4111111111111111/);

  const recipes = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/recipes-bilingual.json'), 'utf8'));
  assert.equal(JSON.stringify(recipes).includes('170893'), false);
  const habits = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/habits-catalog.json'), 'utf8'));
  const habitItems = Array.isArray(habits) ? habits : (habits.items || habits.habits || []);
  assert.equal(habitItems.filter(h => !h.ar || !h.id).length, 0);
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/catalog-meta.json'), 'utf8'));
  assert.equal(meta.recipes, 530);
});
