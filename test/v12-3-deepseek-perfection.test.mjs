// BloomDay v12.3.0 — DeepSeek V4.1 Flash + Multi-AI Perfection Regression Suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import {
  applySingleOpToState,
  handleSyncOps,
  handleSyncPush,
  handleSyncDelete,
  handleVaultRoute,
} from '../worker/src/sync-routes.mjs';
import {
  consumeDailyAiQuota,
  resetIsolateQuotaCachesForTest,
} from '../worker/src/cf-quota-shield.mjs';
import { hashSyncId, isValidSyncIdFormat } from '../worker/src/classifier.mjs';
import { parseStrictNumber } from '../worker/src/provider-registry.mjs';
import {
  generateSyncId,
  createDefaultLocalState,
  saveSensitiveState,
  enqueueOutboxOp,
  ackOutboxOps,
  purgeSensitiveOutboxOps,
  createOwnershipProof,
} from '../public/js/sync-and-ai.js';
import { deleteReminder } from '../public/js/sync-merge.js';
import {
  filterEntertainmentForAge,
  isMatureRating,
  pickSpotlightPlayCard,
} from '../public/js/ui-space-play.js';
import { encryptVaultPayload } from '../public/js/vault-crypto.js';
import {
  COLOR_CATALOG_60,
  COLOR_CATALOG_FASHION,
  deltaE2000,
  nearestColor60,
  estimateNeutralIlluminantGain,
  extractDominantGarmentColors,
  evaluateOutfit,
} from '../public/js/outfit-style.js';
import { extractGarmentBandsFromPixels } from '../public/js/ui-style-evaluator.js';
import { analyzeOutfitVisionCascade } from '../worker/src/outfit-vision.mjs';
import worker from '../worker/src/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = rel => JSON.parse(readText(rel));

function createMigratedSqlite() {
  const db = new DatabaseSync(':memory:');
  const dir = path.join(ROOT, 'worker/migrations');
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    db.exec(fs.readFileSync(path.join(dir, name), 'utf8'));
  }
  return db;
}

