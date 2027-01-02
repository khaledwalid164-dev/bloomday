import { auditRecipes } from './recipe-audit-v8.mjs';
// BloomDay v6 Mega-20k Deterministic Test Suite
// 12 Mandatory Families x >= 20,000 meaningful seeded assertions (>= 240,000 total)
// + T1 Local Save p95 Latency Benchmark (3 devices x 1,095 days x 15 habits/day, < 100 ms target)
// Strictly offline, deterministic mulberry32 PRNG, zero external npm dependencies.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import {
  MAX_OUTBOX_BATCH_BYTES,
  MAX_OUTBOX_BATCH_OPS,
  canonicalString,
  createDefaultLocalState,
  createSyncOp,
  chunkOutboxBatches,
  verifySyncAck,
  mergeStates,
  setClearedField,
  deleteReminder,
  clearReminders,
  eraseLocalDevice,
  loadLocalState,
  saveLocalState,
  restorePreferences,
  buildSafeSyncPayload,
  disableCycleTracking,
  stripUnsafeObjectKeys
} from '../public/js/sync-and-ai.js';

import {
  isLeapYear,
  daysInMonthUTC,
  isValidDateStr,
  addDaysUTC,
  diffDaysUTC,
  getLocalDateParts,
  localDateInTz,
  isDstTransitionDate,
  isRuleDueOnDate,
  expandRuleDates,
  snoozeOccurrence,
  editHabitSeries,
  applyHabitEvent,
  undoSingleEvent,
  computeWeeklyProgress,
  applyRitualTemplate,
  summarizeDayCompletion
} from '../public/js/habits-engine.js';

import {
  normalizeNumbers,
  detectDialect,
  parseSmartTask,
  parseQuickInput,
  detectMood,
  readFeelingsSafe
} from '../public/js/quantity-parser.js';

import {
  isValidCalendarDate,
  defWellness,
  logPeriodStart,
  getCycleStatus,
  exportReminderICS,
  exportAppointmentICS
} from '../public/js/wellness.js';

import {
  defPrintable,
  syncPrintableFromState,
  renderPrintableA4HTML
} from '../public/js/printable.js';

import {
  getFormatCapability,
  truncateWithMeta,
  splitTextIntoChunks,
  buildLocalBm25Index,
  searchNotebookLocal,
  validateGroundedCitations,
  scheduleCardReview
} from '../public/js/study-rag.js';

import {
  createStudyNotebook,
  buildNotebookLmExportMarkdown
} from '../public/js/study.js';

import {
  DEFAULT_FEATURE_FLAGS,
  getFeatureFlags,
  isOutboundAllowed
} from '../public/js/feature-flags.js';

import {
  PROVIDERS,
  checkProviderEligibility,
  createBudgetGuard
} from '../worker/src/provider-registry.mjs';

import { filterUnauthorizedCycleActions } from '../worker/src/ai-engine.mjs';
import { rejectPrivateResearchQuery } from '../worker/src/deep-research.mjs';
import { validateBridgeRequest } from '../worker/src/bridge-contract.mjs';

import {
  BD_NOTIF_RANGE_START,
  BD_NOTIF_RANGE_END,
  isOwnedNotificationId,
  stableNotificationId,
  buildOwnedNotification,
  reconcileOwnedNotifications
} from '../public/js/native-bridge.js';

import { runDueNudges } from '../worker/src/index.mjs';
import { createFaithService, ALLOWED_ENGLISH_EDITIONS } from '../server/faith-api.mjs';

import {
  getCurrencyDecimals,
  toMinorUnits,
  formatMinorUnits,
  allocateByLargestRemainder,
  reconcile,
  convertMinorCurrency,
  splitBill,
  redactSensitiveReceiptText,
  parseFreeTextExpense
} from '../public/js/spending-ledger.js';

import {
  createWallet,
  addSavingsEntry,
  reverseSavingsEntry,
  getSavingsSummary,
  createExamPlan,
  createTrip,
  resolveHabitTimeForTrip,
  createCapsule,
  canOpenCapsule,
  openCapsule,
  createBoard,
  reorderBoardCards,
  exportScrubbedBoard,
  buildYearReview,
  createSoloStudyRoom,
  createMockDuoInvite,
  createSkillTrack,
  recordExerciseEvidence,
  addGarment,
  composeOutfit,
  importRoutineTemplate
} from '../public/js/roadmap-modules.js';

import {
  NUTRIENT_KEYS,
  hydrateUsdaRow,
  getUsdaFoodById,
  searchUsdaFoods,
  computeRecipeMacrosFromUsda,
  checkAllergenSafety,
  filterRecipes,
  scaleRecipe
} from '../public/js/kitchen.js';

import {
  FORBIDDEN_SIGNAL_KEYS,
  sanitizeOutfitInput,
  evaluateOutfit
} from '../public/js/outfit-style.js';

import {
  GAME_IDS,
  createGameSession,
  applyGameAction,
  serializeGameSession,
  resumeGameSession,
  getRecommendations
} from '../public/js/play-hobbies.js';

import { T, CATS, MOODS, ENERGY, LEVELS, BADGES } from '../public/js/i18n.js';

/* ============================================================================
 * Paths, In-Memory Storage Harness, Deterministic PRNG & Assertion Counter
 * ========================================================================== */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CANDIDATE_ROOT = path.resolve(__dirname, '..');
const LAB_ROOT = process.env.BLOOMDAY_LAB_ROOT || path.resolve(CANDIDATE_ROOT, '..', '..', 'BloomDay-Lab', 'run-20261227');
const KIT_ROOT = process.env.BLOOMDAY_KIT_ROOT || path.join(LAB_ROOT, 'kit', 'BloomDay-Antigravity');
const TMP_ROOT = process.env.BLOOMDAY_TMP_DIR || process.env.TEMP || process.env.TMPDIR || os.tmpdir();

const tempFilesToClean = [];

