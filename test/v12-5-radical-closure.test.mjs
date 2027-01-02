// BloomDay v12.5.0 — Radical Bug-Fix, Data-Integrity & WCAG Closure Regression Suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import worker from '../worker/src/index.mjs';
import { handleSyncDelete, handleVaultRoute } from '../worker/src/sync-routes.mjs';
import { mergeStatesNonDestructive as mergeWorkerStates } from '../worker/src/sync-merge-core.mjs';
import {
  buildStudyGeminiParts,
  buildStudyTextPrompt,
  STUDY_PROMPT_BUDGET_CHARS,
  STUDY_MAX_TOTAL_TEXT_CHARS,
} from '../worker/src/study-engine.mjs';
import { handleWeather } from '../worker/src/public-proxy-routes.mjs';
import {
  generateSyncId,
  getOwnershipProof,
  pushEncryptedVault,
  pullEncryptedVault,
  buildScrubbedExport,
  buildSafeSyncPayload,
} from '../public/js/sync-and-ai.js';
import { isValidCandidateStateShape } from '../public/js/sync-utils.js';
import { mergeStates, mergeVaultStatesNonDestructive } from '../public/js/sync-merge.js';
import { savePreUpdateBackup } from '../public/js/ota-updater.js';
import {
  toMinorUnits,
  createLedgerState,
  createReceiptDraft,
  approveDraftEntries,
  undoLastApproval,
} from '../public/js/spending-ledger.js';
import { pushDeltaUndo, popDeltaUndo } from '../public/js/ui-space-money.js';
import { clipStudySourcesForCloud } from '../public/js/ai-memory-privacy.js';
import { buildLocalBm25Index, searchNotebookLocal } from '../public/js/study-rag.js';
import { scaleStepText } from '../public/js/kitchen.js';
import { buildSafeDietPlan, renderDietBuilderTab } from '../public/js/ui-kitchen-nutrition.js';
import { filterTrips, formatStopTimeWindow } from '../public/js/travel-planner.js';
import { extractGarmentBandsFromPixels } from '../public/js/ui-style-evaluator.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(readText(rel));

function createMigratedDb({ upTo = '9999' } = {}) {
  const raw = new DatabaseSync(':memory:');
  const migDir = path.join(ROOT, 'worker', 'migrations');
  const files = fs.readdirSync(migDir).filter(f => f.endsWith('.sql') && f <= upTo).sort();
  for (const f of files) raw.exec(fs.readFileSync(path.join(migDir, f), 'utf8'));
  const db = {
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
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db;
}

function makeWorkerFetch(db) {
  const env = { DB: db, BLOOM_SYNC_REMOTE: 'true', BLOOM_LOCAL_ONLY: 'false' };
  return (url, opts) => worker.fetch(new Request(url, opts), env, {});
}

function readWebpSize(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `RIFF header missing: ${filePath}`);
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `WEBP header missing: ${filePath}`);
  const chunk = buf.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    const w = 1 + buf.readUIntLE(24, 3);
    const h = 1 + buf.readUIntLE(27, 3);
    return { w, h, b: buf.length };
  }
  if (chunk === 'VP8 ') {
    const w = buf.readUInt16LE(26) & 0x3fff;
    const h = buf.readUInt16LE(28) & 0x3fff;
    return { w, h, b: buf.length };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    const w = (bits & 0x3fff) + 1;
    const h = ((bits >> 14) & 0x3fff) + 1;
    return { w, h, b: buf.length };
  }
  throw new Error(`Unsupported WebP chunk ${chunk} in ${filePath}`);
}