function createAsyncD1(sqlite) {
  const wrap = (sql, params = []) => ({
    bind: (...p) => wrap(sql, p),
    first: async () => {
      await Promise.resolve();
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    all: async () => {
      await Promise.resolve();
      return { results: sqlite.prepare(sql).all(...params) };
    },
    run: async () => {
      await Promise.resolve();
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
    _execRaw: () => {
      const upper = sql.trim().toUpperCase();
      if (upper.startsWith('SELECT') || upper.includes('RETURNING')) {
        return { results: sqlite.prepare(sql).all(...params) };
      }
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
  });
  return {
    prepare: sql => wrap(sql),
    batch: async stmts => {
      await Promise.resolve();
      return stmts.map(s => s._execRaw());
    },
  };
}

function jsonReq(url, body, method = 'POST') {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('v12.3 [1] P0: handleSyncOps & applySingleOpToState reject prototype pollution', async () => {
  const sq = createMigratedSqlite();
  try {
    const env = { DB: createAsyncD1(sq) };
    const sid = generateSyncId();
    for (const badOp of [
      { opId: 'op1', entity: '__proto__', entityId: 'pwned', operation: 'set', value: { evil: true } },
      { opId: 'op2', entity: 'note', entityId: 'constructor', operation: 'set', value: 1 },
      { opId: 'op3', entity: 'day_goal', entityId: 'g1', dayKey: 'prototype', operation: 'upsert', value: {} },
    ]) {
      const res = await handleSyncOps(jsonReq('https://bloomday.test/api/sync/ops', { syncId: sid, ops: [badOp] }), env);
      assert.equal(res.status, 400, `unsafe key must return 400: ${JSON.stringify(badOp)}`);
    }
    const state = {};
    applySingleOpToState(state, { entity: '__proto__', entityId: 'pwned', operation: 'set', value: { x: 1 } });
    assert.equal(Object.prototype.pwned, undefined);
    assert.equal(({}).pwned, undefined);
  } finally {
    sq.close();
  }
});

test('v12.3 [2] P0: sync_ownership is TOFU on push & vault push and blocks proof overwrite', async () => {
  const sq = createMigratedSqlite();
  try {
    const env = { DB: createAsyncD1(sq) };
    const sid = generateSyncId();
    const proofA = 'op_alpha_secret_1234567890';
    const proofB = 'op_bravo_secret_9876543210';

    const p1 = await handleSyncPush(jsonReq('https://bloomday.test/api/sync/push', {
      syncId: sid,
      ownershipProof: proofA,
      state: { v: 6, updatedAt: 1000, days: {} },
    }), env);
    assert.equal(p1.status, 200);

    // Second push with different proof MUST be rejected with 403 and MUST NOT overwrite proofA
    const p2 = await handleSyncPush(jsonReq('https://bloomday.test/api/sync/push', {
      syncId: sid,
      ownershipProof: proofB,
      state: { v: 6, updatedAt: 2000, days: {} },
    }), env);
    assert.equal(p2.status, 403);

    const dWrong = await handleSyncDelete(jsonReq('https://bloomday.test/api/sync/delete', {
      syncId: sid,
      ownershipProof: proofB,
      confirmDelete: true,
    }), env);
    assert.equal(dWrong.status, 403);

    const dRight = await handleSyncDelete(jsonReq('https://bloomday.test/api/sync/delete', {
      syncId: sid,
      ownershipProof: proofA,
      confirmDelete: true,
    }), env);
    assert.equal(dRight.status, 200);

    // Vault push also binds ownershipProof (TOFU)
    const sid2 = generateSyncId();
    const hash2 = await hashSyncId(sid2);
    const vProofA = 'op_vault_first_proof_12345';
    const vProofB = 'op_vault_second_proof_6789';
    const env1 = await encryptVaultPayload(sid2, { v: 6, days: {} });
    const vp1 = await handleVaultRoute(jsonReq('https://bloomday.test/api/vault/push', {
      syncId: `sha256:${hash2}`,
      envelope: env1,
      baseRevision: 0,
      ownershipProof: vProofA,
    }), new URL('https://bloomday.test/api/vault/push'), env);
    assert.equal(vp1.status, 200);

    const env2 = await encryptVaultPayload(sid2, { v: 6, days: { '2027-01-01': { goals: [] } } });
    const vp2 = await handleVaultRoute(jsonReq('https://bloomday.test/api/vault/push', {
      syncId: `sha256:${hash2}`,
      envelope: env2,
      baseRevision: 1,
      ownershipProof: vProofB,
    }), new URL('https://bloomday.test/api/vault/push'), env);
    assert.equal(vp2.status, 200);

    const vdWrong = await handleSyncDelete(jsonReq('https://bloomday.test/api/sync/delete', {
      syncId: sid2,
      ownershipProof: vProofB,
      confirmDelete: true,
    }), env);
    assert.equal(vdWrong.status, 403);
    const vdRight = await handleSyncDelete(jsonReq('https://bloomday.test/api/sync/delete', {
      syncId: sid2,
      ownershipProof: vProofA,
      confirmDelete: true,
    }), env);
    assert.equal(vdRight.status, 200);
  } finally {
    sq.close();
  }
});

test('v12.3 [3] P1: consumeDailyAiQuota enforces atomic per-user & global ceilings under concurrent burst', async () => {
  resetIsolateQuotaCachesForTest();
  const sq = createMigratedSqlite();
  try {
    const env = { DB: createAsyncD1(sq), BLOOM_GLOBAL_DAILY_AI_LIMIT: '3' };
    const sidA = generateSyncId();
    const sidB = generateSyncId();
    const opts = { dailyUserLimit: 2, defaultGlobalLimit: 3, isValidSyncIdFormat, hashSyncId, parseStrictNumber };

    const burstA = await Promise.all(Array.from({ length: 10 }, () => consumeDailyAiQuota(env, sidA, opts)));
    assert.equal(burstA.filter(r => r.allowed).length, 2, 'user A must never exceed dailyUserLimit=2');
    assert.equal(burstA.filter(r => r.reason === 'quota-fallback').length, 8);
    assert.equal(sq.prepare('SELECT req_count FROM ai_global_usage_daily').get().req_count, 2, 'rate-limited user must not burn global quota');

    const burstB = await Promise.all(Array.from({ length: 5 }, () => consumeDailyAiQuota(env, sidB, opts)));
    assert.equal(burstB.filter(r => r.allowed).length, 1, 'only 1 global slot should remain');
    assert.equal(sq.prepare('SELECT req_count FROM ai_global_usage_daily').get().req_count, 3);
    const hashB = await hashSyncId(sidB);
    assert.equal(sq.prepare('SELECT req_count FROM ai_usage_daily WHERE sync_id_hash = ?').get(hashB).req_count, 1, 'global-rejected request must roll back per-user count');
  } finally {
    sq.close();
    resetIsolateQuotaCachesForTest();
  }
});

test('v12.3 [4] P1: handleSyncPush & handleSyncOps use atomic CAS returning 409 on race', async () => {
  const sq = createMigratedSqlite();
  try {
    const env = { DB: createAsyncD1(sq) };
    const sid = generateSyncId();
    const init = await handleSyncPush(jsonReq('https://bloomday.test/api/sync/push', {
      syncId: sid,
      expectedRevision: 0,
      state: { v: 6, updatedAt: 1000, days: {} },
    }), env);
    assert.equal(init.status, 200);

    // Concurrent same expectedRevision=1 pushes: exactly 1 succeeds, 1 conflicts (409)
    const [r1, r2] = await Promise.all([
      handleSyncPush(jsonReq('https://bloomday.test/api/sync/push', {
        syncId: sid, expectedRevision: 1, state: { v: 6, updatedAt: 2000, name: 'A', days: {} },
      }), env),
      handleSyncPush(jsonReq('https://bloomday.test/api/sync/push', {
        syncId: sid, expectedRevision: 1, state: { v: 6, updatedAt: 2001, name: 'B', days: {} },
      }), env),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);

    // Concurrent same expectedRevision=2 ops: exactly 1 succeeds, 1 conflicts (409), losing op is NOT recorded
    const [o1, o2] = await Promise.all([
      handleSyncOps(jsonReq('https://bloomday.test/api/sync/ops', {
        syncId: sid, expectedRevision: 2, ops: [{ opId: 'race-1', entity: 'setting', entityId: 'theme', operation: 'set', value: 'light' }],
      }), env),
      handleSyncOps(jsonReq('https://bloomday.test/api/sync/ops', {
        syncId: sid, expectedRevision: 2, ops: [{ opId: 'race-2', entity: 'setting', entityId: 'theme', operation: 'set', value: 'dark' }],
      }), env),
    ]);
    assert.deepEqual([o1.status, o2.status].sort(), [200, 409]);
    const wonOpId = o1.status === 200 ? 'race-1' : 'race-2';
    const lostOpId = o1.status === 200 ? 'race-2' : 'race-1';
    const recordedOps = sq.prepare('SELECT op_id FROM applied_ops').all().map(r => r.op_id);
    assert.ok(recordedOps.includes(wonOpId));
    assert.ok(!recordedOps.includes(lostOpId), 'losing concurrent op must NOT pollute applied_ops');
  } finally {
    sq.close();
  }
});

test('v12.3 [5] P1: reminder delete op appends entityId to deletedReminderIds', () => {
  const st = { reminders: [{ id: 'rem_keep', title: 'Keep' }, { id: 'rem_del', title: 'Del' }], deletedReminderIds: [] };
  applySingleOpToState(st, { entity: 'reminder', entityId: 'rem_del', operation: 'delete' });
  assert.deepEqual(st.reminders.map(r => r.id), ['rem_keep']);
  assert.ok(st.deletedReminderIds.includes('rem_del'));
});

function loadMigrate() {
  const app = readText('public/js/app.js');
  const start = app.indexOf('function defaultConsent() {');
  const end = app.indexOf('let S = defState();');
  assert.ok(start >= 0 && end > start);
  const ctx = {
    createDefaultLocalState,
    VOICE_PRESETS: { female: ['ar-EG-SalmaNeural', 'en-US-AvaNeural'], male: ['ar-EG-ShakirNeural'] },
    isValidSyncId: () => false,
    normalizeSyncId: x => x,
    normalizeWeekStart: x => Number(x ?? 6),
    defWellness: () => ({ cycleEnabled: false }),
    defReminders: () => [],
    sanitizeStudyNotebooks: x => (Array.isArray(x) ? x : []),
    defPrintable: () => ({}),
    applyPrintablePatch: (a, b) => ({ ...a, ...b }),
    createRoadmapState: x => x || {},
  };
  return runInNewContext(app.slice(start, end) + '\n({ migrate, defState })', ctx);
}

test('v12.3 [6] P0 (BD-05): legacy v5->v6 migrate preserves explicit localOnly & consent refusals', () => {
  const { migrate } = loadMigrate();
  const upgraded = migrate({
    v: 5,
    localOnly: true,
    consent: { sync: false, telemetry: false, aiCloud: false, push: false },
    chatSessions: [{ id: 'sess_real' }],
    activeSessionId: 'sess_orphaned',
    settings: { companionGender: 'male', voiceName: 'invalid-voice' },
  });
  assert.equal(upgraded.localOnly, true);
  assert.equal(upgraded._userSetLocalOnly, true);
  assert.equal(upgraded.consent.sync, false);
  assert.equal(upgraded.consent.telemetry, false);
  assert.equal(upgraded.consent.aiCloud, false);
  assert.equal(upgraded.consent.push, false);
  assert.equal(upgraded.consent.weather, true); // unset keys get working default
  assert.equal(upgraded.activeSessionId, 'sess_real');
  assert.equal(upgraded.settings.voiceName, 'ar-EG-ShakirNeural');
});

test('v12.3 [7] P1: reminder delete-then-add clears _cleared.reminders across all 3 add paths & migrate', () => {
  const { migrate } = loadMigrate();
  const st = { v: 6, reminders: [{ id: 'r1', title: 'Drink water', time: '10:00' }], deletedReminderIds: [] };
  deleteReminder(st, 'r1');
  assert.equal(st.reminders.length, 0);
  assert.equal(st._cleared?.reminders, true);

  // Incoming non-empty reminder clears stale _cleared flag in migrate()
  st.reminders.push({ id: 'r2', title: 'Stretch', time: '14:00' });
  const reloaded = migrate(st);
  assert.equal(reloaded.reminders.length, 1);
  assert.equal(reloaded.reminders[0].id, 'r2');
  assert.equal(reloaded._cleared?.reminders, false);

  for (const rel of ['public/js/ui-privacy-reminders.js', 'public/js/ui-ai-actions.js', 'public/js/ui-ai-companion.js']) {
    const src = readText(rel);
    assert.match(src, /_cleared\?\.reminders/, `${rel} must clear _cleared.reminders on add`);
    assert.match(src, /fieldMeta\?\.reminders\?\.cleared/, `${rel} must clear fieldMeta.reminders.cleared on add`);
  }
});

test('v12.3 [8] P1: saveSensitiveState & outbox APIs report storage failures honestly', async () => {
  const origLs = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const origIdb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const throwingLs = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => {},
  };
  Object.defineProperty(globalThis, 'localStorage', { value: throwingLs, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true, writable: true });
  try {
    createOwnershipProof();
    const sOk = await saveSensitiveState({ wellness: { periodStarts: ['2027-01-01'] } });
    assert.equal(sOk, false);
    const eRes = await enqueueOutboxOp({ opId: 'fail-op', entity: 'note', entityId: 'n1', operation: 'set', value: 'x' });
    assert.equal(eRes.ok, false);
    assert.equal(eRes.reason, 'storage_write_failed');
    const aRes = await ackOutboxOps(['fail-op'], 1);
    assert.equal(aRes.ok, false);
    assert.equal(aRes.reason, 'storage_write_failed');
    const pRes = await purgeSensitiveOutboxOps();
    assert.equal(pRes.ok, false);
    assert.equal(pRes.reason, 'storage_write_failed');
  } finally {
    if (origLs) Object.defineProperty(globalThis, 'localStorage', origLs); else delete globalThis.localStorage;
    if (origIdb) Object.defineProperty(globalThis, 'indexedDB', origIdb); else delete globalThis.indexedDB;
  }
});

test('v12.3 [9] P1 (BD-65): truthful US MPAA/TV ratings & strict 18+ entertainment filter', async () => {
  const ent100 = readJson('public/data/entertainment-v100.json').items;
  const byId = Object.fromEntries(ent100.map(x => [x.id, x]));
  const expected = {
    M06: 'R', M20: 'R', M28: 'R', E112: 'R', E122: 'R', E176: 'R', E177: 'R', E290: 'TV-MA',
    M04: 'PG-13', M13: 'PG-13', E106: 'PG-13', E111: 'PG-13', E115: 'PG-13',
    E155: 'PG-13', E156: 'PG-13', E172: 'PG-13', E175: 'PG-13', E195: 'PG-13',
    E198: 'PG-13', E205: 'PG-13', E211: 'PG-13', E212: 'PG-13', E217: 'PG-13',
    E277: 'PG-13', E299: 'PG-13', E300: 'PG-13',
    E230: 'PG', E234: 'PG', E236: 'PG',
  };
  for (const [id, rating] of Object.entries(expected)) {
    assert.equal(byId[id]?.rating, rating, `${id} rating mismatch`);
  }
  const ent90 = readJson('public/data/entertainment-v90.json').items;
  for (const it of ent90) {
    if (expected[it.id]) assert.equal(it.rating, expected[it.id], `v90 ${it.id} mismatch`);
  }
  const minorSafe = filterEntertainmentForAge(ent100, false);
  assert.equal(minorSafe.length, 292);
  assert.equal(minorSafe.filter(x => isMatureRating(x.rating)).length, 0);
  assert.equal(filterEntertainmentForAge(ent100, true).length, 300);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ items: ent100 });
  try {
    const spot = await pickSpotlightPlayCard('en');
    assert.ok(!isMatureRating(String(spot.subtitle || '').split('·').pop()?.trim()));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('v12.3 [10] P1: AI companion system prompt reflects accurate catalog counts', () => {
  const ai = readText('worker/src/ai-engine.mjs');
  assert.ok(ai.includes('BloomDay v12.6'));
  assert.ok(ai.includes('530'));
  assert.ok(ai.includes('200 realistic EG/DZ/IN/BD itineraries'));
  assert.ok(ai.includes('145 verbatim Bukhari/Muslim hadiths'));
  assert.ok(ai.includes('84 tiered badges'));
  assert.ok(ai.includes('100 full-body modest hijabi'));
  assert.ok(!ai.includes('BloomDay v11.0'));
  assert.ok(!ai.includes('470 recipes'));
  assert.ok(!ai.includes('180 hadiths'));
  assert.ok(!ai.includes('400 outfits'));
});

test('v12.3 [11] P1 (BD-16): bilingual skip-to-main-content link present', () => {
  const html = readText('public/index.html');
  const css = readText('public/css/styles.css');
  const app = readText('public/js/app.js');
  assert.match(html, /class="skip-link" id="skipToMain" href="#mainContent"/);
  assert.match(html, /<main id="mainContent" tabindex="-1">/);
  assert.match(css, /\.skip-link:focus/);
  assert.match(app, /Skip to main content/);
});

test('v12.3 [12] Outfit Color Science: CIEDE2000 & 76-color catalog distinguish real fashion shades accurately', () => {
  assert.equal(COLOR_CATALOG_60.length, 60);
  assert.equal(COLOR_CATALOG_FASHION.length, 76);
  assert.equal(deltaE2000([50, 0, 0], [50, 0, 0]), 0);
  assert.equal(nearestColor60('#D32F2F').key, 'bright_red');
  assert.equal(nearestColor60('#1E2A4A').key, 'navy');
  assert.notEqual(nearestColor60('#1E2A4A').key, 'black');
  assert.equal(nearestColor60('#3F4247').key, 'charcoal');
  assert.notEqual(nearestColor60('#3F4247').key, 'navy');
  assert.equal(nearestColor60('#1E4DB7').key, 'cobalt_blue');
  assert.equal(nearestColor60('#7A1F2B').key, 'maroon');
  assert.notEqual(nearestColor60('#7A1F2B').family, 'brown');
  assert.equal(nearestColor60('#686D42').key, 'olive');
  assert.notEqual(nearestColor60('#686D42').family, 'grey');
  assert.equal(nearestColor60('#EBC8CA').key, 'blush');
  assert.equal(nearestColor60('#F7F7F5').key, 'pure_white');
  assert.equal(nearestColor60('#243B5A').key, 'dark_denim');
  assert.equal(nearestColor60('#1FA8A8').key, 'turquoise');
  assert.equal(nearestColor60('#C5A3D6').key, 'lilac');
});

test('v12.3 [13] Outfit WB compensation recovers white/navy/beige under warm tungsten cast', () => {
  const W = 80, H = 120;
  const buf = new Uint8ClampedArray(W * H * 4);
  const cast = (r, g, b) => [
    Math.min(255, Math.round(r * 1.12)),
    Math.min(255, Math.round(g * 1.00)),
    Math.min(255, Math.round(b * 0.78)),
  ];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let rgb = [242, 242, 240]; // studio neutral wall
      if (x >= 22 && x <= 58) {
        if (y >= 8 && y <= 26) rgb = [246, 245, 242]; // white hijab
        else if (y >= 29 && y <= 62) rgb = [30, 48, 86]; // navy top
        else if (y >= 65 && y <= 98) rgb = [198, 174, 146]; // beige pants
        else if (y >= 101 && y <= 116) rgb = [36, 36, 40]; // black shoes
      }
      const [cr, cg, cb] = cast(...rgb);
      const i = (y * W + x) * 4;
      buf[i] = cr; buf[i + 1] = cg; buf[i + 2] = cb; buf[i + 3] = 255;
    }
  }
  const gain = estimateNeutralIlluminantGain(buf, W, H, 4, 2);
  assert.ok(gain[2] > gain[0], `blue gain (${gain[2]}) should boost warm cast over red gain (${gain[0]})`);
  const res = extractGarmentBandsFromPixels(buf, W, H);
  assert.equal(res.ok, true);
  const top = res.bands.find(b => b.cat === 'top');
  const bottom = res.bands.find(b => b.cat === 'bottom');
  assert.ok(top && ['blue', 'denim', 'navy'].includes(top.paletteKey), `expected navy/blue top, got ${top?.hex} (${top?.colorKey})`);
  assert.ok(bottom && ['beige', 'cream', 'brown'].includes(bottom.paletteKey), `expected beige bottom, got ${bottom?.hex} (${bottom?.colorKey})`);
});

test('v12.3 [14] Outfit privacy blur order, raw-buffer wipe, exact hex & colorHex compat', () => {
  const evalSrc = readText('public/js/ui-style-evaluator.js');
  const snapIdx = evalSrc.indexOf('rawCopy = pen.getImageData');
  const blurIdx = evalSrc.indexOf('if (blurTopFaceRegionCanvas(canvas, 0.28) !== true) throw Error();');
  const extractIdx = evalSrc.indexOf('extractGarmentBandsFromPixels(rawCopy.data');
  const wipeIdx = evalSrc.indexOf('rawCopy.data.fill(0)');
  assert.ok(snapIdx > 0 && blurIdx > snapIdx && extractIdx > blurIdx && wipeIdx > extractIdx, 'must snapshot -> mandatory blur -> extract -> wipe raw pixels');
  assert.match(evalSrc, /garments:\s*items\.map\(x\s*=>\s*\(\{\s*category:\s*x\.cat,\s*color:\s*x\.colorKey,\s*hex:\s*x\.hex,\s*pattern:\s*x\.pattern\s*\}\)\)/);
  assert.match(evalSrc, /stVisionBtn/);

  const mqSrc = readText('public/js/ui-outfit-mannequin.js');
  assert.ok(!mqSrc.includes('colorHex:'), 'mannequin must pass hex:, not colorHex:');
  assert.ok(mqSrc.includes('hex: state.colors.top'));

  // evaluateOutfit accepts legacy colorHex transparently too
  const r = evaluateOutfit({ garments: [{ category: 'top', colorHex: '#1E2A4A' }, { category: 'bottom', colorHex: '#EBC8CA' }], locale: 'en' });
  assert.ok(r.colorHarmony.paletteSummary.some(p => p.key === 'navy'));
  assert.ok(r.colorHarmony.paletteSummary.some(p => p.key === 'blush'));
});

test('v12.3 [15] Outfit pattern detection & continuous dress/abaya hint', () => {
  const W = 80, H = 120;
  const buf = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let rgb = [248, 248, 248];
      if (x >= 22 && x <= 58 && y >= 8 && y <= 116) {
        if (y >= 28 && y <= 98) rgb = (Math.floor(x / 6) % 2 === 0) ? [28, 42, 74] : [188, 72, 92]; // navy & rose striped dress
        else rgb = [245, 240, 232];
      }
      const i = (y * W + x) * 4;
      buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2]; buf[i + 3] = 255;
    }
  }
  const ex = extractDominantGarmentColors(buf, W, H, { channels: 4 });
  assert.equal(ex.ok, true);
  assert.equal(ex.continuousDress, true);
  assert.equal(ex.swatches.find(s => s.part === 'top')?.pattern, 'printed');
});

