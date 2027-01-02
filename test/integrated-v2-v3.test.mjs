import { auditRecipes } from './recipe-audit-v8.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { createFaithService, createFaithHttpHandler } from '../server/faith-api.mjs';
import { createAdminConsole } from '../admin-console/server.mjs';
import {
  checkAllergenSafety,
  filterRecipes,
  getUsdaFoodById,
  scaleRecipe,
  createKitchenSession,
  refineKitchenSession
} from '../public/js/kitchen.js';
import {
  toMinorUnits,
  formatMinorUnits,
  reconcile,
  redactSensitiveReceiptText,
  createReceiptDraft,
  detectDuplicateReceipts,
  summarizeMonthSpending,
  compareSpendingMonths
} from '../public/js/spending-ledger.js';
import { evaluateOutfit } from '../public/js/outfit-style.js';
import {
  createExamPlan,
  rescheduleFutureExamSessions,
  getExamProgress,
  createTrip,
  resolveHabitTimeForTrip,
  createCapsule,
  openCapsule,
  createBoard,
  reorderBoardCards,
  exportScrubbedBoard,
  buildYearReview,
  createSoloStudyRoom,
  createMockDuoInvite,
  joinMockDuoRoom,
  createSkillTrack,
  recordExerciseEvidence,
  proposeSkillHabit,
  addGarment,
  composeOutfit,
  createWallet,
  addSavingsEntry,
  importRoutineTemplate
} from '../public/js/roadmap-modules.js';
import {
  GAME_CATALOG,
  FIVE_MINUTE_HOBBIES,
  createGameSession,
  applyGameAction,
  getRecommendations
} from '../public/js/play-hobbies.js';
import {
  resolvePolicyFlags,
  checkProviderEligibility
} from '../worker/src/provider-registry.mjs';
import {
  rejectPrivateResearchQuery,
  researchPublicPlanAZ
} from '../worker/src/deep-research.mjs';
import {
  validateBridgeRequest,
  createBridgeClient
} from '../worker/src/bridge-contract.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CANDIDATE_ROOT = path.resolve(__dirname, '..');
const LAB_ROOT = process.env.BLOOMDAY_LAB_ROOT || path.resolve(CANDIDATE_ROOT, '..', '..', 'BloomDay-Lab', 'run-20261227');
const LAB_TMP = process.env.BLOOMDAY_TMP_DIR || (fs.existsSync(LAB_ROOT) ? path.join(LAB_ROOT, 'tmp') : path.join(os.tmpdir(), 'bloomday-integrated-v2-v3'));
const FAITH_DB = process.env.BLOOMDAY_FAITH_DB || path.join(LAB_ROOT, 'kit', 'BloomDay-Antigravity', 'v2', 'faith.sqlite');
const ENGLISH_DB = process.env.BLOOMDAY_ENGLISH_DB || path.join(LAB_ROOT, 'kit', 'BloomDay-Antigravity', 'v3', 'english.sqlite');

function makeTempDir(prefix) {
  fs.mkdirSync(LAB_TMP, { recursive: true });
  return fs.mkdtempSync(path.join(LAB_TMP, prefix));
}

function cleanupPath(target) {
  if (!target) return;
  try {
    fs.rmSync(target, { recursive: true, force: true });
  } catch { /* noop */ }
}