test('v12.5 [BD-10] 2.2 MiB chunked encrypted vault push/pull, 409 preserves live chunks & cleans staging, shrink cleanup, 304 ETag & delete purge', async () => {
  const db = createMigratedDb();
  const fetchImpl = makeWorkerFetch(db);
  const syncId = generateSyncId();
  const base = 'https://lab.invalid';

  // Generate pseudo-random incompressible string stored in real cloud-synced days[].goals[].note so encrypted envelope > 2.2 MiB
  const bigBlob = crypto.randomBytes(1_750_000).toString('base64');
  const chunkGoals = [];
  const step = 100_000;
  for (let i = 0; i < bigBlob.length; i += step) {
    chunkGoals.push({ id: `gb_${i}`, t: `Goal ${i}`, note: bigBlob.slice(i, i + step), done: false, updatedAt: 100 });
  }
  const bigState = {
    v: 6,
    syncId,
    localOnly: false,
    updatedAt: 100,
    onboarded: true,
    name: 'ChunkUser',
    consent: { sync: true },
    days: { '2027-01-01': { goals: [{ id: 'g1', t: 'Read', done: false, updatedAt: 100 }, ...chunkGoals] } },
  };

  const p1 = await pushEncryptedVault(bigState, base, { baseRevision: 0, consent: bigState.consent, fetchImpl });
  assert.equal(p1.ok, true, `chunked push failed: ${JSON.stringify(p1)}`);
  assert.equal(p1.chunked, true);
  assert.ok(p1.chunkCount >= 2);
  assert.equal(p1.revision, 1);

  const rowAfter1 = db.raw.prepare('SELECT envelope_json FROM sync_vaults').get();
  const ptr1 = JSON.parse(rowAfter1.envelope_json);
  assert.equal(ptr1.chunked, true);
  const liveChunkCount1 = db.raw.prepare('SELECT COUNT(*) AS c FROM sync_vault_chunks WHERE upload_id = ?').get(ptr1.uploadId).c;
  assert.equal(liveChunkCount1, ptr1.chunkCount);

  // Pull & lossless decrypt
  const pulled1 = await pullEncryptedVault(syncId, base, { state: bigState, fetchImpl });
  assert.equal(pulled1.ok, true);
  assert.equal(pulled1.revision, 1);
  assert.equal(pulled1.state.days['2027-01-01'].goals.slice(1).map(g => g.note).join(''), bigBlob);
  assert.equal(pulled1.state.name, 'ChunkUser');

  // Unauthenticated ETag probe without ownershipProof MUST return 403 (P0-1 IDOR fix)
  const etag = `"rev-${pulled1.revision}"`;
  const rUnauth = await handleVaultRoute(
    new Request(`${base}/api/vault/pull?id=${encodeURIComponent(syncId)}`, {
      method: 'GET',
      headers: { 'If-None-Match': etag },
    }),
    new URL(`${base}/api/vault/pull?id=${encodeURIComponent(syncId)}`),
    { DB: db, BLOOM_SYNC_REMOTE: 'true', BLOOM_LOCAL_ONLY: 'false' },
  );
  assert.equal(rUnauth.status, 403);

  // 304 Not Modified on If-None-Match BEFORE chunk reassembly (with valid ownershipProof)
  const r304 = await handleVaultRoute(
    new Request(`${base}/api/vault/pull?id=${encodeURIComponent(syncId)}`, {
      method: 'GET',
      headers: { 'If-None-Match': etag, 'X-Bloom-Ownership-Proof': getOwnershipProof(syncId) },
    }),
    new URL(`${base}/api/vault/pull?id=${encodeURIComponent(syncId)}`),
    { DB: db, BLOOM_SYNC_REMOTE: 'true', BLOOM_LOCAL_ONLY: 'false' },
  );
  assert.equal(r304.status, 304);

  // Stale baseRevision:0 chunked push MUST return 409, preserve live upload chunks, AND clean up its own staging chunks
  const staleState = { ...bigState, name: 'StaleChunk', updatedAt: 101 };
  const pStale = await pushEncryptedVault(staleState, base, { baseRevision: 0, consent: bigState.consent, fetchImpl });
  assert.equal(pStale.ok, false);
  assert.equal(pStale.status, 409);
  const distinctUploads = db.raw.prepare('SELECT DISTINCT upload_id FROM sync_vault_chunks').all().map(r => r.upload_id);
  assert.deepEqual(distinctUploads, [ptr1.uploadId], 'failed 409 staging upload must be cleaned while live chunks remain');

  // 4 consecutive 409 retries must NOT trigger 429 "Too many pending uploads" (live upload excluded from pending count)
  for (let i = 0; i < 4; i++) {
    const r = await pushEncryptedVault({ ...bigState, name: `Retry${i}`, updatedAt: 110 + i }, base, {
      baseRevision: 0,
      consent: bigState.consent,
      fetchImpl,
    });
    assert.equal(r.status, 409, `retry ${i} should be 409 not 429`);
  }

  // Shrink back to inline /api/vault/push cleans old chunk rows
  const smallState = { ...bigState, days: { '2027-01-01': { goals: [{ id: 'g1', t: 'Read', done: false, updatedAt: 200 }] } }, updatedAt: 200 };
  const pSmall = await pushEncryptedVault(smallState, base, { baseRevision: 1, consent: bigState.consent, fetchImpl });
  assert.equal(pSmall.ok, true);
  assert.equal(pSmall.revision, 2);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS c FROM sync_vault_chunks').get().c, 0, 'old chunk rows must be deleted on shrink to inline');

  // Push chunked again, then verify handleSyncDelete purges sync_vault_chunks
  const pChunk2 = await pushEncryptedVault({ ...bigState, name: 'ToDelete', updatedAt: 300 }, base, {
    baseRevision: 2,
    consent: bigState.consent,
    fetchImpl,
  });
  assert.equal(pChunk2.ok, true);
  assert.ok(db.raw.prepare('SELECT COUNT(*) AS c FROM sync_vault_chunks').get().c >= 2);
  const delRes = await handleSyncDelete(
    new Request(`${base}/api/sync/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, ownershipProof: getOwnershipProof({ createIfMissing: false, pairingCode: syncId }) }),
    }),
    { DB: db, BLOOM_SYNC_REMOTE: 'true', BLOOM_LOCAL_ONLY: 'false' },
  );
  assert.equal(delRes.status, 200);
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS c FROM sync_vault_chunks').get().c, 0);

  // Legacy 0001..0004 DB (no sync_vault_chunks table) also deletes cleanly
  const legacyDb = createMigratedDb({ upTo: '0004' });
  const legacyDel = await handleSyncDelete(
    new Request(`${base}/api/sync/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: generateSyncId(), ownershipProof: 'owner-proof-legacy-v12-5' }),
    }),
    { DB: legacyDb, BLOOM_SYNC_REMOTE: 'true', BLOOM_LOCAL_ONLY: 'false' },
  );
  assert.equal(legacyDel.status, 200);
});