test('v12.3 [16] POST /api/outfit/vision validation, local-only gate & Gemini multimodal sanitization', async () => {
  // 400 on missing image
  const rBad = await worker.fetch(jsonReq('https://bloomday.test/api/outfit/vision', { mimeType: 'image/jpeg' }), {}, {});
  assert.equal(rBad.status, 400);
  // 413 on oversized base64 (350,000 b64 chars = ~262.5 KB decoded > 260 KB limit)
  const rBig = await worker.fetch(jsonReq('https://bloomday.test/api/outfit/vision', { imageBase64: 'A'.repeat(356000), mimeType: 'image/jpeg' }), {}, {});
  assert.equal(rBig.status, 413);
  // local_only fail-closed
  const rLoc = await worker.fetch(jsonReq('https://bloomday.test/api/outfit/vision', { imageBase64: 'AAAA', mimeType: 'image/jpeg' }), { BLOOM_LOCAL_ONLY: 'true' }, {});
  assert.equal((await rLoc.json()).reason, 'local_only');

  // Mocked Gemini multimodal response strips forbidden body/skin-tone words
  const mockRes = await analyzeOutfitVisionCascade({
    imageBase64: 'AQID',
    mimeType: 'image/jpeg',
    occasion: 'work',
    tempC: 20,
    env: { GEMINI_API_KEY: 'fixture', BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true' },
    policyOpts: { audienceAge: 'adult_18_plus', dataClass: 'public', distributionMode: 'public_store' },
    fetchImpl: async () => Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        garments: [
          { category: 'dress', colorAr: 'أزرق كوبالت', colorEn: 'Cobalt Blue', hex: '#1E4DB7', pattern: 'solid' },
          { category: 'hijab', colorAr: 'عاجي', colorEn: 'Ivory', hex: '#F2ECDF', pattern: 'solid' },
          { category: 'invalid_cat', colorAr: 'x', colorEn: 'x', hex: '#000000', pattern: 'solid' }
        ],
        summaryAr: 'تنسيق أنيق ومرتب يليق بلون البشرة والعمل',
        summaryEn: 'Clean cobalt dress great for your slim waist and work.',
        tweakAr: 'أضيفي حقيبة بيج لإكمال التوازن',
        tweakEn: 'Add a beige bag for balance.'
      }) }] } }]
    })
  });
  assert.equal(mockRes.ok, true);
  assert.equal(mockRes.source, 'gemini-vision');
  assert.equal(mockRes.garments.length, 2);
  assert.equal(mockRes.garments[0].category, 'dress');
  assert.equal(mockRes.garments[0].hex, '#1E4DB7');
  assert.doesNotMatch(mockRes.summaryEn, /slim|waist/i);
  assert.doesNotMatch(mockRes.summaryAr, /لون البشرة/);
});