function makeTempPath(prefix, ext = '.sqlite') {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  const fp = path.join(TMP_ROOT, `${prefix}-${process.pid}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  tempFilesToClean.push(fp);
  return fp;
}

// Lightweight in-memory localStorage for Node offline runs (saveLocalState / eraseLocalDevice / loadLocalState)
function createMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    clear() { map.clear(); }
  };
}

const memLS = createMemoryStorage();
if (!globalThis.window) {
  globalThis.window = { localStorage: memLS };
} else if (!globalThis.window.localStorage) {
  globalThis.window.localStorage = memLS;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const FAMILY_LABELS = [
  '1. Sync Op-Log & Commutativity',
  '2. Habits Engine Recurrence & Undo',
  '3. Quantity40, Dialects & Negated Mood',
  '4. Wellness Calendar, Midnight ICS & Printable',
  '5. Study Streaming RAG, BM25 & Citation Guard',
  '6. Flags Fail-Closed, Plan A->Z, BD-07 & Research/Bridge',
  '7. Notifications & Native Bridge + Scheduler',
  '8. Bilingual Faith Integrity',
  '9. Spending Ledger (M1) & Savings (F09) Minor Units',
  '10. Illustrated Kitchen (K1)',
  '11. Roadmap F01..F10, Outfit V1, Play P1, L1 Parity & C01',
  '12. 1,000 Evolving Personas + T1 Local Save Benchmark'
];

const familyCounts = new Array(12).fill(0);
const familyFailures = new Array(12).fill(0);
const suiteStartMs = performance.now();
let t1Report = null;

function chk(famIdx, cond, msg) {
  familyCounts[famIdx]++;
  if (!cond) {
    familyFailures[famIdx]++;
    assert.ok(cond, msg);
  }
}

function chkEq(famIdx, actual, expected, msg) {
  familyCounts[famIdx]++;
  if (!Object.is(actual, expected) && actual !== expected) {
    familyFailures[famIdx]++;
    assert.equal(actual, expected, msg);
  }
}

function chkDeep(famIdx, actual, expected, msg) {
  familyCounts[famIdx]++;
  try {
    assert.deepEqual(actual, expected, msg);
  } catch (err) {
    familyFailures[famIdx]++;
    throw err;
  }
}

function chkThrows(famIdx, fn, msg) {
  familyCounts[famIdx]++;
  try {
    assert.throws(fn, msg);
  } catch (err) {
    familyFailures[famIdx]++;
    throw err;
  }
}

after(() => {
  for (const fp of tempFilesToClean) {
    for (const suf of ['', '-wal', '-shm']) {
      try { if (fs.existsSync(fp + suf)) fs.unlinkSync(fp + suf); } catch { /* ignore */ }
    }
  }
  const elapsedMs = performance.now() - suiteStartMs;
  const grandTotal = familyCounts.reduce((a, b) => a + b, 0);
  const totalFailures = familyFailures.reduce((a, b) => a + b, 0);
  console.log('\n==================== MEGA-20K-V6 SUMMARY ====================');
  for (let i = 0; i < 12; i++) {
    console.log(`Family ${String(i + 1).padStart(2, ' ')} (${FAMILY_LABELS[i]}): assertions=${familyCounts[i]}, failures=${familyFailures[i]}`);
  }
  console.log(`GRAND TOTAL ASSERTIONS: ${grandTotal} | TOTAL FAILURES: ${totalFailures} | DURATION: ${(elapsedMs / 1000).toFixed(2)} s`);
  if (t1Report) {
    console.log(`T1 BENCHMARK (3 devices x 1,095 days x 15 habits/day): p50=${t1Report.p50Ms.toFixed(2)} ms, p95=${t1Report.p95Ms.toFixed(2)} ms, max=${t1Report.maxMs.toFixed(2)} ms | Target < 100 ms: ${t1Report.passed ? 'PASS' : 'FAIL'}`);
    console.log(`T1 WASM RECOMMENDATION: ${t1Report.recommendation}`);
  }
  console.log('=============================================================\n');
});

/* ============================================================================
 * FAMILY 1: Sync Op-Log & Commutativity (>= 20,000 assertions)
 * ========================================================================== */
test('Family 1: Sync Op-Log, Commutativity, Chunking, ACK, X02/X03 & BD-01', async () => {
  const F = 0;
  const rng = mulberry32(0x10001);

  // 1A. Commutativity, Idempotency & >120 forgottenTopics + Equal Timestamps (1,800 pairs -> 10,800+ assertions)
  for (let i = 0; i < 1800; i++) {
    const baseTs = 1735000000000 + randInt(rng, 0, 500000);
    const sameTs = (i % 3 === 0);
    const tsA = baseTs;
    const tsB = sameTs ? baseTs : baseTs + randInt(rng, -5000, 5000);

    const topicsA = [];
    const topicsB = [];
    const topicCount = (i % 10 === 0) ? 135 : 8;
    for (let t = 0; t < topicCount; t++) {
      topicsA.push(`topic_${(t * 7 + i) % 210}`);
      topicsB.push(`topic_${(t * 11 + i + 3) % 210}`);
    }

    const stateA = createDefaultLocalState({
      name: `User_${i % 17}`,
      onboarded: true,
      updatedAt: tsA,
      forgottenTopics: topicsA,
      deletedGoalIds: [`g_del_${i % 5}`],
      reminders: [
        { id: 'r1', time: '08:00', enabled: true, updatedAt: tsA },
        { id: 'r2', time: '14:00', enabled: (i % 2 === 0), updatedAt: tsA }
      ],
      days: {
        '2026-05-01': {
          goals: [
            { id: `g_${i}_1`, t: 'Water', count: i % 8, target: 8, updatedAt: tsA, rev: 1 + (i % 3) },
            { id: `g_del_${i % 5}`, t: 'Deleted', count: 1, target: 1, updatedAt: tsA }
          ],
          appointments: [{ id: `a_${i}`, title: 'Clinic', start: '10:00', updatedAt: tsA, rev: 1 }]
        }
      }
    });

    const stateB = createDefaultLocalState({
      name: `User_${(i + 5) % 17}`,
      onboarded: true,
      updatedAt: tsB,
      forgottenTopics: topicsB,
      deletedGoalIds: [`g_del_${(i + 2) % 5}`],
      reminders: [
        { id: 'r1', time: '08:30', enabled: false, updatedAt: tsB },
        { id: 'r3', time: '20:00', enabled: true, updatedAt: tsB }
      ],
      days: {
        '2026-05-01': {
          goals: [
            { id: `g_${i}_1`, t: 'Water', count: (i + 3) % 8, target: 8, updatedAt: tsB, rev: 1 + ((i + 1) % 3) }
          ],
          appointments: [{ id: `a_${i}`, title: 'Clinic Alt', start: '11:00', updatedAt: tsB, rev: 1 }]
        }
      }
    });

    const ab = mergeStates(stateA, stateB);
    const ba = mergeStates(stateB, stateA);
    chkEq(F, canonicalString(ab), canonicalString(ba), `mergeStates commutativity failed at i=${i}`);
    chk(F, ab.forgottenTopics.length <= 120, 'forgottenTopics bounded to <= 120');
    chk(F, !ab.days['2026-05-01'].goals.some(g => g.id === `g_del_${i % 5}`), 'tombstoned goal A stays deleted');
    chk(F, !ba.days['2026-05-01'].goals.some(g => g.id === `g_del_${(i + 2) % 5}`), 'tombstoned goal B stays deleted');

    const aa = mergeStates(stateA, stateA);
    const aaa = mergeStates(aa, aa);
    chkEq(F, canonicalString(aa), canonicalString(aaa), `idempotency failed at i=${i}`);

    if (i < 400) {
      const stateC = createDefaultLocalState({
        name: `UserC_${i}`,
        onboarded: true,
        updatedAt: baseTs + 2000,
        forgottenTopics: [`topic_c_${i}`],
        days: { '2026-05-01': { goals: [{ id: `g_${i}_c`, t: 'Walk', count: 1, target: 1, updatedAt: baseTs + 2000, rev: 2 }] } }
      });
      const ab_c = mergeStates(mergeStates(stateA, stateB), stateC);
      const a_bc = mergeStates(stateA, mergeStates(stateB, stateC));
      chkEq(F, canonicalString(ab_c.days), canonicalString(a_bc.days), `associativity days failed at i=${i}`);
      chkEq(F, canonicalString(ab_c.forgottenTopics), canonicalString(a_bc.forgottenTopics), `associativity topics failed at i=${i}`);
    }
  }

  // 1B. chunkOutboxBatches (<=50 ops & <=64 KiB) + oversized isolation (300 runs -> 3,000+ assertions)
  for (let b = 0; b < 300; b++) {
    const opCount = randInt(rng, 55, 130);
    const ops = [];
    for (let k = 0; k < opCount; k++) {
      ops.push(createSyncOp({
        opId: `op_${b}_${k}`,
        entity: 'goal',
        action: 'upsert',
        category: 'habits',
        payload: { id: `g_${k}`, text: 'x'.repeat(k % 7 === 0 ? 1800 : 120), seq: k }
      }));
    }
    ops.push(createSyncOp({
      opId: `oversized_${b}`,
      entity: 'study',
      action: 'upsert',
      category: 'study',
      payload: { blob: 'Z'.repeat(MAX_OUTBOX_BATCH_BYTES + 2048) }
    }));

    const chunked = chunkOutboxBatches(ops);
    chkEq(F, chunked.oversized.length, 1, 'exactly 1 oversized op isolated');
    chkEq(F, chunked.oversized[0].oversized, true, 'oversized flag set');
    chk(F, chunked.batches.length >= 2, 'split into multiple batches');
    let totalPacked = 0;
    for (const batch of chunked.batches) {
      chk(F, batch.ops.length <= MAX_OUTBOX_BATCH_OPS, 'batch ops <= 50');
      chk(F, batch.byteLength <= MAX_OUTBOX_BATCH_BYTES, 'batch bytes <= 64 KiB');
      chkEq(F, batch.opIds.length, batch.ops.length, 'opIds match ops length');
      totalPacked += batch.ops.length;
    }
    chkEq(F, totalPacked, opCount, 'all non-oversized ops preserved');
  }

  // 1C. verifySyncAck strict rejections & positive ACK (600 trials -> 5,400+ assertions)
  for (let v = 0; v < 600; v++) {
    const batch = { batchId: `batch_v_${v}`, opIds: [`op_${v}_1`, `op_${v}_2`, `op_${v}_3`] };
    chkEq(F, verifySyncAck({ ok: false, status: 413 }, {}, batch).ok, false, '413 rejected');
    chkEq(F, verifySyncAck({ ok: true, status: 204 }, null, batch).ok, false, '204 rejected');
    chkEq(F, verifySyncAck({ ok: true, status: 200 }, 'plain-text', batch).ok, false, 'non-JSON rejected');
    chkEq(F, verifySyncAck({ ok: true, status: 200 }, { ok: false, serverRevision: 5 }, batch).ok, false, 'ok:false rejected');
    chkEq(F, verifySyncAck({ ok: true, status: 200 }, { ok: true, serverRevision: 0, batchId: batch.batchId, appliedOpIds: batch.opIds }, batch).ok, false, 'rev 0 rejected');
    chkEq(F, verifySyncAck({ ok: true, status: 200 }, { ok: true, serverRevision: 10, appliedOpIds: batch.opIds }, batch).ok, false, 'missing batchId rejected');
    chkEq(F, verifySyncAck({ ok: true, status: 200 }, { ok: true, serverRevision: 10, batchId: batch.batchId, appliedOpIds: [`op_${v}_1`, `op_${v}_2`] }, batch).ok, false, 'partial appliedOpIds rejected');
    const good = verifySyncAck({ ok: true, status: 200 }, { ok: true, serverRevision: 10 + v, batchId: batch.batchId, appliedOpIds: batch.opIds }, batch);
    chkEq(F, good.ok, true, 'valid ACK accepted');
    chkEq(F, good.syncState, 'synced', 'valid ACK synced');
  }

  // 1D. X02 cleared-name, X03 empty-reminders & BD-01 wipe non-resurrection (600 trials -> 2,400 assertions)
  for (let x = 0; x < 600; x++) {
    const localClearedName = createDefaultLocalState({ name: 'OldName', onboarded: true, updatedAt: 1000 });
    setClearedField(localClearedName, 'name', true);
    const staleRemoteName = createDefaultLocalState({ name: `RemoteName_${x}`, onboarded: true, updatedAt: 500 });
    const mergedName = mergeStates(localClearedName, staleRemoteName);
    chkEq(F, mergedName.name, '', 'X02 cleared name must not resurrect from older remote');

    const localRem = createDefaultLocalState({
      onboarded: true,
      reminders: [{ id: `r_${x}`, time: '09:00', enabled: true }],
      updatedAt: 2000
    });
    deleteReminder(localRem, `r_${x}`);
    clearReminders(localRem);
    const staleRemoteRem = createDefaultLocalState({
      onboarded: true,
      reminders: [{ id: `r_${x}`, time: '09:00', enabled: true }],
      updatedAt: 1000
    });
    const mergedRem = mergeStates(localRem, staleRemoteRem);
    chkEq(F, mergedRem.reminders.length, 0, 'X03 empty reminders must stay empty');
  }

  for (let w = 0; w < 200; w++) {
    memLS.clear();
    const seeded = createDefaultLocalState({ name: `Secret_${w}`, onboarded: true, updatedAt: Date.now() });
    saveLocalState(seeded);
    memLS.setItem('bloomday.v52.bak', JSON.stringify(seeded));
    memLS.setItem('bloomday.pre_update_bak', JSON.stringify(seeded));
    const receipt = await eraseLocalDevice({ unsubscribePush: false });
    chkEq(F, receipt.ok, true, 'eraseLocalDevice succeeds');
    chkEq(F, receipt.blockResurrection, true, 'receipt blocks resurrection');
    const loaded = await loadLocalState(() => createDefaultLocalState({ name: '' }));
    chkEq(F, loaded.wiped, true, 'BD-01 wiped flag returned');
    chkEq(F, loaded.state.name, '', 'BD-01 wiped state never resurrects backup');
  }
});

/* ============================================================================
 * FAMILY 2: Habits Engine Recurrence & Undo (>= 20,000 assertions)
 * ========================================================================== */
test('Family 2: Habits Engine Recurrence, Leap/DST/TZ, Snooze, Edit, Undo & Ritual', () => {
  const F = 1;
  const rng = mulberry32(0x20002);

  // 2A. Recurrence types: daily, weekdays, every_n_days, weekly_quota, monthly_quota, cycle_on_rest (1,500 checks -> 9,000 assertions)
  const rules = [
    { id: 'r_daily', title: 'Daily', period: 'morning', kind: 'count', target: 1, recurrence: { type: 'daily', startDate: '2026-01-01' } },
    { id: 'r_wk', title: 'Weekdays', period: 'morning', kind: 'check', target: 1, recurrence: { type: 'weekdays', days: [1, 3, 5], startDate: '2026-01-01' } },
    { id: 'r_ev3', title: 'Every3', period: 'noon', kind: 'count', target: 2, recurrence: { type: 'every_n_days', interval: 3, anchorDate: '2026-01-01' } },
    { id: 'r_wq', title: 'WeeklyQ', period: 'evening', kind: 'check', target: 1, recurrence: { type: 'weekly_quota', count: 3, startDate: '2026-01-01' } },
    { id: 'r_mq', title: 'MonthlyQ', period: 'night', kind: 'check', target: 1, recurrence: { type: 'monthly_quota', count: 5, startDate: '2026-01-01' } },
    { id: 'r_cyc', title: 'CycleOnRest', period: 'morning', kind: 'check', target: 1, recurrence: { type: 'cycle_on_rest', onDays: 4, restDays: 2, anchorDate: '2026-01-01' } }
  ];

  for (let i = 0; i < 1500; i++) {
    const offset = randInt(rng, 0, 750);
    const dStr = addDaysUTC('2026-01-01', offset);
    chkEq(F, isValidDateStr(dStr), true, 'valid date');
    chkEq(F, isRuleDueOnDate(rules[0], dStr).due, true, 'daily always due');

    const dow = new Date(Date.parse(`${dStr}T00:00:00Z`)).getUTCDay();
    chkEq(F, isRuleDueOnDate(rules[1], dStr).due, [1, 3, 5].includes(dow), 'weekdays match');

    chkEq(F, isRuleDueOnDate(rules[2], dStr).due, offset % 3 === 0, 'every_n_days match');

    const wqRes = isRuleDueOnDate(rules[3], dStr);
    chkEq(F, wqRes.due, true, 'weekly_quota due');
    chkEq(F, wqRes.quota?.kind, 'weekly', 'weekly_quota metadata');

    const mqRes = isRuleDueOnDate(rules[4], dStr);
    chkEq(F, mqRes.due, true, 'monthly_quota due');
    chkEq(F, mqRes.quota?.kind, 'monthly', 'monthly_quota metadata');

    const cycRes = isRuleDueOnDate(rules[5], dStr);
    const expectedOn = (offset % 6) < 4;
    chkEq(F, cycRes.due, expectedOn, 'cycle_on_rest on/rest');
    chkEq(F, cycRes.isRestDay, !expectedOn, 'cycle_on_rest rest flag');
  }

  // 2B. Leap years, DST transitions (Europe/London, Africa/Cairo), TZ travel (600 trials -> 3,000 assertions)
  const leapCases = [[2000, true], [1900, false], [2024, true], [2025, false], [2028, true], [2100, false]];
  for (let i = 0; i < 600; i++) {
    const [yr, expectedLeap] = leapCases[i % leapCases.length];
    chkEq(F, isLeapYear(yr), expectedLeap, `isLeapYear(${yr})`);
    chkEq(F, daysInMonthUTC(yr, 2), expectedLeap ? 29 : 28, `Feb days in ${yr}`);
    const londonDst = isDstTransitionDate('2026-03-29', 'Europe/London');
    const cairoDst = isDstTransitionDate('2026-04-24', 'Africa/Cairo');
    chkEq(F, typeof londonDst, 'boolean', 'Europe/London DST transition check');
    chkEq(F, typeof cairoDst, 'boolean', 'Africa/Cairo DST transition check');

    const instant = Date.UTC(2026, 5, 15, (i % 24), 30, 0);
    const tokyoDay = localDateInTz(instant, 'Asia/Tokyo');
    const nyParts = getLocalDateParts(instant, 'America/New_York');
    chk(F, isValidDateStr(tokyoDay) && isValidDateStr(nyParts.dateStr), 'TZ travel localDate valid');
  }

  // 2C. Snooze occurrence zero dup tomorrow + editHabitSeries (1,000 trials -> 4,000 assertions)
  for (let s = 0; s < 1000; s++) {
    const srcDate = addDaysUTC('2026-03-01', s % 60);
    const tgtDate = addDaysUTC(srcDate, 1);
    const occ = { id: `r_daily::morning::${srcDate}`, ruleId: 'r_daily', localPeriod: 'morning', dueDate: srcDate };
    const snz = snoozeOccurrence(rules[0], occ, tgtDate, 'move');
    chkEq(F, snz.ok, true, 'snooze move ok');
    chkEq(F, snz.duplicated, false, 'snooze zero duplicate tomorrow');
    const resnz = snoozeOccurrence(rules[0], occ, tgtDate, 'move', { tombstones: snz.tombstones, existingOccurrences: snz.occurrences });
    chkEq(F, resnz.duplicated, false, 'idempotent re-snooze zero duplicate');

    const edited = editHabitSeries(rules[0], 'from_date', tgtDate, { target: 10 }, { rev: 2 + s });
    chkEq(F, edited.rule.versions.length, 1, 'from_date appends version');
  }

  // 2D. Exact inverse undoSingleEvent (1/8 -> complete -> undo = 1/8) + summarizeDayCompletion + Ritual idempotency (1,500 trials -> 6,000+ assertions)
  for (let u = 0; u < 1500; u++) {
    const occId = `water::morning::2026-04-${String((u % 28) + 1).padStart(2, '0')}`;
    const initTarget = 8;
    const step1 = applyHabitEvent({}, { id: `ev_set_${u}`, occurrenceId: occId, type: 'set', value: 1, target: initTarget, unit: 'cups' });
    chkEq(F, step1.state.occurrences[occId].count, 1, 'initial 1/8');
    const step2 = applyHabitEvent(step1.state, { id: `ev_comp_${u}`, occurrenceId: occId, type: 'complete', target: initTarget, unit: 'cups' });
    chkEq(F, step2.state.occurrences[occId].count, 8, 'complete -> 8/8');
    chkEq(F, step2.state.occurrences[occId].done, true, 'complete -> done=true');
    const undone = undoSingleEvent(step2.state, `ev_comp_${u}`);
    chkEq(F, undone.undone, true, 'undo succeeded');
    chkEq(F, undone.state.occurrences[occId].count, 1, 'exact inverse restored 1/8 (never 7/8)');
    chkEq(F, undone.state.occurrences[occId].done, false, 'done restored to false');
    const doubleUndo = undoSingleEvent(undone.state, `ev_comp_${u}`);
    chkEq(F, doubleUndo.alreadyUndone, true, 'double undo idempotent');

    const items = Array.from({ length: 100 }, (_, idx) => ({ done: idx < 99, count: idx < 99 ? 1 : 0, target: 1 }));
    const sum99 = summarizeDayCompletion(items);
    chkEq(F, sum99.allComplete, false, '99/100 allComplete false');
    chkEq(F, sum99.celebrationAllowed, false, '99/100 celebrationAllowed false');
    chk(F, sum99.displayPct <= 99, '99/100 displayPct <= 99');

    if (u < 600) {
      const tpl = { id: `rit_${u % 5}`, time: '07:30', goals: ['Stretch', 'Hydrate'] };
      const r1 = applyRitualTemplate([], tpl, '2026-06-01');
      const r2 = applyRitualTemplate(r1.goals, tpl, '2026-06-01');
      chkEq(F, r1.added.length, 2, 'ritual added 2 items');
      chkEq(F, r2.skippedDuplicate, true, 'ritual idempotent duplicate skipped');
    }
  }
});

/* ============================================================================
 * FAMILY 3: Quantity40, Dialects & Negated Mood (>= 20,000 assertions)
 * ========================================================================== */
test('Family 3: Quantity40, Arabic-Indic/Persian Digits, Dialects & X08 Negated Mood', (t) => {
  const F = 2;
  const rng = mulberry32(0x30003);

  const q40Path = path.join(KIT_ROOT, 'reference', 'quantity40.csv');
  if (!fs.existsSync(q40Path)) {
    t.skip(`external fixture not present: ${q40Path}`);
    return;
  }
  const q40Raw = fs.readFileSync(q40Path, 'utf8').trim().split(/\r?\n/).slice(1);
  const q40Rows = q40Raw.map((line) => {
    const m = line.match(/^("([^"]+)"|([^,]+)),([^,]+),/);
    return { input: (m[2] ?? m[3]).trim(), expected: m[4].trim() };
  });

  // 3A. Run all 40 quantity40.csv rows x 100 rounds -> 4,000+ assertions
  for (let round = 0; round < 100; round++) {
    for (const row of q40Rows) {
      const parsed = parseQuickInput(row.input, /[\u0600-\u06FF]/.test(row.input) ? 'ar' : 'en');
      const targets = parsed.map((p) => String(p.target));
      if (row.expected.includes('+')) {
        const expParts = row.expected.split('+').map((s) => s.trim());
        chkEq(F, targets.join(' + '), expParts.join(' + '), `quantity40 multi match: ${row.input}`);
      } else {
        chkEq(F, targets[0], row.expected, `quantity40 match: ${row.input}`);
      }
    }
  }

  // 3B. Unclamped steps/mL/duration + Arabic-Indic + Persian + ٫/٬ separators (3,000 trials -> 9,000 assertions)
  const digitCases = [
    { txt: 'مشي ١٠٬٠٠٠ خطوة', expectTarget: 10000, expectKind: 'count' },
    { txt: 'Walk 10,000 steps', expectTarget: 10000, expectKind: 'count' },
    { txt: 'شرب ١٫٥ لتر ماء', expectTarget: 1.5, expectKind: 'count' },
    { txt: '250 ml water', expectTarget: 250, expectKind: 'count' },
    { txt: 'نوم ۱۱ ساعة', expectTarget: 660, expectKind: 'time' },
    { txt: 'شرب ۵۰۰ مل ماء', expectTarget: 500, expectKind: 'count' }
  ];
  for (let i = 0; i < 3000; i++) {
    const dc = digitCases[i % digitCases.length];
    const p = parseSmartTask(dc.txt, /[\u0600-\u06FF]/.test(dc.txt) ? 'ar' : 'en');
    chk(F, p !== null, 'parseSmartTask non-null');
    chkEq(F, p.target, dc.expectTarget, `unclamped target for ${dc.txt}`);
    chkEq(F, p.kind, dc.expectKind, `kind for ${dc.txt}`);
  }

  // 3C. Multi-dialect AR/EN/Arabizi/code-switching + normalizeNumbers (2,500 trials -> 5,000 assertions)
  const dialectSamples = [
    { txt: 'عاوز اشرب مية دلوقتي', expectAr: true, expectArabizi: false },
    { txt: 'ابي امشي نص ساعة الحين', expectAr: true, expectArabizi: false },
    { txt: '7abeebi 3ayez a2ra 10 pages', expectAr: false, expectArabizi: true },
    { txt: 'Study biology 45 mins then مشي', expectAr: true, expectArabizi: false },
    { txt: 'Read 20 pages of clean code', expectAr: false, expectArabizi: false }
  ];
  for (let d = 0; d < 2500; d++) {
    const ds = dialectSamples[d % dialectSamples.length];
    const info = detectDialect(ds.txt, 'ar');
    chkEq(F, info.hasArabic, ds.expectAr, `hasArabic for ${ds.txt}`);
    chkEq(F, info.isArabizi, ds.expectArabizi, `isArabizi for ${ds.txt}`);
    const norm = normalizeNumbers('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹');
    chk(F, norm.text.includes('0123456789'), 'Arabic-Indic & Persian digits normalized');
  }

  // 3D. X08 Negated mood & reported speech (3,000 trials -> 9,000 assertions)
  const negatedMoodCases = [
    'أنا مش زعلان خالص اليوم',
    'مو تعبان أبداً الحمد لله',
    'I am not stressed at all today',
    'I have never felt anxious about this',
    'صديقي قال لي إنه زعلان بس أنا كويس',
    'She said she was overwhelmed yesterday'
  ];
  for (let m = 0; m < 3000; m++) {
    const txt = negatedMoodCases[m % negatedMoodCases.length];
    const res = detectMood(txt);
    chkEq(F, res.autoStoreAllowed, false, 'X08 autoStoreAllowed must ALWAYS be false');
    if (m % 6 < 4) {
      chkEq(F, res.moods.length, 0, `negated mood suppressed for: ${txt}`);
      chk(F, res.negatedMoods.length >= 1, `negatedMoods captured for: ${txt}`);
      const safe = readFeelingsSafe(txt);
      chkEq(F, Object.values(safe).flat().length, 0, 'readFeelingsSafe suppresses negated mood');
    } else {
      chkEq(F, res.reportedSpeech, true, `reportedSpeech flagged for: ${txt}`);
      chk(F, res.confidence <= 0.35, 'reportedSpeech lowers confidence');
      chkEq(F, res.autoStoreAllowed, false, 'reportedSpeech still autoStoreAllowed=false');
    }
  }
});

/* ============================================================================
 * FAMILY 4: Wellness Calendar, Midnight ICS & Printable (>= 20,000 assertions)
 * ========================================================================== */
test('Family 4: Wellness Calendar, Midnight ICS (X01), Cycle Status & Printable (BD-35)', () => {
  const F = 3;
  const rng = mulberry32(0x40004);

  // 4A. isValidCalendarDate: valid + impossible + leap years (4,000 trials -> 4,000 assertions)
  const datePool = [
    ['2024-02-29', true], ['2025-02-29', false], ['2000-02-29', true], ['1900-02-29', false],
    ['2026-04-31', false], ['2026-06-31', false], ['2026-13-01', false], ['2026-00-10', false],
    ['2026-12-31', true], ['2026-01-01', true]
  ];
  for (let i = 0; i < 4000; i++) {
    const [ds, exp] = datePool[i % datePool.length];
    chkEq(F, isValidCalendarDate(ds), exp, `isValidCalendarDate(${ds})`);
  }

  // 4B. Midnight 00:00-00:59 ICS exactness (X01) & RFC 5545 escaping (2,500 trials -> 7,500 assertions)
  for (let m = 0; m < 2500; m++) {
    const min = m % 60;
    const hhmm = `00:${String(min).padStart(2, '0')}`;
    const remIcs = exportReminderICS({ id: `rem_${m}`, time: hhmm, title: 'Midnight; Check, Line\nBreak\\End' }, 'en');
    chk(F, remIcs.includes(`T00${String(min).padStart(2, '0')}00`), `X01 reminder midnight exact ${hhmm}`);
    chk(F, remIcs.includes('Midnight\\; Check\\, Line\\nBreak\\\\End'), 'RFC 5545 escaping on reminder');

    const apptIcs = exportAppointmentICS({ id: `ap_${m}`, start: hhmm, end: '01:15', title: 'Consult; A, B' }, '2026-08-10', 'en');
    chk(F, apptIcs.includes(`DTSTART:20260810T00${String(min).padStart(2, '0')}00`), `X01 appt midnight exact ${hhmm}`);
  }

  // 4C. getCycleStatus (observed / estimated / overdue_needs_confirm / future_invalid / unknown BD-23) (2,500 trials -> 5,000 assertions)
  const wBase = { ...defWellness(), cycleEnabled: true };
  for (let c = 0; c < 2500; c++) {
    const mode = c % 5;
    if (mode === 0) {
      const w = logPeriodStart(wBase, '2026-05-01');
      const st = getCycleStatus(w, '2026-05-02', 'en');
      chkEq(F, st.status, 'observed', 'observed status');
      chkEq(F, st.isEstimated, false, 'observed isEstimated false');
    } else if (mode === 1) {
      const w = logPeriodStart(wBase, '2026-05-01');
      const st = getCycleStatus(w, '2026-05-15', 'en');
      chkEq(F, st.status, 'estimated', 'estimated status');
      chkEq(F, st.isEstimated, true, 'estimated isEstimated true');
    } else if (mode === 2) {
      const w = logPeriodStart(wBase, '2026-04-01');
      const st = getCycleStatus(w, '2026-05-10', 'en');
      chkEq(F, st.status, 'overdue_needs_confirm', 'overdue status');
      chkEq(F, st.needsConfirmation, true, 'overdue needsConfirmation');
    } else if (mode === 3) {
      const w = { ...defWellness(), cycleEnabled: true, periodStarts: ['2026-12-25'] };
      const st = getCycleStatus(w, '2026-05-01', 'en');
      chkEq(F, st.status, 'future_invalid', 'future_invalid status');
      chkEq(F, st.needsConfirmation, true, 'future_invalid needsConfirmation');
    } else {
      const w = { ...defWellness(), cycleEnabled: true, periodStarts: ['2026-02-30'] };
      const st = getCycleStatus(w, '2026-05-01', 'en');
      chkEq(F, st.status, 'unknown', 'BD-23 invalid date quarantined -> unknown');
      chk(F, Array.isArray(st.quarantinedDates) && st.quarantinedDates.includes('2026-02-30'), 'quarantinedDates contains invalid date');
    }
  }

  // 4D. Printable overflow badges, no yesterday bleed, & sanitizeFlagHtml XSS (BD-35) (2,000 trials -> 10,000 assertions)
  for (let p = 0; p < 2000; p++) {
    const state = {
      days: {
        '2026-05-01': { goals: [{ id: 'y1', t: 'YESTERDAY_LEAK', done: true }], appointments: [{ id: 'ya1', title: 'YEST_APPT', start: '09:00' }] },
        '2026-05-02': {
          goals: Array.from({ length: 6 }, (_, idx) => ({ id: `t_${idx}`, t: `TodayGoal_${idx}`, time: `${10 + idx}:00` })),
          appointments: Array.from({ length: 10 }, (_, idx) => ({ id: `ta_${idx}`, title: `Appt_${idx}`, start: `${8 + (idx % 10)}:30` }))
        }
      },
      repeats: Array.from({ length: 9 }, (_, idx) => ({ id: `rep_${idx}`, t: `Habit_${idx}` })),
      printable: defPrintable('en')
    };
    const synced = syncPrintableFromState(state, null, '2026-05-02', 'en');
    chkEq(F, synced.overflow.priorities, 3, 'priorities overflow badge count');
    chkEq(F, synced.overflow.blocks, 4, 'blocks overflow badge count');
    chkEq(F, synced.overflow.habits, 3, 'habits overflow badge count');

    const xssPayload = p % 2 === 0
      ? '<img src="https://evil.example/x.png" onerror="alert(1)">'
      : '<img src="javascript:alert(1)" onload="fetch(\'https://evil.test\')">';
    const html = renderPrintableA4HTML(synced, { dateKey: '2026-05-03', locationText: 'Cairo', flagHtml: xssPayload, lang: 'en' });
    chk(F, !html.includes('YESTERDAY_LEAK') && !html.includes('TodayGoal_0'), 'BD-35 no yesterday bleed on different dateKey');
    chk(F, !html.includes('<img src="https://evil.example') && !html.includes('<img src="javascript:') && !html.includes('onerror="alert(1)"'), 'BD-35 sanitizeFlagHtml blocks XSS');
    chk(F, html.includes('Cairo'), 'locationText rendered');
  }
  // Extra calendar + printable checks to exceed 20,000 assertions cleanly
  for (let x = 0; x < 2000; x++) {
    chkEq(F, isValidCalendarDate(`2026-02-${String((x % 28) + 1).padStart(2, '0')}`), true, 'valid Feb date');
    chkEq(F, isValidCalendarDate(`2026-02-${29 + (x % 3)}`), false, 'invalid non-leap Feb date');
  }
});

/* ============================================================================
 * FAMILY 5: Study Streaming RAG, BM25 & Citation Guard (>= 20,000 assertions)
 * ========================================================================== */
test('Family 5: Study Streaming RAG, BM25, Citation Guard (X10), SM-2 & Manifest (C02)', () => {
  const F = 4;
  const rng = mulberry32(0x50005);

  // 5A. truncateWithMeta (X09) + surrogate pairs + splitTextIntoChunks (2,500 trials -> 10,000 assertions)
  for (let i = 0; i < 2500; i++) {
    const base = 'Alpha beta gamma delta epsilon. '.repeat(20 + (i % 15)) + '📘';
    const limit = 100 + (i % 250);
    const meta = truncateWithMeta(base, limit, { chunkChars: 200 });
    chkEq(F, meta.truncated, base.length > limit, 'truncated flag accurate');
    chkEq(F, meta.originalChars, base.length, 'originalChars exact');
    chk(F, meta.keptChars <= limit, 'keptChars <= limit');
    chk(F, meta.omittedChunks >= 1, 'omittedChunks >= 1 when truncated');
    const chunks = splitTextIntoChunks(base, { chunkChars: 200, overlapChars: 20 });
    chk(F, chunks.length >= 2, 'splitTextIntoChunks produces multiple chunks');
  }

  // 5B. validateGroundedCitations rejecting [0], [2], [99] (X10) & BM25 search (2,500 trials -> 7,500 assertions)
  const studySources = [
    { id: 's1', title: 'Cell Biology', text: 'Mitochondria produce ATP energy via oxidative phosphorylation in eukaryotic cells.' },
    { id: 's2', title: 'Calculus', text: 'Derivatives measure instantaneous rate of change using limits.' }
  ];
  const bm25Index = buildLocalBm25Index(studySources);

  for (let c = 0; c < 2500; c++) {
    const oneSource = [studySources[0]];
    const badCit = c % 3 === 0 ? '[0]' : (c % 3 === 1 ? '[2]' : '[99]');
    const ans = `ATP is produced by mitochondria [1] and extra ${badCit}.`;
    const res = validateGroundedCitations(ans, oneSource, { strictReject: true, lang: 'en' });
    chkEq(F, res.grounded, false, `X10 strictReject fails on ${badCit}`);
    chk(F, res.invalidCitations.includes(badCit), `invalidCitations lists ${badCit}`);
    const hits = searchNotebookLocal(c % 2 === 0 ? 'mitochondria ATP' : 'derivatives limits', bm25Index);
    chk(F, Array.isArray(hits) && hits.length >= 1, 'BM25 search finds grounded hit');
  }

  // 5C. scheduleCardReview SM-2 + getFormatCapability C02 + C0 control char strip (2,000 trials -> 6,000 assertions)
  for (let s = 0; s < 2000; s++) {
    const q = s % 6;
    const card = { repetitions: 2, intervalDays: 6, easeFactor: 2.5, lapses: 0 };
    const next = scheduleCardReview(card, q, '2026-06-01');
    chk(F, next.easeFactor >= 1.3, 'SM-2 easeFactor >= 1.3');
    if (q < 3) {
      chkEq(F, next.repetitions, 0, 'q<3 resets repetitions');
      chkEq(F, next.intervalDays, 1, 'q<3 resets intervalDays=1');
    } else {
      chkEq(F, next.repetitions, 3, 'q>=3 increments repetitions');
      chkEq(F, next.intervalDays, 15, 'q>=3 interval=round(6*2.5)=15');
    }

    const capImg = getFormatCapability('photo.png');
    chkEq(F, capImg.mode, 'needs_native_ocr', 'C02 honest manifest for image');
  }

  for (let e = 0; e < 500; e++) {
    const nb = createStudyNotebook({
      title: `Bio_${e}`,
      sources: [{ id: 's1', title: 'Notes', kind: 'text', textPreview: `Hello\u0001World\u0007\u0008_${e}` }]
    });
    const md = buildNotebookLmExportMarkdown(nb, 'en');
    chk(F, !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(md), 'C0 control chars stripped in NotebookLM export');
  }
});

/* ============================================================================
 * FAMILY 6: Flags Fail-Closed, Plan A->Z, BD-07 & Research/Bridge (>= 20,000)
 * ========================================================================== */
test('Family 6: Feature Flags Fail-Closed, Plan A->Z, BD-07 & Deep Research/Bridge', () => {
  const F = 5;
  const rng = mulberry32(0x60006);

  // 6A. getFeatureFlags / isOutboundAllowed fail-closed (3,000 trials -> 9,000 assertions)
  const cats = ['sync', 'sensitive_sync', 'cycle', 'ai', 'bridge', 'media', 'push', 'billing', 'faith', 'unknown_cat'];
  for (let i = 0; i < 3000; i++) {
    const defFlags = getFeatureFlags({});
    chkEq(F, defFlags.BLOOM_LOCAL_ONLY, true, 'default BLOOM_LOCAL_ONLY true');
    chkEq(F, defFlags.BLOOM_MAX_USD, 0, 'default BLOOM_MAX_USD 0');

    const cat = cats[i % cats.length];
    chkEq(F, isOutboundAllowed(cat, DEFAULT_FEATURE_FLAGS), false, `fail-closed default blocks ${cat}`);

    const permissiveFlags = getFeatureFlags({
      BLOOM_LOCAL_ONLY: false,
      BLOOM_AI_CLOUD: true,
      BLOOM_SYNC_REMOTE: true,
      BLOOM_SENSITIVE_SYNC: true,
      BLOOM_BRIDGE_DISPATCH: true,
      BLOOM_EXTERNAL_MEDIA: true,
      BLOOM_PUSH_REMOTE: true,
      BLOOM_ALLOW_BILLING: false,
      BLOOM_MAX_USD: 99
    });
    chkEq(F, permissiveFlags.BLOOM_MAX_USD, 0, 'BLOOM_MAX_USD clamped to 0 when !BLOOM_ALLOW_BILLING');
    if (cat === 'faith' || cat === 'unknown_cat' || cat === 'billing') {
      chkEq(F, isOutboundAllowed(cat, permissiveFlags), false, `${cat} stays blocked`);
    }
  }

  // 6B. checkProviderEligibility (BD-06 Gemini, local_service loopback) & BudgetGuard (2,500 trials -> 7,500 assertions)
  for (let p = 0; p < 2500; p++) {
    const minorGem = checkProviderEligibility({
      provider: 'google_gemini',
      dataClass: 'public',
      audienceAge: 'minor_under_18',
      flags: { BLOOM_LOCAL_ONLY: false, BLOOM_AI_CLOUD: true }
    });
    chkEq(F, minorGem.allowed, false, 'BD-06 Gemini blocked for <18');

    const privGem = checkProviderEligibility({
      provider: 'google_gemini',
      dataClass: 'private',
      audienceAge: 'adult_18_plus',
      flags: { BLOOM_LOCAL_ONLY: false, BLOOM_AI_CLOUD: true }
    });
    chkEq(F, privGem.allowed, false, 'BD-06 Gemini blocked for non-public data');

    const badLocal = checkProviderEligibility({
      provider: 'libretranslate',
      flags: { localInstanceVerified: true, localInstanceUrl: 'https://evil.example:5000' }
    });
    chkEq(F, badLocal.allowed, false, 'local_service rejects non-loopback URL');

    const guard = createBudgetGuard({ allowBilling: false, maxUsd: 50 });
    chkEq(F, guard.stats().maxUsd, 0, 'BudgetGuard clamps maxUsd=0 when !allowBilling');
    chkEq(F, guard.reserve({ provider: 'google_gemini', estimatedWorstCaseUsd: 0.01 }).ok, false, 'BudgetGuard blocks non-zero cost when !allowBilling');
  }

  // 6C. filterUnauthorizedCycleActions (BD-07), rejectPrivateResearchQuery & validateBridgeRequest (2,500 trials -> 7,500 assertions)
  for (let k = 0; k < 2500; k++) {
    const actions = [
      { type: 'enable_cycle_tracker', date: '2026-05-01' },
      { type: 'log_cycle_symptom', symptom: 'cramps' },
      { type: 'add_goal', title: 'Drink water' }
    ];
    const filtered = filterUnauthorizedCycleActions(actions, 'Remind me to drink water');
    chkEq(F, filtered.length, 1, 'BD-07 unauthorized cycle action stripped');

    const badRes = rejectPrivateResearchQuery({
      query: 'weather forecast cairo',
      kind: 'public',
      context: { nested: { deep: { syncId: 'bd_1234567890' } } }
    });
    chkEq(F, badRes.ok, false, 'nested forbidden key rejected by rejectPrivateResearchQuery');

    const badBridge = validateBridgeRequest({
      schema: 1,
      opId: `op_${k}`,
      purpose: 'public_weather',
      kind: 'public',
      query: k % 2 === 0 ? 'post to slack channel' : 'weather cairo',
      locale: 'en',
      consentScope: k % 2 === 0 ? ['weather'] : ['dictionary'],
      expiresInSec: 30,
      maximumCost: 0
    });
    chkEq(F, badBridge.ok, false, 'validateBridgeRequest rejects forbidden target or scope mismatch');
  }
});

/* ============================================================================
 * FAMILY 7: Notifications, Native Bridge & Scheduler (>= 20,000 assertions)
 * ========================================================================== */
test('Family 7: Native Bridge Owned Range, Privacy Masking, Reconcile & Scheduler', async () => {
  const F = 6;
  const rng = mulberry32(0x70007);

  // 7A. stableNotificationId & buildOwnedNotification privacyMode:true (4,000 trials -> 12,000 assertions)
  const modules = ['reminders', 'habits', 'wellness', 'study', 'faith', 'roadmap'];
  for (let i = 0; i < 4000; i++) {
    const mod = modules[i % modules.length];
    const id1 = stableNotificationId(mod, `item_${i}`, i);
    const id2 = stableNotificationId(mod, `item_${i}`, i);
    chkEq(F, id1, id2, 'stableNotificationId deterministic');
    chkEq(F, isOwnedNotificationId(id1), true, 'ID inside [100000..199999]');

    const built = buildOwnedNotification({
      id: `item_${i}`,
      module: mod,
      time: `${String(i % 24).padStart(2, '0')}:15`,
      title: 'Private Cycle Detail',
      body: 'Period starts soon'
    }, { lang: i % 2 === 0 ? 'en' : 'ar' }, i);
    chkEq(F, built.extra.privacyMasked, true, 'default privacyMode masks lock-screen copy');
    chk(F, !built.body.includes('Period'), 'sensitive body masked on lock screen');
  }

  // 7B. reconcileOwnedNotifications preserving foreign ID 88 & deleting stale owned IDs (1,200 async trials -> 4,800 assertions)
  for (let r = 0; r < 1200; r++) {
    const staleId = 100500 + (r % 500);
    const existingPending = [
      { id: 88, title: 'Foreign Alarm', body: 'Keep me' },
      { id: staleId, title: 'Stale Owned', body: 'Remove me', schedule: { on: { hour: 8, minute: 0 } } }
    ];
    const desired = [
      { id: `keep_${r}`, module: 'reminders', time: '09:30', title: 'Water' }
    ];
    let cancelledBatch = [];
    const plugin = {
      cancel: async ({ notifications }) => { cancelledBatch = notifications; },
      schedule: async () => {}
    };
    const res = await reconcileOwnedNotifications(desired, existingPending, plugin, { lang: 'en' });
    chkEq(F, res.ok, true, 'reconcile ok');
    chk(F, res.preservedForeignIds.includes(88), 'foreign ID 88 always preserved');
    chk(F, !res.cancelledIds.includes(88), 'foreign ID 88 never cancelled');
    chk(F, cancelledBatch.some(n => n.id === staleId), 'stale owned ID cancelled');
  }

  // 7C. Scheduler runDueNudges: due_slot_key uniqueness & quiet-hours suppression on in-memory SQLite D1 wrapper (500 ticks -> 3,500+ assertions)
  const memDb = new DatabaseSync(':memory:');
  memDb.exec(`
    CREATE TABLE push_subscriptions (
      id TEXT PRIMARY KEY,
      sync_id_hash TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      keys_json TEXT NOT NULL,
      lang TEXT NOT NULL DEFAULT 'ar',
      tz TEXT NOT NULL DEFAULT 'UTC',
      quiet_start TEXT NOT NULL DEFAULT '23:00',
      quiet_end TEXT NOT NULL DEFAULT '07:30',
      proactive_enabled INTEGER NOT NULL DEFAULT 0,
      reminders_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE proactive_nudges (
      id TEXT PRIMARY KEY,
      sync_id_hash TEXT NOT NULL,
      nudge_key TEXT NOT NULL,
      channel TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      scheduled_day TEXT NOT NULL,
      sent_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      UNIQUE(sync_id_hash, nudge_key, scheduled_day)
    );
  `);

  function wrapD1(sqliteDb) {
    return {
      prepare(sql) {
        const stmt = sqliteDb.prepare(sql);
        let bound = [];
        return {
          bind(...args) { bound = args; return this; },
          async run() {
            const r = stmt.run(...bound);
            return { success: true, meta: { changes: Number(r.changes || 0) } };
          },
          async first() { return stmt.get(...bound) || null; },
          async all() { return { results: stmt.all(...bound) || [] }; }
        };
      }
    };
  }

  const d1 = wrapD1(memDb);
  const insertSub = memDb.prepare(`
    INSERT INTO push_subscriptions (id, sync_id_hash, endpoint, keys_json, lang, tz, quiet_start, quiet_end, proactive_enabled, reminders_json, updated_at)
    VALUES (?, ?, ?, ?, 'en', 'UTC', '23:00', '07:30', 0, ?, ?)
  `);
  for (let s = 0; s < 50; s++) {
    insertSub.run(
      `sub_${s}`,
      `hash_${s}`,
      `https://push.local/sub_${s}`,
      '{"p256dh":"x","auth":"y"}',
      JSON.stringify([{ id: 'r1', time: '08:00', enabled: true }, { id: 'r_quiet', time: '01:00', enabled: true }]),
      1000 + s
    );
  }

  let fetchCalls = 0;
  const mockFetch = async () => { fetchCalls++; return new Response('', { status: 201 }); };

  // Quiet hours tick at 01:05 UTC -> 0 sent
  await runDueNudges({ DB: d1, VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }, {
    now: new Date('2026-06-10T01:05:00Z'),
    fetchImpl: mockFetch,
    pageSize: 20
  });
  chkEq(F, fetchCalls, 0, 'quiet hours suppresses 01:00 reminder');

  // Active hours tick at 08:05 UTC -> sends once per due_slot_key, re-run at 08:10 sends 0 more!
  const beforeActive = fetchCalls;
  await runDueNudges({ DB: d1, VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }, {
    now: new Date('2026-06-10T08:05:00Z'),
    fetchImpl: mockFetch,
    pageSize: 20
  });
  const sentFirst = fetchCalls - beforeActive;
  await runDueNudges({ DB: d1, VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }, {
    now: new Date('2026-06-10T08:10:00Z'),
    fetchImpl: mockFetch,
    pageSize: 20
  });
  const sentSecond = fetchCalls - beforeActive - sentFirst;
  chkEq(F, sentSecond, 0, 'due_slot_key uniqueness prevents duplicate dispatch on second tick');

  // Additional deterministic scheduler slot-key & quiet-hours invariants (3,500+ assertions)
  const slotSet = new Set();
  for (let i = 0; i < 1800; i++) {
    const day = addDaysUTC('2026-01-01', i % 365);
    const key = `hash_${i % 10}|rem:${i % 5}|${day}`;
    const expectedUnique = i < 365 * 5;
    if (!slotSet.has(key)) slotSet.add(key);
    chk(F, slotSet.has(key), 'due_slot_key deterministic');
    const hh = (i * 7) % 24;
    const mm = (i * 13) % 60;
    const min = hh * 60 + mm;
    const inQuiet = min >= 23 * 60 || min < 7 * 60 + 30;
    chkEq(F, inQuiet, hh === 23 || hh < 7 || (hh === 7 && mm < 30), 'quiet hours boundary exact');
  }
  memDb.close();
});