function httpRequest(urlStr, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = http.request({
      hostname: u.hostname,
      port: Number(u.port),
      path: u.pathname + u.search,
      method,
      headers
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* noop */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (body !== null) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

// ---------------------------------------------------------------------------
// 1. server/faith-api.mjs
// ---------------------------------------------------------------------------
test('V2/V3 Faith API: real read-only DBs, digest verify, tamper reject, ar_match=0, R03 approval+NaN, reviewQueue, Ibn Kathir external link', async (t) => {
  if (!fs.existsSync(FAITH_DB) || !fs.existsSync(ENGLISH_DB)) {
    t.skip('external faith/english sqlite fixtures not present');
    return;
  }
  const tmpDir = makeTempDir('faith-int-');
  try {
    const quarantinePath = path.join(tmpDir, 'quarantine.json');
    const reviewQueuePath = path.join(tmpDir, 'review-queue.json');
    const svc = createFaithService({
      faithDbPath: FAITH_DB,
      englishDbPath: ENGLISH_DB,
      quarantinePath,
      reviewQueuePath,
      adminToken: 'faith-secret-token'
    });

    try {
      const status = svc.getStatus();
      assert.equal(status.available, true);
      assert.equal(status.arabicCorpus.readOnly, true);
      assert.equal(status.englishCorpus.readOnly, true);
      assert.equal(status.counts.ayahs, 6236);
      assert.equal(status.counts.hadithTotal, 3582);
      assert.equal(status.counts.hadithEligibleForReview, 3213);
      assert.equal(status.counts.hadithHeld, 369);
      assert.equal(status.englishCounts.narrationsPairingBlocked, 2);

      // Digest verify on real ayah + hadith
      const ayah = svc.getAyahCard(1, 1, 'english_saheeh');
      assert.equal(ayah.found, true);
      assert.equal(ayah.commentaries.length, 3);
      assert.ok(ayah.english && ayah.english.edition === 'english_saheeh');
      assert.ok(ayah.recordDigest);

      // Ibn Kathir external link only (never offline)
      const notices = svc.getCorpusNotices();
      assert.equal(notices.externalTafsir.availableOffline, false);
      assert.equal(notices.policy.offlineIbnKathirAvailable, false);
      assert.equal(notices.policy.externalIbnKathirOnly, true);
      assert.ok(notices.externalTafsir.urlPattern.includes('quran.com'));

      // ar_match=0 hadith 5457 and 65065 blocked from AR-EN pairing
      for (const blockedId of [5457, 65065]) {
        const card = svc.getHadithCard(blockedId);
        assert.equal(card.found, true);
        assert.equal(card.pairingBlocked, true);
        assert.equal(card.pairingReason, 'ar_match_zero_mismatch');
        assert.equal(card.english, null);
      }

      // R03 approval hold without manifest + urgent safety first
      const holdRes = svc.requestSupportMatch('anxious', { explicitConsent: true });
      assert.equal(holdRes.supportMatchingEnabled, false);
      assert.equal(holdRes.reason, 'approval_required_hold');
      const urgentRes = svc.requestSupportMatch('sad', { urgent: true, explicitConsent: true });
      assert.equal(urgentRes.supportMatchingEnabled, false);
      assert.equal(urgentRes.reason, 'urgent_human_support_first');
      assert.equal(urgentRes.manualSearchAllowed, false);

      // R03 signed manifest: valid entry passes, NaN expiresAt entry rejected
      const scholarKeys = crypto.generateKeyPairSync('ed25519');
      const clinicalKeys = crypto.generateKeyPairSync('ed25519');
      const manifestPath = path.join(tmpDir, 'manifest.json');
      const nowMs = Date.now();
      const manifestBody = {
        version: '1.0.0',
        issuedAt: new Date(nowMs - 60_000).toISOString(),
        expiresAt: new Date(nowMs + 3600_000).toISOString(),
        scholarReviewer: 'Dr. Scholar',
        clinicalReviewer: 'Dr. Clinician',
        entries: [
          {
            topic: 'calm',
            reference: 'Q:1:1',
            record_digest: ayah.recordDigest,
            expiresAt: 'not-a-valid-date-NaN',
            note: 'Should be skipped due to NaN expiresAt'
          },
          {
            topic: 'calm',
            reference: 'Q:1:1',
            record_digest: ayah.recordDigest,
            expiresAt: new Date(nowMs + 1800_000).toISOString(),
            note: 'Valid signed entry'
          }
        ]
      };
      const canonical = Buffer.from(JSON.stringify({
        version: manifestBody.version,
        issuedAt: manifestBody.issuedAt,
        expiresAt: manifestBody.expiresAt,
        scholarReviewer: manifestBody.scholarReviewer,
        clinicalReviewer: manifestBody.clinicalReviewer,
        entries: manifestBody.entries
      }), 'utf8');
      manifestBody.scholarSignature = crypto.sign(null, canonical, scholarKeys.privateKey).toString('base64');
      manifestBody.clinicalSignature = crypto.sign(null, canonical, clinicalKeys.privateKey).toString('base64');
      fs.writeFileSync(manifestPath, JSON.stringify(manifestBody), 'utf8');

      const signedSvc = createFaithService({
        faithDbPath: FAITH_DB,
        englishDbPath: ENGLISH_DB,
        approvalManifestPath: manifestPath,
        scholarPublicKeyPem: scholarKeys.publicKey.export({ type: 'spki', format: 'pem' }),
        clinicalPublicKeyPem: clinicalKeys.publicKey.export({ type: 'spki', format: 'pem' })
      });
      try {
        const matchRes = signedSvc.requestSupportMatch('calm', { explicitConsent: true, edition: 'english_saheeh' });
        assert.equal(matchRes.supportMatchingEnabled, true);
        assert.equal(matchRes.matches.length, 1);
        assert.equal(matchRes.matches[0].approvedNote, 'Valid signed entry');
      } finally {
        signedSvc.close();
      }

      // Unauth quarantine isolated in reviewQueue via HTTP handler
      const faithServer = http.createServer((req, res) => {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        return createFaithHttpHandler(svc)(req, res, url);
      });
      await new Promise(r => faithServer.listen(0, '127.0.0.1', r));
      const faithPort = faithServer.address().port;
      try {
        const unauthQ = await httpRequest(`http://127.0.0.1:${faithPort}/api/faith/quarantine`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: { recordId: 'Q:1:2', reasonCode: 'typo_report', note: 'unauthenticated submission' }
        });
        assert.equal(unauthQ.status, 202);
        assert.equal(unauthQ.json.queuedForReview, true);
        assert.equal(unauthQ.json.quarantined, false);
        assert.equal(unauthQ.json.activeQuarantineMutated, false);
        assert.equal(svc.listQuarantined().length, 0);
        assert.equal(svc.listReviewQueue().length, 1);

        // Authorized quarantine mutates local quarantine only
        const authQ = await httpRequest(`http://127.0.0.1:${faithPort}/api/faith/quarantine`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer faith-secret-token' },
          body: { recordId: 'Q:1:3', reasonCode: 'owner_quarantine', note: 'verified' }
        });
        assert.equal(authQ.status, 200);
        assert.equal(authQ.json.quarantined, true);
        assert.equal(authQ.json.sourceDbModified, false);
        assert.equal(svc.listQuarantined().length, 1);
        assert.equal(svc.getAyahCard(1, 3).quarantined, true);
      } finally {
        await new Promise(r => faithServer.close(r));
      }
    } finally {
      svc.close();
    }

    // Tamper rejection on temp copy of faith.sqlite
    const tamperedDbPath = path.join(tmpDir, 'tampered-faith.sqlite');
    fs.copyFileSync(FAITH_DB, tamperedDbPath);
    const rwDb = new DatabaseSync(tamperedDbPath);
    rwDb.prepare('UPDATE ayah SET original = ? WHERE s = 1 AND a = 1').run('TAMPERED_AYAH_TEXT');
    rwDb.close();

    const tamperSvc = createFaithService({ faithDbPath: tamperedDbPath, englishDbPath: ENGLISH_DB });
    try {
      const tamperedCard = tamperSvc.getAyahCard(1, 1);
      assert.equal(tamperedCard.found, false);
      assert.equal(tamperedCard.integrityFailed, true);
      assert.equal(tamperedCard.reason, 'integrity_failed');
    } finally {
      tamperSvc.close();
    }
  } finally {
    cleanupPath(tmpDir);
  }
});

// ---------------------------------------------------------------------------
// 2. admin-console/server.mjs
// ---------------------------------------------------------------------------
test('V2/V3 Admin Console: 401/403, masked user_id, minor hidden, Host rebind 403, <20 suppressed/20+ accepted, 409 immutable, {4,2,1} dedup, revoke cascade', async () => {
  const tmpDir = makeTempDir('admin-int-');
  const consoleApp = createAdminConsole({ dataDir: tmpDir, seed: true });
  const info = await consoleApp.listen(0);
  try {
    // Unauth 401
    assert.equal((await httpRequest(`${info.url}/api/admin/directory/summary`)).status, 401);
    assert.equal((await httpRequest(`${info.url}/api/admin/metrics/totals`)).status, 401);
    assert.equal((await httpRequest(`${info.url}/api/admin/feedback/triage`)).status, 401);

    // Host header rebinding blocked with 403
    const rebindRes = await httpRequest(`${info.url}/api/admin/health`, {
      headers: { Host: 'evil.attacker.invalid:4199' }
    });
    assert.equal(rebindRes.status, 403);
    assert.equal(rebindRes.json.error, 'invalid_host_header');

    async function loginAs(role, operatorId) {
      const l = await httpRequest(`${info.url}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { role, operatorId }
      });
      assert.equal(l.status, 200);
      const m = await httpRequest(`${info.url}/api/admin/auth/mfa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { challengeId: l.json.challengeId, code: l.json.simulatedMfaCode }
      });
      assert.equal(m.status, 200);
      return m.json.token;
    }

    const supportTok = await loginAs('support', 'op-sup');
    const analyticsTok = await loginAs('analytics', 'op-ana');

    // Role 403 enforcement
    assert.equal((await httpRequest(`${info.url}/api/admin/metrics/totals`, { headers: { Authorization: `Bearer ${supportTok}` } })).status, 403);
    assert.equal((await httpRequest(`${info.url}/api/admin/directory/profiles`, { headers: { Authorization: `Bearer ${analyticsTok}` } })).status, 403);
    assert.equal((await httpRequest(`${info.url}/api/admin/identity/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supportTok}` },
      body: { alias: 'alias_p', reason: 'Investigating valid bug report' }
    })).status, 403);

    // Create minor profile with named_metrics=1 -> display_name hidden & favorite_month 403
    const createMinor = await httpRequest(`${info.url}/api/admin/directory/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supportTok}` },
      body: { user_id: 'U-MINOR-99', display_name: 'MinorSecretName', app_language: 'en', age_status: 'minor', named_metrics: true }
    });
    assert.equal(createMinor.status, 201);

    const minorFav = await httpRequest(`${info.url}/api/admin/directory/favorite-month`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supportTok}` },
      body: { user_id: 'U-MINOR-99', month: '2026-12', category: 'study' }
    });
    assert.equal(minorFav.status, 403);

    // Masked user_id + minor display_name hidden on list
    const profList = await httpRequest(`${info.url}/api/admin/directory/profiles`, {
      headers: { Authorization: `Bearer ${supportTok}` }
    });
    assert.equal(profList.status, 200);
    assert.ok(profList.json.profiles.every(p => p.user_id.startsWith('masked_') && p.raw_user_id_hidden === true));
    assert.ok(!JSON.stringify(profList.json.profiles).includes('MinorSecretName'));
    assert.ok(!JSON.stringify(profList.json.profiles).includes('U-MINOR-99'));

    // Consent revoke cascade deletes favorite_month rows
    const adultFav = await httpRequest(`${info.url}/api/admin/directory/favorite-month`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supportTok}` },
      body: { user_id: 'U-LAB-001', month: '2026-11', category: 'study' }
    });
    assert.equal(adultFav.status, 201);
    const revokeConsent = await httpRequest(`${info.url}/api/admin/directory/profiles/U-LAB-001/consent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supportTok}` },
      body: { named_metrics: false }
    });
    assert.equal(revokeConsent.status, 200);
    assert.equal(revokeConsent.json.remaining_favorite_month_rows, 0);

    // Metrics <20 suppressed (422) vs 20+ accepted (201)
    const under20 = await httpRequest(`${info.url}/api/admin/metrics/totals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analyticsTok}` },
      body: { month: '2026-12', category: 'study', contributors: 19, active_minutes: 100 }
    });
    assert.equal(under20.status, 422);
    assert.equal(under20.json.error, 'group_threshold_not_met');

    const over20 = await httpRequest(`${info.url}/api/admin/metrics/totals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analyticsTok}` },
      body: { month: '2026-11', category: 'study', contributors: 20, active_minutes: 500 }
    });
    assert.equal(over20.status, 201);

    // 4-ticket dedup {4, 2, 1} & immutable original 409
    const triage = await httpRequest(`${info.url}/api/admin/feedback/triage`, {
      headers: { Authorization: `Bearer ${supportTok}` }
    });
    assert.equal(triage.status, 200);
    assert.equal(triage.json.overall.tickets, 4);
    assert.equal(triage.json.overall.identified_users, 2);
    assert.equal(triage.json.overall.anonymous_tickets, 1);

    const mutateOrig = await httpRequest(`${info.url}/api/admin/feedback/tickets/T-LAB-1/original`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${supportTok}` }
    });
    assert.equal(mutateOrig.status, 409);
    assert.equal(mutateOrig.json.error, 'immutable_original');

    // Session revocation cascade (logout + revokeRole)
    await httpRequest(`${info.url}/api/admin/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${supportTok}` }
    });
    assert.equal((await httpRequest(`${info.url}/api/admin/auth/me`, { headers: { Authorization: `Bearer ${supportTok}` } })).status, 401);
    assert.equal(consoleApp.revokeRole('analytics'), 1);
    assert.equal((await httpRequest(`${info.url}/api/admin/auth/me`, { headers: { Authorization: `Bearer ${analyticsTok}` } })).status, 401);
  } finally {
    await consoleApp.close();
    cleanupPath(tmpDir);
  }
});

// ---------------------------------------------------------------------------
// 3. public/js/kitchen.js
// ---------------------------------------------------------------------------
test('V2/V3 Kitchen: 7,793 USDA, 60+ recipes, null preservation, allergen-first (soy/fish/shellfish/oats), multi-turn & servings clamp', () => {
  const usda = JSON.parse(fs.readFileSync(path.join(CANDIDATE_ROOT, 'public', 'data', 'usda-index.json'), 'utf8'));
  const recipesData = JSON.parse(fs.readFileSync(path.join(CANDIDATE_ROOT, 'public', 'data', 'recipes-bilingual.json'), 'utf8'));

  assert.equal(usda.count, 7793);
  assert.equal(usda.rows.length, 7793);
  assert.ok(recipesData.recipes.length >= 60);
  auditRecipes(recipesData.recipes, usda);

  // Null preservation in USDA & scaled recipe macros (never coerced to 0)
  const foodNullFiber = getUsdaFoodById(usda, 167514);
  assert.ok(foodNullFiber);
  assert.equal(foodNullFiber.nutrients.fiber_g, null);

  const syntheticNullRecipe = {
    recipeId: 'SYNTH-NULL',
    title: { ar: 'وصفة', en: 'Null macro check' },
    servings: 2,
    minutesEstimated: 10,
    allergenTags: ['soy'],
    ingredients: [{ fdcId: 167514, grams: 100, name: { ar: 'فحص', en: 'Check' } }],
    perServing: { kcal: 120, protein_g: 5, fat_g: 2, carbohydrate_g: 20, fiber_g: null, sodium_mg: null }
  };
  const scaled = scaleRecipe(syntheticNullRecipe, 4, { showCalories: false });
  assert.equal(scaled.perServing.fiber_g, null);
  assert.equal(scaled.total.fiber_g, null);
  assert.equal('kcal' in scaled.visiblePerServing, false);
  assert.throws(() => scaleRecipe(syntheticNullRecipe, 51));
  assert.throws(() => scaleRecipe(syntheticNullRecipe, 0));

  // Allergen-first gate including soy, fish, shellfish, oats + fail-closed missing metadata
  const allergenSamples = [
    { recipeId: 'A_SOY', title: { ar: 'صويا', en: 'Soy' }, servings: 2, minutesEstimated: 10, allergenTags: ['soy'] },
    { recipeId: 'A_FISH', title: { ar: 'سمك', en: 'Fish' }, servings: 2, minutesEstimated: 10, allergenTags: ['fish'] },
    { recipeId: 'A_SHELL', title: { ar: 'محار', en: 'Shellfish' }, servings: 2, minutesEstimated: 10, allergenTags: ['shellfish'] },
    { recipeId: 'A_OATS', title: { ar: 'شوفان', en: 'Oats' }, servings: 2, minutesEstimated: 10, allergenTags: ['oats'] },
    { recipeId: 'A_MISSING', title: { ar: 'ناقص', en: 'Missing' }, servings: 2, minutesEstimated: 10 },
    { recipeId: 'A_SAFE', title: { ar: 'آمن', en: 'Safe Rice' }, servings: 2, minutesEstimated: 10, allergenTags: [] }
  ];
  for (const al of ['soy', 'fish', 'shellfish', 'oats']) {
    const check = checkAllergenSafety(allergenSamples.find(r => r.allergenTags?.includes(al)), [al]);
    assert.equal(check.safe, false);
    assert.equal(check.excluded, true);
  }
  const filtered = filterRecipes(allergenSamples, { allergensExclude: ['soy', 'fish', 'shellfish', 'oats'] });
  assert.deepEqual(filtered.matched.map(m => m.recipe.recipeId), ['A_SAFE']);

  // Multi-turn session & servings clamp
  let session = createKitchenSession({ locale: 'en' });
  const t1 = refineKitchenSession(session, '15 min no dairy', recipesData.recipes);
  assert.ok(t1.session.allergensExclude.includes('milk'));
  assert.equal(t1.session.maxMinutes, 15);
  assert.ok(t1.proposal);
  assert.ok(!t1.proposal.allergenTags.includes('milk') && !t1.proposal.allergenTags.includes('dairy'));

  const t2 = refineKitchenSession(t1.session, 'make it for 2', recipesData.recipes);
  assert.ok(t2.session.allergensExclude.includes('milk'));
  assert.equal(t2.proposal.servings, 2);

  // Out-of-range servings rejected/clamped safely without crashing
  const t3 = refineKitchenSession(t2.session, 'make it for 999', recipesData.recipes);
  assert.ok(t3.proposal.servings <= 50);
  assert.ok(t3.safetyNotices.length >= 1);
});

// ---------------------------------------------------------------------------
// 4. public/js/spending-ledger.js
// ---------------------------------------------------------------------------
test('V2/V3 Spending Ledger: minor units, cash tendered not double-counted, Arabic PAN/CVV/PIN redaction, UNKNOWN currency, MoM same-day-count, duplicate flag', () => {
  assert.equal(toMinorUnits('12.34', 'EGP'), 1234);
  assert.equal(formatMinorUnits(1234, 'EGP'), '12.34');
  assert.throws(() => reconcile({ total: 100, lines: [{ amount: 12.5 }] }));

  // Cash tendered & header total not double-counted
  const rec = reconcile({
    currency: 'EGP',
    lines: [
      { description: 'Bread', amount: 5000, category: 'groceries' },
      { description: 'Milk', amount: 3000, category: 'groceries' },
      { description: 'TOTAL', amount: 8000, kind: 'header_total', isHeaderTotal: true },
      { description: 'CASH', amount: 10000, kind: 'cash_tendered' },
      { description: 'CHANGE', amount: 2000, kind: 'change' }
    ],
    total: 8000,
    cashTendered: 10000,
    changeGiven: 2000
  });
  assert.equal(rec.state, 'confirm');
  assert.equal(rec.total, 8000);
  assert.equal(rec.ignoredNonExpenseLines, 3);

  // Arabic-digit PAN, CVV, PIN redaction
  const redacted = redactSensitiveReceiptText('بطاقة: ٤١١١ ٢٢٢٢ ٣٣٣٣ ٤٤٤٤ | رمز الأمان: ١٢٣ | الرقم السري: ٩٨٧٦');
  assert.ok(!redacted.redactedText.includes('4111'));
  assert.ok(!redacted.redactedText.includes('123'));
  assert.ok(!redacted.redactedText.includes('9876'));
  assert.ok(redacted.redactedText.includes('[REDACTED_CARD_****4444]'));
  assert.ok(redacted.redactedText.includes('[REDACTED_CVV]'));
  assert.ok(redacted.redactedText.includes('[REDACTED_PIN]'));

  // Missing currency bucketed as UNKNOWN
  const summary = summarizeMonthSpending([
    { entryId: 'e1', date: '2026-12-05', amountMinor: 2500, category: 'food', recordType: 'expense' }
  ], '2026-12');
  assert.equal(summary.byCurrency.UNKNOWN.unknownCurrency, true);
  assert.equal(summary.byCurrency.UNKNOWN.netExpenseMinor, 2500);
  assert.ok(summary.warnings.includes('missing_currency_bucketed_as_unknown'));

  // MoM same-day-count comparison (days 1..10 of 2026-12 vs days 1..10 of 2026-11, ignoring 2026-11-25)
  const mom = compareSpendingMonths([
    { entryId: 'n1', date: '2026-11-05', currency: 'EGP', amountMinor: 1000, recordType: 'expense' },
    { entryId: 'n2', date: '2026-11-25', currency: 'EGP', amountMinor: 9000, recordType: 'expense' },
    { entryId: 'd1', date: '2026-12-10', currency: 'EGP', amountMinor: 1500, recordType: 'expense' }
  ], '2026-12');
  assert.equal(mom.sameDayCountApplied, true);
  assert.equal(mom.comparedDayRange.currentThroughDay, 10);
  assert.equal(mom.comparedDayRange.previousThroughDay, 10);
  assert.equal(mom.deltas.EGP.previousMinor, 1000);
  assert.equal(mom.deltas.EGP.currentMinor, 1500);
  assert.equal(mom.deltas.EGP.deltaMinor, 500);

  // Duplicate receipt flag (never auto-deletes)
  const draftA = createReceiptDraft({ receiptId: 'rA', merchant: 'Fresh Market', date: '2026-12-10', currency: 'EGP', lines: [{ amount: 1500 }], total: 1500 });
  const draftB = createReceiptDraft({ receiptId: 'rB', merchant: 'Fresh Market', date: '2026-12-10', currency: 'EGP', lines: [{ amount: 1500 }], total: 1500 });
  const dup = detectDuplicateReceipts(draftB, [draftA]);
  assert.equal(dup.hasDuplicates, true);
  assert.equal(dup.autoDeleted, false);
  assert.equal(dup.requiresManualReview, true);
});

// ---------------------------------------------------------------------------
// 5. public/js/outfit-style.js
// ---------------------------------------------------------------------------
test('V2/V3 Outfit Style: snake_case forbidden keys stripped, 2 strengths + 1 tweak + 2 owned alternatives', () => {
  const res = evaluateOutfit({
    locale: 'en',
    occasion: 'work',
    weatherTempC: 10,
    isRainy: false,
    body_shape: 'hourglass',
    skin_tone: 'warm',
    nested: { weight: 60, face_score: 0.9 },
    garments: [
      { id: 'g1', category: 'top', color: 'white', pattern: 'solid' },
      { id: 'g2', category: 'bottom', color: 'navy', pattern: 'solid' },
      { id: 'g3', category: 'shoes', color: 'black', closedToe: true }
    ],
    wardrobe: [
      { id: 'w1', category: 'outerwear', color: 'beige', label: 'Trench coat', waterResistant: true },
      { id: 'w2', category: 'outerwear', color: 'grey', label: 'Wool cardigan' },
      { id: 'w3', category: 'outerwear', color: 'olive', label: 'Light parka' }
    ]
  });

  assert.equal(res.safety.bodyScoring, false);
  assert.equal(res.safety.purchasePushed, false);
  assert.ok(res.safety.strippedForbiddenFields.includes('body_shape'));
  assert.ok(res.safety.strippedForbiddenFields.includes('skin_tone'));
  assert.ok(res.safety.strippedForbiddenFields.includes('nested.weight'));
  assert.ok(res.safety.strippedForbiddenFields.includes('nested.face_score'));
  assert.equal(res.strengths.length, 2);
  assert.ok(res.gentleTweak && typeof res.gentleTweak.en === 'string');
  assert.equal(res.alternatives.length, 2);
  assert.ok(res.alternatives.every(a => a.source === 'owned_wardrobe' && a.purchaseSuggested === false));
});

// ---------------------------------------------------------------------------
// 6. public/js/roadmap-modules.js (F01..F10)
// ---------------------------------------------------------------------------
test('V2/V3 Roadmap F01..F10: exam, travel, capsule encryption gate, kanban, year review alias exclusion, study room, skills, wardrobe, F09 IQD/LYD/UGX/RWF + lock, templates', () => {
  // F01 Exam
  const exam = createExamPlan({
    courseId: 'math-101',
    deadline: '2027-02-20',
    startDate: '2027-02-01',
    materials: [{ label: 'Algebra', estimatedMinutes: 45 }, { label: 'Calc', estimatedMinutes: 45 }]
  });
  const rescheduled = rescheduleFutureExamSessions(exam, { fromDate: '2027-02-05', newDeadline: '2027-02-22' });
  assert.ok(getExamProgress(rescheduled, '2027-02-01').totalSessions >= 1);

  // F02 Travel
  const trip = createTrip({ fromZone: 'UTC', toZone: 'Africa/Cairo', start: '2027-01-10', end: '2027-01-15' });
  const resolvedTime = resolveHabitTimeForTrip(trip, { habitId: 'h1', date: '2027-01-11', time: '08:00', mode: 'local' });
  assert.ok(resolvedTime.resolvedUtc || resolvedTime.dualTimePreview);

  // F03 Capsule fail-closed without encryption key
  const cap = createCapsule({ openAt: '2030-01-01T00:00:00Z', contentRef: 'enc:abc', encrypted: true });
  const capBlocked = openCapsule(cap, { now: '2031-01-01T00:00:00Z', protectionKeyAvailable: false });
  assert.equal(capBlocked.ok, false);
  assert.equal(capBlocked.reason, 'protection_key_unavailable');

  // F04 Kanban
  let board = createBoard({
    title: 'Week',
    cards: [
      { id: 'c1', caption: 'Secret caption', privacy: 'private' },
      { id: 'c2', caption: 'Shareable caption', privacy: 'shareable' }
    ]
  });
  board = reorderBoardCards(board, { orderedIds: ['c2', 'c1'] });
  assert.equal(board.cards[0].id, 'c2');
  const scrubbed = exportScrubbedBoard(board);
  assert.equal(scrubbed.privateCardsExcluded, 1);
  assert.equal(scrubbed.cards.length, 1);
  assert.equal(scrubbed.cards[0].caption, '');
  assert.ok(!JSON.stringify(scrubbed).includes('Secret caption'));

  // F05 Year review sensitive alias exclusion
  const review = buildYearReview(2026, [
    { id: 'l1', date: '2026-05-01', section: 'study', label: 'Physics' },
    { id: 'l2', date: '2026-05-02', section: 'menstrual', label: 'SENSITIVE_ALIAS_ITEM' },
    { id: 'l3', date: '2026-05-03', section: 'prayer', label: 'FAITH_SENSITIVE_ITEM' },
    { id: 'l4', date: '2026-05-04', section: 'spending', label: 'FINANCE_SENSITIVE_ITEM' }
  ]);
  const shareJson = JSON.stringify(review.sharePayload);
  assert.ok(shareJson.includes('Physics'));
  assert.ok(!shareJson.includes('SENSITIVE_ALIAS_ITEM'));
  assert.ok(!shareJson.includes('FAITH_SENSITIVE_ITEM'));
  assert.ok(!shareJson.includes('FINANCE_SENSITIVE_ITEM'));

  // F06 Study Room (mock duo)
  const solo = createSoloStudyRoom({ alias: 'Nour' });
  assert.equal(solo.mode, 'solo');
  const duo = createMockDuoInvite({ hostAlias: 'Nour', audienceAge: 'adult_verified' });
  assert.equal(duo.ok, true);
  const joined = joinMockDuoRoom(duo.room, { alias: 'Sara', inviteCode: duo.oneTimeInvite.code, audienceAge: 'adult_verified', consent: true });
  assert.equal(joined.ok, true);

  // F07 Skill track
  let track = createSkillTrack({ domain: 'python' });
  const exId = track.milestones[0].exercises[0].id;
  const evRes = recordExerciseEvidence(track, { exerciseId: exId, note: 'For loops', selfAssessment: { control: 'practicing' } });
  assert.equal(evRes.ok, true);
  const habitProp = proposeSkillHabit(evRes.track, exId);
  assert.equal(habitProp.ok, true);

  // F08 Wardrobe
  const wardRes = addGarment({ items: [] }, { name: 'White Shirt', category: 'top', colors: ['white'] });
  const outfit = composeOutfit(wardRes.wardrobe ?? wardRes, {});
  assert.ok(outfit);

  // F09 Precision (IQD=3, LYD=3, UGX=0, RWF=0) + locked wallet guard
  for (const [curr, prec] of [['IQD', 3], ['LYD', 3], ['UGX', 0], ['RWF', 0]]) {
    const w = createWallet({ currency: curr });
    assert.equal(w.precision, prec);
    const added = addSavingsEntry(w, { id: `e-${curr}`, kind: 'deposit', minorUnits: 500, date: '2026-12-20' });
    assert.equal(added.ok, true);
  }
  const lockedWallet = createWallet({ currency: 'EGP', locked: true });
  const lockedRes = addSavingsEntry(lockedWallet, { id: 'e-lock', kind: 'deposit', minorUnits: 100, date: '2026-12-20' });
  assert.equal(lockedRes.ok, false);
  assert.equal(lockedRes.reason, 'wallet_locked');

  // F10 Starter routine import
  const imported = importRoutineTemplate({
    id: 'morning_gentle',
    version: '1.0.0',
    title: { ar: 'صباح هادئ', en: 'Gentle Morning' },
    authorCredit: 'BloomDay',
    license: 'CC0-1.0',
    steps: [{ label: { ar: 'ماء', en: 'Water' }, durationMinutes: 5 }]
  });
  assert.equal(imported.ok, true);
});

// ---------------------------------------------------------------------------
// 7. public/js/play-hobbies.js
// ---------------------------------------------------------------------------
test('V2/V3 Play & Hobbies: 6 games, >=10 hobbies, optIn !== true fail-closed recs', () => {
  assert.equal(GAME_CATALOG.length, 6);
  assert.ok(FIVE_MINUTE_HOBBIES.length >= 10);

  const gSession = createGameSession(GAME_CATALOG[0].id);
  assert.equal(gSession.gameId, GAME_CATALOG[0].id);
  const gNext = applyGameAction(gSession, { type: 'hint' });
  assert.ok(gNext);

  // optIn !== true ignores filtering preferences and excludes forbidden keys
  const recsNoOptIn = getRecommendations({
    category: 'movie',
    faith: 'private',
    cycle: { day: 3 },
    finance: { balance: 100 },
    chats: ['secret'],
    tastePrefs: { optIn: false, maxMinutes: 1, languages: ['zz'] }
  });
  assert.equal(recsNoOptIn.ok, true);
  assert.ok(recsNoOptIn.items.length > 0);
  assert.deepEqual(recsNoOptIn.ignoredSensitiveKeys, ['chats', 'cycle', 'faith', 'finance']);
});

// ---------------------------------------------------------------------------
// 8. worker/src/provider-registry.mjs, deep-research.mjs, bridge-contract.mjs
// ---------------------------------------------------------------------------
test('V2/V3 Worker Safety: BLOOM_MAX_USD clamp, local_service loopback, sync_infra guard, deep-research nested/consent, bridge scope+timeout', async () => {
  // provider-registry: BLOOM_MAX_USD clamped to 0 when !BLOOM_ALLOW_BILLING
  const clampedFlags = resolvePolicyFlags({ BLOOM_ALLOW_BILLING: 'false', BLOOM_MAX_USD: '99.5' });
  assert.equal(clampedFlags.BLOOM_ALLOW_BILLING, false);
  assert.equal(clampedFlags.BLOOM_MAX_USD, 0);

  // local_service loopback check
  const badLocal = checkProviderEligibility({
    provider: 'libretranslate',
    flags: { localInstanceVerified: true, localInstanceUrl: 'http://192.168.1.50:5000' }
  });
  assert.equal(badLocal.allowed, false);
  assert.ok(badLocal.reasons.includes('non_loopback_local_service_url'));

  const okLocal = checkProviderEligibility({
    provider: 'libretranslate',
    flags: { localInstanceVerified: true, localInstanceUrl: 'http://127.0.0.1:5000' }
  });
  assert.equal(okLocal.allowed, true);

  // sync_infra sensitive guard (faith always blocked; cycle blocked without BLOOM_SENSITIVE_SYNC + consent)
  const faithSync = checkProviderEligibility({
    provider: 'd1',
    domain: 'faith',
    env: { BLOOM_LOCAL_ONLY: 'false', BLOOM_SYNC_REMOTE: 'true', BLOOM_SENSITIVE_SYNC: 'true' }
  });
  assert.equal(faithSync.allowed, false);
  assert.ok(faithSync.reasons.includes('faith_never_outbound'));

  const cycleSyncBlocked = checkProviderEligibility({
    provider: 'd1',
    domain: 'cycle',
    env: { BLOOM_LOCAL_ONLY: 'false', BLOOM_SYNC_REMOTE: 'true' }
  });
  assert.equal(cycleSyncBlocked.allowed, false);
  assert.ok(cycleSyncBlocked.reasons.includes('bloom_sensitive_sync_disabled'));

  // deep-research nested forbidden context + weather consent gate
  const nestedPrivate = rejectPrivateResearchQuery({
    query: 'cell respiration',
    context: { wrapper: { deep: { cycle: { day: 2 } } } }
  });
  assert.equal(nestedPrivate.ok, false);
  assert.ok(nestedPrivate.reason.startsWith('forbidden_context_field:'));

  const weatherNoConsent = await researchPublicPlanAZ({
    topic: 'weather',
    lat: 30.0,
    lon: 31.2,
    env: { BLOOM_LOCAL_ONLY: 'false', BLOOM_EXTERNAL_MEDIA: 'true' },
    consent: {},
    fetchFn: async () => { throw new Error('must not call network without consent'); }
  });
  assert.equal(weatherNoConsent.ok, false);

  // bridge-contract: consentScope bound to purpose + disabled default + timeout
  const badScope = validateBridgeRequest({
    schema: 1,
    opId: 'op-123',
    purpose: 'catalog.paper',
    kind: 'public',
    query: 'quantum computing',
    locale: 'en',
    consentScope: ['open_food_facts'],
    expiresInSec: 10,
    maximumCost: 0
  });
  assert.equal(badScope.ok, false);
  assert.ok(badScope.reason.startsWith('mismatched_consent_scope:'));

  const disabledBridge = createBridgeClient({});
  assert.equal(disabledBridge.isEnabled(), false);

  const timeoutBridge = createBridgeClient({
    env: { BLOOM_LOCAL_ONLY: 'false', BLOOM_BRIDGE_DISPATCH: 'true' },
    handler: () => new Promise(() => {}) // never resolves
  });
  const timedOut = await timeoutBridge.invoke({
    schema: 1,
    opId: 'op-timeout-1',
    purpose: 'catalog.paper',
    kind: 'public',
    query: 'neural networks',
    locale: 'en',
    consentScope: ['arxiv'],
    expiresInSec: 1,
    maximumCost: 0
  });
  assert.equal(timedOut.status, 'error');
  assert.equal(timedOut.evidence.reason, 'bridge_handler_timeout');
});