test('v12.5 [BD-40] isValidCandidateStateShape rejects malformed candidates and accepts valid minimal snapshots', () => {
  assert.equal(isValidCandidateStateShape({}), false);
  assert.equal(isValidCandidateStateShape({ partial: 1 }), false);
  assert.equal(isValidCandidateStateShape({ days: 'bad' }), false);
  assert.equal(isValidCandidateStateShape({ v: 0, name: 'Bad' }), false);
  assert.equal(isValidCandidateStateShape({ v: 2, reminders: 'not-array' }), false);
  assert.equal(isValidCandidateStateShape({ v: 2, name: 'Recovered_0' }), true);
  assert.equal(isValidCandidateStateShape({ syncId: 'BD-AAAA-BBBB-CCCC', days: {} }), true);
});

test('v12.5 [BD-38/BD-41/BD-15] Arabic decimals, bounded O(1) delta undo across 400 approvals, and durable income tombstones', () => {
  assert.equal(toMinorUnits('١٢٫٥٠', 'EGP'), 1250);
  assert.equal(toMinorUnits('١٬٢٣٤٫٥٠', 'EGP'), 123450);

  let ledger = createLedgerState();
  for (let i = 0; i < 400; i++) {
    const draft = createReceiptDraft({
      merchant: `Shop ${i}`,
      currency: 'EGP',
      date: '2027-01-01',
      total: 1000 + i,
      lines: [{ description: `Item ${i}`, lineAmountMinor: 1000 + i, category: 'groceries' }],
      approvalId: `ap_${i}`,
    });
    const res = approveDraftEntries(ledger, draft, { approved: true, approvalId: `ap_${i}` });
    assert.equal(res.saved, true);
    ledger = res.ledger;
  }
  const serializedBytes = Buffer.byteLength(JSON.stringify(ledger), 'utf8');
  assert.ok(serializedBytes < 2 * 1024 * 1024, `expected < 2MB after 400 approvals, got ${serializedBytes}`);
  assert.ok(ledger.undoStack.length <= 100);

  // Delta undo removes ONLY its approval's entries, preserving concurrent peer entry
  ledger.entries.push({ entryId: 'peer_keep', amountMinor: 555, currency: 'EGP', category: 'food', date: '2027-01-01' });
  const undone = undoLastApproval(ledger);
  assert.equal(undone.undone, true);
  assert.ok(undone.ledger.entries.some(e => e.entryId === 'peer_keep'), 'peer entry must survive delta undo');
  assert.ok(!undone.ledger.entries.some(e => e.approvalId === 'ap_399'), 'undone approval entries must be removed');

  // Income undo-of-add leaves durable tombstone surviving merge in both orders
  const incA = {
    v: 6,
    updatedAt: 1,
    days: {},
    incomeEntries: [{ id: 'inc_1', amountMinor: 50000, currency: 'EGP', updatedAt: 1 }],
  };
  pushDeltaUndo(incA, { id: 'inc_1', op: 'add', kind: 'income', next: incA.incomeEntries[0], ts: 1 });
  const incB = structuredClone(incA);
  const pop = popDeltaUndo(incA);
  assert.equal(pop.ok, true);
  assert.equal(incA.incomeEntries.length, 0);
  incA.updatedAt = 2;
  incB.updatedAt = 3;
  assert.equal(mergeStates(incA, incB).incomeEntries.length, 0);
  assert.equal(mergeStates(incB, incA).incomeEntries.length, 0);
});