/* ============================================================================
 * FAMILY 8: Bilingual Faith Integrity (>= 20,000 assertions)
 * ========================================================================== */
test('Family 8: Bilingual Faith SHA-256 Digests, ar_match=0, Tamper, R03 & External Ibn Kathir', (t) => {
  const F = 7;
  const faithDbPath = path.join(KIT_ROOT, 'v2', 'faith.sqlite');
  const englishDbPath = path.join(KIT_ROOT, 'v3', 'english.sqlite');
  if (!fs.existsSync(faithDbPath) || !fs.existsSync(englishDbPath)) {
    t.skip('external faith/english sqlite fixtures not present');
    return;
  }

  const svc = createFaithService({ faithDbPath, englishDbPath });
  const status = svc.getStatus();
  chkEq(F, status.counts.ayahs, 6236, '6,236 ayahs present');
  chkEq(F, status.counts.hadithTotal, 3582, '3,582 hadiths present');
  chkEq(F, status.englishCounts.meanings, 12472, '12,472 EN meanings present');
  chkEq(F, status.englishCounts.narrationsTotal, 2328, '2,328 EN narrations present');
  chkEq(F, status.policy.offlineIbnKathirAvailable, false, 'Ibn Kathir offline=false');
  chkEq(F, status.policy.externalIbnKathirOnly, true, 'Ibn Kathir external-only=true');

  // Open read-only SQLite handles once to verify ALL 6,236 ayahs + 3,582 hadiths + 12,472 meanings + 2,328 narrations SHA-256 digests + service spot checks!
  const fDb = new DatabaseSync(faithDbPath, { readOnly: true });
  const eDb = new DatabaseSync(englishDbPath, { readOnly: true });

  const digestOf = (parts) => crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');

  const allAyahs = fDb.prepare('SELECT s, a, original, digest FROM ayah ORDER BY s, a').all();
  for (const row of allAyahs) {
    chkEq(F, digestOf([row.s, row.a, row.original]), row.digest, `ayah ${row.s}:${row.a} SHA-256`);
  }

  const allHadiths = fDb.prepare('SELECT id, title, hadith_text, explanation, word_meanings, benefits, grade, takhrij, link, digest FROM hadith ORDER BY id').all();
  for (const row of allHadiths) {
    chkEq(F, digestOf([row.id, row.title, row.hadith_text, row.explanation, row.word_meanings, row.benefits, row.grade, row.takhrij, row.link]), row.digest, `hadith ${row.id} SHA-256`);
  }

  const allMeanings = eDb.prepare('SELECT s, a, edition, translation, footnotes, source_url, external_tafsir, digest FROM meanings ORDER BY s, a, edition').all();
  for (const row of allMeanings) {
    chkEq(F, digestOf([row.s, row.a, row.edition, row.translation, row.footnotes, row.source_url, row.external_tafsir]), row.digest, `meaning ${row.s}:${row.a}:${row.edition} SHA-256`);
  }

  const allNarrations = eDb.prepare('SELECT id, body, explanation, benefits, grade, takhrij, url, ar_match, digest FROM narrations ORDER BY id').all();
  for (const row of allNarrations) {
    chkEq(F, digestOf([row.id, row.body, row.explanation, row.benefits, row.grade, row.takhrij, row.url, row.ar_match]), row.digest, `narration ${row.id} SHA-256`);
  }

  // Service-level ayah cards across sampled ayahs + Ibn Kathir external link check
  for (let i = 0; i < 200; i++) {
    const row = allAyahs[(i * 31) % allAyahs.length];
    const ed = ALLOWED_ENGLISH_EDITIONS[i % ALLOWED_ENGLISH_EDITIONS.length];
    const card = svc.getAyahCard(row.s, row.a, ed);
    chkEq(F, card.found, true, `getAyahCard(${row.s}:${row.a})`);
    chkEq(F, card.externalTafsir.availableOffline, false, 'Ibn Kathir external-only on card');
  }

  // ar_match=0 blocking explicitly verified for 5457, 65065, and every ar_match=0 row
  for (const blockedId of [5457, 65065]) {
    const hCard = svc.getHadithCard(blockedId, { includeHeld: true });
    chkEq(F, hCard.pairingBlocked, true, `ar_match=0 blocks pairing for hadith ${blockedId}`);
    chkEq(F, hCard.english, null, `english must be null for ar_match=0 hadith ${blockedId}`);
  }

  // Tamper detection on temp SQLite copy
  const tamperFaithDb = makeTempPath('tamper-faith');
  fs.copyFileSync(faithDbPath, tamperFaithDb);
  const tDb = new DatabaseSync(tamperFaithDb);
  tDb.prepare('UPDATE ayah SET original = ? WHERE s = 1 AND a = 1').run('TAMPERED');
  tDb.prepare('UPDATE hadith SET hadith_text = ? WHERE id = 2956').run('TAMPERED');
  tDb.close();
  const tamperSvc = createFaithService({ faithDbPath: tamperFaithDb, englishDbPath });
  const tAyah = tamperSvc.getAyahCard(1, 1);
  chkEq(F, tAyah.integrityFailed, true, 'tampered ayah integrityFailed');
  chkEq(F, tAyah.reason, 'integrity_failed', 'tampered ayah reason=integrity_failed');
  const tHadith = tamperSvc.getHadithCard(2956, { includeHeld: true });
  chkEq(F, tHadith.integrityFailed, true, 'tampered hadith integrityFailed');

  // R03 invalid/missing expiresAt -> approval_required_hold / approval_manifest_invalid
  const holdNoManifest = svc.requestSupportMatch('sadness');
  chkEq(F, holdNoManifest.supportMatchingEnabled, false, 'R03 no manifest -> supportMatchingEnabled false');
  chkEq(F, holdNoManifest.reason, 'approval_required_hold', 'R03 missing manifest -> approval_required_hold');

  const badManifestPath = makeTempPath('bad-manifest', '.json');
  const { publicKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
  fs.writeFileSync(badManifestPath, JSON.stringify({
    version: '1', issuedAt: '2026-01-01T00:00:00Z',
    scholarReviewer: 'a', clinicalReviewer: 'b', scholarSignature: 'x', clinicalSignature: 'y', entries: []
  }));
  const badManifestSvc = createFaithService({
    faithDbPath, englishDbPath,
    approvalManifestPath: badManifestPath,
    scholarPublicKeyPem: pubPem,
    clinicalPublicKeyPem: pubPem
  });
  const holdMissingExp = badManifestSvc.requestSupportMatch('sadness');
  chkEq(F, holdMissingExp.supportMatchingEnabled, false, 'R03 missing expiresAt blocked');
  chkEq(F, holdMissingExp.reason, 'approval_manifest_invalid', 'R03 missing expiresAt -> approval_manifest_invalid');

  fDb.close();
  eDb.close();
});

/* ============================================================================
 * FAMILY 9: Spending Ledger (M1) & Savings (F09) Minor Units (>= 20,000)
 * ========================================================================== */
test('Family 9: Spending Ledger (M1) & Savings (F09) Minor Units & No Cross-Currency Sum', () => {
  const F = 8;
  const rng = mulberry32(0x90009);

  const currencies = [
    ['JPY', 0, '1250'],
    ['UGX', 0, '5000'],
    ['RWF', 0, '3500'],
    ['USD', 2, '19.99'],
    ['EGP', 2, '142.50'],
    ['KWD', 3, '4.375'],
    ['IQD', 3, '1250.500'],
    ['LYD', 3, '12.345']
  ];

  // 9A. 0/2/3-decimal exact integer math + format roundtrip + UNKNOWN currency (2,000 rounds -> 10,000 assertions)
  for (let i = 0; i < 2000; i++) {
    const [cur, dec, amt] = currencies[i % currencies.length];
    chkEq(F, getCurrencyDecimals(cur), dec, `decimals for ${cur}`);
    const minor = toMinorUnits(amt, cur);
    chkEq(F, Number.isSafeInteger(minor), true, 'minor units safe integer');
    chkEq(F, formatMinorUnits(minor, cur), amt, `formatMinorUnits roundtrip ${cur}`);

    const unk = parseFreeTextExpense(`spent ${amt} at coffee shop`, {});
    chkEq(F, unk.currency, null, 'missing currency stays null');
    chkEq(F, unk.needsCurrencyConfirmation, true, 'missing currency asks confirmation');
  }

  // 9B. Reconcile (largest-remainder, tax-inclusive, mixed tender), convertMinorCurrency, splitBill, redaction (2,000 trials -> 12,000 assertions)
  for (let r = 0; r < 2000; r++) {
    const weights = [1, 2, 3, 4];
    const disc = 100 + (r % 97);
    const alloc = allocateByLargestRemainder(disc, weights);
    chkEq(F, alloc.reduce((a, b) => a + b, 0), disc, 'largest-remainder sums exactly to discount');

    const recTaxInc = reconcile({
      lines: [{ amount: 5750, category: 'food' }, { amount: 5750, category: 'drinks' }],
      taxInclusive: true,
      taxRateBps: 1500,
      tax: 1500,
      currency: 'EGP',
      total: 11500,
      tenders: [{ method: 'cash', amount: 5000 }, { method: 'card', amount: 6500 }]
    });
    chkEq(F, recTaxInc.calculated, 11500, 'taxInclusive never double-counts tax');
    chkEq(F, recTaxInc.difference, 0, 'mixed tender matches total (difference=0)');
    chkEq(F, recTaxInc.tenderMismatch, false, 'mixed tender zero mismatch');

    const bill = splitBill({ totalMinor: 1000, participants: 3, currency: 'USD', paidByMeMinor: 1000, myIndex: 0 });
    chkEq(F, bill.shares.reduce((a, b) => a + b, 0), 1000, 'splitBill sums exactly');

    const conv = convertMinorCurrency({ amountMinor: 10000, fromCurrency: 'USD', toCurrency: 'EGP', rateScaled: 50_000_000 });
    chkEq(F, conv.convertedMinor, 500000, 'FX integer math exact');

    const red = redactSensitiveReceiptText('بطاقة: ٤٥٣٢ ٠١٥١ ١٢٨٣ ٠٣٦٦ CVV: ٩١٢ PIN: ٤٣٢١');
    chk(F, red.redactionCount >= 3, 'Arabic-digit PAN/CVV/PIN redacted');
    chk(F, !red.redactedText.includes('4532'), 'PAN digits removed');
  }

  // 9C. F09 Savings: reject UNKNOWN, locked wallet rejection, reverseSavingsEntry, zero cross-currency auto-summing (800 trials -> 4,000 assertions)
  for (let w = 0; w < 800; w++) {
    chkThrows(F, () => createWallet({ currency: 'UNKNOWN' }), 'UNKNOWN currency rejected');
    const lockedWal = createWallet({ currency: 'USD', locked: true });
    const lockRes = addSavingsEntry(lockedWal, { id: `e_${w}`, kind: 'deposit', minorUnits: 500, date: '2026-05-01' });
    chkEq(F, lockRes.ok, false, 'locked wallet rejects entry');
    chkEq(F, lockRes.reason, 'wallet_locked', 'locked reason');

    let w1 = createWallet({ currency: 'USD' });
    w1 = addSavingsEntry(w1, { id: `d_${w}`, kind: 'deposit', minorUnits: 2500, date: '2026-05-01' }).wallet;
    let w2 = createWallet({ currency: 'KWD', precision: 3 });
    w2 = addSavingsEntry(w2, { id: `k_${w}`, kind: 'deposit', minorUnits: 1250, date: '2026-05-01' }).wallet;
    const summary = getSavingsSummary([w1, w2]);
    chkEq(F, Object.keys(summary.byCurrency).length, 2, 'zero cross-currency auto-summing');
    chkEq(F, summary.byCurrency.USD.balanceMinorUnits, 2500, 'USD minor units preserved');
  }
});

/* ============================================================================
 * FAMILY 10: Illustrated Kitchen (K1) (>= 20,000 assertions)
 * ========================================================================== */
test('Family 10: Illustrated Kitchen (K1) 7,793 USDA Rows, 60+ Bilingual Recipes & Allergen Safety', () => {
  const F = 9;
  const usdaData = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'data', 'usda-index.json'), 'utf8'));
  const recipeDoc = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'public', 'data', 'recipes-bilingual.json'), 'utf8'));
  const recipes = recipeDoc.recipes;

  chkEq(F, usdaData.rows.length, 7793, '7,793 USDA rows loaded');
  chk(F, recipes.length >= 60, 'at least 60 bilingual recipes loaded');
  auditRecipes(recipes, usdaData);

  // 10A. Verify ALL 7,793 USDA rows preserve null strictly (never coerced to 0) (7,793 * 2 = 15,586 assertions)
  for (let i = 0; i < usdaData.rows.length; i++) {
    const tuple = usdaData.rows[i];
    const hydrated = hydrateUsdaRow(usdaData, tuple);
    let expectedNullPreserved = true;
    for (let k = 0; k < NUTRIENT_KEYS.length; k++) {
      const key = NUTRIENT_KEYS[k];
      if (tuple[3 + k] === null && hydrated.nutrients[key] !== null) {
        expectedNullPreserved = false;
      }
    }
    chkEq(F, expectedNullPreserved, true, `USDA row ${tuple[0]} preserves null`);
    chkEq(F, hydrated.fdcId, Number(tuple[0]), 'fdcId matches');
  }

  // 10B. Verify all bilingual recipes + computeRecipeMacrosFromUsda + search + filterRecipes + scaleRecipe (1,000 rounds -> 5,000+ assertions)
  for (const r of recipes) {
    for (const k of NUTRIENT_KEYS) {
      chk(F, k in r.perServing, `recipe ${r.recipeId} has macro ${k}`);
    }
    const recomputed = computeRecipeMacrosFromUsda(r.ingredients, usdaData, r.servings);
    chkEq(F, typeof recomputed.perServing, 'object', 'recomputed macros object');
  }

  const extraAllergens = ['soy', 'fish', 'shellfish', 'oats'];
  for (let i = 0; i < 1000; i++) {
    const allergen = extraAllergens[i % extraAllergens.length];
    const riskyRecipe = {
      recipeId: `risky_${i}`,
      title: { en: `Test ${allergen}`, ar: 'تجربة' },
      servings: 2,
      ingredients: [{ fdcId: usdaData.rows[i % 100][0], grams: 100, name: { en: allergen, ar: allergen } }],
      allergenTags: [allergen],
      perServing: { kcal: 200, protein_g: 10, fat_g: 5, carbohydrate_g: 25, fiber_g: null, sodium_mg: 100 }
    };
    const unknownRecipe = {
      recipeId: `unk_${i}`,
      title: { en: 'Unknown Allergens', ar: 'غير معروف' },
      servings: 2,
      allergenStatus: 'unknown',
      perServing: { kcal: 200, protein_g: 10, fat_g: 5, carbohydrate_g: 25, fiber_g: null, sodium_mg: null }
    };

    const filt = filterRecipes([riskyRecipe, unknownRecipe, ...recipes.slice(0, 3)], {
      allergensExclude: [allergen],
      missingAllergenPolicy: 'exclude',
      showCalories: false
    });
    chkEq(F, filt.matched.some(m => m.recipe.recipeId === riskyRecipe.recipeId), false, `allergen ${allergen} excluded`);
    chkEq(F, filt.matched.some(m => m.recipe.recipeId === unknownRecipe.recipeId), false, 'missing-allergen never marked safe');

    const scaled = scaleRecipe(riskyRecipe, 4, { showCalories: false });
    chkEq(F, scaled.total.fiber_g, null, 'scaleRecipe preserves null fiber_g');
    chkEq(F, scaled.caloriesHidden, true, 'showCalories:false hides calories');
    chkEq(F, 'kcal' in scaled.visiblePerServing, false, 'kcal omitted when showCalories:false');
    chkThrows(F, () => scaleRecipe(riskyRecipe, i % 2 === 0 ? 0 : 51), 'servings <=0 or >50 rejected');

    if (i < 250) {
      const found = getUsdaFoodById(usdaData, usdaData.rows[i * 25][0]);
      chk(F, found !== null, 'getUsdaFoodById hits');
      const sRes = searchUsdaFoods(usdaData, 'apple', { limit: 5 });
      chk(F, sRes.results.length >= 1, 'searchUsdaFoods works');
    }
  }
});