test('v12.5 [BD-34/BD-67/conflict/worker-merge/BD-56/P1-01/OTA] version floor, hideAmounts LWW, reminders union, worker sync-merge-core parity, weather 48h & privacy scrubbing', async () => {
  const mVer = mergeVaultStatesNonDestructive({ v: 1, updatedAt: 5, days: {} }, { v: 6, updatedAt: 1, days: {} });
  assert.ok(mVer.v >= 2, 'merged vault version must stay >= 2');

  // hideAmounts LWW vs tie true-wins
  const hTie = mergeStates(
    { updatedAt: 2, settings: { hideAmounts: true } },
    { updatedAt: 3, settings: { hideAmounts: false } },
  );
  assert.equal(hTie.settings.hideAmounts, true);
  const hUnhideNewer = mergeStates(
    { updatedAt: 2, settings: { hideAmounts: true, hideAmountsUpdatedAt: 100 } },
    { updatedAt: 3, settings: { hideAmounts: false, hideAmountsUpdatedAt: 200 } },
  );
  assert.equal(hUnhideNewer.settings.hideAmounts, false);

  // Reminders ID-union on client mergeStates AND worker sync-merge-core
  const baseRem = { updatedAt: 1, days: {}, reminders: [{ id: 'r1', label: 'A', updatedAt: 1 }] };
  const incRem = { updatedAt: 2, days: {}, reminders: [{ id: 'r2', label: 'B', updatedAt: 2 }] };
  assert.deepEqual(mergeStates(baseRem, incRem).reminders.map(r => r.id).sort(), ['r1', 'r2']);
  assert.deepEqual(mergeWorkerStates(baseRem, incRem).merged.reminders.map(r => r.id).sort(), ['r1', 'r2']);

  // Worker sync-merge-core mirrors defUpdatedAt vs progressUpdatedAt, dayModeMeta & cancelled repeats
  const wA = {
    updatedAt: 2,
    restDays: [],
    removedRestDays: ['2027-01-01'],
    dayModeMeta: { '2027-01-01': { rest: false, restTs: 20 } },
    repeats: [{ id: 'rep1', t: 'Water', updatedAt: 1 }],
    days: {
      '2027-01-01': {
        goals: [{ id: 'g1', rid: 'rep1', rep: false, t: 'Water', target: 8, count: 5, done: false, updatedAt: 5, defUpdatedAt: 2, progressUpdatedAt: 50 }],
      },
    },
  };
  const wB = {
    updatedAt: 3,
    restDays: ['2027-01-01'],
    dayModeMeta: { '2027-01-01': { rest: true, restTs: 10 } },
    repeats: [{ id: 'rep1', t: 'Water', updatedAt: 1 }],
    days: {
      '2027-01-01': {
        goals: [{ id: 'g1', rid: 'rep1', rep: true, t: 'Sparkling Water', target: 10, count: 1, done: false, updatedAt: 3, defUpdatedAt: 30, progressUpdatedAt: 10 }],
      },
    },
  };
  const wMerged = mergeWorkerStates(wA, wB).merged;
  assert.deepEqual(wMerged.restDays, []);
  assert.equal(wMerged.days['2027-01-01'].goals[0].t, 'Sparkling Water');
  assert.equal(wMerged.days['2027-01-01'].goals[0].target, 10);
  assert.equal(wMerged.days['2027-01-01'].goals[0].count, 5);
  assert.equal(wMerged.repeats.length, 0);

  // Weather proxy returns up to 48 hourly slots (BD-56)
  const fakeFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    current: { temperature_2m: 20, weather_code: 0, relative_humidity_2m: 50, wind_speed_10m: 10 },
    hourly: {
      time: Array.from({ length: 60 }, (_, i) => `2027-01-0${1 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`),
      temperature_2m: Array.from({ length: 60 }, (_, i) => 15 + (i % 10)),
      weather_code: Array(60).fill(0),
      precipitation_probability: Array(60).fill(10),
    },
    daily: { time: ['2027-01-01'], temperature_2m_max: [24], temperature_2m_min: [12], weather_code: [0] },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    const res = await handleWeather(new URL('https://lab.invalid/api/weather?lat=30.04&lon=31.23'), { BLOOM_LOCAL_ONLY: 'false', BLOOM_EXTERNAL_MEDIA: 'true' });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.hourly.length, 48);
  } finally {
    globalThis.fetch = fakeFetch;
  }

  // P1-01 scrubbed export strips studyNotebooks by default and keeps when includeStudy:true
  const expState = {
    v: 6,
    name: 'Test',
    studyNotebooks: [{ id: 'nb1', title: 'Secret Notes' }],
    wellness: { cycleEnabled: false, periods: ['2027-01-01'] },
    consent: { sync: true, sensitiveSync: true },
  };
  assert.equal(buildScrubbedExport(expState).data.studyNotebooks, undefined);
  assert.equal(buildScrubbedExport(expState, { includeStudy: true }).data.studyNotebooks.length, 1);
  assert.equal(buildSafeSyncPayload(expState, { sensitiveSync: true }).wellness, undefined);

  // Worker stripDisallowedSensitiveFields requires cycleEnabled === true
  const syncRoutesSrc = readText('worker/src/sync-routes.mjs');
  assert.match(syncRoutesSrc, /bodyConsent\?\.sensitiveSync === true \|\| stateObj\.consent\?\.sensitiveSync === true\)\s*&&\s*stateObj\.wellness\?\.cycleEnabled === true/);

  // OTA pre-update backup checks periodStarts, cycleArchive, privateChats & private chats
  const otaSrc = readText('public/js/ota-updater.js');
  assert.match(otaSrc, /periodStarts/);
  assert.match(otaSrc, /cycleArchive/);
  assert.match(otaSrc, /privateChats/);
  assert.match(otaSrc, /c\.private === true \|\| c\.isPrivate === true/);
  assert.equal(typeof savePreUpdateBackup, 'function');
});