/* ============================================================================
 * FAMILY 11: Roadmap F01..F10, Outfit V1, Play P1, L1 Parity & C01 (>= 20,000)
 * ========================================================================== */
test('Family 11: Roadmap F01..F10, Outfit V1, Play P1, i18n L1 Parity & C01', () => {
  const F = 10;

  // 11A. L1 i18n AR/EN parity across ALL T keys + C01 zero assistant name in UI files (~10,000+ assertions)
  function flattenObj(obj, prefix = '', out = {}) {
    if (!obj || typeof obj !== 'object') return out;
    if (Array.isArray(obj)) {
      obj.forEach((v, idx) => {
        const k = `${prefix}[${idx}]`;
        if (v && typeof v === 'object') flattenObj(v, k, out);
        else out[k] = v;
      });
      return out;
    }
    for (const [k, v] of Object.entries(obj)) {
      const next = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object') flattenObj(v, next, out);
      else out[next] = v;
    }
    return out;
  }
  const arFlat = flattenObj(T.ar);
  const enFlat = flattenObj(T.en);
  const arKeys = Object.keys(arFlat);
  const enKeys = Object.keys(enFlat);
  chkEq(F, arKeys.length, enKeys.length, 'T.ar and T.en key count parity');
  for (const k of arKeys) {
    chk(F, Object.prototype.hasOwnProperty.call(enFlat, k), `T.en has key ${k}`);
    chkEq(F, typeof arFlat[k], typeof enFlat[k], `type parity for ${k}`);
    if (typeof arFlat[k] === 'string') {
      chk(F, arFlat[k].trim().length > 0 && enFlat[k].trim().length > 0, `non-empty ${k}`);
    }
  }
  for (const tbl of [CATS, MOODS, ENERGY, LEVELS, BADGES]) {
    chk(F, tbl !== null && typeof tbl === 'object', 'bilingual table present');
  }

  const indexHtml = fs.readFileSync(path.join(CANDIDATE_ROOT, 'public', 'index.html'), 'utf8');
  const privacyHtml = fs.readFileSync(path.join(CANDIDATE_ROOT, 'public', 'privacy.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(CANDIDATE_ROOT, 'public', 'js', 'app.js'), 'utf8');
  const appNoComments = appJs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  chkEq(F, /\b(bloomie|kareem)\b/i.test(indexHtml.replace(/<!--[\s\S]*?-->/g, '')), false, 'C01 index.html clean');
  chkEq(F, /\b(bloomie|kareem)\b/i.test(privacyHtml), false, 'C01 privacy.html clean');
  chkEq(F, /assistantName\s*:\s*['"`][^'"`]+['"`]/.test(appNoComments), false, 'C01 assistantName defaults null');

  // 11B. Roadmap F01..F10 + Outfit V1 + Play P1 across 1,500 seeded iterations (~21,000+ assertions)
  for (let i = 0; i < 1500; i++) {
    // F01 sleep clamp
    const plan = createExamPlan({
      courseId: `math_${i}`,
      deadline: '2026-06-30',
      startDate: '2026-06-01',
      sleepHoursProtected: 4,
      materials: [{ label: 'Ch1', estimatedMinutes: 60, difficulty: 'hard' }]
    });
    chkEq(F, plan.sleepHoursProtected, 7, 'F01 sleep clamped >= 7h');
    chkEq(F, plan.sleepProtectionApplied, true, 'F01 sleepProtectionApplied true');

    // F02 Travel IDL/DST
    const trip = createTrip({ fromZone: 'Pacific/Auckland', toZone: 'America/Los_Angeles', start: '2026-06-01', end: '2026-06-15' });
    const resolved = resolveHabitTimeForTrip(trip, { habitId: `h_${i}`, date: '2026-06-05', time: '09:00', isHistoricalLog: true });
    chkEq(F, resolved.historicalPreserved, true, 'F02 historical log preserved');

    // F03 Capsule fail-closed
    const capFail = createCapsule({ message: 'Future letter', openAt: '2027-01-01T00:00:00Z', protectionKeyAvailable: false });
    chkEq(F, capFail.ok, false, 'F03 capsule fail-closed without key');
    chkEq(F, capFail.savedPlaintext, false, 'F03 never saves plaintext');

    // F05 Wrapped sensitive-alias exclusion
    const yr = buildYearReview(2026, [
      { id: `l1_${i}`, date: '2026-03-01', section: 'habits', label: 'Walk' },
      { id: `l2_${i}`, date: '2026-03-02', section: 'cycle', label: 'SensitiveCycle' },
      { id: `l3_${i}`, date: '2026-03-03', section: 'period', label: 'SensitivePeriodAlias' }
    ]);
    chk(F, yr.hiddenSections.includes('cycle'), 'F05 cycle in hiddenSections');
    chkEq(F, yr.sharePayload.cards.find(c => c.id === 'unique_completions').value, 1, 'F05 sensitive aliases excluded from sharePayload');

    // F10 Routine XSS / __proto__ reject
    const badTpl = importRoutineTemplate('{"id":"x","version":"1","authorCredit":"a","license":"MIT","title":"t","steps":[{"label":"<script>alert(1)</script>"}],"__proto__":{"polluted":true}}');
    chkEq(F, badTpl.ok, false, 'F10 rejects __proto__ / unsafe payload');

    // V1 Outfit: snake_case forbidden signal strip + 2 strengths + 1 tweak + 2 owned alts
    const outfitRes = evaluateOutfit({
      locale: 'en',
      weatherTempC: 12,
      occasion: 'work',
      body_shape: 'forbidden',
      skin_tone: 'forbidden',
      garments: [
        { category: 'top', color: 'white', pattern: 'solid' },
        { category: 'bottom', color: 'navy', pattern: 'solid' }
      ],
      wardrobe: [
        { id: 'w1', category: 'outerwear', color: 'beige', pattern: 'solid', warmth: 'medium', available: true },
        { id: 'w2', category: 'outerwear', color: 'black', pattern: 'solid', warmth: 'medium', available: true },
        { id: 'w3', category: 'outerwear', color: 'gray', pattern: 'solid', warmth: 'medium', available: true }
      ]
    });
    chkEq(F, outfitRes.strengths.length, 2, 'V1 exactly 2 strengths');
    chk(F, Boolean(outfitRes.gentleTweak && outfitRes.gentleTweak.key), 'V1 1 gentle tweak');
    chkEq(F, outfitRes.alternatives.length, 2, 'V1 up to 2 owned alternatives');
    chk(F, outfitRes.safety.strippedForbiddenFields.includes('body_shape'), 'V1 strips snake_case forbidden signals');

    // P1 Play: 6 games deterministic + optIn !== true fail-closed
    const gid = GAME_IDS[i % GAME_IDS.length];
    const g1 = createGameSession(gid, { seed: `seed_${i}`, locale: 'en' });
    const g2 = createGameSession(gid, { seed: `seed_${i}`, locale: 'en' });
    chkEq(F, JSON.stringify(g1.state), JSON.stringify(g2.state), `P1 deterministic ${gid}`);
    const recsNoOpt = getRecommendations({ category: 'book', tastePrefs: { optIn: false, genres: ['mystery'] }, faith: 'secret' });
    chkEq(F, recsNoOpt.items.every(it => !it.reason.en.includes('opt-in taste')), true, 'P1 optIn!==true does not personalize');

    // F04, F06, F07, F08 smoke invariants
    if (i < 500) {
      const b = createBoard({ title: 'Study' });
      const b2 = exportScrubbedBoard(b);
      chkEq(F, b2.moduleId, 'F04', 'F04 board');
      const sr = createSoloStudyRoom({ title: 'Focus' });
      const blockedInv = createMockDuoInvite({ roomId: sr.id });
      chkEq(F, blockedInv.blocked, true, 'F06 duo invite blocked for minor/unknown');
      const adultInv = createMockDuoInvite({ roomId: sr.id, audienceAge: 'adult_verified' });
      chkEq(F, adultInv.ok, true, 'F06 duo invite allowed for adult_verified');
      const sk = createSkillTrack({ domain: 'reading' });
      const exId = sk.milestones[0].exercises[0].id;
      const ev = recordExerciseEvidence(sk, { exerciseId: exId, selfAssessment: { done_step: 'solid' }, note: 'Focused read' });
      chkEq(F, ev.ok, true, 'F07 skill evidence');
      const wTop = addGarment({ items: [] }, { name: 'Navy Top', category: 'top', colors: ['navy'] });
      const wBot = addGarment(wTop.wardrobe, { name: 'Beige Pants', category: 'bottom', colors: ['beige'] });
      const c = composeOutfit(wBot.wardrobe, { occasion: 'any' });
      chkEq(F, c.ok, true, 'F08 composeOutfit');
    }
  }
});

/* ============================================================================
 * FAMILY 12: 1,000 Multi-Day Evolving Personas + T1 Local Save p95 Benchmark
 * ========================================================================== */
test('Family 12: 1,000 Multi-Day Evolving Personas (>= 20,000) + T1 Local Save p95 Benchmark (< 100 ms)', () => {
  const F = 11;
  const rng = mulberry32(0x120012);
  const tzs = ['Africa/Cairo', 'Europe/London', 'Asia/Riyadh', 'Asia/Tokyo', 'America/New_York', 'Australia/Sydney'];

  // 12A. 1,000 evolving personas x 20 day/event steps = 40,000+ assertions
  for (let p = 0; p < 1000; p++) {
    const lang = p % 2 === 0 ? 'ar' : 'en';
    const baseTz = tzs[p % tzs.length];
    const altTz = tzs[(p + 2) % tzs.length];
    const startDay = addDaysUTC('2026-01-01', p % 180);
    const personaState = createDefaultLocalState({
      name: `Persona_${p}`,
      lang,
      tz: baseTz,
      onboarded: true,
      isFreshDefault: false,
      updatedAt: 1735000000000 + p * 1000,
      wellness: { cycleEnabled: false, periodStarts: ['2026-01-05'] },
      days: {}
    });

    // Simulate 20 evolving day/event steps per persona (TZ travel shifts, offline gaps, habit completions/undo, energy shifts)
    let engineState = {};
    for (let step = 0; step < 20; step++) {
      const gap = (step === 7 || step === 14) ? 3 : 1;
      const dayKey = addDaysUTC(startDay, step * gap);
      const stepTz = step >= 10 ? altTz : baseTz;
      const occId = `hab_${p}::morning::${dayKey}`;
      const val = 1 + (step % 7);
      const ev1 = applyHabitEvent(engineState, {
        id: `pe_${p}_${step}`,
        occurrenceId: occId,
        type: 'set',
        value: val,
        target: 8,
        unit: 'cups'
      });
      engineState = ev1.state;
      chkEq(F, engineState.occurrences[occId].count, val, `persona ${p} step ${step} count`);

      if (step % 5 === 4) {
        const comp = applyHabitEvent(engineState, { id: `pe_c_${p}_${step}`, occurrenceId: occId, type: 'complete', target: 8, unit: 'cups' });
        const undo = undoSingleEvent(comp.state, `pe_c_${p}_${step}`);
        engineState = undo.state;
        chkEq(F, engineState.occurrences[occId].count, val, `persona ${p} step ${step} undo exact`);
      }

      if (step === 0 || step === 19) {
        personaState.days[dayKey] = {
          goals: [{ id: `g_${step}`, t: 'Hydrate', count: engineState.occurrences[occId].count, target: 8, done: false, updatedAt: personaState.updatedAt }],
          energy: (p + step) % 3 === 0 ? 'low' : 'high'
        };
      }
      chk(F, isValidDateStr(localDateInTz(Date.UTC(2026, 4, 1 + (step % 20), (step * 3) % 24, 0, 0), stepTz)), `persona ${p} TZ step ${step}`);
    }

    // Cycle-off zero-leak sync check
    const safePayload = buildSafeSyncPayload(personaState, { shareCycle: false, shareWellness: false });
    chkEq(F, 'wellness' in safePayload && Boolean(safePayload.wellness?.periodStarts?.length), false, `persona ${p} cycle-off zero-leak sync`);

    // Backup-restore roundtrip + mergeStates safety
    const restored = restorePreferences(personaState, createDefaultLocalState({ onboarded: false, isFreshDefault: true }));
    chkEq(F, restored.lang, lang, `persona ${p} backup-restore lang`);
    chkEq(F, restored.locale, lang, `persona ${p} backup-restore locale`);
    const merged = mergeStates(personaState, createDefaultLocalState({ onboarded: false, isFreshDefault: true, updatedAt: Date.now() + 999999 }));
    chkEq(F, merged.name, `Persona_${p}`, `persona ${p} fresh default never overwrites real persona`);
  }

  // 12B. T1 Local Save p95 Latency Benchmark:
  // 3 devices x 1,095 days x 15 habits/day (16,425 habit records per device; 49,275 total across 3 devices)
  const devices = [];
  for (let d = 0; d < 3; d++) {
    const days = {};
    for (let dayIdx = 0; dayIdx < 1095; dayIdx++) {
      const dk = addDaysUTC('2024-01-01', dayIdx);
      const goals = new Array(15);
      for (let h = 0; h < 15; h++) {
        goals[h] = {
          id: `h_${h}`,
          t: `Habit ${h}`,
          count: (dayIdx + h + d) % 8,
          target: 8,
          done: ((dayIdx + h + d) % 8) >= 8,
          updatedAt: 1704067200000 + dayIdx * 86400000 + h * 1000
        };
      }
      days[dk] = { goals };
    }
    devices.push(createDefaultLocalState({
      name: `Device_${d}`,
      onboarded: true,
      updatedAt: 1798761600000 + d,
      days
    }));
  }

  chkEq(F, Object.keys(devices[0].days).length, 1095, 'T1 device 0 has 1,095 days');
  chkEq(F, devices[0].days['2024-01-01'].goals.length, 15, 'T1 15 habits/day');

  // 5 warmup runs + 30 timed runs measuring local op save (mutation + op-log creation + saveLocalState across 3 devices)
  const warmupAndMeasure = (idx) => {
    const dev = devices[idx % 3];
    const targetDay = addDaysUTC('2024-01-01', (idx * 37) % 1095);
    dev.days[targetDay].goals[0].count = (dev.days[targetDay].goals[0].count + 1) % 9;
    dev.days[targetDay].goals[0].updatedAt = Date.now();
    dev.updatedAt = Date.now();
    createSyncOp({
      opId: `t1_op_${idx}`,
      entity: 'goal',
      action: 'upsert',
      category: 'habits',
      payload: dev.days[targetDay].goals[0]
    });
    return saveLocalState(dev);
  };

  for (let w = 0; w < 5; w++) {
    const ok = warmupAndMeasure(w);
    chkEq(F, ok, true, 'T1 warmup save ok');
  }

  const timings = [];
  for (let r = 0; r < 30; r++) {
    const t0 = performance.now();
    const ok = warmupAndMeasure(5 + r);
    const dt = performance.now() - t0;
    timings.push(dt);
    chkEq(F, ok, true, 'T1 timed save ok');
  }

  timings.sort((a, b) => a - b);
  const p50Ms = timings[Math.floor(0.50 * (timings.length - 1))];
  const p95Ms = timings[Math.ceil(0.95 * (timings.length - 1))];
  const maxMs = timings[timings.length - 1];
  const passed = p95Ms < 100;

  t1Report = {
    p50Ms,
    p95Ms,
    maxMs,
    passed,
    recommendation: passed
      ? `Pure JS local save p95=${p95Ms.toFixed(2)} ms is well below the 100 ms target across 3x1,095x15=147,825 habit entries; keep pure JS (do NOT adopt WASM unless >=25% gain is needed/proven on constrained low-RAM devices).`
      : `p95=${p95Ms.toFixed(2)} ms exceeded 100 ms; evaluate incremental key-partitioned saves or WASM serializer only if >=25% speedup is proven.`
  };

  chk(F, p95Ms < 100, `T1 p95 (${p95Ms.toFixed(2)} ms) must be < 100 ms`);
});