test('v12.5 [BD-09/P1-04/BD-27/BD-19/study-engine] goal sheet guards, no bare S in roadmap bindings, 20-source packing & 96k prompt budget', () => {
  const goalSrc = readText('public/js/ui-goal-sheets.js');
  assert.match(goalSrc, /defUpdatedAt/);
  assert.match(goalSrc, /progressUpdatedAt/);
  assert.match(goalSrc, /#gSaveErr|gSaveErr/);

  const rmSrc = readText('public/js/ui-roadmap-bindings.js');
  assert.equal(/(?<![\w.])S\./.test(rmSrc), false, 'ui-roadmap-bindings.js must not reference bare S.');

  // 20-source water-filling packing retains [20, 20] markers at size=450 and size=4800
  const studyUiSrc = readText('public/js/ui-study-studio.js');
  const pack = Function(
    'buildLocalBm25Index',
    'searchNotebookLocal',
    `${studyUiSrc.slice(studyUiSrc.indexOf('const WORKER_MAX_SOURCES'), studyUiSrc.indexOf('export function createStudyStudioController'))};return compactSourcesForWorker;`,
  )(buildLocalBm25Index, searchNotebookLocal);
  for (const lang of ['ar', 'en']) {
    for (const size of [450, 4800]) {
      const docs = Array.from({ length: 20 }, (_, i) => ({
        id: `s${i}`,
        kind: 'text',
        title: `Doc ${i}`,
        text: `mark${100 + i}A ${(lang === 'ar' ? 'تجربة علمية في الضوء. ' : 'An exercise in light. ').repeat(size)}mark${100 + i}Z`,
      }));
      const packed = pack(docs, lang === 'ar' ? 'تجربة علمية' : 'exercise in light');
      const clipped = clipStudySourcesForCloud(packed.sources);
      const blob = JSON.stringify(clipped.sources);
      const gotA = docs.filter((_, i) => blob.includes(`mark${100 + i}A`)).length;
      const gotZ = docs.filter((_, i) => blob.includes(`mark${100 + i}Z`)).length;
      assert.deepEqual([gotA, gotZ], [20, 20], `lost markers for ${lang} size=${size}`);
    }
  }

  // Worker study prompt budget stays <= STUDY_PROMPT_BUDGET_CHARS (96000) while giving ALL 12 chunks non-empty text
  assert.equal(STUDY_MAX_TOTAL_TEXT_CHARS, 200000);
  assert.equal(STUDY_PROMPT_BUDGET_CHARS, 96000);
  const big12 = Array.from({ length: 12 }, (_, i) => ({
    kind: 'text',
    title: `Chunk ${i + 1}`,
    text: `HEAD_${i}_ ` + 'x'.repeat(16000) + ` _TAIL_${i}`,
  }));
  const parts = buildStudyGeminiParts(big12, 'HDR');
  const textParts = parts.filter(p => typeof p.text === 'string' && p.text !== 'HDR' && !p.text.startsWith('\n--- ['));
  assert.equal(textParts.length, 12);
  const totalGemChars = textParts.reduce((s, p) => s + p.text.length, 0);
  assert.ok(totalGemChars <= STUDY_PROMPT_BUDGET_CHARS, `gemini parts exceeded ${STUDY_PROMPT_BUDGET_CHARS}: ${totalGemChars}`);
  for (let i = 0; i < 12; i++) {
    assert.ok(textParts[i].text.includes(`HEAD_${i}_`) && textParts[i].text.includes(`_TAIL_${i}`), `chunk ${i} missing head/tail`);
  }
  const promptTxt = buildStudyTextPrompt(big12, 'HDR');
  assert.ok(promptTxt.length <= STUDY_PROMPT_BUDGET_CHARS + 1200);
});

test('v12.5 [P1-08/BD-29/BD-51/BD-52/BD-37/BD-17] kitchen Arabic scaling, potato veg regex, empty diet plan, USDA IDs & R121 video', () => {
  const scaled = scaleStepText('أضيفي 30 غ شوفان واخبزي 15 دقيقة على 180 درجة', { servings: 1 }, 2);
  assert.ok(scaled.includes('60 غ'), `expected 60 غ in: ${scaled}`);
  assert.ok(scaled.includes('15 دقيقة'), `minutes must not scale: ${scaled}`);
  assert.ok(scaled.includes('180 درجة'), `temperature must not scale: ${scaled}`);

  const recipesData = readJson('public/data/recipes-bilingual.json');
  const recipes = Array.isArray(recipesData) ? recipesData : recipesData.recipes;
  const byId = new Map(recipes.map(r => [r.recipeId || r.id, r]));

  const kitchenSrc = readText('public/js/ui-space-kitchen.js');
  const mRe = kitchenSrc.match(/const meatReAr = (\/.+\/u);/);
  assert.ok(mRe, 'anchored meatReAr regex must exist');
  const meatReAr = eval(mRe[1]);
  for (const id of ['R222', 'R241', 'R300', 'R319', 'R378', 'R397', 'R456']) {
    const r = byId.get(id);
    assert.ok(r, `missing recipe ${id}`);
    const hay = [r.title.ar, ...r.ingredients.map(i => i.name.ar)].join(' ');
    assert.equal(meatReAr.test(hay), false, `potato recipe ${id} falsely matched meatReAr: ${hay}`);
  }
  assert.equal(meatReAr.test('بط مشوي'), true);
  assert.equal(meatReAr.test('بطاطس مشوية'), false);

  // BD-51 calorie toggle gate & servings count in Log button
  assert.match(kitchenSrc, /ks\.showCalories !== false \? `<details class="k-kcal-breakdown"/);
  assert.match(kitchenSrc, /Log meal \(\$\{sTxt\} serv\.\)/);

  // BD-52 empty safe diet plan + UI empty notice
  const emptyPlan = buildSafeDietPlan({ recipes: [], excludeAllergens: ['wheat'], goalId: 'healthy', mealsPerDay: 3 });
  assert.equal(emptyPlan.ok, false);
  assert.equal(emptyPlan.empty, true);
  assert.equal(emptyPlan.reason, 'no_safe_recipes');
  assert.deepEqual(emptyPlan.days, []);
  const host = { innerHTML: '', querySelector() { return null; }, querySelectorAll() { return []; } };
  renderDietBuilderTab(host, {
    lang: 'en',
    recipes: [],
    state: { dietPlan: emptyPlan, kitchenState: { dietGoal: 'healthy', dietActivity: 'mid', dietMealsPerDay: 3, allergensExclude: ['wheat'] } },
    esc: s => String(s ?? ''),
    saveNow() {},
    toast() {},
    onOpenRecipe() {},
  });
  assert.match(host.innerHTML, /No safe recipes match right now/);

  // BD-37 & BD-17 recipe USDA IDs & R121 video
  const hasFdc = (r, fdc) => r.ingredients.some(i => String(i.usda?.fdcId || i.fdcId) === String(fdc));
  assert.equal(hasFdc(byId.get('R65'), 171538), true, 'R65 beef broth 171538');
  assert.equal(hasFdc(byId.get('R69'), 174277), true, 'R69 soy sauce 174277');
  assert.equal(hasFdc(byId.get('R69'), 171016), true, 'R69 sesame oil 171016');
  assert.equal(hasFdc(byId.get('R76'), 171583), true, 'R76 veg broth 171583');
  assert.equal(hasFdc(byId.get('R90'), 173230), true, 'R90 matcha 173230');
  const r121En = byId.get('R121').videoEn;
  assert.ok(!r121En || r121En.status === 'unavailable' || !r121En.url, 'R121 EN chicken video must be unavailable');
});

test('v12.5 [BD-53/BD-54/BD-58/P1-10/BD-61/BD-65/BD-32/BD-30/WCAG] style, travel, faith, movies, gallery, index & ARIA/CSS', () => {
  // BD-53 transparent / uniform image rejected
  const blank = new Uint8ClampedArray(64 * 64 * 4);
  assert.equal(extractGarmentBandsFromPixels(blank, 64, 64).ok, false);
  const flat = new Uint8ClampedArray(64 * 64 * 4);
  for (let i = 0; i < flat.length; i += 4) { flat[i] = 128; flat[i + 1] = 128; flat[i + 2] = 128; flat[i + 3] = 255; }
  assert.equal(extractGarmentBandsFromPixels(flat, 64, 64).ok, false);
  const styleEvalSrc = readText('public/js/ui-style-evaluator.js');
  assert.match(styleEvalSrc, /opaqueCount \/ totalSampled < 0\.01/);
  assert.match(styleEvalSrc, /if \(!extracted\.ok \|\| !detectedBands\.length\) \{[\s\S]*?blocked = true;[\s\S]*?return;/);

  // BD-54 0°C-safe weather prompt in lookbook
  const styleSrc = readText('public/js/ui-space-style.js');
  assert.match(styleSrc, /hasTemp[\s\S]*?°C[\s\S]*?isRainy/);

  // P1-10 midnight-crossing stop window & spanMin
  assert.equal(formatStopTimeWindow({ startMin: 1380, endMin: 1500 }, 'en'), '23:00–01:00 (+1)');
  assert.equal(formatStopTimeWindow({ startMin: 1380, endMin: 1500 }, 'ar'), '23:00–01:00 (+1)');
  const pack = readJson('public/data/travel-pack.json');
  const dzTrips = filterTrips(pack, { country: 'DZ', days: 1 });
  assert.ok(dzTrips.length >= 1);
  const dnt = readJson('public/data/travel-DZ.json').trips.find(t => t.id === 'DZ-DNT-1D');
  assert.equal(dnt.schedule[0].stopSchedule[0].stopId, 'DZ-DNTP1');
  const inC5 = readJson('public/data/travel-IN.json').trips.find(t => t.id === 'IN-C5-5D');
  assert.equal(inC5.schedule[2].stopSchedule[0].stopId, 'IN-DARP2');

  // BD-61 faith 58113 in relief & BD-65 Hidden Figures PG
  const faith = readJson('public/data/faith-100-hope.json');
  const fItems = Array.isArray(faith) ? faith : (faith.items || faith.entries);
  const f58113 = fItems.find(x => String(x.id) === '58113');
  assert.ok(f58113 && f58113.category === 'relief');
  for (const fn of ['public/data/entertainment-v100.json', 'public/data/entertainment-v90.json']) {
    const ent = readJson(fn);
    const list = Array.isArray(ent) ? ent : (ent.items || ent.movies || []);
    const m01 = list.find(x => x.id === 'M01' || /Hidden Figures/i.test(x.title?.en || x.title || ''));
    assert.ok(m01, `M01 missing in ${fn}`);
    assert.equal(m01.rating || m01.ageRating || m01.mpa, 'PG', `Hidden Figures rating mismatch in ${fn}`);
  }

  // BD-32 gallery-catalog 472/472 actual WebP dimensions & byte sizes
  const gc = readJson('public/data/gallery-catalog.json');
  const gcKeys = Object.keys(gc.items);
  assert.equal(gcKeys.length, 472);
  let byteSum = 0;
  for (const k of gcKeys) {
    const it = gc.items[k];
    const sz = readWebpSize(path.join(PUB, it.p));
    assert.equal(it.w, sz.w, `${k} width mismatch`);
    assert.equal(it.h, sz.h, `${k} height mismatch`);
    assert.equal(it.b, sz.b, `${k} bytes mismatch`);
    byteSum += sz.b;
  }
  assert.equal(gc.totalBytes, byteSum);

  // BD-30 push index in 0005 migration & scheduler
  assert.match(readText('worker/migrations/0005_v11_indexes.sql'), /idx_push_updated_id/);
  assert.match(readText('worker/src/push-scheduler.mjs'), /idx_push_updated_id/);

  // WCAG aria-pressed, 24x24 checkboxes, CSS active states
  const css = readText('public/css/styles.css');
  assert.match(css, /\.seg button\[aria-pressed="true"\]/);
  assert.match(css, /\.picker-item\[aria-pressed="true"\]/);
  assert.match(css, /\.print-checks input\[type=checkbox\][^}]*24px/);
  assert.match(readText('public/js/ui-studio-and-sheets.js'), /class="picker-item" data-cc="\$\{c\.code\}" aria-pressed=/);
  assert.doesNotMatch(readText('public/js/ui-studio-and-sheets.js'), /data-cy-tab="today"[^>]*aria-pressed=/);
  assert.match(readText('public/js/ui-study-studio.js'), /data-study-voice="\$\{id\}" aria-pressed=/);
});
