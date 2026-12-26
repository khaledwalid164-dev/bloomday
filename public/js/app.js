// BloomDay v2 — Unified bilingual (Arabic RTL + English LTR) app controller.
// Zero window.claude dependency; offline-first localStorage + IndexedDB + Sync ID cloud sync.

import { flagOf, flagImgHTML, getSortedCountries, findCountry } from '../data/countries.js';
import { getMajorCities, findMajorCity, searchLocalCities } from '../data/cities.js';
import {
  t, applyLang, CATS, MOODS, ENERGY, LEVELS, BADGES, LIB, RITUALS, REV_TAGS, GRATITUDE_PROMPTS,
  norm, splitInput, parseGoal, readFeelings, targetText, progText, timeLabel, durText,
  nowParts, K, parseK, addDays, dowOf, satIdx, diffDays, weekStart, daysInMonth, todayKey,
  fmtDate, fmtDateShort, fmtClock, phaseOf, greetOf, periodOfHour, binOfHour,
  BIN_NAMES, DOW, DOW_SAT, DOW_SHORT_SAT, MONTHS
} from './i18n.js';
import { searchCities, fetchWeather, describeWeather, weatherInsights, getWeatherHeroMood } from './weather.js';
import {
  generateSyncId, normalizeSyncId, isValidSyncId, loadLocalState, saveLocalState, mergeStates,
  getApiBase, syncPush, syncPull, deleteChatMessage, redactChatMessagePart, deleteChatMessages,
  addAiMemory, deleteAiMemory, clearAllAiData, buildAiContext, askAiCompanion,
  transcribeVoiceBlob, synthesizeVoiceTts, analyzeStudySources, askStudyQuestion,
  submitFeedback, fetchUnderstanding, forgetUnderstandingTrait, sendEmotionCheckin,
  fetchVapidPublicKey, subscribeBackgroundPush, updatePushPreferences, unsubscribeBackgroundPush, sendTestPush,
  buildProactiveCheckin
} from './sync-and-ai.js';
import {
  MAX_STUDY_BYTES, MAX_STUDY_SOURCES, MAX_TEXT_CHARS_PER_SOURCE, ALLOWED_STUDY_MIMES,
  prepareStudySourceFromFile, normalizeStudySource, stripBinaryFromSources,
  sanitizeClassification, createStudyNotebook, sanitizeStudyNotebooks,
  buildNotebookLmExportMarkdown, renderMindMapHTML
} from './study.js';
import {
  onInstallAvailabilityChange, isNativeApp, isStandaloneApp, isIOS,
  canInstallPWA, promptInstallPWA, scheduleNativeReminders, urlBase64ToUint8Array
} from './native-bridge.js';
import {
  defWellness, CYCLE_SYMPTOMS, CYCLE_FLOWS, getTodayCycleLog, logCycleSymptoms,
  getCycleStatus, logPeriodStart, removePeriodStart, isPeriodDay, isPredictedPeriodDay,
  defReminders, checkDueReminders, requestNotificationPermission, downloadICS, downloadAppointmentICS,
  calmBreathingHTML, mountCalmBreathing
} from './wellness.js';
import {
  defPrintable, syncPrintableFromState, applyPrintablePatch, renderPrintableA4HTML, triggerSinglePagePrint
} from './printable.js';
import {
  APP_VERSION, NATIVE_VERSION_CODE, savePreUpdateBackup, notifyNativeAppReady,
  checkForAppUpdate, downloadAndStageNativeOta
} from './ota-updater.js';

'use strict';

/* ============ Helpers ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ico = id => `<svg class="ico" aria-hidden="true"><use href="#${id}"/></svg>`;
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const sum = a => a.reduce((x, y) => x + y, 0);
const avg = a => (a.length ? sum(a) / a.length : null);
const round = n => Math.round(n);
const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return Math.abs(h); };
const pick = (arr, seed) => arr[seed % arr.length];
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

const L = () => (S.lang === 'en' ? 'en' : 'ar');
const tr = (key, vars) => t(L(), key, vars);
const tz = () => S.profile?.tz || 'UTC';
const pNow = () => nowParts(tz());
const tKey = () => todayKey(tz());
const pc = n => (L() === 'ar' ? `${round(n)}٪` : `${round(n)}%`);
const nm = () => (S.name ? (L() === 'ar' ? ` يا ${S.name}` : `, ${S.name}`) : '');
const catName = c => (CATS[c] || CATS.general).n[L()];
const catStyle = c => { const x = CATS[c] || CATS.general; return `--tint:${x.tint};--fg:${x.fg}`; };
const catIcon = (c, extra = '') => `<span class="ic ${extra}" style="${catStyle(c)}">${ico((CATS[c] || CATS.general).ic)}</span>`;
const titleKey = g => norm(g?.t || '').replace(/\s+/g, ' ');

const VOICE_PRESETS = {
  female: ['Kore', 'Aoede', 'Leda'],
  male: ['Charon', 'Puck', 'Fenrir']
};

function companionAvatarSrc() {
  return S?.settings?.companionGender === 'male' ? './images/companion-male.webp' : './images/bloomie-avatar.webp';
}
function syncCompanionAvatar() {
  const img = $('#btnAi img');
  if (img) img.setAttribute('src', companionAvatarSrc());
}
function ensureVoicePreset(gender) {
  const g = gender === 'male' ? 'male' : 'female';
  const presets = VOICE_PRESETS[g];
  const cur = S?.settings?.voiceName;
  return presets.includes(cur) ? cur : presets[0];
}
function companionTitle() {
  if (S?.settings?.companionGender === 'male') {
    return L() === 'en' ? 'Kareem · Your Companion' : 'كريم · رفيقك الذكي';
  }
  return tr('aiTitle');
}
function csvSafeCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
function downloadBlobFile(filename, content, mimeType) {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    return true;
  } catch {
    return false;
  }
}

/* ============ State & Persistence ============ */
function defState() {
  return {
    v: 5,
    syncId: generateSyncId(),
    updatedAt: Date.now(),
    name: '',
    lang: 'ar',
    profile: { countryCode: 'EG', city: 'Cairo', cityDisplay: 'القاهرة', lat: 30.0444, lon: 31.2357, tz: 'Africa/Cairo' },
    created: null,
    onboarded: false,
    days: {},
    repeats: [],
    badges: {},
    settings: { theme: 'light', ai: true, voiceGender: 'female', voiceName: 'Kore', companionGender: 'female' },
    wellness: defWellness(),
    reminders: defReminders('ar'),
    lastReminderFired: {},
    weatherCache: null,
    aiChat: [],
    aiMemories: [],
    deletedChatIds: [],
    deletedMemoryIds: [],
    deletedGoalIds: [],
    deletedApptIds: [],
    forgottenTopics: [],
    studyNotebooks: [],
    deletedNotebookIds: [],
    printable: defPrintable('ar'),
    voiceDialect: 'auto',
    pushSettings: { enabled: false, proactiveEnabled: true, quietStart: '23:00', quietEnd: '07:30', telegramChatId: '', endpoint: '' },
    pendingFeedback: [],
    lastGreetKey: null
  };
}

function migrate(o) {
  const d = defState();
  if (!o || typeof o !== 'object') return d;
  const prevV = Number(o.v || 0);
  const out = { ...d, ...o, v: 5 };
  out.syncId = isValidSyncId(o.syncId) ? normalizeSyncId(o.syncId) : d.syncId;
  out.lang = o.lang === 'en' ? 'en' : 'ar';
  out.profile = { ...d.profile, ...(o.profile || {}) };
  out.days = o.days && typeof o.days === 'object' ? o.days : {};
  out.repeats = Array.isArray(o.repeats) ? o.repeats : [];
  out.badges = o.badges && typeof o.badges === 'object' ? o.badges : {};
  out.settings = { ...d.settings, ...(o.settings || {}) };
  if (prevV < 4 && (!o.settings?.theme || o.settings.theme === 'auto')) {
    out.settings.theme = 'light';
  }
  out.settings.voiceGender = out.settings.voiceGender === 'male' ? 'male' : 'female';
  out.settings.companionGender = out.settings.companionGender === 'male' ? 'male' : 'female';
  out.settings.voiceName = VOICE_PRESETS[out.settings.voiceGender].includes(out.settings.voiceName)
    ? out.settings.voiceName
    : VOICE_PRESETS[out.settings.voiceGender][0];
  out.wellness = { ...defWellness(), ...(o.wellness || {}) };
  out.reminders = Array.isArray(o.reminders) && o.reminders.length ? o.reminders : defReminders(out.lang);
  out.lastReminderFired = o.lastReminderFired && typeof o.lastReminderFired === 'object' ? o.lastReminderFired : {};
  out.aiChat = Array.isArray(o.aiChat) ? o.aiChat : [];
  out.aiMemories = Array.isArray(o.aiMemories) ? o.aiMemories : [];
  out.deletedChatIds = Array.isArray(o.deletedChatIds) ? o.deletedChatIds : [];
  out.deletedMemoryIds = Array.isArray(o.deletedMemoryIds) ? o.deletedMemoryIds : [];
  out.deletedGoalIds = Array.isArray(o.deletedGoalIds) ? o.deletedGoalIds : [];
  out.deletedApptIds = Array.isArray(o.deletedApptIds) ? o.deletedApptIds : [];
  out.forgottenTopics = Array.isArray(o.forgottenTopics) ? o.forgottenTopics : [];
  out.studyNotebooks = sanitizeStudyNotebooks(o.studyNotebooks);
  out.deletedNotebookIds = Array.isArray(o.deletedNotebookIds) ? o.deletedNotebookIds : [];
  out.printable = o.printable && typeof o.printable === 'object'
    ? applyPrintablePatch(defPrintable(out.lang), o.printable)
    : defPrintable(out.lang);
  out.voiceDialect = typeof o.voiceDialect === 'string' && o.voiceDialect ? o.voiceDialect : 'auto';
  out.pushSettings = { ...d.pushSettings, ...(o.pushSettings || {}) };
  out.pendingFeedback = Array.isArray(o.pendingFeedback) ? o.pendingFeedback : [];
  out.updatedAt = Number(o.updatedAt || Date.now());
  return out;
}

let S = defState();
let storageOK = true;
let saveTimer = null;
let syncTimer = null;
let syncStatus = 'local'; // 'local' | 'syncing' | 'synced'
let sheetState = null;
let sheetCleanup = null;
let toastTimer = null;
let lastKey = null;
let tickN = 0;
let liveUnderstanding = null;
let lastAiSource = '';
let activeSpeechRec = null;

const ui = {
  tab: 'today',
  goalView: 'list',
  stats: { range: 'week', off: 0 },
  cal: { off: 0, view: 'cal' },
  addSel: '__all__',
  lastPct: null,
  celebrated: null,
  weatherOpen: false,
  sug: [],
  memOpen: false,
  undoSnapshots: new Map(),
  printChat: [],
  studySources: [],
  studyActiveNb: null,
  studyTab: 'summary',
  studyQa: [],
  studyQuizAnswers: {},
  studyFlipped: new Set(),
  studyGoal: '',
  studyPaste: '',
  studyPasteTitle: '',
  studyAnalyzing: false,
  studyAsking: false,
  studyFilter: 'all',
  ob: { step: 1, restoreOpen: false, countryQ: '', cityResults: [], cityQ: '' }
};

function persist(triggerCloud = true) {
  S.updatedAt = Date.now();
  saveLocalState(S);
  if (triggerCloud && S.onboarded && isValidSyncId(S.syncId)) {
    scheduleSyncPush();
  }
}
function save(triggerCloud = true) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persist(triggerCloud), 150);
}
function saveNow(triggerCloud = true) {
  clearTimeout(saveTimer);
  persist(triggerCloud);
}
function scheduleSyncPush() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => doSyncPush(), 2500);
}
async function doSyncPush(retried = false) {
  if (!isValidSyncId(S.syncId)) return { ok: false };
  syncStatus = 'syncing';
  updateSyncPill();
  const r = await syncPush(S, getApiBase());
  if (r.ok && r.ignored === true && !retried) {
    const pulled = await syncPull(S.syncId, getApiBase());
    if (pulled.ok && pulled.found && pulled.state) {
      S = migrate(mergeStates(S, pulled.state));
      S.updatedAt = Math.max(Date.now(), Number(r.updatedAt || 0) + 1);
      saveLocalState(S);
      applyTheme();
      applyStaticLang();
      renderTab(ui.tab);
    } else {
      S.updatedAt = Math.max(Date.now(), Number(r.updatedAt || 0) + 1);
      saveLocalState(S);
    }
    return doSyncPush(true);
  }
  syncStatus = r.ok ? 'synced' : 'local';
  updateSyncPill();
  return r;
}
async function doSyncPull(merge = true) {
  if (!isValidSyncId(S.syncId)) return { ok: false };
  syncStatus = 'syncing';
  updateSyncPill();
  const r = await syncPull(S.syncId, getApiBase());
  if (r.ok && r.found && r.state && merge) {
    S = migrate(mergeStates(S, r.state));
    saveLocalState(S);
    applyTheme();
    applyStaticLang();
    syncStatus = 'synced';
    updateSyncPill();
    return { ok: true, found: true };
  }
  syncStatus = r.ok ? 'synced' : 'local';
  updateSyncPill();
  return r;
}
function updateSyncPill() {
  const el = $('#syncPillTxt');
  if (!el) return;
  el.textContent = syncStatus === 'synced' ? tr('synced') : syncStatus === 'syncing' ? tr('syncing') : tr('localOnly');
  const dot = $('#syncPillDot');
  if (dot) dot.className = `badge-dot ${syncStatus === 'synced' ? '' : 'off'}`;
}

window.addEventListener('pagehide', () => {
  saveNow(false);
  if (S.onboarded && isValidSyncId(S.syncId)) {
    syncPush(S, getApiBase(), { keepalive: true });
  }
});
window.addEventListener('online', async () => {
  if (!S.onboarded) return;
  await doSyncPull(true);
  await flushPendingFeedback();
  await doSyncPush();
  renderTab(ui.tab);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saveNow(false);
    if (S.onboarded && isValidSyncId(S.syncId)) {
      syncPush(S, getApiBase(), { keepalive: true });
    }
  } else {
    tickAll();
    if (S.onboarded) {
      flushPendingFeedback();
      doSyncPull(true).then((r) => { if (r.ok && r.found) renderTab(ui.tab); });
      refreshWeather(false);
    }
  }
});

/* ============ Goals & Days Engine ============ */
function getDay(k, create) {
  let d = S.days[k];
  if (!d && create) {
    d = S.days[k] = { goals: [] };
    if (k >= tKey()) {
      for (const r of S.repeats) d.goals.push(newGoalFrom(r, true));
    }
  }
  return d || null;
}
function newGoalFrom(tpl, fromRepeat) {
  return {
    id: uid(),
    t: tpl.t,
    cat: tpl.cat || 'general',
    kind: tpl.kind || 'check',
    target: tpl.target || 1,
    unit: tpl.unit || '',
    time: tpl.time || null,
    count: 0,
    done: false,
    doneAt: null,
    doneH: null,
    timer: null,
    rep: Boolean(fromRepeat || tpl.rep),
    rid: tpl.rid || (fromRepeat ? tpl.id : null),
    note: '',
    at: Date.now(),
    updatedAt: Date.now()
  };
}
const timerElapsedMin = g => (g.timer ? (Date.now() - g.timer) / 60000 : 0);
function gProgress(g) {
  if (g.done) return 1;
  if (g.kind === 'check') return 0;
  return clamp(((g.count || 0) + (g.kind === 'time' ? timerElapsedMin(g) : 0)) / (g.target || 1), 0, 1);
}
function dayPct(day) {
  if (!day || !day.goals || !day.goals.length) return null;
  return (sum(day.goals.map(gProgress)) / day.goals.length) * 100;
}
const pctOfKey = k => dayPct(S.days[k]);
function dayStats(day) {
  const gs = (day && day.goals) || [];
  return { n: gs.length, done: gs.filter(g => g.done).length, pct: dayPct(day) };
}
function markDone(g, on) {
  if (on) {
    if (g.timer) { g.count = (g.count || 0) + timerElapsedMin(g); g.timer = null; }
    g.done = true; g.doneAt = Date.now(); g.doneH = pNow().h;
    if (g.kind !== 'check') g.count = Math.max(g.count || 0, g.target);
  } else {
    g.done = false; g.doneAt = null; g.doneH = null;
    if (g.kind !== 'check' && g.count >= g.target) g.count = Math.max(0, g.target - (g.kind === 'time' ? Math.max(1, Math.round(g.target * 0.2)) : 1));
  }
  g.updatedAt = Date.now();
}
function allKeys() { return Object.keys(S.days).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort(); }
function ensureToday() {
  const k = tKey();
  if (!S.created) S.created = k;
  getDay(k, true);
  return k;
}

/* ============ Stats / Streaks / Levels ============ */
const activeDay = k => { const p = pctOfKey(k); return p !== null && p >= 30; };
function streakInfo() {
  const t0 = tKey(), first = S.created || t0;
  let cur = t0;
  if (!activeDay(cur)) cur = addDays(cur, -1);
  let s = 0, gap = 0;
  while (cur >= first) {
    if (activeDay(cur)) { s++; gap = 0; }
    else { gap++; if (gap >= 2) break; }
    cur = addDays(cur, -1);
  }
  return s;
}
function bestStreak() {
  const ks = allKeys(); if (!ks.length) return 0;
  const t0 = tKey(); let run = 0, gap = 0, best = 0;
  for (let k = ks[0]; k <= t0; k = addDays(k, 1)) {
    if (activeDay(k)) { run++; gap = 0; best = Math.max(best, run); }
    else if (k !== t0) { gap++; if (gap >= 2) run = 0; }
  }
  return best;
}
function lowRun() {
  const t0 = tKey(), first = S.created || t0; let n = 0;
  for (let k = addDays(t0, -1); k >= first && n < 30; k = addDays(k, -1)) {
    const p = pctOfKey(k);
    if (p === null || p < 30) n++; else break;
  }
  return n;
}
function pctsRange(a, b) { const out = []; for (let k = a; k <= b; k = addDays(k, 1)) out.push(pctOfKey(k)); return out; }
const nn = a => a.filter(x => x !== null);
function binStats() {
  const bins = [0, 0, 0, 0];
  for (const k of allKeys()) for (const g of (S.days[k].goals || [])) if (g.done && g.doneH != null) bins[binOfHour(g.doneH)]++;
  const total = sum(bins), max = Math.max(...bins);
  return { bins, total, peak: total >= 6 && max >= 3 ? bins.indexOf(max) : -1 };
}
function totals() {
  let done = 0, full = 0, reviews = 0, early = 0, late = 0, planned = 0;
  for (const k of allKeys()) {
    const d = S.days[k], st = dayStats(d);
    done += st.done; planned += st.n;
    if (st.n && st.pct >= 99.5) full++;
    if (d.review && d.review.at) reviews++;
    for (const g of (d.goals || [])) if (g.done && g.doneH != null) {
      if (g.doneH >= 4 && g.doneH < 9) early++;
      if (g.doneH >= 22 || g.doneH < 4) late++;
    }
  }
  return { done, full, reviews, early, late, planned };
}
function xpInfo() {
  const tt = totals(), xp = tt.done * 10 + tt.full * 30 + tt.reviews * 8;
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].xp) i++;
  const cur = LEVELS[i], next = LEVELS[i + 1] || null;
  const pct = next ? (xp - cur.xp) / (next.xp - cur.xp) : 1;
  return { xp, level: i + 1, name: cur[L()], next: next ? { ...next, n: next[L()] } : null, pct, toNext: next ? next.xp - xp : 0 };
}
function catDone() {
  const c = {};
  for (const k of allKeys()) for (const g of (S.days[k].goals || [])) if (g.done) c[g.cat] = (c[g.cat] || 0) + 1;
  return c;
}
function hadComeback() {
  let seen = false, low = 0;
  for (const k of allKeys()) {
    if (k > tKey()) break;
    if (activeDay(k)) { if (seen && low >= 2) return true; seen = true; low = 0; }
    else if (seen) low++;
  }
  return false;
}
function checkBadges(silent = false) {
  const x = { tt: totals(), best: Math.max(bestStreak(), streakInfo()), xp: xpInfo(), cat: catDone(), comeback: hadComeback() };
  const fresh = [];
  for (const b of BADGES) {
    if (!S.badges[b.id] && b.test(x)) { S.badges[b.id] = tKey(); fresh.push(b); }
  }
  if (fresh.length) {
    save();
    if (!silent) {
      setTimeout(() => toast(L() === 'ar' ? `وسام جديد: ${fresh[0].ar} ✨` : `New badge: ${fresh[0].en} ✨`), 400);
      showerFx();
    }
    if (ui.tab === 'ach') renderAch();
  }
}

/* ============ Suggestions & Contextual Coach ============ */
function suggestions() {
  const t0 = tKey(), day = getDay(t0, true), have = new Set((day.goals || []).map(titleKey));
  const h = pNow().h, dw = dowOf(t0), energy = day.mood?.morning;
  const out = [], used = new Set(have);
  const add = (g, why) => {
    const k = norm(g.t);
    if (!g.t || used.has(k) || out.length >= 8) return;
    used.add(k);
    out.push({ ...g, why });
  };

  // 1. Weather-aware suggestions
  const wIns = weatherInsights(S.weatherCache, h, L());
  for (const sg of (wIns.suggestedGoals || [])) add(sg, sg.why);

  // 2. From her personal history
  const stats = {};
  for (let i = 1; i <= 28; i++) {
    const k = addDays(t0, -i), d = S.days[k]; if (!d) continue;
    for (const g of (d.goals || [])) {
      const tk = titleKey(g);
      const e = stats[tk] || (stats[tk] = { g, n: 0, sameDow: 0, yMiss: false });
      e.n++; if (dowOf(k) === dw) e.sameDow++; if (i === 1 && !g.done) e.yMiss = true; e.g = g;
    }
  }
  const hist = Object.values(stats)
    .filter(e => e.n >= 2 || e.yMiss)
    .sort((a, b) => (b.sameDow * 3 + b.n + (b.yMiss ? 4 : 0)) - (a.sameDow * 3 + a.n + (a.yMiss ? 4 : 0)));
  for (const e of hist.slice(0, 3)) {
    const g = e.g;
    add({ t: g.t, cat: g.cat, kind: g.kind, target: g.target, unit: g.unit, time: g.time },
      e.yMiss ? (L() === 'ar' ? 'تأجّل أمس' : 'from yesterday') : (L() === 'ar' ? 'من عاداتك' : 'your habit'));
  }

  // 3. Balance / energy
  if (energy && energy <= 2) {
    add(parseGoal(L() === 'ar' ? 'وقت لنفسي 15 دقيقة' : '15 minutes for yourself', L()), L() === 'ar' ? 'طاقة منخفضة' : 'gentle step');
  }
  const cats = new Set((day.goals || []).map(g => g.cat));
  if (!cats.has('water')) add(parseGoal(L() === 'ar' ? 'شرب الماء 8 أكواب' : 'Drink 8 cups of water', L()), L() === 'ar' ? 'صحتك' : 'hydration');
  if (h >= 18) add(parseGoal(L() === 'ar' ? 'تخطيط الغد 5 دقائق' : 'Plan tomorrow 5 minutes', L()), L() === 'ar' ? 'ختام لطيف' : 'evening prep');

  const flat = Object.values(LIB[L()]).flat();
  const seed = hash(t0);
  for (let i = 0; out.length < 6 && i < flat.length; i++) {
    add(parseGoal(flat[(seed + i * 7) % flat.length], L()), L() === 'ar' ? 'فكرة لليوم' : 'idea');
  }
  return out.slice(0, 6);
}

function coachNow() {
  const t0 = tKey(), day = getDay(t0, true), st = dayStats(day), h = pNow().h;
  const seed = hash(t0 + Math.floor(h / 3));
  const goals = day.goals || [], n = goals.length, pct = st.pct === null ? 0 : st.pct;
  const yp = pctOfKey(addDays(t0, -1)), low = lowRun(), energy = day.mood?.morning;
  const bs = binStats(), streak = streakInfo(), isAr = L() === 'ar';
  const emptyHistory = allKeys().every(k => k === t0 || !(S.days[k].goals || []).length);

  // Subtle cycle-aware hint ONLY if user explicitly opted in
  const cy = getCycleStatus(S.wellness, t0, L());
  const cyNote = cy ? ` (${cy.phaseLabel}: ${cy.tip})` : '';

  if (n === 0) {
    if (emptyHistory) return isAr ? `أهلًا بكِ${nm()} ♡ ابدئي بهدف واحد صغير وسهل، وسنبني يومك خطوة بخطوة.${cyNote}` : `Welcome${nm()} ♡ Start with one tiny, easy goal — we'll build softly from there.${cyNote}`;
    if (low >= 2) return isAr ? `مرّت أيام هادئة${nm()}، وهذا طبيعي جدًا. ابدئي بأصغر نسخة: هدف واحد 5 دقائق فقط.${cyNote}` : `A few quiet days passed${nm()}, and that's completely okay. Start tiny with one 5-minute win.${cyNote}`;
    if (yp !== null && yp >= 70) return isAr ? `أمس أنجزتِ ${pc(yp)} — نبني على نفس الإيقاع. اختاري 3 أهداف واضحة اليوم.` : `Yesterday was ${pc(yp)}! Pick 3 clear goals for today and keep that lovely rhythm.`;
    return isAr ? `يوم جديد وصفحة بيضاء. اختاري من الاقتراحات أو اكتبي ما في بالك بكلماتك.` : `A fresh page today. Tap a suggestion or write freely in your own words.`;
  }
  if (pct >= 99) return isAr ? `أنهيتِ كل أهداف اليوم (${st.done}/${n})! وفيتِ بوعدك لنفسك${nm()}. خذي راحة لطيفة ثم قيّمي يومك.` : `You finished every goal today (${st.done}/${n})${nm()}! Take cozy rest, then review your day.`;
  if (energy && energy <= 2 && pct < 60) return isAr ? `طاقتك منخفضة اليوم — نفّذي النسخة الصغيرة من هدف واحد أو اثنين فقط، وسيُحتسب إنجازًا حقيقيًا.${cyNote}` : `Energy is low today — do the tiny version of 1 or 2 goals; rest is part of progress.${cyNote}`;
  const open = goals.filter(g => !g.done);
  const next = open[0];
  if (bs.peak >= 0 && binOfHour(h) === bs.peak && open.length) {
    return isAr ? `هذا وقتك الذهبي (${BIN_NAMES.ar[bs.peak]}). ابدئي الآن بـ «${next.t}».` : `This is your golden window (${BIN_NAMES.en[bs.peak]}). Try “${next.t}” now.`;
  }
  if (pct >= 60) return isAr ? `تقدّمك ${pc(pct)} — قريبة جدًا${nm()}! المتبقي: «${next.t}».` : `${pc(pct)} done — so close${nm()}! Next up: “${next.t}”.`;
  if (pct > 0) return isAr ? `أنجزتِ ${st.done} من ${n}. التالي بهدوء: «${next.t}»${streak >= 3 ? ` (سلسلتك ${streak} أيام ♡)` : ''}.` : `${st.done} of ${n} done. Gently next: “${next.t}”${streak >= 3 ? ` (${streak}-day streak ♡)` : ''}.`;
  return pick(isAr
    ? [`لديكِ ${n} أهداف اليوم — ابدئي بـ «${next.t}» لمدة دقيقتين فقط.`, `أول خطوة هي الأسهل: جرّبي «${next.t}» الآن بهدوء.${cyNote}`]
    : [`You have ${n} goal(s) today — start tiny with 2 minutes of “${next.t}”.`, `Start gently with “${next.t}” and let momentum carry you.${cyNote}`], seed);
}

/* ============ Live Weather Loader ============ */
async function refreshWeather(force = false) {
  const cache = S.weatherCache;
  const fresh = cache && cache.fetchedAt && (Date.now() - cache.fetchedAt < 20 * 60 * 1000)
    && Math.abs(Number(cache.lat) - Number(S.profile.lat)) < 0.05
    && Math.abs(Number(cache.lon) - Number(S.profile.lon)) < 0.05;
  if (fresh && !force) { renderWeatherCard(); return; }
  try {
    const w = await fetchWeather(S.profile.lat, S.profile.lon, S.profile.tz, getApiBase());
    S.weatherCache = w;
    const d = getDay(tKey(), false);
    if (d && w.current) {
      d.weather = { fetchedAt: w.fetchedAt, temp: w.current.temp, code: w.current.code };
    }
    saveLocalState(S);
    if (ui.tab === 'today') { renderWeatherCard(); renderSuggestions(); }
  } catch {
    renderWeatherCard();
  }
}

function buildNowInfo() {
  const tk = tKey();
  const p = pNow();
  const clk = fmtClock(p, L());
  const cy = S.wellness?.cycleEnabled === true ? getCycleStatus(S.wellness, tk, L()) : null;
  const todayLog = S.wellness?.cycleEnabled === true ? getTodayCycleLog(S.wellness, tk) : null;
  const info = {
    todayKey: tk,
    tomorrowKey: addDays(tk, 1),
    localTime: `${clk.t} ${clk.ap}`,
    hour: p.h,
    phase: phaseOf(p.h),
    streak: streakInfo()
  };
  if (S.wellness?.cycleEnabled === true && (cy || todayLog)) {
    info.cycle = {
      ...(cy || {}),
      todayLog: todayLog || { flow: '', symptoms: [] },
      flow: todayLog?.flow || '',
      symptoms: todayLog?.symptoms || []
    };
  }
  return info;
}

function weatherImgTag(info, cls = 'weather-art') {
  if (!info || !info.img) return `<svg class="${esc(cls)}" aria-hidden="true"><use href="#${esc(info?.iconId || 'w-sun')}"/></svg>`;
  return `<img class="${esc(cls)}" src="${esc(info.img)}" alt="${esc(info.label || '')}" loading="lazy" onerror="this.style.display='none'">`;
}

function renderWeatherCard() {
  const el = $('#weatherCard');
  const heroEl = $('#hero');
  if (!el) return;
  const w = S.weatherCache;
  if (!w || !w.current) {
    if (heroEl) heroEl.dataset.weather = 'clear';
    el.hidden = false;
    el.innerHTML = `<div class="weather-main"><span class="tiny muted">${esc(tr('weatherUnavailable'))}</span></div>`;
    return;
  }
  const cur = w.current;
  if (heroEl) heroEl.dataset.weather = getWeatherHeroMood(cur.code, cur.isDay);
  const info = describeWeather(cur.code, cur.isDay, L());
  const ins = weatherInsights(w, pNow().h, L());
  const nowP = pNow();
  const curHourKey = `${tKey()}T${String(nowP.h).padStart(2, '0')}`;
  const allHourly = Array.isArray(w.hourly) ? w.hourly : [];
  const startIdx = Math.max(0, allHourly.findIndex(x => String(x.time || '').slice(0, 13) >= curHourKey));
  const nextHours = allHourly.slice(startIdx, startIdx + 6);
  el.hidden = false;
  el.innerHTML = `
    <button type="button" class="weather-main" id="weatherToggleBtn" aria-expanded="${ui.weatherOpen}">
      ${weatherImgTag(info, 'weather-art')}
      <div class="weather-meta">
        <b><span class="num">${cur.temp}°</span><span class="w-label">${esc(info.label)}</span></b>
        <small>${esc(tr('feelsLike', { t: cur.feelsLike }))} · ${esc(tr('humidity', { h: cur.humidity }))} · ${esc(tr('wind', { w: cur.wind }))}</small>
      </div>
      <span class="weather-toggle">${esc(ui.weatherOpen ? tr('forecastHide') : tr('forecastShow'))}</span>
    </button>
    ${ins.outfitTip ? `<div class="weather-tip">${esc(ins.outfitTip)}</div>` : ''}
    ${nextHours.length ? `
      <div class="weather-hourly">
        ${nextHours.map((hItem, idx) => {
          const hh = Number(String(hItem.time || '').slice(11, 13) || 0);
          const hi = describeWeather(hItem.code, hh >= 6 && hh < 19, L());
          const lbl = idx === 0 ? (L() === 'ar' ? 'الآن' : 'Now') : `${String(hh).padStart(2, '0')}:00`;
          return `<div class="wh-slot"><small>${esc(lbl)}</small>${weatherImgTag(hi, 'weather-art-sm')}<b>${hItem.temp}°</b>${hItem.rainProb >= 20 ? `<small>💧${hItem.rainProb}%</small>` : ''}</div>`;
        }).join('')}
      </div>
    ` : ''}
    ${ui.weatherOpen ? `
      <div class="weather-forecast">
        ${(w.daily || []).slice(0, 5).map((d, i) => {
          const di = describeWeather(d.code, true, L());
          const dayLabel = i === 0 ? (L() === 'ar' ? 'اليوم' : 'Today') : DOW[L()][dowOf(d.date)].slice(0, L() === 'ar' ? 5 : 3);
          return `<div class="wf-day"><small>${esc(dayLabel)}</small>${weatherImgTag(di, 'weather-art-sm')}<b>${d.max}°/${d.min}°</b>${d.rainProb >= 20 ? `<small>💧${d.rainProb}%</small>` : ''}</div>`;
        }).join('')}
      </div>
      ${ins.outlookTips.length ? `<div class="weather-tip">${ins.outlookTips.map(esc).join('<br>')}</div>` : ''}
      <button type="button" class="weather-plan-btn" data-act="aiPrompt" data-p="${esc(tr('aiQuick1'))}">${ico('s-ai')}${esc(tr('weatherPlanBtn'))}</button>
    ` : ''}
  `;
  const btn = $('#weatherToggleBtn');
  if (btn) btn.onclick = () => { ui.weatherOpen = !ui.weatherOpen; renderWeatherCard(); };
}

/* ============ Static Language Bindings ============ */
function applyStaticLang() {
  applyLang(L());
  $('#brandSub').textContent = tr('brandSub');
  $('#btnCalm').setAttribute('aria-label', tr('calmLabel'));
  const bw = $('#btnWellness'); if (bw) bw.setAttribute('aria-label', tr('wellnessMenu'));
  const bp = $('#btnPrint'); if (bp) bp.setAttribute('aria-label', tr('printBtn'));
  const bs = $('#btnStudy'); if (bs) bs.setAttribute('aria-label', tr('studyBtn'));
  $('#btnReminders').setAttribute('aria-label', tr('remindersLabel'));
  $('#btnAi').setAttribute('aria-label', tr('aiLabel'));
  syncCompanionAvatar();
  $('#btnSettings').setAttribute('aria-label', tr('settingsLabel'));
  $('#sugCardTitle span').textContent = tr('sugTitle');
  $('#goalsCardTitle span').textContent = tr('goalsTitle');
  $('#btnAddGoalTop span').textContent = tr('newGoal');
  $('#fab span').textContent = tr('newGoal');
  $('#footerFeedbackBtn span').textContent = tr('footerFeedback');
  const instTxt = $('#installBannerTxt');
  if (instTxt) instTxt.textContent = tr('installAppBtn');
  const navLabels = { today: 'navToday', stats: 'navStats', cal: 'navCal', ach: 'navAch' };
  $$('#nav button').forEach(b => {
    const sp = b.querySelector('span');
    if (sp && navLabels[b.dataset.tab]) sp.textContent = tr(navLabels[b.dataset.tab]);
  });
}

/* ============ Today Rendering ============ */
function ringSVG(pct) {
  const R = 52, C = 2 * Math.PI * R, off = C * (1 - clamp(pct, 0, 100) / 100);
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="trk" cx="60" cy="60" r="${R}" fill="none" stroke-width="11"/><circle class="bar" cx="60" cy="60" r="${R}" fill="none" stroke="url(#gRing)" stroke-width="11" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>`;
}
const stepOf = g => ((g.unit === 'صفحة' || g.unit === 'page') && g.target >= 15) ? 5 : g.target >= 50 ? 10 : g.target >= 30 ? 5 : 1;

function goalRow(g, k, showMenu = true) {
  const p = gProgress(g) * 100, running = Boolean(g.timer);
  const sub = [];
  if (g.kind !== 'check') sub.push(`<span data-prog="${g.id}">${esc(progText(g, timerElapsedMin(g), L()))}</span>`);
  if (g.atTime) sub.push(`<span class="num">${esc(g.atTime)}</span>`);
  else if (g.time) sub.push(`<span>${esc(timeLabel(g.time, L()))}</span>`);
  if (g.rep) sub.push(`<span style="display:inline-flex;align-items:center;gap:3px">${ico('s-repeat').replace('class="ico"', 'class="ico" style="width:14px;height:14px"')} ${esc(tr('daily'))}</span>`);
  if (g.note) sub.push(`<span>${esc(tr('note'))}</span>`);
  let helper = '';
  if (!g.done && g.kind === 'count') {
    const st = stepOf(g);
    helper = `<button type="button" class="step sm plus" data-act="goalPlus" data-id="${g.id}" data-k="${k}" aria-label="+${st}">${st > 1 ? `<b class="num" style="font-size:.78rem">+${st}</b>` : ico('s-plus')}</button>`;
  }
  if (!g.done && g.kind === 'time') {
    helper = `<button type="button" class="step sm ${running ? 'plus' : ''}" data-act="goalTimer" data-id="${g.id}" data-k="${k}" aria-label="timer">${ico(running ? 's-pause' : 's-play').replace('class="ico"', 'class="ico" style="fill:currentColor"')}</button>`;
  }
  const focusBtn = (!g.done && showMenu)
    ? `<button type="button" class="tl-mini-btn" data-act="focusOpen" data-id="${g.id}" data-k="${k}" aria-label="${esc(tr('focusStart'))}">${ico('s-focus')}</button>`
    : '';
  const menuAttr = showMenu ? `role="button" tabindex="0" data-act="goalMenu" data-id="${g.id}" data-k="${k}"` : '';
  return `<article class="goal ${g.done ? 'done' : ''}" data-gid="${g.id}">
    ${catIcon(g.cat)}
    <div class="g-main" ${menuAttr}>
      <div class="g-t">${esc(g.t)}</div>
      ${sub.length ? `<div class="g-sub">${sub.join('')}</div>` : ''}
      ${g.kind !== 'check' ? `<div class="g-bar"><i data-bar="${g.id}" style="width:${p.toFixed(0)}%"></i></div>` : ''}
    </div>
    <div class="g-act">${focusBtn}${helper}<button type="button" class="chk" data-act="goalToggle" data-id="${g.id}" data-k="${k}" aria-pressed="${g.done}" aria-label="${esc(g.t)}">${ico('s-check')}</button></div>
  </article>`;
}

function getAppointments(k) {
  const tomb = new Set(S.deletedApptIds || []);
  const list = S.days[k]?.appointments;
  if (!Array.isArray(list)) return [];
  return list.filter(a => a && a.id && !tomb.has(a.id));
}
function upsertAppointment(k, appt) {
  const d = getDay(k, true);
  if (!Array.isArray(d.appointments)) d.appointments = [];
  const startTime = appt.startTime || appt.start || '09:00';
  const endTime = appt.endTime || appt.end || '';
  const normalized = {
    id: appt.id || `ap_${uid()}`,
    title: String(appt.title || '').trim().slice(0, 100),
    startTime,
    endTime,
    start: startTime,
    end: endTime,
    location: String(appt.location || '').trim().slice(0, 100),
    reminderMins: Math.max(0, Math.min(1440, Math.round(Number(appt.reminderMins ?? 30) || 0))),
    done: Boolean(appt.done),
    updatedAt: Date.now()
  };
  const idx = d.appointments.findIndex(x => x.id === normalized.id);
  if (idx >= 0) d.appointments[idx] = normalized;
  else d.appointments.push(normalized);
  S.deletedApptIds = (S.deletedApptIds || []).filter(x => x !== normalized.id);
  return normalized;
}
function removeAppointment(k, id) {
  const d = S.days[k];
  if (!d || !Array.isArray(d.appointments)) return null;
  const i = d.appointments.findIndex(x => x.id === id);
  if (i < 0) return null;
  const [removed] = d.appointments.splice(i, 1);
  if (!S.deletedApptIds.includes(id)) S.deletedApptIds.push(id);
  return { appt: removed, i };
}

function hhmmToMin(s) {
  const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 9999;
  return Number(m[1]) * 60 + Number(m[2]);
}
function bucketDefaultTime(timeSlot) {
  if (timeSlot === 'morning') return '08:30';
  if (timeSlot === 'noon') return '13:00';
  if (timeSlot === 'evening') return '18:30';
  if (timeSlot === 'night') return '20:30';
  return '';
}

function timelineHTML(k) {
  const goals = (getDay(k, false)?.goals || []).slice();
  const appts = getAppointments(k);
  const items = [];
  for (const a of appts) {
    const st = a.startTime || a.start || '09:00';
    items.push({ kind: 'appt', sortMin: hhmmToMin(st), time: st, end: a.endTime || a.end || '', data: a });
  }
  for (const g of goals) {
    const st = g.atTime || bucketDefaultTime(g.time);
    items.push({ kind: 'goal', sortMin: st ? hhmmToMin(st) : 1440 + (g.at || 0) % 60, time: st, end: '', data: g });
  }
  items.sort((a, b) => a.sortMin - b.sortMin);
  if (!items.length) {
    return `<div class="empty"><svg viewBox="0 0 80 60" aria-hidden="true"><use href="#i-envelope"/></svg><b>${esc(k === tKey() ? tr('noGoalsToday') : tr('noGoalsDay'))}</b><span class="tiny">${esc(tr('apptEmpty'))}</span></div>`;
  }
  const isToday = k === tKey();
  const nowP = pNow();
  const nowMin = nowP.h * 60 + nowP.mi;
  const nowLabel = `${String(nowP.h).padStart(2, '0')}:${String(nowP.mi).padStart(2, '0')}`;
  let nowInserted = false;
  const rows = [];
  for (const it of items) {
    if (isToday && !nowInserted && it.sortMin > nowMin) {
      rows.push(`<div class="tl-now-badge">${esc(L() === 'ar' ? `الآن ${nowLabel}` : `Now ${nowLabel}`)}</div>`);
      nowInserted = true;
    }
    if (it.kind === 'appt') {
      const a = it.data;
      const range = it.end ? `${it.time}–${it.end}` : it.time;
      rows.push(`<div class="tl-row">
        <div class="tl-time">${esc(it.time)}</div>
        <div class="tl-card appt">
          <div class="tl-body" data-act="apptEdit" data-id="${esc(a.id)}" data-k="${k}">
            <div class="tl-title">${esc(a.title)}</div>
            <div class="tl-sub"><span>🕒 ${esc(range)}</span>${a.location ? `<span>📍 ${esc(a.location)}</span>` : ''}</div>
          </div>
          <div class="tl-actions">
            <button type="button" class="tl-mini-btn" data-act="apptIcs" data-id="${esc(a.id)}" data-k="${k}" aria-label="${esc(tr('apptIcs'))}">${ico('s-cal')}</button>
            <button type="button" class="tl-mini-btn" data-act="apptEdit" data-id="${esc(a.id)}" data-k="${k}" aria-label="${esc(tr('save'))}">${ico('s-edit')}</button>
          </div>
        </div>
      </div>`);
    } else {
      const g = it.data;
      rows.push(`<div class="tl-row">
        <div class="tl-time">${esc(it.time || '••:••')}</div>
        <div class="tl-card goal ${g.done ? 'tl-done' : ''}">
          <div class="tl-body" data-act="goalMenu" data-id="${esc(g.id)}" data-k="${k}">
            <div class="tl-title">${esc(g.t)}</div>
            <div class="tl-sub"><span>${esc(catName(g.cat))}</span>${g.kind !== 'check' ? `<span>${esc(progText(g, timerElapsedMin(g), L()))}</span>` : ''}</div>
          </div>
          <div class="tl-actions">
            ${!g.done ? `<button type="button" class="tl-mini-btn" data-act="focusOpen" data-id="${esc(g.id)}" data-k="${k}" aria-label="${esc(tr('focusStart'))}">${ico('s-focus')}</button>` : ''}
            <button type="button" class="chk" style="width:36px;height:36px" data-act="goalToggle" data-id="${esc(g.id)}" data-k="${k}" aria-pressed="${g.done}" aria-label="${esc(g.t)}">${ico('s-check')}</button>
          </div>
        </div>
      </div>`);
    }
  }
  if (isToday && !nowInserted) {
    rows.push(`<div class="tl-now-badge">${esc(L() === 'ar' ? `الآن ${nowLabel}` : `Now ${nowLabel}`)}</div>`);
  }
  return `<div class="timeline">${rows.join('')}</div>`;
}

function goalListHTML(k, grouped = false, showMenu = true) {
  const d = getDay(k, false);
  if (!d || !d.goals || !d.goals.length) {
    return `<div class="empty"><svg viewBox="0 0 80 60" aria-hidden="true"><use href="#i-envelope"/></svg><b>${esc(k === tKey() ? tr('noGoalsToday') : tr('noGoalsDay'))}</b><span class="tiny">${esc(tr('noGoalsSub'))}</span></div>`;
  }
  const sorted = d.goals.slice().sort((a, b) => (a.at || 0) - (b.at || 0));
  if (!grouped || sorted.every(g => !g.time)) {
    return sorted.map(g => goalRow(g, k, showMenu)).join('');
  }
  const buckets = { morning: [], noon: [], evening: [], anytime: [] };
  for (const g of sorted) {
    if (g.time === 'morning') buckets.morning.push(g);
    else if (g.time === 'noon') buckets.noon.push(g);
    else if (g.time === 'evening' || g.time === 'night') buckets.evening.push(g);
    else buckets.anytime.push(g);
  }
  const defs = [
    ['morning', `🌅 ${tr('groupMorning')}`],
    ['noon', `☀️ ${tr('groupNoon')}`],
    ['evening', `🌙 ${tr('groupEvening')}`],
    ['anytime', `✨ ${tr('groupAnytime')}`]
  ];
  return defs
    .filter(([key]) => buckets[key].length)
    .map(([key, label]) => `<div class="goal-group-h">${esc(label)}</div>${buckets[key].map(g => goalRow(g, k, showMenu)).join('')}`)
    .join('');
}

function localizeDefaultCity(lang = L()) {
  const cc = S.profile?.countryCode;
  const major = findMajorCity(cc, S.profile?.city || S.profile?.cityDisplay, lang)
    || findMajorCity(cc, S.profile?.cityDisplay || S.profile?.city, lang);
  if (major) {
    S.profile.city = major.en || S.profile.city;
    S.profile.cityDisplay = major.name || (lang === 'en' ? major.en : major.ar);
    return;
  }
  const cObj = findCountry(cc, lang);
  if (!cObj) return;
  const curDisp = norm(S.profile.cityDisplay || '');
  const curCity = norm(S.profile.city || '');
  const enDef = norm(cObj.defaultCityEn);
  const arDef = norm(cObj.defaultCityAr);
  if (!curDisp || curDisp === enDef || curDisp === arDef || curCity === enDef || curCity === arDef) {
    S.profile.cityDisplay = cObj.defaultCity;
  }
}

function renderHero() {
  const p = pNow(), t0 = tKey(), day = getDay(t0, true), st = dayStats(day);
  $('#hero').dataset.phase = phaseOf(p.h);
  $('#greet').textContent = `${greetOf(p.h, L())}${nm()} ♡`;
  $('#greetSub').textContent = st.n === 0
    ? (L() === 'ar' ? 'ماذا تريدين أن تنجزي اليوم؟' : 'What gentle step would feel good today?')
    : st.pct >= 99
      ? (L() === 'ar' ? 'أنجزتِ كل شيء — يوم يستحق الاحتفال.' : 'You completed everything today — well done.')
      : (L() === 'ar' ? `لديكِ ${st.n} أهداف اليوم — خطوة خطوة.` : `${st.n} goal(s) for today — one step at a time.`);
  $('#dateTxt').textContent = fmtDate(t0, L());
  localizeDefaultCity(L());
  const cObj = findCountry(S.profile.countryCode, L());
  const cityLabel = S.profile.cityDisplay || S.profile.city || (cObj ? cObj.defaultCity : '');
  $('#locTxt').innerHTML = cObj
    ? `${flagImgHTML(cObj.code, cObj.name)} <span>${esc(cityLabel)}, ${esc(cObj.name)}</span>`
    : esc(cityLabel);

  renderClock();
  const journey = S.created ? diffDays(t0, S.created) + 1 : 1;
  const streak = streakInfo();
  const cy = getCycleStatus(S.wellness, t0, L());
  syncCompanionAvatar();

  $('#heroChips').innerHTML = `
    <span class="pill">${ico('s-target')}${esc(tr('dayJourney', { n: journey }))}</span>
    <span class="pill">${ico('s-clock')}<span id="leftTxt"></span></span>
    ${streak >= 1 ? `<span class="pill">${ico('s-flame')}${esc(streak === 1 ? tr('streakDay') : tr('streakDays', { n: streak }))}</span>` : ''}
    <button type="button" class="pill btn-pill" data-act="syncNow"><span id="syncPillDot" class="badge-dot ${syncStatus === 'synced' ? '' : 'off'}"></span><span id="syncPillTxt">${esc(syncStatus === 'synced' ? tr('synced') : tr('localOnly'))}</span></button>
    ${S.wellness?.cycleEnabled ? `<button type="button" class="pill btn-pill" data-act="wellnessOpen">${ico('s-droplet')}${esc(cy ? tr('cycleDayBadge', { d: cy.day, p: cy.phaseLabel }) : tr('cycleTitle'))}</button>` : ''}
  `;
  renderLeft();
  renderWeatherCard();
}
function renderClock() {
  const c = fmtClock(pNow(), L());
  const el = $('#clock');
  if (el) el.innerHTML = `${c.t}<small>:${c.s}</small><span class="ap">${c.ap}</span>`;
}
function renderLeft() {
  const p = pNow();
  const left = (24 - p.h) * 3600 - p.mi * 60 - p.s;
  const el = $('#leftTxt');
  if (el) el.textContent = tr('leftInDay', { t: durText(left, L()) });
}
function renderRing() {
  const t0 = tKey(), day = getDay(t0, true), st = dayStats(day), pct = st.pct === null ? 0 : st.pct, xp = xpInfo();
  const eObj = day.mood?.morning ? ENERGY[day.mood.morning - 1] : null;
  $('#ringCard').innerHTML = `
    <div class="ring"><div style="position:absolute;inset:0">${ringSVG(ui.lastPct === null ? 0 : ui.lastPct)}</div><div class="mid"><b class="num">${round(pct)}%</b><span>${esc(tr('todayProgress'))}</span></div></div>
    <div class="ring-info">
      <h3>${esc(tr('yourProgress'))}</h3>
      <p class="muted">${esc(st.n ? tr('completedOf', { d: st.done, n: st.n }) : tr('addFirstGoal'))}</p>
      <div class="mini">
        <span class="pill">${ico('c-general')}${esc(tr('levelShort', { lv: xp.level, name: xp.name }))}</span>
        <button type="button" class="pill btn-pill" data-act="energyOpen">${eObj ? `${eObj.e} ${esc(eObj[L()])}` : esc(tr('myEnergy'))}</button>
      </div>
      <div class="lvl"><i style="width:${round(xp.pct * 100)}%"></i></div>
      <span class="tiny muted">${esc(xp.next ? tr('pointsToNext', { p: xp.toNext, n: xp.next.n }) : tr('topLevel'))}</span>
    </div>
    <svg class="deco" style="inset-inline-end:10px;top:8px;width:24px;height:24px;color:var(--gold);opacity:.6"><use href="#i-star"/></svg>`;
  const bar = $('#ringCard .bar');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const R = 52, C = 2 * Math.PI * R;
    if (bar) bar.setAttribute('stroke-dashoffset', (C * (1 - clamp(pct, 0, 100) / 100)).toFixed(1));
  }));
  ui.lastPct = pct;
}
function renderEnergy(force = false) {
  const day = getDay(tKey(), true), c = $('#energyCard');
  const need = !(day.mood && day.mood.morning) && pNow().h < 21;
  if (!need && !force) { c.hidden = true; return; }
  c.hidden = false;
  const cur = day.mood?.morning;
  c.innerHTML = `<div class="card-h"><h2>${esc(tr('energyTitle'))}</h2><span class="tiny muted">${esc(tr('energySub'))}</span></div>
    <div class="moods" role="group">${ENERGY.map(e => `<button type="button" class="mood" data-act="energy" data-v="${e.v}" aria-pressed="${cur === e.v}"><span>${e.e}</span>${esc(e[L()])}</button>`).join('')}</div>`;
}
function renderSuggestions() {
  const list = suggestions();
  ui.sug = list;
  $('#sugStrip').innerHTML = list.map((g, i) => `
    <button type="button" class="sug" data-act="sugAdd" data-i="${i}">
      ${catIcon(g.cat)}
      <b>${esc(g.t)}</b>
      <small>${esc(targetText(g, L()) || timeLabel(g.time, L()) || '')}</small>
      <span class="why">${esc(g.why || '')}</span>
    </button>
  `).join('');
  $('#ritualRow').innerHTML = (RITUALS[L()] || []).map(r =>
    `<button type="button" class="ritual-chip" data-act="ritual" data-id="${r.id}">${esc(r.name)}</button>`
  ).join('');
}
function renderGoals() {
  const tk = tKey();
  const appts = getAppointments(tk);
  const toolbar = `
    <div class="goal-toolbar">
      <div class="seg" role="tablist">
        <button type="button" role="tab" data-act="goalView" data-v="list" aria-selected="${ui.goalView === 'list'}">${esc(tr('viewList'))}</button>
        <button type="button" role="tab" data-act="goalView" data-v="timeline" aria-selected="${ui.goalView === 'timeline'}">${esc(tr('viewTimeline'))}${appts.length ? ` (${appts.length})` : ''}</button>
      </div>
      <button type="button" class="btn soft sm" data-act="apptAdd" data-k="${tk}">${ico('s-appt')}<span>+ ${esc(tr('newAppt'))}</span></button>
    </div>`;
  const body = ui.goalView === 'timeline' ? timelineHTML(tk) : goalListHTML(tk, true, true);
  $('#goalList').innerHTML = toolbar + body;
}
function renderMsg() {
  const nowInfo = buildNowInfo();
  const check = buildProactiveCheckin(S, S.weatherCache, nowInfo, liveUnderstanding);
  $('#msgCard').innerHTML = `
    <div class="who">${ico('s-mail')}${esc(tr('msgTitle'))}</div>
    <div class="txt"><p>${esc(check.text)}</p><p class="tiny muted" style="margin-top:6px">${esc(coachNow())}</p></div>
    <div class="checkin-chips">
      ${check.chips.map(ch => `<button type="button" class="checkin-chip" data-act="aiPrompt" data-p="${esc(ch.prompt)}">${esc(ch.label)}</button>`).join('')}
    </div>
    <div class="actionrow" style="margin-top:12px">
      <button type="button" class="btn soft sm" data-act="aiOpen">${ico('s-chat')}${esc(tr('askAiBtn'))}</button>
      <button type="button" class="btn ghost sm" data-act="calmOpen">${ico('s-breath')}${esc(tr('calmLabel'))}</button>
    </div>
    <svg class="msg-art" viewBox="0 0 80 60" aria-hidden="true" style="inset-inline-end:10px;bottom:8px"><use href="#i-envelope"/></svg>
    <svg class="deco" style="inset-inline-start:8px;top:8px;width:20px;height:20px;color:var(--primary)"><use href="#i-heart"/></svg>`;
}
function renderFinish() {
  const t0 = tKey(), day = getDay(t0, true), st = dayStats(day), h = pNow().h;
  const y = addDays(t0, -1), yd = S.days[y];
  const yMissed = yd && (yd.goals || []).length && !(yd.review && yd.review.at) && diffDays(y, S.created || y) >= 0;
  const reviewed = day.review && day.review.at;
  let html = `<div class="card-h"><h2>${ico('s-cal')}${esc(tr('finishTitle'))}</h2></div>`;
  if (reviewed) {
    html += `<p class="muted" style="margin-bottom:12px">${esc(tr('reviewedText'))}</p>
      <div class="actionrow"><button type="button" class="btn" data-act="report" data-k="${t0}">${esc(tr('viewReport'))}</button><button type="button" class="btn soft" data-act="review" data-k="${t0}">${esc(tr('editReview'))}</button></div>`;
  } else {
    html += `<p class="muted" style="margin-bottom:12px">${esc(st.n ? tr('reviewPrompt') : tr('reviewFirstPrompt'))}</p>
      <button type="button" class="btn ${h >= 17 || st.pct >= 99 ? '' : 'soft'}" data-act="review" data-k="${t0}" ${st.n ? '' : 'disabled'}>${esc(tr('reviewBtn'))}</button>`;
  }
  if (yMissed) {
    html += `<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)"><span class="tiny muted">${esc(tr('yesterdayUnreviewed'))}</span> <button type="button" class="btn ghost sm" data-act="review" data-k="${y}" style="margin-inline-start:6px">${esc(tr('reviewNow'))}</button></div>`;
  }
  $('#finishCard').innerHTML = html;
}
function renderToday() {
  ensureToday();
  renderHero(); renderRing(); renderEnergy(); renderSuggestions(); renderGoals(); renderMsg(); renderFinish();
}

/* ============ FX, Toast & Sheet System ============ */
function sparkFx(el) {
  if (reduceMotion() || !el) return;
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, fx = $('#fx');
  const cols = ['var(--gold)', 'var(--accent)', 'var(--lavender)', 'var(--peach)'];
  for (let i = 0; i < 7; i++) {
    const a = (Math.PI * 2 * i) / 7 + Math.random() * 0.5, d = 34 + Math.random() * 24;
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'spark'); s.style.left = `${cx - 7}px`; s.style.top = `${cy - 7}px`; s.style.color = cols[i % cols.length];
    s.style.setProperty('--dx', `${Math.cos(a) * d}px`); s.style.setProperty('--dy', `${Math.sin(a) * d}px`);
    s.innerHTML = '<use href="#i-spark"/>'; fx.appendChild(s); setTimeout(() => s.remove(), 760);
  }
}
function showerFx() {
  if (reduceMotion()) return;
  const fx = $('#fx'), wrap = document.createElement('div'); wrap.className = 'confetti';
  const cols = ['var(--gold)', 'var(--accent)', 'var(--lavender)', 'var(--peach)', 'var(--primary)'], ids = ['i-star', 'i-spark', 'i-heart'];
  for (let i = 0; i < 24; i++) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), sz = 12 + Math.random() * 14;
    s.setAttribute('width', sz); s.setAttribute('height', sz); s.style.left = `${Math.random() * 100}%`; s.style.color = cols[i % cols.length];
    s.style.animationDuration = `${2.2 + Math.random() * 1.8}s`; s.style.animationDelay = `${Math.random() * 0.7}s`;
    s.innerHTML = `<use href="#${ids[i % 3]}"/>`; wrap.appendChild(s);
  }
  fx.appendChild(wrap); setTimeout(() => wrap.remove(), 4600);
}
function toast(msg, actionLabel, onAction) {
  const root = $('#toastRoot'); root.innerHTML = '';
  const el = document.createElement('div'); el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button type="button">${esc(actionLabel)}</button>` : ''}`;
  if (actionLabel) el.querySelector('button').onclick = () => { root.innerHTML = ''; onAction && onAction(); };
  root.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { if (root.contains(el)) root.innerHTML = ''; }, actionLabel ? 6000 : 3500);
}
function armBtn(btn, label, fn) {
  if (btn.dataset.armed) { fn(); return; }
  const old = btn.innerHTML; btn.dataset.armed = '1'; btn.innerHTML = label;
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.innerHTML = old; } }, 4000);
}
function openSheet(html, state) {
  closeSheet(true);
  const root = $('#sheetRoot');
  const wideCls = state?.wide ? ' sheet-wide' : '';
  root.innerHTML = `<div class="overlay" data-overlay><div class="sheet${wideCls}" role="dialog" aria-modal="true"><div class="grab"></div><button type="button" class="icon-btn x" data-act="close" aria-label="${esc(tr('close'))}">${ico('s-close')}</button><div id="sheetBody">${html}</div></div></div>`;
  $('[data-overlay]').addEventListener('mousedown', ev => { if (ev.target.hasAttribute('data-overlay')) closeSheet(); });
  document.body.style.overflow = 'hidden';
  sheetState = state || { type: 'misc' };
}
function setSheetBody(html) { const b = $('#sheetBody'); if (b) b.innerHTML = html; }
function closeSheet(silent = false) {
  if (typeof sheetCleanup === 'function') { try { sheetCleanup(); } catch { /* ignore */ } sheetCleanup = null; }
  $('#sheetRoot').innerHTML = ''; document.body.style.overflow = '';
  const st = sheetState; sheetState = null;
  if (!silent && st && st.onClose) st.onClose();
}

/* ============ Goal CRUD ============ */
function findGoal(k, id) { const d = S.days[k]; return d ? (d.goals || []).find(g => g.id === id) : null; }
function addGoalTo(k, parsed, rep = false) {
  const d = getDay(k, true);
  const g = newGoalFrom({ ...parsed, rep }, false);
  if (rep) { const r = { ...parsed, id: uid() }; S.repeats.push(r); g.rid = r.id; g.rep = true; }
  d.goals.push(g);
  if (!S.created) S.created = tKey();
  return g;
}
function removeGoal(k, id) {
  const d = S.days[k]; if (!d) return null;
  const i = d.goals.findIndex(g => g.id === id); if (i < 0) return null;
  const [g] = d.goals.splice(i, 1);
  if (!S.deletedGoalIds.includes(id)) S.deletedGoalIds.push(id);
  return { g, i };
}
function afterChange(k, opts = {}) {
  save();
  if (k === tKey()) { renderRing(); renderGoals(); renderSuggestions(); renderMsg(); renderFinish(); renderHero(); renderEnergy(); }
  if (sheetState?.type === 'day' && sheetState.k === k) setSheetBody(daySheetHTML(k));
  if (sheetState?.type === 'review' && sheetState.k === k) {
    const el = $('#revGoals');
    if (el) el.innerHTML = goalListHTML(k, false, false);
  }
  if (ui.tab !== 'today') renderTab(ui.tab);
  const p = pctOfKey(k);
  if (k === tKey() && p !== null && p >= 99.5 && !opts.silent && ui.celebrated !== k) {
    ui.celebrated = k; showerFx();
    toast(L() === 'ar' ? 'أنهيتِ كل أهداف اليوم! 🎉' : 'You finished every goal today! 🎉');
  }
  if (p !== null && p < 99.5 && ui.celebrated === k) ui.celebrated = null;
  checkBadges();
}

/* ============ Add / Edit Goal Sheets ============ */
function parseHTML(list) {
  if (!list.length) return `<div class="parse empty-p">${ico('s-bulb')}<span>${esc(tr('parseHint'))}</span></div>`;
  return list.slice(0, 4).map(g => `<div class="parse" style="margin-bottom:8px">${catIcon(g.cat)}<div style="min-width:0"><b>${esc(g.t)}</b><div class="tiny muted">${esc([catName(g.cat), targetText(g, L()), g.time ? timeLabel(g.time, L()) : ''].filter(Boolean).join(' · '))}</div></div></div>`).join('');
}
function openAddSheet(k) {
  const libObj = LIB[L()], groups = Object.keys(libObj);
  const have = new Set((getDay(k, true).goals || []).map(titleKey));
  const chipsHTML = sel => (sel === '__all__' ? Object.values(libObj).flat() : (libObj[sel] || [])).map(s => {
    const g = parseGoal(s, L()), used = have.has(norm(g.t));
    return `<button type="button" class="qchip" data-add-chip="${esc(s)}" ${used ? 'disabled style="opacity:.55"' : ''}>${catIcon(g.cat)}${esc(s)}${used ? ' ✓' : ''}</button>`;
  }).join('');
  openSheet(`
    <h2>${esc(k === tKey() ? tr('newGoal') : fmtDateShort(k, L()))}</h2>
    <p class="muted tiny">${esc(tr('addGoalSheet'))}</p>
    <div class="field"><textarea id="goalIn" class="inp" rows="2" style="min-height:74px" placeholder="${esc(tr('addGoalPh'))}"></textarea></div>
    <div id="parsePrev">${parseHTML([])}</div>
    <div class="toggle" style="margin:10px 0"><span>${esc(tr('repeatDaily'))}</span><button type="button" class="sw" role="switch" aria-checked="false" id="repSw"></button></div>
    <div class="actionrow"><button type="button" class="btn" id="addBtn" disabled>${ico('s-plus')}${esc(tr('add'))}</button></div>
    <h3 style="margin:16px 0 6px;font-size:1.02rem">${esc(tr('readyTitle'))}</h3>
    <div class="tabs" id="libTabs">${[['__all__', tr('all')], ...groups.map(gn => [gn, gn])].map(([v, label]) => `<button type="button" class="tab" aria-pressed="${ui.addSel === v}" data-lib-tab="${esc(v)}">${esc(label)}</button>`).join('')}</div>
    <div class="chipgrid" id="libChips">${chipsHTML(ui.addSel)}</div>
    <div style="margin-top:16px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div>
  `, { type: 'add', k });

  const inp = $('#goalIn'), prev = $('#parsePrev'), btn = $('#addBtn'), sw = $('#repSw');
  let cur = [];
  const upd = () => {
    cur = splitInput(inp.value).map(s => parseGoal(s, L())).filter(Boolean);
    prev.innerHTML = parseHTML(cur);
    btn.disabled = !cur.length;
  };
  inp.addEventListener('input', upd);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); btn.click(); } });
  sw.onclick = () => sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') !== 'true');
  btn.onclick = () => {
    if (!cur.length) return;
    const rep = sw.getAttribute('aria-checked') === 'true';
    cur.forEach(p => addGoalTo(k, p, rep));
    closeSheet(); afterChange(k, { silent: true });
    toast(L() === 'ar' ? 'أُضيف الهدف بنجاح ♡' : 'Goal added ♡');
  };
  $('#libTabs').onclick = e => {
    const b = e.target.closest('[data-lib-tab]'); if (!b) return;
    ui.addSel = b.dataset.libTab;
    $$('#libTabs .tab').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('#libChips').innerHTML = chipsHTML(ui.addSel);
  };
  $('#libChips').onclick = e => {
    const b = e.target.closest('[data-add-chip]'); if (!b || b.disabled) return;
    addGoalTo(k, parseGoal(b.dataset.addChip, L()), sw.getAttribute('aria-checked') === 'true');
    b.disabled = true; b.style.opacity = 0.55; b.append(' ✓');
    sparkFx(b); afterChange(k, { silent: true });
  };
}

function openGoalMenu(k, id) {
  const g = findGoal(k, id); if (!g) return;
  openSheet(`
    <h2>${esc(g.t)}</h2>
    <p class="muted tiny">${esc([catName(g.cat), targetText(g, L())].filter(Boolean).join(' · '))}</p>
    <div class="field"><label for="gName">${esc(tr('goalName'))}</label><input id="gName" class="inp" value="${esc(g.t)}" maxlength="80"></div>
    ${g.kind !== 'check' ? `
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field" style="margin:0"><label for="gTarget">${esc(tr('goalTarget'))}</label><input id="gTarget" class="inp num" type="number" min="1" max="999" value="${g.target}"></div>
        <div class="field" style="margin:0"><label for="gCount">${esc(tr('goalDoneSoFar'))}</label><input id="gCount" class="inp num" type="number" min="0" max="999" value="${Math.floor(g.count || 0)}"></div>
      </div>` : ''}
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field" style="margin:0"><label for="gTime">${esc(L() === 'ar' ? 'الفترة' : 'Time of day')}</label>
        <select id="gTime" class="inp">
          <option value="" ${!g.time ? 'selected' : ''}>${esc(tr('groupAnytime'))}</option>
          <option value="morning" ${g.time === 'morning' ? 'selected' : ''}>${esc(tr('groupMorning'))}</option>
          <option value="noon" ${g.time === 'noon' ? 'selected' : ''}>${esc(tr('groupNoon'))}</option>
          <option value="evening" ${g.time === 'evening' ? 'selected' : ''}>${esc(tr('groupEvening'))}</option>
        </select>
      </div>
      <div class="field" style="margin:0"><label for="gAtTime">${esc(tr('apptStart'))}</label>
        <input id="gAtTime" type="time" class="inp num" value="${esc(g.atTime || '')}">
      </div>
    </div>
    <div class="field"><label for="gNote">${esc(tr('goalNote'))}</label><input id="gNote" class="inp" value="${esc(g.note || '')}" maxlength="140"></div>
    <div class="toggle" style="margin-bottom:12px"><span>${esc(tr('repeatDaily'))}</span><button type="button" class="sw" role="switch" aria-checked="${Boolean(g.rep)}" id="gRep"></button></div>
    <div class="actionrow"><button type="button" class="btn" id="gSave">${esc(tr('save'))}</button><button type="button" class="btn soft" id="gFocus">${ico('s-focus')}${esc(tr('focusStart'))}</button><button type="button" class="btn soft" id="gTomorrow">${ico('s-next')}${esc(tr('goalPushTomorrow'))}</button></div>
    <div class="actionrow" style="margin-top:10px"><button type="button" class="btn danger sm" id="gDel">${ico('s-trash')}${esc(tr('goalDelete'))}</button></div>
  `, { type: 'goal', k, id });
  const rep = $('#gRep');
  rep.onclick = () => rep.setAttribute('aria-checked', rep.getAttribute('aria-checked') !== 'true');
  $('#gFocus').onclick = () => openFocusSheet(k, id);
  $('#gSave').onclick = () => {
    const name = $('#gName').value.trim(); if (name) g.t = name;
    if (g.kind !== 'check') {
      const tg = parseInt($('#gTarget').value, 10); if (tg > 0) g.target = tg;
      const c = parseFloat($('#gCount').value); g.count = Number.isNaN(c) ? 0 : Math.max(0, c);
      if (g.count >= g.target) markDone(g, true);
      else if (g.done) { g.done = false; g.doneAt = null; }
    }
    g.time = $('#gTime').value || null;
    g.atTime = $('#gAtTime').value || null;
    g.note = $('#gNote').value.trim();
    g.updatedAt = Date.now();
    const wantRep = rep.getAttribute('aria-checked') === 'true';
    if (wantRep && !g.rep) { const r = { id: uid(), t: g.t, cat: g.cat, kind: g.kind, target: g.target, unit: g.unit, time: g.time }; S.repeats.push(r); g.rid = r.id; g.rep = true; }
    if (!wantRep && g.rep) { S.repeats = S.repeats.filter(r => r.id !== g.rid); g.rep = false; g.rid = null; }
    closeSheet(); afterChange(k, { silent: true }); toast(tr('save'));
  };
  $('#gTomorrow').onclick = () => {
    const r = removeGoal(k, id); if (!r) return;
    getDay(addDays(k, 1), true).goals.push({ ...r.g, id: uid(), done: false, doneAt: null, doneH: null, count: 0, timer: null, at: Date.now(), updatedAt: Date.now() });
    closeSheet(); afterChange(k, { silent: true });
    toast(L() === 'ar' ? 'نقلتُه إلى غد ♡' : 'Moved to tomorrow ♡');
  };
  $('#gDel').onclick = () => {
    const r = removeGoal(k, id); if (!r) return;
    closeSheet(); afterChange(k, { silent: true });
    toast(tr('goalDeleted'), tr('undo'), () => {
      S.deletedGoalIds = S.deletedGoalIds.filter(x => x !== r.g.id);
      const d = getDay(k, true); d.goals.splice(Math.min(r.i, d.goals.length), 0, r.g);
      afterChange(k, { silent: true });
    });
  };
}

/* ============ Appointments & Focus Timer Modals ============ */
function openAppointmentSheet(k = tKey(), apptId = null) {
  const existing = apptId ? getAppointments(k).find(a => a.id === apptId) : null;
  const startVal = existing?.startTime || existing?.start || '10:00';
  const endVal = existing?.endTime || existing?.end || '11:00';
  openSheet(`
    <h2>${ico('s-appt')} ${esc(existing ? existing.title : tr('newAppt'))}</h2>
    <p class="muted tiny">${esc(fmtDate(k, L()))}</p>
    <div class="field"><label for="apTitle">${esc(tr('apptTitle'))}</label><input id="apTitle" class="inp" maxlength="100" value="${esc(existing?.title || '')}" placeholder="${esc(L() === 'ar' ? 'مثال: موعد دكتور أو مكالمة مهمة' : 'e.g. Dentist visit or team call')}"></div>
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field" style="margin:0"><label for="apStart">${esc(tr('apptStart'))}</label><input id="apStart" type="time" class="inp num" value="${esc(startVal)}"></div>
      <div class="field" style="margin:0"><label for="apEnd">${esc(tr('apptEnd'))}</label><input id="apEnd" type="time" class="inp num" value="${esc(endVal)}"></div>
    </div>
    <div class="two" style="display:grid;grid-template-columns:1.3fr .7fr;gap:10px;margin-top:10px">
      <div class="field" style="margin:0"><label for="apLoc">${esc(tr('apptLoc'))}</label><input id="apLoc" class="inp" maxlength="100" value="${esc(existing?.location || '')}"></div>
      <div class="field" style="margin:0"><label for="apRem">${esc(tr('apptRem'))}</label><input id="apRem" type="number" min="0" max="1440" class="inp num" value="${existing?.reminderMins ?? 30}"></div>
    </div>
    <div class="actionrow" style="margin-top:14px">
      <button type="button" class="btn" id="apSave">${ico('s-check')}${esc(tr('save'))}</button>
      ${existing ? `<button type="button" class="btn soft" id="apIcs">${ico('s-cal')}${esc(tr('apptIcs'))}</button>` : ''}
    </div>
    ${existing ? `<div class="actionrow" style="margin-top:10px"><button type="button" class="btn danger sm" id="apDel">${ico('s-trash')}${esc(tr('goalDelete'))}</button></div>` : ''}
  `, { type: 'appt', k, apptId });

  $('#apSave').onclick = () => {
    const title = $('#apTitle').value.trim();
    if (!title) return;
    upsertAppointment(k, {
      id: existing?.id,
      title,
      startTime: $('#apStart').value || '10:00',
      endTime: $('#apEnd').value || '',
      location: $('#apLoc').value.trim(),
      reminderMins: Number($('#apRem').value || 0)
    });
    saveNow();
    closeSheet();
    ui.goalView = 'timeline';
    renderGoals();
    toast(tr('apptAdded'));
  };
  const icsBtn = $('#apIcs');
  if (icsBtn && existing) {
    icsBtn.onclick = () => {
      if (downloadAppointmentICS(existing, k, L())) {
        toast(L() === 'ar' ? 'تم تحميل ملف الموعد .ics ♡' : 'Downloaded appointment .ics ♡');
      }
    };
  }
  const delBtn = $('#apDel');
  if (delBtn && existing) {
    delBtn.onclick = () => {
      const r = removeAppointment(k, existing.id);
      if (!r) return;
      saveNow();
      closeSheet();
      renderGoals();
      toast(tr('apptDeleted'), tr('undo'), () => {
        S.deletedApptIds = S.deletedApptIds.filter(x => x !== r.appt.id);
        const d = getDay(k, true);
        d.appointments = d.appointments || [];
        d.appointments.splice(Math.min(r.i, d.appointments.length), 0, r.appt);
        saveNow();
        renderGoals();
      });
    };
  }
}

function openFocusSheet(k, goalId) {
  const g = findGoal(k, goalId);
  if (!g) return;
  let totalMin = g.kind === 'time' ? Math.max(1, Math.min(180, Math.round(g.target || 25))) : 25;
  let totalSec = totalMin * 60;
  let remSec = totalSec;
  let running = false;
  let iv = null;

  const stopTimer = () => {
    running = false;
    if (iv) { clearInterval(iv); iv = null; }
  };

  const draw = () => {
    const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    const pct = totalSec > 0 ? ((totalSec - remSec) / totalSec) * 100 : 0;
    const R = 82, C = 2 * Math.PI * R, off = C * (1 - clamp(pct, 0, 100) / 100);
    setSheetBody(`
      <h2>${ico('s-focus')} ${esc(tr('focusTitle'))}</h2>
      <p class="muted tiny">${esc(g.t)}</p>
      <div class="focus-wrap">
        <div class="focus-ring">
          <svg viewBox="0 0 190 190" aria-hidden="true">
            <circle cx="95" cy="95" r="${R}" fill="none" stroke="var(--track)" stroke-width="12"/>
            <circle cx="95" cy="95" r="${R}" fill="none" stroke="url(#gRing)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
          </svg>
          <div class="focus-clock"><span id="focusClockTxt">${mm}:${ss}</span><small>${esc(tr('focusMinutes', { m: totalMin }))}</small></div>
        </div>
        <div class="focus-presets">
          ${[15, 25, 45].map(m => `<button type="button" class="tab" data-f-min="${m}" aria-pressed="${totalMin === m}">${esc(tr('focusMinutes', { m }))}</button>`).join('')}
        </div>
        <div class="actionrow">
          <button type="button" class="btn" id="focusToggleBtn">${ico(running ? 's-pause' : 's-play')}${esc(running ? tr('focusPause') : (remSec < totalSec ? tr('focusResume') : tr('focusStart')))}</button>
          <button type="button" class="btn soft" id="focusDoneBtn">${ico('s-check')}${esc(tr('done'))}</button>
        </div>
      </div>
    `);
    $$('[data-f-min]').forEach(b => {
      b.onclick = () => {
        stopTimer();
        totalMin = +b.dataset.fMin;
        totalSec = totalMin * 60;
        remSec = totalSec;
        draw();
      };
    });
    $('#focusToggleBtn').onclick = () => {
      if (running) {
        stopTimer();
        draw();
      } else {
        running = true;
        if (remSec <= 0) remSec = totalSec;
        iv = setInterval(() => {
          remSec = Math.max(0, remSec - 1);
          if (remSec <= 0) {
            stopTimer();
            markDone(g, true);
            afterChange(k);
            toast(tr('focusDone'));
            showerFx();
            if (sheetState?.type === 'focus') draw();
            return;
          }
          const txt = $('#focusClockTxt');
          if (txt) {
            const m2 = String(Math.floor(remSec / 60)).padStart(2, '0');
            const s2 = String(remSec % 60).padStart(2, '0');
            txt.textContent = `${m2}:${s2}`;
          }
          const progCircle = $('#sheetBody .focus-ring svg circle:nth-child(2)');
          if (progCircle) {
            const p2 = ((totalSec - remSec) / totalSec) * 100;
            progCircle.setAttribute('stroke-dashoffset', (C * (1 - clamp(p2, 0, 100) / 100)).toFixed(1));
          }
        }, 1000);
        draw();
      }
    };
    $('#focusDoneBtn').onclick = () => {
      stopTimer();
      markDone(g, true);
      closeSheet();
      afterChange(k);
      toast(tr('focusDone'));
    };
  };

  openSheet('<div></div>', { type: 'focus', k, goalId });
  sheetCleanup = stopTimer;
  draw();
}

/* ============ Agentic Action Execution + Undo Snapshots ============ */
function executeAiActions(actions) {
  if (!Array.isArray(actions) || !actions.length) return { appliedLabels: [], undoSnapshot: null };
  const snapshot = structuredClone(S);
  const appliedLabels = [];
  const isAr = L() === 'ar';
  let touchedDay = false;
  let touchedPrint = false;

  const matchGoal = (dayObj, query) => {
    const q = norm(query);
    if (!q || !dayObj?.goals?.length) return null;
    return dayObj.goals.find(g => norm(g.t) === q)
      || dayObj.goals.find(g => norm(g.t).includes(q) || q.includes(norm(g.t)))
      || null;
  };

  for (const act of actions) {
    if (!act || typeof act !== 'object') continue;
    const targetKey = addDays(tKey(), Number(act.dayOffset) === 1 ? 1 : 0);

    if (act.type === 'add_goal' && act.title) {
      const g = addGoalTo(targetKey, {
        t: act.title,
        cat: act.cat || 'general',
        kind: act.kind || 'check',
        target: act.target || 1,
        unit: act.unit || '',
        time: act.time || null
      }, false);
      if (act.atTime) g.atTime = act.atTime;
      appliedLabels.push(isAr ? `هدف: ${act.title}` : `Goal: ${act.title}`);
      touchedDay = true;
    } else if (act.type === 'add_appointment' && act.title && act.startTime) {
      upsertAppointment(targetKey, {
        title: act.title,
        startTime: act.startTime,
        endTime: act.endTime || '',
        location: act.location || '',
        reminderMins: act.reminderMins ?? 30
      });
      appliedLabels.push(isAr ? `موعد ${act.startTime}: ${act.title}` : `Appt ${act.startTime}: ${act.title}`);
      touchedDay = true;
    } else if (act.type === 'set_schedule' && Array.isArray(act.items) && act.items.length) {
      const d = getDay(targetKey, true);
      if (act.replace) {
        d.goals = [];
        d.appointments = [];
      }
      for (const it of act.items) {
        if (!it?.title) continue;
        if (it.kind === 'appointment' && it.startTime) {
          upsertAppointment(targetKey, {
            title: it.title,
            startTime: it.startTime,
            endTime: it.endTime || '',
            location: it.location || ''
          });
        } else {
          const g = addGoalTo(targetKey, {
            t: it.title,
            cat: it.cat || 'general',
            kind: it.durationMin ? 'time' : 'check',
            target: it.durationMin || 1,
            unit: it.durationMin ? (isAr ? 'دقيقة' : 'min') : '',
            time: null
          }, false);
          if (it.startTime) g.atTime = it.startTime;
        }
      }
      appliedLabels.push(isAr ? `جدول (${act.items.length} عناصر)` : `Schedule (${act.items.length} items)`);
      touchedDay = true;
    } else if (act.type === 'complete_goal' && act.titleMatch) {
      const g = matchGoal(getDay(tKey(), false), act.titleMatch);
      if (g) {
        markDone(g, true);
        appliedLabels.push(isAr ? `إنجاز: ${g.t}` : `Completed: ${g.t}`);
        touchedDay = true;
      }
    } else if (act.type === 'reschedule_goal' && act.titleMatch) {
      const fromDay = getDay(tKey(), false);
      const g = matchGoal(fromDay, act.titleMatch);
      if (g) {
        const destKey = addDays(tKey(), Number(act.toDayOffset) === 0 ? 0 : 1);
        if (destKey !== tKey()) {
          const r = removeGoal(tKey(), g.id);
          if (r) {
            const moved = { ...r.g, id: uid(), done: false, doneAt: null, doneH: null, at: Date.now(), updatedAt: Date.now() };
            if (act.atTime) moved.atTime = act.atTime;
            getDay(destKey, true).goals.push(moved);
          }
        } else if (act.atTime) {
          g.atTime = act.atTime;
          g.updatedAt = Date.now();
        }
        appliedLabels.push(isAr ? `نقل: ${g.t}` : `Moved: ${g.t}`);
        touchedDay = true;
      }
    } else if (act.type === 'add_reminder' && act.title && act.time) {
      S.reminders.push({
        id: `rem_${uid()}`,
        time: act.time,
        enabled: true,
        label: { ar: act.title, en: act.title },
        title: act.title
      });
      if (isNativeApp()) scheduleNativeReminders(S.reminders, L());
      appliedLabels.push(isAr ? `تذكير ${act.time}` : `Reminder ${act.time}`);
    } else if (act.type === 'enable_cycle_tracker') {
      S.wellness.cycleEnabled = true;
      if (act.logStartToday) S.wellness = logPeriodStart(S.wellness, tKey());
      appliedLabels.push(isAr ? 'تفعيل متابعة الدورة' : 'Enabled cycle tracker');
      touchedDay = true;
    } else if (act.type === 'log_cycle_symptom' && S.wellness?.cycleEnabled === true) {
      const existing = getTodayCycleLog(S.wellness, tKey());
      const nextSyms = act.symptom ? Array.from(new Set([...existing.symptoms, act.symptom])) : existing.symptoms;
      S.wellness = logCycleSymptoms(S.wellness, tKey(), {
        flow: act.flow || undefined,
        symptoms: nextSyms
      });
      appliedLabels.push(isAr ? 'تسجيل أعراض اليوم' : 'Logged cycle note');
    } else if (act.type === 'update_printable') {
      const patch = { ...act };
      if (!S.wellness?.cycleEnabled) patch.includeCycle = false;
      if (Array.isArray(patch.blocks)) {
        patch.blocks = patch.blocks.map(b => ({ time: b.time || '', text: b.title || b.text || '', kind: 'custom', done: false }));
      }
      S.printable = applyPrintablePatch(S.printable || defPrintable(L()), patch);
      appliedLabels.push(isAr ? 'تحديث المخطط الورقي' : 'Updated A4 planner');
      touchedPrint = true;
    }
  }

  if (!appliedLabels.length) return { appliedLabels: [], undoSnapshot: null };
  saveNow();
  if (touchedDay) {
    renderHero(); renderRing(); renderGoals(); renderSuggestions(); renderMsg(); renderFinish();
    if (ui.tab !== 'today') renderTab(ui.tab);
  }
  return { appliedLabels, undoSnapshot: snapshot, touchedPrint };
}

function undoAiAction(msgId) {
  const snap = ui.undoSnapshots.get(msgId);
  if (!snap) return false;
  S = migrate(snap);
  ui.undoSnapshots.delete(msgId);
  const msg = (S.aiChat || []).find(m => m.id === msgId);
  if (msg) delete msg.appliedLabels;
  saveNow();
  renderTab(ui.tab);
  toast(tr('aiActionUndone'));
  return true;
}

/* ============ Neural TTS Playback Controller (Cloud + Browser Fallback) ============ */
let activeAudio = null;
let activeAudioUrl = '';
let activeSpeakBtn = null;
let ttsSeq = 0;

function resetSpeakBtn(btn) {
  if (!btn) return;
  btn.classList.remove('is-playing');
  btn.disabled = false;
  if (btn.dataset.lblIdle) btn.textContent = btn.dataset.lblIdle;
  if (btn.dataset.ariaIdle) btn.setAttribute('aria-label', btn.dataset.ariaIdle);
}

function stopActiveAudio() {
  ttsSeq++;
  try {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.src = '';
    }
  } catch { /* ignore */ }
  activeAudio = null;
  if (activeAudioUrl) {
    try { URL.revokeObjectURL(activeAudioUrl); } catch { /* ignore */ }
    activeAudioUrl = '';
  }
  try {
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
  } catch { /* ignore */ }
  if (activeSpeakBtn) {
    resetSpeakBtn(activeSpeakBtn);
    activeSpeakBtn = null;
  }
}

function fallbackBrowserSpeak(text, gender, btnEl, mySeq) {
  try {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      if (mySeq === ttsSeq && btnEl) resetSpeakBtn(btnEl);
      activeSpeakBtn = null;
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(String(text || '').slice(0, 1800));
    const d = S.voiceDialect || 'auto';
    utt.lang = d === 'en' ? 'en-US' : (d.startsWith('ar-') ? d : (L() === 'en' ? 'en-US' : 'ar-EG'));
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const wantLang = utt.lang.slice(0, 2).toLowerCase();
    const langVoices = voices.filter(v => String(v.lang || '').toLowerCase().startsWith(wantLang));
    const pool = langVoices.length ? langVoices : voices;
    const wantMale = gender === 'male';
    const re = wantMale
      ? /male|david|mark|george|daniel|james|omar|tarik|hamed|shakir|kareem|paul|alex/i
      : /female|zira|hazel|samantha|victoria|karen|sara|salma|laila|hoda|zariyah|fatima|amira/i;
    const pickVoice = pool.find(v => re.test(v.name || '')) || pool[0];
    if (pickVoice) utt.voice = pickVoice;
    utt.pitch = wantMale ? 0.9 : 1.05;
    utt.rate = 0.98;
    utt.onend = () => { if (mySeq === ttsSeq) { resetSpeakBtn(btnEl); activeSpeakBtn = null; } };
    utt.onerror = () => { if (mySeq === ttsSeq) { resetSpeakBtn(btnEl); activeSpeakBtn = null; } };
    window.speechSynthesis.speak(utt);
  } catch {
    if (mySeq === ttsSeq) { resetSpeakBtn(btnEl); activeSpeakBtn = null; }
  }
}

async function speakText(text, btnEl = null) {
  const clean = String(text || '').trim().slice(0, 1200);
  if (!clean) return;
  if (btnEl && activeSpeakBtn === btnEl) {
    stopActiveAudio();
    return;
  }
  stopActiveAudio();
  const mySeq = ttsSeq;
  activeSpeakBtn = btnEl || null;
  if (btnEl) {
    if (btnEl.dataset.lblIdle === undefined && btnEl.textContent.trim() && !btnEl.querySelector('svg')) {
      btnEl.dataset.lblIdle = btnEl.textContent.trim();
    }
    if (btnEl.dataset.ariaIdle === undefined) {
      btnEl.dataset.ariaIdle = btnEl.getAttribute('aria-label') || tr('aiSpeak');
    }
    btnEl.classList.add('is-playing');
    if (btnEl.dataset.lblStop) btnEl.textContent = btnEl.dataset.lblStop;
    btnEl.setAttribute('aria-label', tr('voiceStop'));
  }

  const gender = S.settings?.voiceGender === 'male' ? 'male' : 'female';
  const voiceName = ensureVoicePreset(gender);
  try {
    const r = await synthesizeVoiceTts({ text: clean, gender, voiceName, lang: L() }, getApiBase());
    if (mySeq !== ttsSeq) return;
    let srcUrl = '';
    if (r && r.ok && r.audioBase64) {
      srcUrl = `data:${r.mimeType || 'audio/wav'};base64,${r.audioBase64}`;
    } else if (r && r.ok && r.blob) {
      srcUrl = URL.createObjectURL(r.blob);
      activeAudioUrl = srcUrl;
    }
    if (srcUrl && typeof Audio !== 'undefined') {
      const audio = new Audio(srcUrl);
      activeAudio = audio;
      audio.onended = () => { if (mySeq === ttsSeq) stopActiveAudio(); };
      audio.onerror = () => {
        if (mySeq !== ttsSeq) return;
        if (activeAudioUrl) { try { URL.revokeObjectURL(activeAudioUrl); } catch { /* ignore */ } activeAudioUrl = ''; }
        activeAudio = null;
        fallbackBrowserSpeak(clean, gender, btnEl, mySeq);
      };
      await audio.play();
      return;
    }
  } catch { /* fallback below */ }
  if (mySeq !== ttsSeq) return;
  fallbackBrowserSpeak(clean, gender, btnEl, mySeq);
}

function createVoiceController({ onTranscript, onStateChange }) {
  const SpeechRec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  let recorder = null;
  let stream = null;
  let chunks = [];
  let mode = ''; // 'media' | 'speech' | ''

  const stopTracks = () => {
    try { stream?.getTracks?.().forEach(t => t.stop()); } catch { /* ignore */ }
    stream = null;
  };

  const cleanup = () => {
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
    recorder = null;
    stopTracks();
    try { activeSpeechRec?.stop(); } catch { /* ignore */ }
    activeSpeechRec = null;
    mode = '';
    onStateChange?.('idle');
  };

  const startSpeechFallback = () => {
    if (!SpeechRec) { onStateChange?.('idle'); toast(tr('voiceFailed')); return; }
    try {
      const rec = new SpeechRec();
      activeSpeechRec = rec;
      const d = S.voiceDialect || 'auto';
      rec.lang = d === 'en' ? 'en-US' : (d.startsWith('ar-') ? d : (L() === 'en' ? 'en-US' : 'ar-EG'));
      rec.interimResults = false;
      mode = 'speech';
      onStateChange?.('recording');
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript || '';
        if (transcript) onTranscript?.(transcript);
      };
      rec.onend = () => { mode = ''; onStateChange?.('idle'); };
      rec.onerror = () => { mode = ''; onStateChange?.('idle'); toast(tr('voiceFailed')); };
      rec.start();
    } catch {
      mode = '';
      onStateChange?.('idle');
      toast(tr('voiceFailed'));
    }
  };

  const toggle = async () => {
    if (mode === 'media' && recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch { cleanup(); }
      return;
    }
    if (mode === 'speech' && activeSpeechRec) {
      cleanup();
      return;
    }
    const canMedia = typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
    if (canMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimePref = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => {
          try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
        });
        recorder = mimePref ? new MediaRecorder(stream, { mimeType: mimePref }) : new MediaRecorder(stream);
        chunks = [];
        recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        recorder.onstop = async () => {
          const mime = recorder?.mimeType || mimePref || 'audio/webm';
          const blob = new Blob(chunks, { type: mime });
          chunks = [];
          stopTracks();
          recorder = null;
          mode = '';
          if (!blob.size) { onStateChange?.('idle'); return; }
          onStateChange?.('transcribing');
          toast(tr('voiceTranscribing'));
          const d = S.voiceDialect || 'auto';
          const langArg = d === 'en' ? 'en' : (d.startsWith('ar-') ? 'ar' : 'auto');
          const r = await transcribeVoiceBlob(blob, { lang: langArg, dialect: d }, getApiBase());
          onStateChange?.('idle');
          if (r.ok && r.text) onTranscript?.(r.text);
          else toast(tr('voiceFailed'));
        };
        mode = 'media';
        onStateChange?.('recording');
        toast(tr('voiceRecording'));
        recorder.start();
        return;
      } catch {
        stopTracks();
        recorder = null;
        mode = '';
      }
    }
    startSpeechFallback();
  };

  const supported = Boolean(
    (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined')
    || SpeechRec
  );
  return { toggle, cleanup, supported };
}

function splitRedactChunks(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/(?<=[.!?؟!،؛\n])\s+|\n+/)
    .map(p => p.trim())
    .filter(p => p.length >= 2);
  if (parts.length <= 1 && raw.length > 50) {
    const words = raw.split(/\s+/);
    const out = [];
    for (let i = 0; i < words.length; i += 6) {
      out.push(words.slice(i, i + 6).join(' '));
    }
    return out.slice(0, 10);
  }
  return Array.from(new Set(parts)).slice(0, 10);
}

function openAiSheet(initialPrompt = '') {
  const nowInfo = buildNowInfo();
  const ctx = buildAiContext(S, S.weatherCache, nowInfo);
  const wStr = S.weatherCache?.current ? `${S.weatherCache.current.temp}°` : '—';
  let pendingSuggestedRem = null;
  let aiMultiMode = false;
  const aiSelectedIds = new Set();
  let redactMsgId = null;
  let redactCustomText = '';
  let redactForget = true;
  let voiceState = 'idle'; // 'idle' | 'recording' | 'transcribing'
  const dialectOptions = [
    ['auto', tr('dialectAuto')],
    ['ar-EG', tr('dialectEG')],
    ['ar-SA', tr('dialectSA')],
    ['ar-JO', tr('dialectLEV')],
    ['ar-MA', tr('dialectMAG')],
    ['en', tr('dialectEN')]
  ];

  const voice = createVoiceController({
    onTranscript: (text) => {
      const inp = $('#aiInput');
      if (inp) {
        inp.value = inp.value ? `${inp.value.trim()} ${text}` : text;
        inp.focus();
      }
    },
    onStateChange: (st) => {
      voiceState = st;
      const btn = $('#aiMicBtn');
      if (btn && btn.isConnected) {
        btn.classList.toggle('recording', st === 'recording');
        btn.disabled = st === 'transcribing';
        btn.setAttribute('aria-label', st === 'recording' ? tr('voiceStopSend') : tr('aiVoiceStart'));
      }
    }
  });

  const draw = () => {
    const msgs = S.aiChat || [];
    const mems = S.aiMemories || [];
    const vGender = S.settings?.voiceGender === 'male' ? 'male' : 'female';
    const memNormSet = new Set(mems.map(m => norm(m.text)).filter(Boolean));
    const forgottenNormSet = new Set((S.forgottenTopics || []).map(norm).filter(Boolean));
    const learnedTraits = (Array.isArray(liveUnderstanding?.traits) ? liveUnderstanding.traits : []).filter(trItem => {
      const nt = norm(trItem?.text || '');
      if (!nt || memNormSet.has(nt)) return false;
      for (const ft of forgottenNormSet) {
        if (nt === ft || nt.includes(ft) || ft.includes(nt)) return false;
      }
      return true;
    });
    const isLive = Boolean(lastAiSource && !['local-fallback', 'quota-fallback'].includes(lastAiSource));
    const badgeHtml = lastAiSource
      ? `<span class="ai-status ${isLive ? 'live' : 'local'}">${esc(isLive ? tr('aiLiveBadge') : tr('aiLocalBadge'))}</span>`
      : '';
    const toneLine = liveUnderstanding?.preferredTone
      ? `<div class="tiny muted" style="margin-top:6px">${esc(tr('aiToneLabel', { tone: liveUnderstanding.preferredTone }))}</div>`
      : '';
    const activeSelIds = Array.from(aiSelectedIds).filter(id => msgs.some(m => m.id === id));

    setSheetBody(`
      <div class="ai-head-row">
        <img class="bloomie-avatar" src="${esc(companionAvatarSrc())}" alt="BloomDay AI" width="34" height="34">
        <div style="min-width:0"><h2 style="margin:0;font-size:1.18rem">${esc(companionTitle())}${badgeHtml}</h2><p class="muted tiny">${esc(tr('aiSub'))}</p></div>
      </div>
      <div class="ai-aware">
        <span>📍 ${esc(ctx.location.city || '—')}</span>
        <span>·</span><span>🌤 ${esc(wStr)}</span>
        <span>·</span><span>🕒 ${esc(nowInfo.localTime)}</span>
        <span>·</span><span>🎯 ${ctx.goals.done}/${ctx.goals.total}</span>
      </div>
      <div class="ai-controls-row">
        <div class="seg" role="group" aria-label="${esc(tr('voiceGenderLabel'))}">
          <button type="button" id="aiVoiceFem" data-vgender="female" aria-selected="${vGender === 'female'}">${esc(tr('voiceFemale'))}</button>
          <button type="button" id="aiVoiceMal" data-vgender="male" aria-selected="${vGender === 'male'}">${esc(tr('voiceMale'))}</button>
        </div>
        <button type="button" class="btn soft sm" id="aiMultiBtn" aria-pressed="${aiMultiMode}">${ico('s-check-sq')}<span>${esc(aiMultiMode ? tr('aiMultiCancel') : tr('aiMultiSelect'))}</span></button>
      </div>
      ${aiMultiMode ? `
        <div class="ai-select-bar">
          <span class="tiny"><b>${activeSelIds.length}</b> ${esc(L() === 'ar' ? 'رسائل محدّدة' : 'selected')}</span>
          <div class="actionrow">
            <button type="button" class="btn danger sm" id="aiDelSelBtn" ${activeSelIds.length ? '' : 'disabled'}>${ico('s-trash')}${esc(tr('aiDeleteSelected', { n: activeSelIds.length }))}</button>
            <button type="button" class="btn soft sm" id="aiSelCancelBtn">${esc(tr('cancel'))}</button>
          </div>
        </div>` : ''}
      <div class="ai-chips">
        ${['aiQuick1', 'aiQuick2', 'aiQuick3', 'aiQuick4'].map(k => `<button type="button" class="ai-chip" data-ai-q="${esc(tr(k))}">${esc(tr(k))}</button>`).join('')}
      </div>
      <div class="ai-chat" id="aiChatBox">
        ${msgs.length ? msgs.map(m => {
          const isUser = m.role === 'user';
          const isChecked = aiSelectedIds.has(m.id);
          const isRedacting = redactMsgId === m.id;
          const chunks = isRedacting ? splitRedactChunks(m.text) : [];
          return `
            <div class="ai-bubble-row ${isUser ? 'user' : 'assistant'}">
              ${aiMultiMode ? `<input type="checkbox" class="ai-chk" data-ai-chk="${esc(m.id)}" ${isChecked ? 'checked' : ''} aria-label="${esc(tr('aiMultiSelect'))}">` : ''}
              <div class="ai-bubble-wrap ${isUser ? 'user' : 'assistant'}">
                <div class="ai-bubble ${isUser ? 'user' : 'assistant'} ${isChecked ? 'selected' : ''}">
                  ${esc(m.text)}
                  <div class="ai-bubble-tools">
                    <button type="button" class="ai-redact-btn" data-ai-redact="${esc(m.id)}" aria-label="${esc(tr('aiRedactBtn'))}" title="${esc(tr('aiRedactBtn'))}">${ico('s-scissors')}</button>
                    <button type="button" class="ai-del" data-ai-del="${esc(m.id)}" aria-label="${esc(tr('aiDelMsg'))}">×</button>
                  </div>
                  ${!isUser ? `<button type="button" class="ai-speak" data-ai-speak-id="${esc(m.id)}" aria-label="${esc(tr('aiSpeak'))}">${ico('s-volume')}</button>` : ''}
                </div>
                ${isRedacting ? `
                  <div class="ai-redact-panel" data-redact-panel="${esc(m.id)}">
                    <b style="font-size:.82rem;color:var(--rose-text)">${esc(tr('aiRedactTitle'))}</b>
                    <span class="tiny muted">${esc(tr('aiRedactHint'))}</span>
                    ${chunks.length ? `<div class="ai-redact-chips">${chunks.map((ch, idx) => `<button type="button" class="ai-redact-chip" data-redact-chip="${idx}" aria-pressed="${redactCustomText === ch}">${esc(ch.length > 72 ? ch.slice(0, 72) + '…' : ch)}</button>`).join('')}</div>` : ''}
                    <input id="redactCustomIn" class="inp" style="min-height:38px;font-size:.85rem" maxlength="300" value="${esc(redactCustomText)}" placeholder="${esc(tr('aiRedactCustomPh'))}">
                    <label class="ai-redact-forget"><input type="checkbox" id="redactForgetCb" ${redactForget ? 'checked' : ''}><span>${esc(tr('aiRedactForget'))}</span></label>
                    <div class="actionrow">
                      <button type="button" class="btn sm" id="redactApplyBtn">${esc(tr('aiRedactApply'))}</button>
                      <button type="button" class="btn soft sm" id="redactCancelBtn">${esc(tr('cancel'))}</button>
                    </div>
                  </div>` : ''}
                ${!isUser && Array.isArray(m.appliedLabels) && m.appliedLabels.length ? `
                  <div class="ai-actions-bar">
                    <span>✓ ${esc(m.appliedLabels.join(' · '))}</span>
                    ${ui.undoSnapshots.has(m.id) ? `<button type="button" data-ai-undo="${esc(m.id)}">${esc(tr('aiActionUndo'))}</button>` : ''}
                  </div>` : ''}
              </div>
            </div>`;
        }).join('') : `<p class="tiny muted" style="text-align:center;padding:18px 8px">${esc(L() === 'ar' ? 'ابدئي بكلمة أو اضغطي أي اقتراح بالأعلى ♡' : 'Say hi or tap a quick prompt above ♡')}</p>`}
      </div>
      ${pendingSuggestedRem ? `<button type="button" class="ai-sug-rem" id="aiAcceptRem">${ico('s-bell')} ${esc(tr('aiAddSuggestedRem', { time: pendingSuggestedRem.time }))} · ${esc(pendingSuggestedRem.title)}</button>` : ''}
      <div class="voice-bar">
        <span>${ico('s-mic').replace('class="ico"', 'class="ico" style="width:14px;height:14px;display:inline;vertical-align:middle"')} ${esc(L() === 'ar' ? 'لهجة الصوت' : 'Voice dialect')}</span>
        <select id="aiDialectSel" class="dialect-select" aria-label="${esc(L() === 'ar' ? 'لهجة الصوت' : 'Voice dialect')}">
          ${dialectOptions.map(([v, label]) => `<option value="${esc(v)}" ${(S.voiceDialect || 'auto') === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}
        </select>
      </div>
      <div class="ai-compose">
        ${voice.supported ? `<button type="button" class="ai-mic ${voiceState === 'recording' ? 'recording' : ''}" id="aiMicBtn" aria-label="${esc(voiceState === 'recording' ? tr('voiceStopSend') : tr('aiVoiceStart'))}">${ico('s-mic')}</button>` : ''}
        <input id="aiInput" class="inp" maxlength="1000" placeholder="${esc(tr('aiPlaceholder'))}">
        <button type="button" class="btn sm" id="aiSendBtn">${esc(tr('aiSend'))}</button>
      </div>
      <div class="mem-drawer">
        <button type="button" id="memToggleBtn" style="display:flex;align-items:center;justify-content:space-between;width:100%;font-weight:700;font-size:.88rem">
          <span>${ico('s-eye').replace('class="ico"', 'class="ico" style="width:16px;height:16px;display:inline;vertical-align:middle"')} ${esc(tr('aiMemoryTitle'))} (${mems.length + learnedTraits.length})</span>
          <span class="tiny muted">${ui.memOpen ? '▲' : '▼'}</span>
        </button>
        ${ui.memOpen ? `
          <p class="tiny muted" style="margin-top:6px">${esc(tr('aiPrivacyNote'))}</p>
          ${toneLine}
          <div class="mem-list">
            ${mems.length ? mems.map(m => `<span class="mem-chip">${esc(m.text)}<button type="button" data-mem-del="${esc(m.id)}" aria-label="Delete">×</button></span>`).join('') : ''}
            ${learnedTraits.map(trItem => `<span class="trait-pill">${esc(trItem.text)}<button type="button" data-trait-del="${esc(trItem.id)}" data-trait-txt="${esc(trItem.text)}" aria-label="Forget">×</button></span>`).join('')}
            ${(!mems.length && !learnedTraits.length) ? `<span class="tiny muted">${esc(tr('aiMemoryEmpty'))}</span>` : ''}
          </div>
          <div class="ai-compose" style="margin-top:8px">
            <input id="memInput" class="inp" maxlength="160" placeholder="${esc(tr('aiMemoryPh'))}" style="min-height:38px;font-size:.88rem">
            <button type="button" class="btn soft sm" id="memAddBtn">${esc(tr('aiMemoryAdd'))}</button>
          </div>
          <div class="actionrow" style="margin-top:10px">
            <button type="button" class="btn danger sm" id="memClearBtn">${ico('s-trash')}${esc(tr('aiMemoryClear'))}</button>
          </div>
        ` : ''}
      </div>
    `);
    const box = $('#aiChatBox');
    if (box && !redactMsgId) box.scrollTop = box.scrollHeight;

    const send = async (textOverride) => {
      const inp = $('#aiInput');
      const prompt = String(textOverride ?? inp?.value ?? '').trim();
      if (!prompt) return;
      if (inp) inp.value = '';
      pendingSuggestedRem = null;
      redactMsgId = null;
      S.aiChat.push({ id: `m_${uid()}`, role: 'user', text: prompt, ts: Date.now() });
      saveNow();
      draw();
      const sendBtn = $('#aiSendBtn');
      if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = tr('aiThinking'); }
      const freshNow = buildNowInfo();
      const res = await askAiCompanion(prompt, S, S.weatherCache, freshNow, getApiBase(), { mode: 'chat' });
      lastAiSource = res.source || '';
      if (res.learnedMemory) {
        const lowerForgotten = new Set((S.forgottenTopics || []).map(x => String(x).toLowerCase()));
        if (!lowerForgotten.has(String(res.learnedMemory).toLowerCase())) {
          addAiMemory(S, res.learnedMemory, 'learned');
        }
      }
      if (res.suggestedReminder) pendingSuggestedRem = res.suggestedReminder;
      const msgId = `m_${uid()}`;
      let appliedLabels = [];
      if (Array.isArray(res.actions) && res.actions.length) {
        const exec = executeAiActions(res.actions);
        appliedLabels = exec.appliedLabels;
        if (exec.undoSnapshot) ui.undoSnapshots.set(msgId, exec.undoSnapshot);
        if (appliedLabels.length) toast(tr('aiActionApplied'));
      }
      S.aiChat.push({
        id: msgId,
        role: 'assistant',
        text: res.text,
        ts: Date.now(),
        ...(appliedLabels.length ? { appliedLabels } : {})
      });
      saveNow();
      fetchUnderstanding(S.syncId, getApiBase()).then(u => {
        if (u.ok && u.understanding) {
          liveUnderstanding = u.understanding;
          if (ui.tab === 'today') renderMsg();
          if (sheetState?.type === 'ai' && ui.memOpen) draw();
        }
      });
      if (sheetState?.type === 'ai') draw();
    };

    $$('[data-vgender]').forEach(b => {
      b.onclick = () => {
        const g = b.dataset.vgender === 'male' ? 'male' : 'female';
        S.settings.voiceGender = g;
        S.settings.voiceName = ensureVoicePreset(g);
        stopActiveAudio();
        save();
        draw();
      };
    });

    const multiBtn = $('#aiMultiBtn');
    if (multiBtn) {
      multiBtn.onclick = () => {
        aiMultiMode = !aiMultiMode;
        if (!aiMultiMode) aiSelectedIds.clear();
        redactMsgId = null;
        draw();
      };
    }
    const selCancelBtn = $('#aiSelCancelBtn');
    if (selCancelBtn) {
      selCancelBtn.onclick = () => { aiMultiMode = false; aiSelectedIds.clear(); draw(); };
    }
    const delSelBtn = $('#aiDelSelBtn');
    if (delSelBtn) {
      delSelBtn.onclick = () => {
        const ids = Array.from(aiSelectedIds);
        if (!ids.length) return;
        const count = deleteChatMessages(S, ids, { forgetSnippets: false });
        ids.forEach(id => ui.undoSnapshots.delete(id));
        aiSelectedIds.clear();
        aiMultiMode = false;
        saveNow();
        if (count > 0) toast(tr('aiMsgDeleted'));
        draw();
      };
    }
    $$('[data-ai-chk]').forEach(cb => {
      cb.onchange = () => {
        const id = cb.dataset.aiChk;
        if (cb.checked) aiSelectedIds.add(id);
        else aiSelectedIds.delete(id);
        draw();
      };
    });

    const accBtn = $('#aiAcceptRem');
    if (accBtn && pendingSuggestedRem) {
      accBtn.onclick = () => {
        S.reminders.push({
          id: `rem_${uid()}`,
          time: pendingSuggestedRem.time,
          enabled: true,
          label: { ar: pendingSuggestedRem.title, en: pendingSuggestedRem.title },
          title: pendingSuggestedRem.title
        });
        pendingSuggestedRem = null;
        saveNow();
        if (isNativeApp()) scheduleNativeReminders(S.reminders, L());
        toast(tr('aiAddedRem'));
        draw();
      };
    }

    const dSel = $('#aiDialectSel');
    if (dSel) dSel.onchange = () => { S.voiceDialect = dSel.value || 'auto'; save(); };

    const micBtn = $('#aiMicBtn');
    if (micBtn) micBtn.onclick = () => voice.toggle();

    $('#aiSendBtn').onclick = () => send();
    $('#aiInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    $$('[data-ai-q]').forEach(b => { b.onclick = () => send(b.dataset.aiQ); });
    $$('[data-ai-speak-id]').forEach(b => {
      b.onclick = () => {
        const msg = (S.aiChat || []).find(m => m.id === b.dataset.aiSpeakId);
        if (msg) speakText(msg.text, b);
      };
    });
    $$('[data-ai-undo]').forEach(b => { b.onclick = () => { if (undoAiAction(b.dataset.aiUndo)) draw(); }; });
    $$('[data-ai-redact]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.aiRedact;
        if (redactMsgId === id) { redactMsgId = null; redactCustomText = ''; }
        else { redactMsgId = id; redactCustomText = ''; redactForget = true; }
        draw();
      };
    });
    if (redactMsgId) {
      const targetMsg = (S.aiChat || []).find(m => m.id === redactMsgId);
      const chunks = targetMsg ? splitRedactChunks(targetMsg.text) : [];
      $$('[data-redact-chip]').forEach(chBtn => {
        chBtn.onclick = () => {
          const picked = chunks[+chBtn.dataset.redactChip] || '';
          redactCustomText = picked;
          const ci = $('#redactCustomIn');
          if (ci) ci.value = picked;
          $$('[data-redact-chip]').forEach(x => x.setAttribute('aria-pressed', x === chBtn));
        };
      });
      const ci = $('#redactCustomIn');
      if (ci) ci.addEventListener('input', e => { redactCustomText = e.target.value; });
      const fcb = $('#redactForgetCb');
      if (fcb) fcb.onchange = e => { redactForget = Boolean(e.target.checked); };
      const rCancel = $('#redactCancelBtn');
      if (rCancel) rCancel.onclick = () => { redactMsgId = null; redactCustomText = ''; draw(); };
      const rApply = $('#redactApplyBtn');
      if (rApply) rApply.onclick = async () => {
        const snippet = (ci?.value ?? redactCustomText ?? '').trim();
        if (!snippet || !redactMsgId) return;
        const res = redactChatMessagePart(S, redactMsgId, snippet, { forget: redactForget });
        if (!res.ok) {
          toast(L() === 'ar' ? 'النص غير موجود داخل هذه الرسالة' : 'Snippet not found in this message');
          return;
        }
        if (res.deletedWhole) ui.undoSnapshots.delete(redactMsgId);
        if (redactForget) {
          const nt = norm(res.removedSnippet || snippet);
          for (const mem of (S.aiMemories || []).slice()) {
            const nmTxt = norm(mem.text || '');
            if (nmTxt && nt && (nmTxt === nt || nmTxt.includes(nt) || nt.includes(nmTxt))) {
              deleteAiMemory(S, mem.id);
            }
          }
          if (liveUnderstanding && Array.isArray(liveUnderstanding.traits) && nt) {
            liveUnderstanding.traits = liveUnderstanding.traits.filter(x => {
              const nx = norm(x.text || '');
              return nx && nx !== nt && !nx.includes(nt) && !nt.includes(nx);
            });
          }
          forgetUnderstandingTrait(S.syncId, { topic: res.removedSnippet || snippet }, getApiBase());
        }
        redactMsgId = null;
        redactCustomText = '';
        saveNow();
        toast(tr('aiRedactedOk'));
        draw();
      };
    }
    $$('[data-ai-del]').forEach(b => {
      b.onclick = () => {
        deleteChatMessage(S, b.dataset.aiDel);
        ui.undoSnapshots.delete(b.dataset.aiDel);
        aiSelectedIds.delete(b.dataset.aiDel);
        if (redactMsgId === b.dataset.aiDel) redactMsgId = null;
        saveNow();
        toast(tr('aiMsgDeleted'));
        draw();
      };
    });
    $('#memToggleBtn').onclick = () => {
      ui.memOpen = !ui.memOpen;
      draw();
      if (ui.memOpen) {
        fetchUnderstanding(S.syncId, getApiBase()).then(u => {
          if (u.ok && u.understanding) { liveUnderstanding = u.understanding; if (sheetState?.type === 'ai') draw(); }
        });
      }
    };
    if (ui.memOpen) {
      $$('[data-mem-del]').forEach(b => {
        b.onclick = async () => {
          const target = (S.aiMemories || []).find(x => x.id === b.dataset.memDel);
          const topic = target?.text || '';
          deleteAiMemory(S, b.dataset.memDel);
          if (liveUnderstanding && Array.isArray(liveUnderstanding.traits) && topic) {
            const nt = norm(topic);
            liveUnderstanding.traits = liveUnderstanding.traits.filter(x => {
              const nx = norm(x.text || '');
              return nx && nx !== nt && !nx.includes(nt) && !nt.includes(nx);
            });
          }
          saveNow();
          await forgetUnderstandingTrait(S.syncId, { topic }, getApiBase());
          toast(tr('aiMemoryRemoved'));
          draw();
        };
      });
      $$('[data-trait-del]').forEach(b => {
        b.onclick = async () => {
          const txt = b.dataset.traitTxt || '';
          const nt = norm(txt);
          if (txt && !S.forgottenTopics.includes(txt)) S.forgottenTopics.push(txt);
          for (const m of (S.aiMemories || []).slice()) {
            const nmTxt = norm(m.text || '');
            if (nmTxt && nt && (nmTxt === nt || nmTxt.includes(nt) || nt.includes(nmTxt))) {
              deleteAiMemory(S, m.id);
            }
          }
          saveNow();
          const r = await forgetUnderstandingTrait(S.syncId, { traitId: b.dataset.traitDel, topic: txt }, getApiBase());
          if (liveUnderstanding) {
            liveUnderstanding.traits = r.ok ? r.traits : (liveUnderstanding.traits || []).filter(x => x.id !== b.dataset.traitDel);
          }
          toast(tr('aiMemoryRemoved'));
          draw();
        };
      });
      const addMem = () => {
        const mi = $('#memInput');
        if (!mi) return;
        const added = addAiMemory(S, mi.value, 'preference');
        if (added) { saveNow(); draw(); }
      };
      $('#memAddBtn').onclick = addMem;
      $('#memInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addMem(); } });
      $('#memClearBtn').onclick = e => armBtn(e.currentTarget, tr('aiMemoryClearConfirm'), async () => {
        clearAllAiData(S);
        ui.undoSnapshots.clear();
        aiSelectedIds.clear();
        aiMultiMode = false;
        redactMsgId = null;
        saveNow();
        await forgetUnderstandingTrait(S.syncId, { clearAll: true }, getApiBase());
        liveUnderstanding = null;
        toast(tr('aiMemoryCleared'));
        draw();
      });
    }
    if (typeof initialPrompt === 'string' && initialPrompt.trim()) {
      const pSend = initialPrompt.trim();
      initialPrompt = '';
      setTimeout(() => send(pSend), 80);
    }
  };

  openSheet('<div></div>', {
    type: 'ai',
    onClose: () => {
      voice.cleanup();
      stopActiveAudio();
    }
  });
  sheetCleanup = () => { voice.cleanup(); stopActiveAudio(); };
  fetchUnderstanding(S.syncId, getApiBase()).then(u => {
    if (u.ok && u.understanding) {
      liveUnderstanding = u.understanding;
      if (sheetState?.type === 'ai') draw();
    }
  });
  draw();
}

/* ============ NotebookLM-Grade Smart Study Studio ============ */
function buildActiveNotebookObject(rawAnalysis, meta = {}) {
  const raw = rawAnalysis && typeof rawAnalysis === 'object' ? rawAnalysis : {};
  const rawKp = Array.isArray(raw.keyPoints) ? raw.keyPoints : [];
  const kpFormatted = rawKp.map(kp => {
    if (typeof kp === 'string') return kp;
    if (kp && typeof kp === 'object') {
      const pt = String(kp.point || kp.text || '').trim();
      const cite = String(kp.citation || '').trim();
      return pt ? (cite ? `${pt} [${cite}]` : pt) : '';
    }
    return '';
  }).filter(Boolean);

  const rawFc = (Array.isArray(raw.flashcards) ? raw.flashcards : []).map(fc => ({
    front: fc?.front || fc?.q || fc?.question || '',
    back: fc?.back || fc?.a || fc?.answer || '',
    citation: fc?.citation || ''
  })).filter(fc => fc.front && fc.back);

  const rawQuiz = (Array.isArray(raw.quiz) ? raw.quiz : []).map(item => ({
    question: item?.question || item?.q || '',
    options: Array.isArray(item?.options) ? item.options : [],
    answerIndex: Number.isInteger(Number(item?.answerIndex)) ? Number(item.answerIndex) : (Number.isInteger(Number(item?.correctIndex)) ? Number(item.correctIndex) : 0),
    explanation: item?.explanation || '',
    citation: item?.citation || ''
  })).filter(q => q.question && q.options.length >= 2);

  const rawPlan = raw.studyPlan;
  const planAdvice = (!Array.isArray(rawPlan) && rawPlan && typeof rawPlan === 'object') ? String(rawPlan.advice || '') : '';
  const planActions = (!Array.isArray(rawPlan) && rawPlan && typeof rawPlan === 'object' && Array.isArray(rawPlan.actions))
    ? rawPlan.actions
    : [];
  const planSteps = Array.isArray(rawPlan)
    ? rawPlan
    : planActions.map(a => ({
      title: a.title || a.task || '',
      durationMin: a.target || a.durationMin || 25,
      tip: a.note || a.tip || '',
      dayOffset: a.dayOffset || 0,
      cat: a.cat || 'study'
    })).filter(x => x.title);

  const audioScript = String(raw.audioScript || raw.audioOverviewScript || '').trim();
  const classification = sanitizeClassification(meta.classification ?? raw.classification);
  const base = createStudyNotebook({
    id: meta.id,
    title: meta.title || raw.title || (ui.studySources[0]?.title) || (L() === 'en' ? 'Study Notebook' : 'دفتر مذاكرة'),
    goal: meta.goal || '',
    sources: stripBinaryFromSources(meta.sources || ui.studySources),
    analysis: {
      summary: raw.summary || '',
      citations: Array.isArray(raw.citations) ? raw.citations : rawKp.map(k => (k && typeof k === 'object' ? k.citation : '')).filter(Boolean),
      keyPoints: kpFormatted,
      topics: Array.isArray(raw.topics) ? raw.topics : [],
      flashcards: rawFc,
      quiz: rawQuiz,
      audioScript,
      mindMap: raw.mindMap || null,
      studyPlan: planSteps
    },
    ...(classification ? { classification } : {}),
    qaHistory: Array.isArray(meta.qaHistory) ? meta.qaHistory : []
  });

  return {
    notebook: base,
    advice: planAdvice,
    actions: planActions,
    rawKeyPoints: rawKp.map(kp => (typeof kp === 'object' && kp ? { point: kp.point || kp.text || '', citation: kp.citation || '' } : { point: String(kp), citation: '' })).filter(x => x.point),
    rawQuiz
  };
}

function notebookPlanToActions(nbView) {
  if (!nbView) return [];
  if (Array.isArray(nbView.actions) && nbView.actions.length) return nbView.actions;
  const steps = nbView.notebook?.analysis?.studyPlan || [];
  return steps.slice(0, 10).map(step => ({
    type: 'add_goal',
    title: step.title,
    cat: step.cat || 'study',
    kind: step.durationMin ? 'time' : 'check',
    target: step.durationMin || 25,
    unit: L() === 'en' ? 'min' : 'دقيقة',
    dayOffset: step.dayOffset ? 1 : 0
  }));
}

function openStudyStudio() {
  if (!ui.studyActiveNb && Array.isArray(S.studyNotebooks) && S.studyNotebooks.length) {
    ui.studyActiveNb = buildActiveNotebookObject(S.studyNotebooks[0].analysis, S.studyNotebooks[0]);
    ui.studyQa = Array.isArray(S.studyNotebooks[0].qaHistory) ? S.studyNotebooks[0].qaHistory.slice() : [];
  }

  const getSourcesForRequest = () => {
    if (ui.studySources.length) return ui.studySources;
    const saved = ui.studyActiveNb?.notebook?.sources || [];
    return saved
      .map(s => (s.textPreview ? { id: s.id, kind: 'text', title: s.title, text: s.textPreview, mimeType: 'text/plain' } : null))
      .filter(Boolean);
  };

  const draw = () => {
    const nbView = ui.studyActiveNb;
    const nb = nbView?.notebook || null;
    const a = nb?.analysis || null;
    const vGender = S.settings?.voiceGender === 'male' ? 'male' : 'female';
    const savedNbs = (S.studyNotebooks || []).filter(x => x && x.id && !(S.deletedNotebookIds || []).includes(x.id));
    const domLabels = tr('studyDomains') && typeof tr('studyDomains') === 'object' ? tr('studyDomains') : {};
    const diffLabels = tr('studyDifficulties') && typeof tr('studyDifficulties') === 'object' ? tr('studyDifficulties') : {};
    const nbDomains = Array.from(new Set(savedNbs.map(x => x.classification?.domain || 'general')));
    if (ui.studyFilter !== 'all' && !nbDomains.includes(ui.studyFilter)) ui.studyFilter = 'all';
    const filteredSavedNbs = ui.studyFilter === 'all'
      ? savedNbs
      : savedNbs.filter(x => (x.classification?.domain || 'general') === ui.studyFilter);
    const tabs = [
      ['summary', tr('studyTabSummary')],
      ['ask', tr('studyTabAsk')],
      ['cards', tr('studyTabCards')],
      ['audio', tr('studyTabAudio')],
      ['plan', tr('studyTabPlan')]
    ];

    let panelHtml = '';
    if (!nb || !a) {
      panelHtml = `<div class="study-panel"><p class="muted tiny" style="text-align:center;padding:18px 8px">${esc(tr('studyNoSources'))}</p></div>`;
    } else if (ui.studyTab === 'summary') {
      const kps = nbView.rawKeyPoints?.length
        ? nbView.rawKeyPoints
        : (a.keyPoints || []).map(p => ({ point: p, citation: '' }));
      const cls = nb.classification || null;
      const metaHtml = cls ? `
        <div class="study-meta-row">
          <span class="study-meta-badge">${esc(domLabels[cls.domain] || cls.domain)}</span>
          ${cls.subject ? `<span class="study-meta-badge">${esc(cls.subject)}</span>` : ''}
          <span class="study-meta-badge">${esc(diffLabels[cls.difficulty] || cls.difficulty)}</span>
          <span class="study-meta-badge">${esc(tr('studyEstMins', { m: cls.estimatedStudyMins }))}</span>
          ${(cls.tags || []).map(tg => `<span class="study-tag">#${esc(tg)}</span>`).join('')}
        </div>` : '';
      panelHtml = `
        <div class="study-panel">
          <div>
            ${metaHtml}
            <h3 style="font-size:1rem;margin-bottom:6px">${esc(nb.title)}</h3>
            <p class="study-summary-text">${esc(a.summary || '')}</p>
          </div>
          ${kps.length ? `
            <div>
              <h4 style="font-size:.92rem;color:var(--rose-text);margin-bottom:6px">${esc(tr('studyKeyPoints'))}</h4>
              <ul class="study-kp-list">
                ${kps.map(kp => `<li class="study-kp-item">${esc(kp.point)}${kp.citation ? `<span class="study-cite">${esc(kp.citation)}</span>` : ''}</li>`).join('')}
              </ul>
            </div>` : ''}
          ${a.mindMap ? `
            <div>
              <h4 style="font-size:.92rem;color:var(--rose-text);margin-bottom:6px">${esc(tr('studyMindMap'))}</h4>
              ${renderMindMapHTML(a.mindMap, L())}
            </div>` : ''}
        </div>`;
    } else if (ui.studyTab === 'ask') {
      panelHtml = `
        <div class="study-panel">
          <div class="study-ask-chat" id="studyAskBox">
            ${ui.studyQa.length ? ui.studyQa.map((m, i) => `
              <div class="ai-bubble ${m.role === 'user' ? 'user' : 'assistant'}" style="padding-inline-end:${m.role === 'user' ? '14px' : '34px'};max-width:94%">
                ${esc(m.text)}
                ${Array.isArray(m.citations) && m.citations.length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">${m.citations.map(c => `<span class="study-cite" style="margin:0">${esc(c)}</span>`).join('')}</div>` : ''}
                ${m.role === 'assistant' ? `<button type="button" class="ai-speak" data-study-speak-qa="${i}" aria-label="${esc(tr('aiSpeak'))}">${ico('s-volume')}</button>` : ''}
              </div>`).join('') : `<p class="tiny muted" style="text-align:center;padding:12px 6px">${esc(tr('studyAskPh'))}</p>`}
          </div>
          <div class="ai-compose">
            <input id="studyAskIn" class="inp" maxlength="1000" placeholder="${esc(tr('studyAskPh'))}" style="min-height:42px;font-size:.9rem">
            <button type="button" class="btn sm" id="studyAskBtn" ${ui.studyAsking ? 'disabled' : ''}>${esc(ui.studyAsking ? tr('aiThinking') : tr('studyAskBtn'))}</button>
          </div>
        </div>`;
    } else if (ui.studyTab === 'cards') {
      const fcs = a.flashcards || [];
      const quiz = nbView.rawQuiz?.length ? nbView.rawQuiz : (a.quiz || []);
      let correctCount = 0;
      let answeredCount = 0;
      quiz.forEach((item, idx) => {
        const picked = ui.studyQuizAnswers[idx];
        if (picked !== undefined) {
          answeredCount++;
          const ansIdx = item.answerIndex ?? item.correctIndex ?? 0;
          if (picked === ansIdx) correctCount++;
        }
      });
      panelHtml = `
        <div class="study-panel">
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
              <h4 style="font-size:.94rem;color:var(--rose-text);margin:0">${esc(tr('studyFlashcards'))} (${fcs.length})</h4>
              <span class="tiny muted">${esc(tr('studyFlipHint'))}</span>
            </div>
            ${fcs.length ? `<div class="flashcard-grid">${fcs.map((fc, i) => `
              <button type="button" class="flashcard ${ui.studyFlipped.has(i) ? 'flipped' : ''}" data-card-flip="${i}">
                <div class="flashcard-inner">
                  <div class="flashcard-face flashcard-front"><span class="flashcard-tag">Q${i + 1}</span><span>${esc(fc.front || fc.q)}</span></div>
                  <div class="flashcard-face flashcard-back"><span class="flashcard-tag">A${i + 1}</span><span>${esc(fc.back || fc.a)}</span></div>
                </div>
              </button>`).join('')}</div>` : `<p class="tiny muted">—</p>`}
          </div>
          ${quiz.length ? `
            <div style="border-top:1px solid var(--line);padding-top:10px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
                <h4 style="font-size:.94rem;color:var(--rose-text);margin:0">${esc(tr('studyQuiz'))} (${quiz.length})</h4>
                ${answeredCount ? `<span class="quiz-score">${esc(tr('studyQuizScore', { s: correctCount, n: quiz.length }))}</span>` : ''}
              </div>
              <div class="quiz-list">
                ${quiz.map((item, qi) => {
                  const ansIdx = item.answerIndex ?? item.correctIndex ?? 0;
                  const picked = ui.studyQuizAnswers[qi];
                  return `<div class="quiz-q">
                    <b style="font-size:.9rem">${qi + 1}. ${esc(item.question || item.q)}</b>
                    <div class="quiz-opts">
                      ${(item.options || []).map((opt, oi) => {
                        let cls = 'quiz-opt';
                        if (picked !== undefined) {
                          if (oi === ansIdx) cls += ' right';
                          else if (oi === picked) cls += ' wrong';
                        }
                        return `<button type="button" class="${cls}" data-quiz-q="${qi}" data-quiz-opt="${oi}">${esc(opt)}</button>`;
                      }).join('')}
                    </div>
                    ${picked !== undefined && item.explanation ? `<div class="quiz-exp">${esc(item.explanation)}</div>` : ''}
                  </div>`;
                }).join('')}
              </div>
            </div>` : ''}
        </div>`;
    } else if (ui.studyTab === 'audio') {
      const script = a.audioScript || a.summary || '';
      panelHtml = `
        <div class="study-panel">
          <div class="study-audio-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <b style="font-size:.96rem">${ico('s-volume').replace('class="ico"', 'class="ico" style="width:18px;height:18px;display:inline;vertical-align:middle"')} ${esc(tr('studyAudioTitle'))}</b>
              <div class="seg" style="min-width:130px;padding:3px">
                <button type="button" data-study-vgender="female" aria-selected="${vGender === 'female'}" style="min-height:28px;font-size:.78rem">${esc(tr('voiceFemale'))}</button>
                <button type="button" data-study-vgender="male" aria-selected="${vGender === 'male'}" style="min-height:28px;font-size:.78rem">${esc(tr('voiceMale'))}</button>
              </div>
            </div>
            <div class="study-audio-script">${esc(script || (L() === 'en' ? 'No script yet.' : 'لا يوجد نص صوتي بعد.'))}</div>
            <div class="actionrow">
              <button type="button" class="btn sm" id="studyAudioPlayBtn" data-lbl-idle="${esc(tr('studyAudioPlay'))}" data-lbl-stop="${esc(tr('studyAudioStop'))}" ${script ? '' : 'disabled'}>${esc(tr('studyAudioPlay'))}</button>
            </div>
            <span class="tiny muted">${esc(tr('voiceFallbackNote'))}</span>
          </div>
        </div>`;
    } else if (ui.studyTab === 'plan') {
      const steps = Array.isArray(a.studyPlan) ? a.studyPlan : [];
      panelHtml = `
        <div class="study-panel">
          <h4 style="font-size:.95rem;color:var(--rose-text);margin:0">${esc(tr('studyPlanTitle'))}</h4>
          ${nbView.advice ? `<p style="font-size:.9rem;line-height:1.65">${esc(nbView.advice)}</p>` : ''}
          ${steps.length ? `<ul class="study-kp-list">${steps.map(st => `<li class="study-kp-item"><b>${esc(st.title)}</b> <span class="tiny muted">(${st.durationMin || 25} ${esc(L() === 'en' ? 'min' : 'د')})</span>${st.tip ? `<div class="tiny muted">${esc(st.tip)}</div>` : ''}</li>`).join('')}</ul>` : ''}
          <div class="actionrow">
            <button type="button" class="btn sm" id="studyApplyPlanBtn" ${notebookPlanToActions(nbView).length ? '' : 'disabled'}>${ico('s-plus')}${esc(tr('studyApplyPlan'))}</button>
            <button type="button" class="btn soft sm" id="studyOpenPdfBtn">${ico('s-print')}${esc(tr('studyApplyPdf'))}</button>
          </div>
          <div class="study-nlm-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <b>${esc(tr('studyNotebookLmTitle'))}</b>
              <span class="study-badge">NotebookLM</span>
            </div>
            <p class="tiny muted">${esc(tr('studyNotebookLmHint'))}</p>
            <div class="actionrow">
              <button type="button" class="btn sm" id="studyExportMdBtn">${ico('s-save')}${esc(tr('studyExportMd'))}</button>
              <button type="button" class="btn soft sm" id="studyCopyMdBtn">${ico('s-copy')}${esc(tr('studyCopySources'))}</button>
              <a class="btn ghost sm" href="https://notebooklm.google.com/" target="_blank" rel="noopener noreferrer">${esc(tr('studyOpenNotebookLm'))} ↗</a>
            </div>
          </div>
        </div>`;
    }

    setSheetBody(`
      <div class="ai-head-row">
        ${ico('s-study')}
        <div style="min-width:0"><h2 style="margin:0;font-size:1.2rem">${esc(tr('studyTitle'))}</h2><p class="muted tiny">${esc(tr('studySub'))}</p></div>
      </div>
      <div class="study-hero-banner">
        <img src="./images/study-hero.webp" alt="BloomDay Study Studio" width="480" height="300" decoding="async">
        <div class="study-hero-overlay">
          <span class="study-badge">✨ NotebookLM-Grade · ${esc(tr('studyBadge'))}</span>
          <span class="tiny" style="font-weight:700">${ui.studySources.length}/${MAX_STUDY_SOURCES}</span>
        </div>
      </div>
      <div class="study-drop">
        <label class="study-upload-lbl" for="studyFileIn">${ico('s-up')}<span>${esc(tr('studyUpload'))}</span></label>
        <input type="file" id="studyFileIn" accept=".pdf,.txt,.md,.csv,.docx,image/*" multiple hidden>
        <span class="tiny muted">${esc(tr('studyUploadHint'))}</span>
        ${ui.studySources.length ? `<div class="study-src-list">${ui.studySources.map((src, i) => `
          <span class="study-src-pill" title="${esc(src.title)}">
            <span>${src.kind === 'pdf' ? '📄' : src.kind === 'image' ? '🖼️' : '📝'} ${esc(src.title)}</span>
            <button type="button" data-src-rm="${i}" aria-label="${esc(tr('cancel'))}">×</button>
          </span>`).join('')}</div>` : ''}
        <div style="display:grid;gap:6px">
          <input id="studyPasteTitleIn" class="inp" style="min-height:38px;font-size:.86rem" maxlength="120" value="${esc(ui.studyPasteTitle)}" placeholder="${esc(L() === 'en' ? 'Optional note title' : 'عنوان اختياري للملاحظات')}">
          <textarea id="studyPasteIn" class="inp" rows="2" style="min-height:64px;font-size:.88rem" placeholder="${esc(tr('studyPastePh'))}">${esc(ui.studyPaste)}</textarea>
          <div class="actionrow">
            <button type="button" class="btn soft sm" id="studyPasteAddBtn">${ico('s-plus')}${esc(L() === 'en' ? 'Add text source' : 'أضيفي النص كمصدر')}</button>
          </div>
        </div>
        <div class="field" style="margin:2px 0 0">
          <label for="studyGoalIn" style="font-size:.84rem">${esc(tr('studyGoalLabel'))}</label>
          <input id="studyGoalIn" class="inp" style="min-height:40px;font-size:.88rem" maxlength="300" value="${esc(ui.studyGoal)}" placeholder="${esc(tr('studyGoalPh'))}">
        </div>
        <button type="button" class="btn" id="studyAnalyzeBtn" ${ui.studyAnalyzing ? 'disabled' : ''}>${ico('s-ai')}<span>${esc(ui.studyAnalyzing ? tr('studyAnalyzing') : tr('studyAnalyze'))}</span></button>
      </div>
      <div class="study-tabs" role="tablist">
        ${tabs.map(([id, label]) => `<button type="button" class="tab" role="tab" data-study-tab="${id}" aria-selected="${ui.studyTab === id}" aria-pressed="${ui.studyTab === id}">${esc(label)}</button>`).join('')}
      </div>
      ${panelHtml}
      <div style="margin-top:14px">
        <h3 style="font-size:.94rem;margin-bottom:6px">${esc(tr('studySavedTitle'))} (${savedNbs.length})</h3>
        ${nbDomains.length > 1 ? `<div class="study-filter-row">
          <button type="button" class="tab" data-nb-filter="all" aria-pressed="${ui.studyFilter === 'all'}" style="min-height:30px;padding:4px 10px;font-size:.76rem">${esc(tr('studyFilterAll'))}</button>
          ${nbDomains.map(dom => `<button type="button" class="tab" data-nb-filter="${esc(dom)}" aria-pressed="${ui.studyFilter === dom}" style="min-height:30px;padding:4px 10px;font-size:.76rem">${esc(domLabels[dom] || dom)}</button>`).join('')}
        </div>` : ''}
        ${filteredSavedNbs.length ? `<div class="study-saved-strip">${filteredSavedNbs.map(snb => `
          <div class="study-saved-card">
            <b title="${esc(snb.title)}">${esc(snb.title)}</b>
            <span class="tiny muted">${(snb.sources || []).length} ${esc(L() === 'en' ? 'src' : 'مصدر')}${snb.classification?.domain ? ` · ${esc(domLabels[snb.classification.domain] || snb.classification.domain)}` : ''}</span>
            <div class="actionrow">
              <button type="button" class="btn soft sm" data-nb-load="${esc(snb.id)}" style="flex:1;min-height:32px;font-size:.78rem">${esc(L() === 'en' ? 'Open' : 'فتح')}</button>
              <button type="button" class="btn danger sm" data-nb-del="${esc(snb.id)}" style="min-height:32px;padding:0 10px" aria-label="${esc(tr('studyDeleted'))}">×</button>
            </div>
          </div>`).join('')}</div>` : `<p class="tiny muted">${esc(tr('studyEmptySaved'))}</p>`}
      </div>
    `);

    const askBox = $('#studyAskBox');
    if (askBox) askBox.scrollTop = askBox.scrollHeight;

    const fileIn = $('#studyFileIn');
    if (fileIn) {
      fileIn.onchange = async () => {
        const files = Array.from(fileIn.files || []);
        for (const f of files) {
          if (ui.studySources.length >= MAX_STUDY_SOURCES) {
            toast(L() === 'en' ? `Max ${MAX_STUDY_SOURCES} sources allowed` : `الحد الأقصى ${MAX_STUDY_SOURCES} مصادر`);
            break;
          }
          if (f.size > MAX_STUDY_BYTES) {
            toast(L() === 'en' ? 'File exceeds 6 MB limit' : 'حجم الملف يتجاوز 6 ميجابايت');
            continue;
          }
          const prep = await prepareStudySourceFromFile(f);
          if (prep.ok && prep.source) ui.studySources.push(prep.source);
          else toast(prep.error || (L() === 'en' ? 'Unsupported file' : 'نوع ملف غير مدعوم'));
        }
        fileIn.value = '';
        if (sheetState?.type === 'study') draw();
      };
    }

    $$('[data-src-rm]').forEach(b => {
      b.onclick = () => {
        ui.studySources.splice(+b.dataset.srcRm, 1);
        draw();
      };
    });

    const pTitleIn = $('#studyPasteTitleIn');
    if (pTitleIn) pTitleIn.addEventListener('input', e => { ui.studyPasteTitle = e.target.value; });
    const pIn = $('#studyPasteIn');
    if (pIn) pIn.addEventListener('input', e => { ui.studyPaste = e.target.value; });
    const gIn = $('#studyGoalIn');
    if (gIn) gIn.addEventListener('input', e => { ui.studyGoal = e.target.value; });

    const addTextSource = () => {
      const text = String(ui.studyPaste || '').trim().slice(0, MAX_TEXT_CHARS_PER_SOURCE);
      if (!text) return false;
      if (ui.studySources.length >= MAX_STUDY_SOURCES) {
        toast(L() === 'en' ? `Max ${MAX_STUDY_SOURCES} sources allowed` : `الحد الأقصى ${MAX_STUDY_SOURCES} مصادر`);
        return false;
      }
      const normSrc = normalizeStudySource({
        kind: 'text',
        mimeType: 'text/plain',
        title: (ui.studyPasteTitle || '').trim() || (L() === 'en' ? `Notes ${ui.studySources.length + 1}` : `ملاحظات ${ui.studySources.length + 1}`),
        text
      });
      if (!normSrc) return false;
      ui.studySources.push(normSrc);
      ui.studyPaste = '';
      ui.studyPasteTitle = '';
      return true;
    };

    const pasteAddBtn = $('#studyPasteAddBtn');
    if (pasteAddBtn) pasteAddBtn.onclick = () => { if (addTextSource()) draw(); };

    const analyzeBtn = $('#studyAnalyzeBtn');
    if (analyzeBtn) {
      analyzeBtn.onclick = async () => {
        if (ui.studyPaste.trim() && ui.studySources.length < MAX_STUDY_SOURCES) addTextSource();
        if (!ui.studySources.length) {
          toast(tr('studyNoSources'));
          return;
        }
        ui.studyAnalyzing = true;
        draw();
        const r = await analyzeStudySources({
          syncId: S.syncId,
          sources: ui.studySources,
          goal: ui.studyGoal,
          context: buildAiContext(S, S.weatherCache, buildNowInfo()),
          lang: L(),
          companionGender: S.settings?.companionGender || 'female'
        }, getApiBase());
        ui.studyAnalyzing = false;
        if (r.ok && r.analysis) {
          const built = buildActiveNotebookObject(r.analysis, {
            title: r.analysis.title || ui.studySources[0]?.title,
            goal: ui.studyGoal,
            sources: ui.studySources
          });
          ui.studyActiveNb = built;
          ui.studyQa = [];
          ui.studyQuizAnswers = {};
          ui.studyFlipped = new Set();
          ui.studyTab = 'summary';
          S.studyNotebooks = sanitizeStudyNotebooks([built.notebook, ...(S.studyNotebooks || [])]);
          saveNow();
          toast(L() === 'en' ? 'Study notebook ready ♡' : 'تم تجهيز دفتر المذاكرة ♡');
        } else {
          toast(r.error || (L() === 'en' ? 'Analysis failed — try again' : 'تعذّر التحليل حاليًا — جرّبي مرة أخرى'));
        }
        if (sheetState?.type === 'study') draw();
      };
    }

    $$('[data-study-tab]').forEach(b => {
      b.onclick = () => {
        ui.studyTab = b.dataset.studyTab;
        draw();
      };
    });

    $$('[data-card-flip]').forEach(b => {
      b.onclick = () => {
        const idx = +b.dataset.cardFlip;
        if (ui.studyFlipped.has(idx)) ui.studyFlipped.delete(idx);
        else ui.studyFlipped.add(idx);
        b.classList.toggle('flipped');
      };
    });

    $$('[data-quiz-opt]').forEach(b => {
      b.onclick = () => {
        const qi = +b.dataset.quizQ;
        const oi = +b.dataset.quizOpt;
        if (ui.studyQuizAnswers[qi] !== undefined) return;
        ui.studyQuizAnswers[qi] = oi;
        draw();
      };
    });

    $$('[data-study-vgender]').forEach(b => {
      b.onclick = () => {
        const g = b.dataset.studyVgender === 'male' ? 'male' : 'female';
        S.settings.voiceGender = g;
        S.settings.voiceName = ensureVoicePreset(g);
        stopActiveAudio();
        save();
        draw();
      };
    });

    const audioPlayBtn = $('#studyAudioPlayBtn');
    if (audioPlayBtn && a) {
      audioPlayBtn.onclick = () => speakText(a.audioScript || a.summary || '', audioPlayBtn);
    }

    const askBtn = $('#studyAskBtn');
    const askIn = $('#studyAskIn');
    const runAsk = async () => {
      const q = String(askIn?.value || '').trim();
      if (!q || ui.studyAsking) return;
      ui.studyQa.push({ role: 'user', text: q, ts: Date.now() });
      ui.studyAsking = true;
      if (askIn) askIn.value = '';
      draw();
      const r = await askStudyQuestion({
        syncId: S.syncId,
        sources: getSourcesForRequest(),
        question: q,
        history: ui.studyQa.slice(-10).map(m => ({ role: m.role, text: m.text })),
        context: buildAiContext(S, S.weatherCache, buildNowInfo()),
        lang: L(),
        companionGender: S.settings?.companionGender || 'female'
      }, getApiBase());
      ui.studyAsking = false;
      if (r.ok && r.answer) {
        ui.studyQa.push({ role: 'assistant', text: r.answer, citations: r.citations || [], ts: Date.now() });
        if (Array.isArray(r.actions) && r.actions.length) {
          const exec = executeAiActions(r.actions);
          if (exec.appliedLabels.length) toast(tr('aiActionApplied'));
        }
        if (nb) {
          nb.qaHistory = ui.studyQa.slice(-16).map(m => ({ role: m.role, text: m.text, ts: m.ts || Date.now() }));
          S.studyNotebooks = sanitizeStudyNotebooks([nb, ...(S.studyNotebooks || []).filter(x => x.id !== nb.id)]);
          saveNow();
        }
      } else {
        toast(r.error || (L() === 'en' ? 'Could not answer right now' : 'تعذّر الرد الآن'));
      }
      if (sheetState?.type === 'study') draw();
    };
    if (askBtn) askBtn.onclick = runAsk;
    if (askIn) askIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); runAsk(); } });
    $$('[data-study-speak-qa]').forEach(b => {
      b.onclick = () => {
        const msg = ui.studyQa[+b.dataset.studySpeakQa];
        if (msg) speakText(msg.text, b);
      };
    });

    const applyPlanBtn = $('#studyApplyPlanBtn');
    if (applyPlanBtn && nbView) {
      applyPlanBtn.onclick = () => {
        const acts = notebookPlanToActions(nbView);
        const exec = executeAiActions(acts);
        if (exec.appliedLabels.length) toast(tr('aiActionApplied'));
      };
    }

    const openPdfBtn = $('#studyOpenPdfBtn');
    if (openPdfBtn && nb && a) {
      openPdfBtn.onclick = () => {
        const steps = Array.isArray(a.studyPlan) ? a.studyPlan : [];
        const priorities = (steps.length ? steps.map(s => s.title) : (a.keyPoints || [])).slice(0, 5);
        const blocks = steps.slice(0, 8).map((s, idx) => ({
          time: `${String(9 + idx).padStart(2, '0')}:00`,
          text: `${s.title} (${s.durationMin || 25}m)`,
          kind: 'custom',
          done: false
        }));
        S.printable = applyPrintablePatch(S.printable || defPrintable(L()), {
          title: nb.title,
          subtitle: nb.goal || tr('studyTitle'),
          layout: 'study',
          priorities,
          ...(blocks.length ? { blocks } : {})
        });
        saveNow();
        openPrintableStudio();
      };
    }

    const exportMdBtn = $('#studyExportMdBtn');
    if (exportMdBtn && nb) {
      exportMdBtn.onclick = () => {
        const exportObj = {
          ...nb,
          sources: ui.studySources.length ? ui.studySources : nb.sources
        };
        const md = buildNotebookLmExportMarkdown(exportObj, L());
        const slug = String(nb.title || 'bloomday-study').replace(/[^\p{L}\p{N}-]+/gu, '-').slice(0, 40) || 'bloomday-study';
        if (downloadBlobFile(`${slug}-notebooklm.md`, md, 'text/markdown;charset=utf-8')) {
          toast(L() === 'en' ? 'Markdown exported for NotebookLM ♡' : 'تم تصدير ملف NotebookLM (.md) ♡');
        }
      };
    }

    const copyMdBtn = $('#studyCopyMdBtn');
    if (copyMdBtn && nb) {
      copyMdBtn.onclick = async () => {
        const exportObj = {
          ...nb,
          sources: ui.studySources.length ? ui.studySources : nb.sources
        };
        const md = buildNotebookLmExportMarkdown(exportObj, L());
        try {
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(md);
          else {
            const ta = document.createElement('textarea');
            ta.value = md;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
          }
          toast(L() === 'en' ? 'Sources copied to clipboard ♡' : 'تم نسخ المصادر إلى الحافظة ♡');
        } catch {
          toast(L() === 'en' ? 'Copy failed — try Markdown export' : 'تعذّر النسخ — جرّبي تصدير الملف');
        }
      };
    }

    $$('[data-nb-filter]').forEach(b => {
      b.onclick = () => {
        ui.studyFilter = b.dataset.nbFilter || 'all';
        draw();
      };
    });
    $$('[data-nb-load]').forEach(b => {
      b.onclick = () => {
        const found = (S.studyNotebooks || []).find(x => x.id === b.dataset.nbLoad);
        if (!found) return;
        ui.studyActiveNb = buildActiveNotebookObject(found.analysis, found);
        ui.studyQa = Array.isArray(found.qaHistory) ? found.qaHistory.slice() : [];
        ui.studyQuizAnswers = {};
        ui.studyFlipped = new Set();
        ui.studyTab = 'summary';
        draw();
      };
    });
    $$('[data-nb-del]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.nbDel;
        S.studyNotebooks = (S.studyNotebooks || []).filter(x => x.id !== id);
        if (!S.deletedNotebookIds.includes(id)) S.deletedNotebookIds.push(id);
        if (ui.studyActiveNb?.notebook?.id === id) {
          ui.studyActiveNb = null;
          ui.studyQa = [];
        }
        saveNow();
        toast(tr('studyDeleted'));
        draw();
      };
    });
  };

  openSheet('<div></div>', {
    type: 'study',
    wide: true,
    onClose: () => stopActiveAudio()
  });
  sheetCleanup = () => stopActiveAudio();
  draw();
}

/* ============ Calm, Reminders & Discreet Cycle Sheets ============ */
function openCalmSheet() {
  const art = `<div class="art-banner sm"><img src="./images/calm-sanctuary.webp" alt="Calm Sanctuary" width="480" height="300" decoding="async"><span class="art-banner-badge">🫧 ${esc(tr('calmLabel'))}</span></div>`;
  openSheet(art + calmBreathingHTML(L()), { type: 'calm' });
  sheetCleanup = mountCalmBreathing($('#sheetBody'), L());
}

async function enableBackgroundPushFlow() {
  if (isNativeApp()) {
    const ok = await scheduleNativeReminders(S.reminders, L());
    if (ok) {
      S.pushSettings.enabled = true;
      saveNow();
      toast(tr('pushSubOk'));
      return true;
    }
  }
  const perm = await requestNotificationPermission();
  if (perm !== 'granted') { toast(tr('pushSubFail')); return false; }

  const vapid = await fetchVapidPublicKey(getApiBase());
  let subJson = null;
  if (vapid.configured && vapid.publicKey && 'serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.publicKey)
      });
      subJson = sub.toJSON();
      S.pushSettings.endpoint = subJson.endpoint || '';
    } catch { subJson = null; }
  }
  const r = await subscribeBackgroundPush({
    syncId: S.syncId,
    subscription: subJson,
    telegramChatId: S.pushSettings.telegramChatId || '',
    tz: tz(),
    lang: L(),
    city: S.profile.cityDisplay || S.profile.city || '',
    reminders: S.reminders,
    proactiveEnabled: S.pushSettings.proactiveEnabled !== false,
    quietStart: S.pushSettings.quietStart || '23:00',
    quietEnd: S.pushSettings.quietEnd || '07:30'
  }, getApiBase());
  if (r.ok || subJson) {
    S.pushSettings.enabled = true;
    saveNow();
    toast(tr('pushSubOk'));
    return true;
  }
  toast(tr('pushSubFail'));
  return false;
}

function openRemindersSheet() {
  const perm = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  const ps = S.pushSettings || { enabled: false, proactiveEnabled: true, quietStart: '23:00', quietEnd: '07:30', telegramChatId: '' };
  const draw = () => {
    setSheetBody(`
      <h2>${ico('s-bell')} ${esc(tr('remTitle'))}</h2>
      <p class="muted tiny" style="margin-bottom:10px">${esc(tr('remSub'))}</p>
      <div class="push-box">
        <div class="toggle" style="margin:0">
          <div><b>${esc(tr('pushBgTitle'))}</b><div class="tiny muted">${esc(tr('pushBgSub'))}</div></div>
          <button type="button" class="sw" role="switch" id="pushBgSw" aria-checked="${Boolean(ps.enabled)}"></button>
        </div>
        <div class="toggle" style="margin:0">
          <div><b style="font-size:.88rem">${esc(tr('pushProactiveTitle'))}</b><div class="tiny muted">${esc(tr('pushProactiveSub'))}</div></div>
          <button type="button" class="sw" role="switch" id="pushProSw" aria-checked="${ps.proactiveEnabled !== false}"></button>
        </div>
        <div class="quiet-row">
          <span class="tiny muted">${esc(tr('pushQuietLabel'))}</span>
          <input type="time" class="rem-time" id="quietStartIn" value="${esc(ps.quietStart || '23:00')}">
          <span>–</span>
          <input type="time" class="rem-time" id="quietEndIn" value="${esc(ps.quietEnd || '07:30')}">
          <button type="button" class="btn soft sm" id="pushTestBtn" style="margin-inline-start:auto">${esc(tr('pushTestBtn'))}</button>
        </div>
        <details class="tg-details">
          <summary>${esc(tr('tgTitle'))}</summary>
          <p class="tiny muted" style="margin:4px 0 6px">${esc(tr('tgHint'))}</p>
          <div class="ai-compose">
            <input id="tgChatIn" class="inp" dir="ltr" placeholder="e.g. 123456789" value="${esc(ps.telegramChatId || '')}" style="min-height:38px;font-size:.88rem">
            <button type="button" class="btn soft sm" id="tgSaveBtn">${esc(tr('tgSave'))}</button>
          </div>
        </details>
        <div class="tiny muted">${esc(perm === 'granted' ? tr('remBrowserOn') : perm === 'denied' ? tr('remBrowserOff') : '')}</div>
      </div>
      <div id="remList">
        ${(S.reminders || []).map((r, i) => `
          <div class="rem-row">
            <div class="rem-main">
              <b>${esc(r.label?.[L()] || r.title)}</b>
              <div class="rem-controls">
                <input type="time" class="rem-time" data-rem-time="${i}" value="${esc(r.time || '09:00')}">
                <button type="button" class="tiny-link" data-rem-ics="${i}">${esc(tr('remIcs'))}</button>
                ${!['morning', 'water', 'evening'].includes(r.id) ? `<button type="button" class="tiny-link" data-rem-del="${i}">×</button>` : ''}
              </div>
            </div>
            <button type="button" class="sw" role="switch" aria-checked="${Boolean(r.enabled)}" data-rem-sw="${i}"></button>
          </div>
        `).join('')}
      </div>
      <div class="ai-compose" style="margin-top:12px">
        <input id="remNewTitle" class="inp" maxlength="60" placeholder="${esc(tr('remNamePh'))}">
        <input id="remNewTime" class="rem-time" type="time" value="16:00" style="min-height:46px">
        <button type="button" class="btn sm" id="remAddBtn">${esc(tr('remAdd'))}</button>
      </div>
      <div style="margin-top:14px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div>
    `);
    const syncPushPrefsIfActive = () => {
      if (ps.enabled || ps.telegramChatId) {
        updatePushPreferences({
          syncId: S.syncId,
          tz: tz(),
          lang: L(),
          city: S.profile.cityDisplay || S.profile.city || '',
          reminders: S.reminders,
          proactiveEnabled: ps.proactiveEnabled !== false,
          quietStart: ps.quietStart || '23:00',
          quietEnd: ps.quietEnd || '07:30'
        }, getApiBase());
      }
    };
    $('#pushBgSw').onclick = async () => {
      if (ps.enabled) {
        ps.enabled = false;
        saveNow();
        await unsubscribeBackgroundPush({ syncId: S.syncId, endpoint: ps.endpoint || '' }, getApiBase());
        draw();
      } else {
        await enableBackgroundPushFlow();
        draw();
      }
    };
    $('#pushProSw').onclick = () => {
      ps.proactiveEnabled = ps.proactiveEnabled === false;
      saveNow();
      syncPushPrefsIfActive();
      draw();
    };
    $('#quietStartIn').onchange = e => { ps.quietStart = e.target.value || '23:00'; saveNow(); syncPushPrefsIfActive(); };
    $('#quietEndIn').onchange = e => { ps.quietEnd = e.target.value || '07:30'; saveNow(); syncPushPrefsIfActive(); };
    $('#pushTestBtn').onclick = async () => {
      const r = await sendTestPush(S.syncId, L(), getApiBase());
      toast(r.ok ? tr('pushTestOk') : tr('pushTestFail'));
    };
    $('#tgSaveBtn').onclick = async () => {
      const cid = $('#tgChatIn').value.trim();
      ps.telegramChatId = cid;
      saveNow();
      if (!cid) {
        await unsubscribeBackgroundPush({ syncId: S.syncId, clearTelegram: true }, getApiBase());
        toast(tr('save'));
        return;
      }
      const r = await subscribeBackgroundPush({
        syncId: S.syncId, telegramChatId: cid, tz: tz(), lang: L(),
        city: S.profile.cityDisplay || S.profile.city || '',
        reminders: S.reminders, proactiveEnabled: ps.proactiveEnabled !== false,
        quietStart: ps.quietStart || '23:00', quietEnd: ps.quietEnd || '07:30'
      }, getApiBase());
      toast(r.ok ? tr('pushSubOk') : tr('pushSubFail'));
    };
    $$('[data-rem-sw]').forEach(sw => {
      sw.onclick = () => {
        const r = S.reminders[+sw.dataset.remSw]; if (!r) return;
        r.enabled = !r.enabled; sw.setAttribute('aria-checked', r.enabled); save(); syncPushPrefsIfActive();
        if (isNativeApp()) scheduleNativeReminders(S.reminders, L());
      };
    });
    $$('[data-rem-time]').forEach(inp => {
      inp.onchange = () => {
        const r = S.reminders[+inp.dataset.remTime];
        if (r) { r.time = inp.value; save(); syncPushPrefsIfActive(); if (isNativeApp()) scheduleNativeReminders(S.reminders, L()); }
      };
    });
    $$('[data-rem-ics]').forEach(btn => {
      btn.onclick = () => {
        const r = S.reminders[+btn.dataset.remIcs];
        if (r && downloadICS(r, L())) toast(L() === 'ar' ? 'تم تحميل ملف التذكير .ics ♡' : 'Downloaded .ics reminder ♡');
      };
    });
    $$('[data-rem-del]').forEach(btn => {
      btn.onclick = () => { S.reminders.splice(+btn.dataset.remDel, 1); save(); syncPushPrefsIfActive(); draw(); };
    });
    $('#remAddBtn').onclick = () => {
      const title = $('#remNewTitle').value.trim();
      const time = $('#remNewTime').value || '16:00';
      if (!title) return;
      S.reminders.push({ id: `rem_${uid()}`, time, enabled: true, label: { ar: title, en: title }, title });
      save();
      syncPushPrefsIfActive();
      if (isNativeApp()) scheduleNativeReminders(S.reminders, L());
      draw();
    };
  };
  openSheet('<div></div>', { type: 'reminders' });
  draw();
}

function openInstallSheet() {
  openSheet(`
    <h2>${ico('s-install')} ${esc(tr('installIosTitle'))}</h2>
    <div class="ios-guide">
      <p>${esc(tr('installIosStep1'))}</p>
      <p>${esc(tr('installIosStep2'))}</p>
    </div>
    <div style="margin-top:14px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div>
  `, { type: 'install' });
}

async function handleInstallClick() {
  const res = await promptInstallPWA();
  if (res === 'accepted') {
    toast(tr('installOk'));
    const b = $('#installBannerBtn');
    if (b) b.hidden = true;
  } else if (res === 'ios-guide' || isIOS()) {
    openInstallSheet();
  }
}

function openWellnessSheet() {
  const draw = () => {
    const enabled = S.wellness?.cycleEnabled === true;
    if (!enabled) {
      setSheetBody(`
        <h2>${ico('s-wellness')} ${esc(tr('wellnessMenu'))}</h2>
        <p class="muted tiny">${esc(tr('wellnessSub'))}</p>
        <div class="wellness-off-card">
          ${ico('s-droplet')}
          <p>${esc(tr('periodBannerOff'))}</p>
          <button type="button" class="btn" id="wellEnableBtn">${ico('s-check')}${esc(tr('periodEnableNow'))}</button>
        </div>
        <p class="tiny muted" style="text-align:center">${esc(tr('cycleNote'))}</p>
        <div style="margin-top:14px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div>
      `);
      $('#wellEnableBtn').onclick = () => {
        S.wellness.cycleEnabled = true;
        saveNow();
        renderHero();
        if (ui.tab === 'cal') renderCal();
        draw();
      };
      return;
    }

    const tk = tKey();
    const cy = getCycleStatus(S.wellness, tk, L());
    const todayLog = cy?.todayLog || getTodayCycleLog(S.wellness, tk);
    const starts = (S.wellness.periodStarts || []).slice().sort().reverse();
    setSheetBody(`
      <h2>${ico('s-wellness')} ${esc(tr('wellnessMenu'))}</h2>
      <p class="muted tiny">${esc(tr('cycleNote'))}</p>
      <div class="cycle-card">
        ${cy ? `
          <b style="font-size:1.15rem">${esc(tr('cycleDayBadge', { d: cy.day, p: cy.phaseLabel }))}</b>
          <p class="tiny muted" style="margin-top:4px">${esc(tr('cycleNext', { date: fmtDateShort(cy.nextPeriodKey, L()), n: cy.daysUntilNext }))}</p>
          <p style="margin-top:8px;font-size:.93rem">${esc(cy.tip)}</p>
        ` : `<p class="muted">${esc(tr('cycleEmpty'))}</p>`}
      </div>
      ${cy?.scheduleAdvice ? `<div class="period-schedule-box"><b>${esc(tr('periodScheduleLabel'))}:</b><br>${esc(cy.scheduleAdvice)}</div>` : ''}
      <h3 style="margin:12px 0 4px;font-size:.96rem">${esc(tr('periodFlowTitle'))}</h3>
      <div class="flow-seg">
        ${CYCLE_FLOWS.map(fl => `<button type="button" data-cy-flow="${esc(fl.id)}" aria-pressed="${todayLog.flow === fl.id}">${esc(fl[L()])}</button>`).join('')}
      </div>
      <h3 style="margin:10px 0 4px;font-size:.96rem">${esc(tr('periodSymptomsTitle'))}</h3>
      <div class="sym-grid">
        ${CYCLE_SYMPTOMS.map(sym => `<button type="button" class="sym-chip" data-cy-sym="${esc(sym.id)}" aria-pressed="${todayLog.symptoms.includes(sym.id)}"><span>${sym.icon}</span><span>${esc(sym[L()])}</span></button>`).join('')}
      </div>
      <div class="actionrow" style="margin:12px 0">
        <button type="button" class="btn sm" id="cyLogToday">${esc(tr('cycleLogToday'))}</button>
        <input type="date" id="cyDateIn" class="rem-time" value="${tk}">
        <button type="button" class="btn soft sm" id="cyLogBtn">${esc(tr('add'))}</button>
      </div>
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0">
        <div class="field" style="margin:0"><label for="cyLen">${esc(tr('cycleLength'))}</label><input id="cyLen" class="inp num" type="number" min="20" max="45" value="${S.wellness.cycleLength || 28}"></div>
        <div class="field" style="margin:0"><label for="cyPLen">${esc(tr('periodLength'))}</label><input id="cyPLen" class="inp num" type="number" min="2" max="10" value="${S.wellness.periodLength || 5}"></div>
      </div>
      ${starts.length ? `<h3 style="margin:14px 0 6px;font-size:.96rem">${esc(tr('cycleHistory'))}</h3>
        <div class="mem-list">${starts.slice(0, 8).map(d => `<span class="mem-chip">${esc(d)}<button type="button" data-cy-rm="${esc(d)}">×</button></span>`).join('')}</div>` : ''}
      <div class="actionrow" style="margin-top:14px">
        <button type="button" class="btn soft sm" id="cyAskAi">${ico('s-chat')}${esc(tr('periodAskAi'))}</button>
        <button type="button" class="btn danger sm" id="cyDisableBtn">${esc(tr('periodDisable'))}</button>
      </div>
      <div style="margin-top:12px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div>
    `);
    $$('[data-cy-flow]').forEach(b => {
      b.onclick = () => {
        const cur = getTodayCycleLog(S.wellness, tk).flow;
        const nextFlow = cur === b.dataset.cyFlow ? '' : b.dataset.cyFlow;
        S.wellness = logCycleSymptoms(S.wellness, tk, { flow: nextFlow });
        save(); draw(); renderMsg();
      };
    });
    $$('[data-cy-sym]').forEach(b => {
      b.onclick = () => {
        const cur = getTodayCycleLog(S.wellness, tk).symptoms;
        const id = b.dataset.cySym;
        const nextSyms = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
        S.wellness = logCycleSymptoms(S.wellness, tk, { symptoms: nextSyms });
        save(); draw(); renderMsg();
      };
    });
    $('#cyLogToday').onclick = () => { S.wellness = logPeriodStart(S.wellness, tk); save(); draw(); renderHero(); renderCal(); };
    $('#cyLogBtn').onclick = () => { const v = $('#cyDateIn').value; if (v) { S.wellness = logPeriodStart(S.wellness, v); save(); draw(); renderHero(); renderCal(); } };
    $('#cyLen').onchange = e => { S.wellness.cycleLength = clamp(+e.target.value || 28, 20, 45); save(); draw(); };
    $('#cyPLen').onchange = e => { S.wellness.periodLength = clamp(+e.target.value || 5, 2, 10); save(); draw(); renderCal(); };
    $$('[data-cy-rm]').forEach(b => { b.onclick = () => { S.wellness = removePeriodStart(S.wellness, b.dataset.cyRm); save(); draw(); renderHero(); renderCal(); }; });
    $('#cyAskAi').onclick = () => openAiSheet(L() === 'ar'
      ? 'ساعديني أنظم يومي بلطف على حسب مرحلة الدورة وأعراضي النهارده'
      : 'Help me plan my day gently based on my cycle phase and symptoms today');
    $('#cyDisableBtn').onclick = () => {
      S.wellness.cycleEnabled = false;
      if (S.printable) S.printable.includeCycle = false;
      saveNow();
      renderHero();
      if (ui.tab === 'cal') renderCal();
      draw();
    };
  };
  openSheet('<div></div>', { type: 'wellness' });
  draw();
}
const openCycleSheet = openWellnessSheet;

/* ============ AI-Co-Designed 1-Page A4 Printable PDF Studio ============ */
function buildPrintableContext() {
  const tk = tKey();
  const cObj = findCountry(S.profile.countryCode, L());
  const cityLabel = S.profile.cityDisplay || S.profile.city || (cObj ? cObj.defaultCity : '');
  return {
    lang: L(),
    name: S.name || '',
    dateText: fmtDate(tk, L()),
    locationText: cObj ? `${cityLabel}, ${cObj.name}` : cityLabel,
    flagHtml: cObj ? flagImgHTML(cObj.code, cObj.name, 20) : '',
    weather: S.weatherCache,
    cycle: S.wellness?.cycleEnabled === true ? getCycleStatus(S.wellness, tk, L()) : null
  };
}
function buildMappedStateForPrintable() {
  const tk = tKey();
  const d = S.days[tk];
  if (!d) return S;
  const mappedGoals = (d.goals || []).map(g => ({ ...g, start: g.atTime || g.time || '' }));
  const mappedAppts = getAppointments(tk).map(a => ({ ...a, start: a.startTime || a.start || '', end: a.endTime || a.end || '' }));
  return {
    ...S,
    days: {
      ...S.days,
      [tk]: { ...d, goals: mappedGoals, appointments: mappedAppts }
    }
  };
}
function openPrintableStudio() {
  if (!S.printable || typeof S.printable !== 'object') {
    S.printable = defPrintable(L());
  }
  const themes = [
    ['rose', tr('printThemeRose')],
    ['sage', tr('printThemeSage')],
    ['lavender', tr('printThemeLavender')],
    ['ink-saver', tr('printThemeInk')]
  ];
  const layouts = [
    ['daily', tr('printLayoutDaily')],
    ['study', tr('printLayoutStudy')],
    ['wellness', tr('printLayoutWellness')],
    ['minimal', tr('printLayoutMinimal')]
  ];

  const draw = () => {
    const p = S.printable;
    const ctx = buildPrintableContext();
    const a4Html = renderPrintableA4HTML(p, ctx);
    const msgs = ui.printChat;
    const cycleOn = S.wellness?.cycleEnabled === true;

    setSheetBody(`
      <div class="ai-head-row">
        ${ico('s-print')}
        <div style="min-width:0"><h2 style="margin:0">${esc(tr('printStudioTitle'))}</h2><p class="muted tiny">${esc(tr('printStudioSub'))}</p></div>
      </div>
      <div class="art-banner sm"><img src="./images/print-hero.webp" alt="A4 Printable Studio" width="480" height="300" decoding="async"><span class="art-banner-badge">A4 · ${esc(tr('printBtn'))}</span></div>
      <div class="print-studio-grid">
        <div class="a4-preview-frame" id="a4PreviewFrame">${a4Html}</div>
        <div class="print-controls">
          <div>
            <div class="tiny muted" style="margin-bottom:4px;font-weight:700">${esc(L() === 'ar' ? 'الألوان' : 'Theme')}</div>
            <div class="print-pill-row">
              ${themes.map(([id, label]) => `<button type="button" class="tab" data-p-theme="${id}" aria-pressed="${p.theme === id}">${esc(label)}</button>`).join('')}
            </div>
          </div>
          <div>
            <div class="tiny muted" style="margin-bottom:4px;font-weight:700">${esc(L() === 'ar' ? 'القالب' : 'Layout')}</div>
            <div class="print-pill-row">
              ${layouts.map(([id, label]) => `<button type="button" class="tab" data-p-layout="${id}" aria-pressed="${p.layout === id}">${esc(label)}</button>`).join('')}
            </div>
          </div>
          <div class="print-checks">
            <label><input type="checkbox" data-p-flag="includeWeather" ${p.includeWeather !== false ? 'checked' : ''}> ${esc(tr('printWeather'))}</label>
            <label><input type="checkbox" data-p-flag="includeWater" ${p.includeWater !== false ? 'checked' : ''}> ${esc(tr('printWater'))}</label>
            <label><input type="checkbox" data-p-flag="includeMood" ${p.includeMood !== false ? 'checked' : ''}> ${esc(tr('printMood'))}</label>
            <label><input type="checkbox" data-p-flag="includeGratitude" ${p.includeGratitude !== false ? 'checked' : ''}> ${esc(tr('printGratitude'))}</label>
            ${cycleOn ? `<label><input type="checkbox" data-p-flag="includeCycle" ${p.includeCycle ? 'checked' : ''}> ${esc(tr('printCycle'))}</label>` : ''}
          </div>
          <div class="actionrow">
            <button type="button" class="btn soft sm" id="printSyncBtn">${ico('s-sync')}${esc(tr('printSyncToday'))}</button>
            <button type="button" class="btn sm" id="printExportBtn" style="flex:1">${ico('s-print')}${esc(tr('printExportPdf'))}</button>
          </div>
          <p class="tiny muted">${esc(tr('printSinglePageNote'))}</p>
          <div style="border-top:1px solid var(--line);padding-top:10px;display:grid;gap:8px">
            <div style="display:flex;align-items:center;gap:8px"><img class="bloomie-avatar" src="${esc(companionAvatarSrc())}" alt="BloomDay AI" width="28" height="28" style="width:28px;height:28px"><b style="font-size:.9rem">${esc(companionTitle())}</b></div>
            <div class="ai-chips">
              ${['printQuick1', 'printQuick2', 'printQuick3', 'printQuick4'].map(k => `<button type="button" class="ai-chip" data-pq="${esc(tr(k))}">${esc(tr(k))}</button>`).join('')}
            </div>
            <div class="print-chat-box" id="printChatBox">
              ${msgs.length ? msgs.map(m => `<div class="ai-bubble ${m.role === 'user' ? 'user' : 'assistant'}" style="padding-inline-end:14px">${esc(m.text)}</div>`).join('') : `<p class="tiny muted" style="margin:4px">${esc(tr('printAiWelcome'))}</p>`}
            </div>
            <div class="ai-compose">
              <input id="printChatIn" class="inp" maxlength="600" placeholder="${esc(tr('printChatPh'))}" style="min-height:42px;font-size:.88rem">
              <button type="button" class="btn sm" id="printChatSend">${esc(tr('aiSend'))}</button>
            </div>
          </div>
        </div>
      </div>
    `);

    const pBox = $('#printChatBox');
    if (pBox) pBox.scrollTop = pBox.scrollHeight;

    $$('[data-p-theme]').forEach(b => {
      b.onclick = () => {
        S.printable = applyPrintablePatch(S.printable, { theme: b.dataset.pTheme });
        save(); draw();
      };
    });
    $$('[data-p-layout]').forEach(b => {
      b.onclick = () => {
        S.printable = applyPrintablePatch(S.printable, { layout: b.dataset.pLayout });
        save(); draw();
      };
    });
    $$('[data-p-flag]').forEach(cb => {
      cb.onchange = () => {
        S.printable = applyPrintablePatch(S.printable, { [cb.dataset.pFlag]: Boolean(cb.checked) });
        save(); draw();
      };
    });
    $('#printSyncBtn').onclick = () => {
      S.printable = syncPrintableFromState(buildMappedStateForPrintable(), S.weatherCache, tKey(), L());
      saveNow(); draw();
      toast(L() === 'ar' ? 'تمت مزامنة أهداف ومواعيد اليوم ♡' : 'Synced today’s goals & appointments ♡');
    };
    $('#printExportBtn').onclick = () => {
      const freshHtml = renderPrintableA4HTML(S.printable, buildPrintableContext());
      const ok = triggerSinglePagePrint(freshHtml, {
        lang: L(),
        dir: L() === 'ar' ? 'rtl' : 'ltr',
        title: S.printable.title || 'BloomDay Daily Planner'
      });
      if (!ok) toast(L() === 'ar' ? 'الطباعة غير مدعومة في هذا المتصفح' : 'Printing is unavailable in this browser');
    };

    const sendDesign = async (override) => {
      const inp = $('#printChatIn');
      const prompt = String(override ?? inp?.value ?? '').trim();
      if (!prompt) return;
      if (inp) inp.value = '';
      ui.printChat.push({ role: 'user', text: prompt });
      draw();
      const sendBtn = $('#printChatSend');
      if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = tr('aiThinking'); }
      const res = await askAiCompanion(prompt, S, S.weatherCache, buildNowInfo(), getApiBase(), { mode: 'printable' });
      if (Array.isArray(res.actions) && res.actions.length) {
        executeAiActions(res.actions);
      }
      ui.printChat.push({ role: 'assistant', text: res.text });
      saveNow();
      if (sheetState?.type === 'printable') draw();
    };
    $('#printChatSend').onclick = () => sendDesign();
    $('#printChatIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendDesign(); } });
    $$('[data-pq]').forEach(b => { b.onclick = () => sendDesign(b.dataset.pq); });
  };

  openSheet('<div></div>', { type: 'printable', wide: true });
  draw();
}

/* ============ Feedback & Owner Insights Sheets ============ */
async function flushPendingFeedback() {
  if (!Array.isArray(S.pendingFeedback) || !S.pendingFeedback.length) return;
  const keep = [];
  for (const item of S.pendingFeedback) {
    const r = await submitFeedback(item, getApiBase());
    if (!r.ok) keep.push(item);
  }
  if (keep.length !== S.pendingFeedback.length) {
    S.pendingFeedback = keep;
    saveLocalState(S);
  }
}

function openFeedbackSheet() {
  const catNames = tr('fbCatNames');
  const surfaceNames = tr('fbSurfaces');
  const opts = [['auto', tr('fbAuto')], ...Object.entries(catNames)];
  const surfaceOpts = Object.entries(surfaceNames && typeof surfaceNames === 'object' ? surfaceNames : { general: 'General' });
  let selectedRating = 0;

  openSheet(`
    <h2>${ico('s-feedback')} ${esc(tr('fbTitle'))}</h2>
    <p class="muted tiny">${esc(tr('fbSub'))}</p>
    <div class="field">
      <label>${esc(tr('fbRatingLabel'))}</label>
      <div class="fb-stars" role="group" aria-label="${esc(tr('fbRatingLabel'))}">
        ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="fb-star" data-fb-star="${n}" aria-pressed="false" aria-label="${n}/5">${ico('s-star-fill')}</button>`).join('')}
      </div>
    </div>
    <div class="field"><label for="fbSurface">${esc(tr('fbSurfaceLabel'))}</label>
      <select id="fbSurface" class="inp">${surfaceOpts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('')}</select>
    </div>
    <div class="field"><label for="fbCat">${esc(tr('fbCategory'))}</label>
      <select id="fbCat" class="inp">${opts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('')}</select>
    </div>
    <div class="field"><textarea id="fbText" class="inp" rows="4" maxlength="2000" placeholder="${esc(tr('fbPh'))}"></textarea></div>
    <div class="actionrow"><button type="button" class="btn" id="fbSendBtn">${esc(tr('fbSend'))}</button></div>
  `, { type: 'feedback' });

  $$('[data-fb-star]').forEach(b => {
    b.onclick = () => {
      const val = +b.dataset.fbStar;
      selectedRating = selectedRating === val ? 0 : val;
      $$('[data-fb-star]').forEach(s => s.setAttribute('aria-pressed', (+s.dataset.fbStar) <= selectedRating ? 'true' : 'false'));
    };
  });

  $('#fbSendBtn').onclick = async () => {
    const text = $('#fbText').value.trim();
    if (!text) return;
    const category = $('#fbCat').value || 'auto';
    const surface = $('#fbSurface').value || 'general';
    const payload = {
      syncId: S.syncId,
      lang: L(),
      text,
      category,
      ...(selectedRating > 0 ? { rating: selectedRating } : {}),
      surface
    };
    const r = await submitFeedback(payload, getApiBase());
    closeSheet();
    if (r.ok) {
      const catLabel = catNames[r.category] || r.category;
      toast(tr('fbThanks', { cat: catLabel }));
    } else {
      S.pendingFeedback.push(payload);
      saveLocalState(S);
      toast(tr('fbOffline'));
    }
  };
}

function openOwnerInsightsSheet() {
  openSheet(`
    <h2>${esc(tr('ownerTitle'))}</h2>
    <div class="field"><label for="ownerTok">${esc(tr('ownerTokenLabel'))}</label><input id="ownerTok" type="password" class="inp" autocomplete="off"></div>
    <div class="actionrow"><button type="button" class="btn sm" id="ownerLoadBtn">${esc(tr('ownerLoad'))}</button></div>
    <div id="ownerOut" style="margin-top:14px"></div>
  `, { type: 'owner', wide: true });

  $('#ownerLoadBtn').onclick = async () => {
    const tok = $('#ownerTok').value.trim();
    const out = $('#ownerOut');
    let data = null;
    try {
      const res = await fetch(`${getApiBase()}/api/admin/feedback-summary`, {
        method: 'GET',
        headers: { 'x-admin-token': tok },
        signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch {
      out.innerHTML = `<p class="tiny" style="color:#A23B55">${esc(tr('ownerAuthErr'))}</p>`;
      return;
    }
    if (!data?.ok) { out.innerHTML = `<p class="tiny" style="color:#A23B55">${esc(tr('ownerAuthErr'))}</p>`; return; }
    const total = Number(data.total || 0);
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const topThemes = Array.isArray(data.topThemes) ? data.topThemes : [];
    const recent = Array.isArray(data.recent) ? data.recent : [];
    const ov = data.overview && typeof data.overview === 'object' ? data.overview : {};
    const users = ov.users && typeof ov.users === 'object' ? ov.users : {};
    const sent = ov.sentimentBreakdown && typeof ov.sentimentBreakdown === 'object' ? ov.sentimentBreakdown : { positive: 0, neutral: 0, negative: 0 };
    const sentTotal = Math.max(1, (sent.positive || 0) + (sent.neutral || 0) + (sent.negative || 0));
    const emPulse = ov.emotionPulse && typeof ov.emotionPulse === 'object' ? Object.entries(ov.emotionPulse).sort((a, b) => b[1] - a[1]) : [];
    const vg = users.voiceGenderPref || {};
    const langs = Object.entries(users.byLang || {});
    const countries = Array.isArray(users.topCountries) ? users.topCountries : [];
    const catNames = tr('fbCatNames');

    out.innerHTML = `
      <div class="actionrow" style="margin-bottom:8px">
        <button type="button" class="btn soft sm" id="ownerExportJsonBtn">${ico('s-save')}${esc(tr('ownerExportJson'))}</button>
        <button type="button" class="btn soft sm" id="ownerExportCsvBtn">${ico('s-save')}${esc(tr('ownerExportCsv'))}</button>
      </div>
      <div class="owner-kpis">
        <div class="owner-kpi"><b class="num">${Number(users.totalSynced || 0)}</b><span>${esc(tr('ownerUsers'))}</span></div>
        <div class="owner-kpi"><b class="num">${ov.avgRating !== null && ov.avgRating !== undefined ? `${ov.avgRating}/5` : '—'}</b><span>${esc(tr('ownerAvgRating'))}</span></div>
        <div class="owner-kpi"><b class="num">${Number(ov.aiRequestsToday || 0)}</b><span>${esc(tr('ownerAiToday'))}</span></div>
        <div class="owner-kpi"><b class="num">${Number(users.studyUsers || 0)}</b><span>${esc(tr('studyBtn'))}</span></div>
        <div class="owner-kpi"><b class="num">${Number(users.printableUsers || 0)}</b><span>${esc(tr('printBtn'))}</span></div>
      </div>
      <div class="owner-subgrid">
        <div class="owner-box">
          <h4>${esc(tr('ownerSentiment'))}</h4>
          <div class="sentiment-bar">
            <i class="pos" style="width:${((sent.positive || 0) / sentTotal * 100).toFixed(1)}%"></i>
            <i class="neu" style="width:${((sent.neutral || 0) / sentTotal * 100).toFixed(1)}%"></i>
            <i class="neg" style="width:${((sent.negative || 0) / sentTotal * 100).toFixed(1)}%"></i>
          </div>
          <span class="tiny muted">+${sent.positive || 0} · ~${sent.neutral || 0} · -${sent.negative || 0}</span>
        </div>
        <div class="owner-box">
          <h4>${esc(tr('ownerVoices'))}</h4>
          <div class="tiny">${esc(tr('voiceFemale'))}: <b>${vg.female || 0}</b> · ${esc(tr('voiceMale'))}: <b>${vg.male || 0}</b> · —: <b>${vg.unset || 0}</b></div>
          ${langs.length ? `<div class="tiny muted">${langs.map(([l, c]) => `${esc(l.toUpperCase())}: ${c}`).join(' · ')}</div>` : ''}
          ${countries.length ? `<div class="tiny muted">${countries.slice(0, 6).map(x => `${esc(x.countryCode)}: ${x.count}`).join(' · ')}</div>` : ''}
        </div>
      </div>
      ${emPulse.length ? `<h3 style="margin:10px 0 4px;font-size:.93rem">${esc(tr('ownerEmotions'))}</h3><div class="emotion-pills">${emPulse.slice(0, 10).map(([em, c]) => `<span class="mem-chip">${esc(em)} (${c})</span>`).join('')}</div>` : ''}
      ${!total ? `<p class="muted">${esc(tr('ownerEmpty'))}</p>` : `
        <p style="margin-top:10px"><b>${esc(tr('ownerTotal', { n: total }))}</b></p>
        <div class="fb-list">
          ${categories.map(c => `<div class="fb-row"><span>${esc(catNames[c.category] || c.category)}</span><div class="fb-bar"><i style="width:${c.pct}%"></i></div><span class="tiny num">${c.count} (${c.pct}%)</span></div>`).join('')}
        </div>
        ${topThemes.length ? `<div class="mem-list">${topThemes.map(th => `<span class="mem-chip">#${esc(th.theme)} (${th.count})</span>`).join('')}</div>` : ''}
        <h3 style="margin:12px 0 6px;font-size:.95rem">${esc(L() === 'ar' ? 'آخر المقترحات' : 'Latest requests')}</h3>
        <div style="display:grid;gap:6px">${recent.slice(0, 15).map(it => `<div class="subtle-row" style="flex-direction:column;align-items:flex-start;gap:2px"><span class="tiny muted">${esc(catNames[it.category] || it.category)} · ${esc(it.lang)}</span><span>${esc(it.message)}</span></div>`).join('')}</div>
      `}
    `;

    $('#ownerExportJsonBtn').onclick = () => {
      downloadBlobFile(`bloomday-insights-${tKey()}.json`, JSON.stringify(data, null, 2), 'application/json');
    };
    $('#ownerExportCsvBtn').onclick = () => {
      const header = ['category', 'lang', 'created_at', 'message'].map(csvSafeCell).join(',');
      const rows = recent.map(it => [
        it.category || '',
        it.lang || '',
        it.created_at || it.createdAt || '',
        it.message || ''
      ].map(csvSafeCell).join(','));
      downloadBlobFile(`bloomday-feedback-${tKey()}.csv`, '\uFEFF' + [header, ...rows].join('\r\n'), 'text/csv;charset=utf-8');
    };
  };
}

/* ============ Location Picker Sheet (Auto-Collapsing Pickers, Real Flags & All Subdivisions) ============ */
function bindCountryCityPicker({
  countryPickedSel, countryBodySel, countrySearchSel, countryListSel,
  cityPickedSel, cityBodySel, cityInputSel, cityListSel,
  livePreviewSel, countryCountSel, tzPreviewSel, onSelect
}) {
  const cPicked = countryPickedSel ? $(countryPickedSel) : null;
  const cBody = countryBodySel ? $(countryBodySel) : null;
  const cSearch = $(countrySearchSel), cList = $(countryListSel);
  const cityPicked = cityPickedSel ? $(cityPickedSel) : null;
  const cityBody = cityBodySel ? $(cityBodySel) : null;
  const cityInp = $(cityInputSel), cityList = $(cityListSel);
  const liveEl = livePreviewSel ? $(livePreviewSel) : null;
  const countEl = countryCountSel ? $(countryCountSel) : null;
  const tzPrev = tzPreviewSel ? $(tzPreviewSel) : null;
  const allCountries = getSortedCountries(L());
  let cityTimer = null;
  let cityDirty = false;
  let lastCityResults = [];
  let destroyed = false;
  let weatherSeq = 0;
  let searchSeq = 0;
  let liveWeather = null;
  let liveWeatherLoading = false;
  let clockInterval = null;
  let countryExpanded = !S.profile?.countryCode;
  let cityExpanded = !(S.profile?.cityDisplay || S.profile?.city);

  if (countEl) countEl.textContent = tr('countryCount', { n: allCountries.length });

  const destroy = () => {
    destroyed = true;
    clearTimeout(cityTimer);
    if (clockInterval) { clearInterval(clockInterval); clockInterval = null; }
  };

  const renderPickedRows = () => {
    const cObj = findCountry(S.profile.countryCode, L());
    const cityName = S.profile.cityDisplay || S.profile.city || (cObj ? cObj.defaultCity : '');
    if (cPicked) {
      cPicked.innerHTML = cObj ? `
        <div class="picked-row">
          <div class="picked-main">${flagImgHTML(cObj.code, cObj.name)}<div class="picked-meta"><b>${esc(cObj.name)}</b><small>${esc(tr('selectedCountry'))}</small></div></div>
          <button type="button" class="picked-change" id="${esc(cPicked.id)}_btn">${esc(countryExpanded ? tr('close') : tr('changeBtn'))}</button>
        </div>` : '';
      const cBtn = cPicked.querySelector('button');
      if (cBtn) cBtn.onclick = () => {
        countryExpanded = !countryExpanded;
        syncCollapseUI();
        if (countryExpanded) { drawCountries(true); cSearch?.focus(); }
      };
    }
    if (cityPicked) {
      cityPicked.innerHTML = `
        <div class="picked-row">
          <div class="picked-main">${ico('s-pin')}<div class="picked-meta"><b>${esc(cityName || '—')}</b><small>${esc(S.profile.tz || 'UTC')}</small></div></div>
          <button type="button" class="picked-change" id="${esc(cityPicked.id)}_btn">${esc(cityExpanded ? tr('close') : tr('changeBtn'))}</button>
        </div>`;
      const ciBtn = cityPicked.querySelector('button');
      if (ciBtn) ciBtn.onclick = () => {
        cityExpanded = !cityExpanded;
        syncCollapseUI();
        if (cityExpanded) { drawLocalCities(''); cityInp?.focus(); }
      };
    }
  };

  const syncCollapseUI = () => {
    if (cBody) cBody.hidden = !countryExpanded;
    if (cityBody) cityBody.hidden = !cityExpanded;
    renderPickedRows();
  };

  const renderLivePreview = () => {
    if (destroyed || !liveEl || !liveEl.isConnected) return;
    const pTz = S.profile.tz || 'UTC';
    const p = nowParts(pTz);
    const clk = fmtClock(p, L());
    const dateStr = fmtDate(todayKey(pTz), L());
    const cObj = findCountry(S.profile.countryCode, L());
    const cityName = S.profile.cityDisplay || S.profile.city || (cObj ? cObj.defaultCity : '');
    const flagHtml = cObj ? flagImgHTML(cObj.code, cObj.name) : ico('s-pin');
    const wHtml = liveWeather?.current
      ? (() => {
        const wi = describeWeather(liveWeather.current.code, liveWeather.current.isDay, L());
        return `<span class="plc-weather">${weatherImgTag(wi, 'weather-art-md')}<span class="num">${liveWeather.current.temp}°</span><span>${esc(wi.label)}</span><span class="muted">· ${esc(tr('humidity', { h: liveWeather.current.humidity }))}</span></span>`;
      })()
      : `<span class="plc-weather muted">${esc(liveWeatherLoading ? tr('weatherLoading') : tr('weatherUnavailable'))}</span>`;
    liveEl.innerHTML = `
      <div class="plc-head">
        <div class="plc-loc">
          <small>${esc(tr('liveNowPreview', { city: cityName }))}</small>
          <b style="display:flex;align-items:center;gap:6px">${flagHtml}<span>${esc(cityName)}${cObj ? `, ${esc(cObj.name)}` : ''}</span></b>
        </div>
        <div class="plc-clock-wrap">
          <div class="plc-clock" data-live-clock>${clk.t}<small>:${clk.s}</small><span class="ap">${clk.ap}</span></div>
          <small class="tiny muted">${esc(tr('localTimeNow'))}</small>
        </div>
      </div>
      <div class="plc-meta">
        <span data-live-date>${esc(dateStr)} · ${esc(pTz)}</span>
        ${wHtml}
      </div>
    `;
  };

  const tickLiveClock = () => {
    if (destroyed || !liveEl || !liveEl.isConnected) { destroy(); return; }
    const pTz = S.profile.tz || 'UTC';
    const clk = fmtClock(nowParts(pTz), L());
    const clkEl = liveEl.querySelector('[data-live-clock]');
    if (clkEl) clkEl.innerHTML = `${clk.t}<small>:${clk.s}</small><span class="ap">${clk.ap}</span>`;
    const dateEl = liveEl.querySelector('[data-live-date]');
    if (dateEl) dateEl.textContent = `${fmtDate(todayKey(pTz), L())} · ${pTz}`;
  };

  const refreshLiveWeather = async () => {
    if (destroyed || !liveEl) return;
    const lat = Number(S.profile.lat), lon = Number(S.profile.lon), tzVal = S.profile.tz || 'auto';
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const cached = S.weatherCache;
    const matchesCached = cached && cached.current
      && Math.abs(Number(cached.lat) - lat) < 0.05
      && Math.abs(Number(cached.lon) - lon) < 0.05;
    const seq = ++weatherSeq;
    if (matchesCached && cached.fetchedAt && (Date.now() - cached.fetchedAt < 15 * 60 * 1000)) {
      liveWeather = cached;
      liveWeatherLoading = false;
      renderLivePreview();
      return;
    }
    liveWeather = matchesCached ? cached : null;
    liveWeatherLoading = true;
    renderLivePreview();
    try {
      const w = await fetchWeather(lat, lon, tzVal, getApiBase());
      if (destroyed || seq !== weatherSeq) return;
      S.weatherCache = w;
      saveLocalState(S);
      if (ui.tab === 'today') { renderWeatherCard(); renderSuggestions(); }
      liveWeather = w;
      liveWeatherLoading = false;
      renderLivePreview();
    } catch {
      if (destroyed || seq !== weatherSeq) return;
      liveWeatherLoading = false;
      renderLivePreview();
    }
  };

  const drawCountries = (scrollSelected = false) => {
    const q = norm(cSearch.value);
    const items = allCountries.filter(c => !q || norm(c.name).includes(q) || norm(c.en).includes(q) || norm(c.ar).includes(q) || c.code.toLowerCase() === q);
    cList.innerHTML = items.map(c => `
      <button type="button" class="picker-item" data-cc="${c.code}" aria-selected="${S.profile.countryCode === c.code}">
        ${flagImgHTML(c.code, c.name)}<span>${esc(c.name)}</span><small>${esc(c.defaultCity)}</small>
      </button>
    `).join('');
    if (scrollSelected && !q) {
      const sel = cList.querySelector('[aria-selected="true"]');
      if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
    }
  };

  const renderCombinedCities = (localHits, remoteHits = []) => {
    if (!cityList || !cityList.isConnected) return;
    const seen = new Set();
    const merged = [];
    for (const c of localHits) {
      const key = norm(c.en || c.name);
      if (key && !seen.has(key)) {
        seen.add(key);
        merged.push({ ...c, displayName: c.name, sub: c.en && c.en !== c.name ? c.en : c.tz, local: true });
      }
    }
    for (const r of remoteHits) {
      const key = norm(r.name);
      if (key && !seen.has(key)) {
        seen.add(key);
        merged.push({ ...r, displayName: r.admin1 ? `${r.name}, ${r.admin1}` : r.name, sub: r.tz, local: false });
      }
    }
    lastCityResults = merged;
    const curDispN = norm(S.profile.cityDisplay || '');
    const curCityN = norm(S.profile.city || '');
    cityList.innerHTML = merged.length ? merged.map((r, i) => {
      const isSel = (curCityN && curCityN === norm(r.en || r.name)) || (curDispN && curDispN === norm(r.name));
      return `<button type="button" class="picker-item" data-city-idx="${i}" aria-selected="${Boolean(isSel)}">
        <span>📍</span><span>${esc(r.displayName)}</span><small>${esc(r.sub || '')}</small>
      </button>`;
    }).join('') : `<p class="tiny muted" style="padding:10px;text-align:center">${esc(tr('allGovsHint'))}</p>`;

    cityList.onclick = ev => {
      const b = ev.target.closest('[data-city-idx]'); if (!b) return;
      const pickCity = merged[+b.dataset.cityIdx]; if (!pickCity) return;
      applyCityResult(pickCity);
    };
  };

  const drawLocalCities = (q = '') => {
    const hits = searchLocalCities(S.profile.countryCode, q, L());
    renderCombinedCities(hits, []);
    return hits;
  };

  const applyCityResult = (pickCity) => {
    const cc = pickCity.countryCode || S.profile.countryCode;
    const major = findMajorCity(cc, pickCity.en || pickCity.name, L());
    S.profile = {
      countryCode: cc,
      city: major ? major.en : (pickCity.en || pickCity.name),
      cityDisplay: major ? major.name : pickCity.name,
      lat: pickCity.lat,
      lon: pickCity.lon,
      tz: pickCity.tz || S.profile.tz
    };
    if (cityInp) cityInp.value = S.profile.cityDisplay;
    cityDirty = false;
    cityExpanded = false;
    if (tzPrev) tzPrev.textContent = tr('obTzPreview', { tz: S.profile.tz });
    syncCollapseUI();
    refreshLiveWeather();
    onSelect && onSelect(S.profile);
  };

  cSearch.addEventListener('input', () => drawCountries(false));
  cList.onclick = e => {
    const b = e.target.closest('[data-cc]'); if (!b) return;
    const c = findCountry(b.dataset.cc, L()); if (!c) return;
    const majors = getMajorCities(c.code, L());
    const defMajor = majors.find(x => norm(x.en) === norm(c.defaultCityEn)) || null;
    S.profile = {
      countryCode: c.code,
      city: defMajor ? defMajor.en : c.defaultCityEn,
      cityDisplay: defMajor ? defMajor.name : c.defaultCity,
      lat: defMajor ? defMajor.lat : c.lat,
      lon: defMajor ? defMajor.lon : c.lon,
      tz: defMajor ? defMajor.tz : c.tz
    };
    if (cityInp) cityInp.value = '';
    cityDirty = false;
    lastCityResults = [];
    countryExpanded = false;
    cityExpanded = true;
    if (tzPrev) tzPrev.textContent = tr('obTzPreview', { tz: S.profile.tz });
    syncCollapseUI();
    drawLocalCities('');
    refreshLiveWeather();
    onSelect && onSelect(S.profile);
  };

  const runCitySearch = async (q) => {
    const localHits = drawLocalCities(q);
    if (q.length < 2) return localHits;
    const seq = ++searchSeq;
    const remoteHits = await searchCities(q, S.profile.countryCode, L(), getApiBase());
    if (destroyed || seq !== searchSeq) return localHits;
    renderCombinedCities(localHits, remoteHits);
    return [...localHits, ...remoteHits];
  };

  const resolvePendingCity = async () => {
    const typed = (cityInp?.value || '').trim();
    if (!typed) return S.profile;
    if (!cityDirty && norm(typed) === norm(S.profile.cityDisplay || S.profile.city)) return S.profile;
    const localHits = searchLocalCities(S.profile.countryCode, typed, L());
    if (localHits.length) {
      applyCityResult(localHits[0]);
      return S.profile;
    }
    if (typed.length >= 2) {
      clearTimeout(cityTimer);
      const list = lastCityResults.length ? lastCityResults : await searchCities(typed, S.profile.countryCode, L(), getApiBase());
      if (list && list.length) {
        applyCityResult(list[0]);
        return S.profile;
      }
    }
    S.profile.cityDisplay = typed;
    cityDirty = false;
    cityExpanded = false;
    syncCollapseUI();
    return S.profile;
  };

  if (cityInp) {
    cityInp.addEventListener('input', () => {
      cityDirty = true;
      lastCityResults = [];
      clearTimeout(cityTimer);
      const q = cityInp.value.trim();
      drawLocalCities(q);
      if (q.length < 2) return;
      cityTimer = setTimeout(() => { runCitySearch(q); }, 280);
    });
    cityInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        resolvePendingCity();
      }
    });
  }

  syncCollapseUI();
  if (countryExpanded) drawCountries(true);
  if (cityExpanded) drawLocalCities('');
  if (liveEl) {
    renderLivePreview();
    refreshLiveWeather();
    clockInterval = setInterval(tickLiveClock, 1000);
  }

  return { resolvePendingCity, destroy };
}

function openLocationSheet() {
  openSheet(`
    <h2>${ico('s-pin')} ${esc(tr('changeLocation'))}</h2>
    <div class="field">
      <div class="picker-label-row"><label>${esc(tr('obCountryLabel'))}</label><span class="country-count-badge" id="locCCount"></span></div>
      <div id="locCPicked"></div>
      <div id="locCBody" hidden>
        <input id="locCSearch" class="inp" style="margin-top:6px" placeholder="${esc(tr('obCountrySearch'))}">
        <div class="picker-list" id="locCList"></div>
      </div>
    </div>
    <div class="field">
      <label>${esc(tr('obCityLabel'))}</label>
      <div id="locCityPicked"></div>
      <div id="locCityBody" hidden>
        <input id="locCity" class="inp" style="margin-top:6px" value="" placeholder="${esc(tr('citySearchHint'))}">
        <div class="picker-list" id="locCityList" style="max-height:190px"></div>
      </div>
      <div id="locLivePreview" class="picker-live-card"></div>
      <span class="tiny muted" id="locTzPrev">${esc(tr('obTzPreview', { tz: S.profile.tz }))}</span>
    </div>
    <div class="actionrow"><button type="button" class="btn" id="locDoneBtn" style="flex:1">${esc(tr('save'))}</button></div>
  `, { type: 'location' });
  const picker = bindCountryCityPicker({
    countryPickedSel: '#locCPicked', countryBodySel: '#locCBody',
    countrySearchSel: '#locCSearch', countryListSel: '#locCList',
    cityPickedSel: '#locCityPicked', cityBodySel: '#locCityBody',
    cityInputSel: '#locCity', cityListSel: '#locCityList',
    livePreviewSel: '#locLivePreview', countryCountSel: '#locCCount', tzPreviewSel: '#locTzPrev'
  });
  sheetCleanup = () => picker.destroy();
  $('#locDoneBtn').onclick = async () => {
    const btn = $('#locDoneBtn');
    if (btn) btn.disabled = true;
    await picker.resolvePendingCity();
    saveNow(); closeSheet(); renderToday(); refreshWeather(true);
    toast(L() === 'ar' ? 'تم تحديث المدينة والطقس ♡' : 'Location & weather updated ♡');
  };
}

/* ============ Onboarding Wizard (Language First -> Name/Country/City -> Sync ID + Discreet Toggle) ============ */
function openOnboard() {
  let activePicker = null;
  const cleanupPicker = () => {
    if (activePicker) {
      activePicker.destroy();
      activePicker = null;
    }
  };
  const draw = () => {
    cleanupPicker();
    const step = ui.ob.step;
    const dots = `<div class="ob-steps">${[1, 2, 3].map(n => `<i class="ob-dot ${step >= n ? 'on' : ''}"></i>`).join('')}</div>`;
    if (step === 1) {
      setSheetBody(`
        ${dots}
        <div style="text-align:center">
          <svg viewBox="0 0 230 140" style="width:155px;height:auto;margin:0 auto 4px" aria-hidden="true"><use href="#i-princess" x="70" y="0" width="90" height="135"/></svg>
          <h2 style="font-size:1.45rem">${esc(tr('obTitle1'))}</h2>
          <p class="muted tiny" style="margin-top:4px">${esc(tr('obSub1'))}</p>
        </div>
        <div class="lang-grid">
          <button type="button" class="lang-card" data-ob-lang="ar" aria-pressed="${S.lang === 'ar'}"><span>🌙</span><b>العربية</b><small>من اليمين لليسار</small></button>
          <button type="button" class="lang-card" data-ob-lang="en" aria-pressed="${S.lang === 'en'}"><span>✨</span><b>English</b><small>Left to right</small></button>
        </div>
        <div class="actionrow"><button type="button" class="btn" id="obNext1" style="flex:1">${esc(tr('obNext'))}</button></div>
        <div style="text-align:center;margin-top:12px">
          <button type="button" class="tiny-link" id="obRestoreToggle">${esc(tr('obHaveId'))}</button>
        </div>
        ${ui.ob.restoreOpen ? `
          <div class="field" style="margin-top:10px">
            <div class="ai-compose">
              <input id="obRestoreIn" class="inp" dir="ltr" placeholder="${esc(tr('obRestorePlaceholder'))}">
              <button type="button" class="btn soft sm" id="obRestoreBtn">${esc(tr('obRestoreBtn'))}</button>
            </div>
          </div>
        ` : ''}
      `);
      $$('[data-ob-lang]').forEach(b => {
        b.onclick = () => {
          S.lang = b.dataset.obLang;
          S.reminders = defReminders(S.lang);
          localizeDefaultCity(S.lang);
          applyStaticLang();
          draw();
        };
      });
      $('#obNext1').onclick = () => { ui.ob.step = 2; draw(); };
      $('#obRestoreToggle').onclick = () => { ui.ob.restoreOpen = !ui.ob.restoreOpen; draw(); };
      const rb = $('#obRestoreBtn');
      if (rb) rb.onclick = async () => {
        const id = normalizeSyncId($('#obRestoreIn').value);
        if (!isValidSyncId(id)) { toast(tr('setBadId')); return; }
        S.syncId = id;
        const r = await syncPull(id, getApiBase());
        if (r.ok && r.found && r.state) {
          S = migrate(mergeStates(S, r.state));
          S.onboarded = true;
          saveNow(false); applyTheme(); applyStaticLang(); closeSheet(true); renderToday(); refreshWeather(true);
          toast(tr('setSyncOk'));
        } else {
          toast(L() === 'ar' ? 'لم نجد بيانات لهذا المعرّف بعد.' : 'No cloud data found for that ID yet.');
        }
      };
      return;
    }

    if (step === 2) {
      setSheetBody(`
        ${dots}
        <h2>${esc(tr('obTitle2'))}</h2>
        <p class="muted tiny">${esc(tr('obSub2'))}</p>
        <div class="field"><label for="obName">${esc(tr('obNameLabel'))}</label><input id="obName" class="inp" maxlength="24" value="${esc(S.name)}" placeholder="${esc(tr('obNamePh'))}"></div>
        <div class="field">
          <div class="picker-label-row"><label>${esc(tr('obCountryLabel'))}</label><span class="country-count-badge" id="obCCount"></span></div>
          <div id="obCPicked"></div>
          <div id="obCBody" hidden>
            <input id="obCSearch" class="inp" style="margin-top:6px" placeholder="${esc(tr('obCountrySearch'))}">
            <div class="picker-list" id="obCList" style="max-height:145px"></div>
          </div>
        </div>
        <div class="field">
          <label>${esc(tr('obCityLabel'))}</label>
          <div id="obCityPicked"></div>
          <div id="obCityBody" hidden>
            <input id="obCity" class="inp" style="margin-top:6px" value="" placeholder="${esc(tr('citySearchHint'))}">
            <div class="picker-list" id="obCityList" style="max-height:145px"></div>
          </div>
          <div id="obLivePreview" class="picker-live-card"></div>
          <span class="tiny muted" id="obTzPrev">${esc(tr('obTzPreview', { tz: S.profile.tz }))}</span>
        </div>
        <div class="actionrow">
          <button type="button" class="btn soft" id="obBack2">${esc(tr('obBack'))}</button>
          <button type="button" class="btn" id="obNext2" style="flex:1">${esc(tr('obNext'))}</button>
        </div>
      `);
      $('#obName').addEventListener('input', e => { S.name = e.target.value.trim().slice(0, 24); });
      activePicker = bindCountryCityPicker({
        countryPickedSel: '#obCPicked', countryBodySel: '#obCBody',
        countrySearchSel: '#obCSearch', countryListSel: '#obCList',
        cityPickedSel: '#obCityPicked', cityBodySel: '#obCityBody',
        cityInputSel: '#obCity', cityListSel: '#obCityList',
        livePreviewSel: '#obLivePreview', countryCountSel: '#obCCount', tzPreviewSel: '#obTzPrev'
      });
      sheetCleanup = cleanupPicker;
      $('#obBack2').onclick = () => { ui.ob.step = 1; draw(); };
      $('#obNext2').onclick = async () => {
        const btn = $('#obNext2');
        if (btn) btn.disabled = true;
        await activePicker?.resolvePendingCity();
        ui.ob.step = 3;
        draw();
      };
      return;
    }

    setSheetBody(`
      ${dots}
      <h2>${esc(tr('obTitle3'))}</h2>
      <p class="muted tiny" style="margin-bottom:10px">${esc(tr('obSub3'))}</p>
      <div class="sync-id-box">
        <span class="sync-code" id="obSyncCode">${esc(S.syncId)}</span>
        <button type="button" class="btn soft sm" id="obCopyBtn">${ico('s-copy')}${esc(tr('obCopyId'))}</button>
      </div>
      <div class="toggle" style="margin:16px 0 8px">
        <div><span style="font-weight:600;font-size:.92rem">${esc(tr('obCycleOptTitle'))}</span><div class="tiny muted">${esc(tr('obCycleOptSub'))}</div></div>
        <button type="button" class="sw" role="switch" id="obCycleSw" aria-checked="${Boolean(S.wellness?.cycleEnabled)}"></button>
      </div>
      <div class="actionrow" style="margin-top:16px">
        <button type="button" class="btn soft" id="obBack3">${esc(tr('obBack'))}</button>
        <button type="button" class="btn" id="obGo" style="flex:1">${ico('s-check')}${esc(tr('obStart'))}</button>
      </div>
    `);
    $('#obCopyBtn').onclick = () => {
      navigator.clipboard?.writeText(S.syncId).catch(() => {});
      toast(tr('obCopied'));
    };
    const cs = $('#obCycleSw');
    cs.onclick = () => {
      S.wellness.cycleEnabled = !S.wellness.cycleEnabled;
      cs.setAttribute('aria-checked', S.wellness.cycleEnabled);
    };
    $('#obBack3').onclick = () => { ui.ob.step = 2; draw(); };
    $('#obGo').onclick = () => {
      S.onboarded = true;
      saveNow(true);
      closeSheet(true);
      renderToday();
      refreshWeather(true);
    };
  };

  openSheet('<div></div>', { type: 'onboard', onClose: () => { cleanupPicker(); S.onboarded = true; save(); } });
  sheetCleanup = cleanupPicker;
  draw();
}

/* ============ Review & Report (with Gratitude Prompt) ============ */
function openDaySheet(k) { openSheet(daySheetHTML(k), { type: 'day', k }); }
function daySheetHTML(k) {
  const d = getDay(k, false), st = dayStats(d), t0 = tKey(), reviewed = d?.review?.at;
  return `<h2>${esc(fmtDate(k, L()))}</h2>
    <p class="muted tiny">${esc(st.n ? `${st.done} / ${st.n} · ${pc(st.pct)}` : tr('noGoalsDay'))}</p>
    <div class="goals" style="margin:12px 0">${goalListHTML(k, false, true)}</div>
    <div class="actionrow">
      <button type="button" class="btn" data-act="addDay" data-k="${k}">${ico('s-plus')}${esc(tr('newGoal'))}</button>
      ${k <= t0 && st.n ? (reviewed ? `<button type="button" class="btn soft" data-act="report" data-k="${k}">${esc(tr('viewReport'))}</button>` : `<button type="button" class="btn soft" data-act="review" data-k="${k}">${esc(tr('reviewBtn'))}</button>`) : ''}
    </div>`;
}

function openReview(k) {
  const day = getDay(k, true); day.review = day.review || {}; const rev = day.review; rev.tags = rev.tags || [];
  const gp = GRATITUDE_PROMPTS[L()][hash(k) % GRATITUDE_PROMPTS[L()].length];
  openSheet(`
    <h2>${esc(tr('reviewBtn'))} · ${esc(fmtDateShort(k, L()))}</h2>
    <div class="goals" id="revGoals" style="margin:12px 0">${goalListHTML(k, false, false)}</div>
    <h3 style="margin:14px 0 8px;font-size:1rem">${esc(tr('revHowMood'))}</h3>
    <div class="moods" id="revMood">${MOODS.map(m => `<button type="button" class="mood" data-mood="${m.v}" aria-pressed="${rev.mood === m.v}"><span>${m.e}</span>${esc(m[L()])}</button>`).join('')}</div>
    <h3 style="margin:14px 0 8px;font-size:1rem">${esc(tr('revFeel'))}</h3>
    <div class="tabs" id="revTags" style="flex-wrap:wrap;overflow:visible">${REV_TAGS[L()].map(tg => `<button type="button" class="tab" data-tag="${esc(tg)}" aria-pressed="${rev.tags.includes(tg)}">${esc(tg)}</button>`).join('')}</div>
    <div class="field"><label for="revGrat">${esc(tr('gratitudeLabel'))}</label><input id="revGrat" class="inp" maxlength="200" value="${esc(rev.gratitude || '')}" placeholder="${esc(gp)}"></div>
    <div class="field"><label for="revText">${esc(tr('revWrite'))}</label><textarea id="revText" class="inp" rows="3" placeholder="${esc(tr('revWritePh'))}">${esc(rev.text || '')}</textarea></div>
    <div class="actionrow"><button type="button" class="btn" id="revDone">${ico('s-check')}${esc(tr('revDone'))}</button></div>
  `, { type: 'review', k });
  $('#revMood').onclick = e => { const b = e.target.closest('[data-mood]'); if (!b) return; rev.mood = +b.dataset.mood; $$('#revMood .mood').forEach(x => x.setAttribute('aria-pressed', x === b)); save(); };
  $('#revTags').onclick = e => { const b = e.target.closest('[data-tag]'); if (!b) return; const tg = b.dataset.tag, i = rev.tags.indexOf(tg); if (i >= 0) rev.tags.splice(i, 1); else rev.tags.push(tg); b.setAttribute('aria-pressed', i < 0); save(); };
  $('#revGrat').addEventListener('input', e => { rev.gratitude = e.target.value.slice(0, 200); save(); });
  $('#revText').addEventListener('input', e => { rev.text = e.target.value.slice(0, 1500); save(); });
  $('#revDone').onclick = () => {
    rev.at = Date.now();
    saveNow();
    if (rev.mood) {
      const mMap = { 1: 'sad', 2: 'tired', 3: 'steady', 4: 'calm', 5: 'happy' };
      sendEmotionCheckin({
        syncId: S.syncId, dayKey: k, emotion: mMap[rev.mood] || 'steady',
        intensity: rev.mood <= 2 ? 4 : 3, energy: rev.mood,
        weatherTemp: S.weatherCache?.current?.temp ?? null,
        weatherCode: S.weatherCache?.current?.code ?? null,
        note: (rev.tags || []).join(', ')
      }, getApiBase());
    }
    closeSheet(true); afterChange(k, { silent: true }); openReport(k);
  };
}

function openReport(k) {
  const day = S.days[k]; if (!day) return;
  const st = dayStats(day), pct = st.pct === null ? 0 : st.pct, rev = day.review || {};
  const feel = readFeelings(`${rev.text || ''} ${(rev.tags || []).join(' ')}`);
  const isAr = L() === 'ar';
  if (feel.crisis && feel.crisis.length) {
    openSheet(`<div class="report"><h2>${isAr ? 'أنا معكِ' : "I'm with you"}</h2><div class="ai-out" style="margin-top:12px">${esc(isAr ? 'أنتِ أهم من أي قائمة أهداف. تحدّثي الآن مع شخص تثقين به أو مختص أو خط الطوارئ المحلي.' : 'You matter more than any checklist. Please talk right now to someone you trust or local support services.')}</div></div>`, { type: 'report', k });
    return;
  }
  const undone = (day.goals || []).filter(g => !g.done).slice(0, 3);
  const headline = pct >= 90 ? (isAr ? 'يوم مكتمل — أحسنتِ' : 'Complete day — lovely job') : pct >= 60 ? (isAr ? 'يوم قوي ومتوازن' : 'Strong, steady day') : (isAr ? 'يوم هادئ… وأنتِ ما زلتِ هنا' : 'A gentle day — you showed up');
  const note = feel.tired.length
    ? (isAr ? 'ذكرتِ التعب — خفّفي أهداف الغد وامنحي نفسكِ راحة حقيقية.' : 'You felt tired — lighten tomorrow and prioritize rest.')
    : (feel.stress.length ? (isAr ? 'جرّبي تقسيم المهام لخطوات 5 دقائق وتنفس 4-4-6.' : 'Shrink tasks to 5 gentle minutes and try 4-4-6 breathing.')
      : (isAr ? 'الاستمرار بلطف أهم بكثير من الكمال.' : 'Gentle consistency beats perfection every time.'));
  openSheet(`<div class="report">
    <h2>${esc(fmtDateShort(k, L()))}</h2>
    <div class="big"><div class="ring"><div style="position:absolute;inset:0">${ringSVG(pct)}</div><div class="mid"><b class="num">${round(pct)}%</b></div></div><div><b style="font-size:1.15rem">${esc(headline)}</b><div class="tiny muted">${st.done} / ${st.n}</div></div></div>
    <div style="padding:14px;border-radius:18px;background:var(--card-2);border:1px solid var(--line)"><p>${esc(note)}</p>${rev.gratitude ? `<p class="tiny muted" style="margin-top:8px">♡ ${esc(rev.gratitude)}</p>` : ''}</div>
    ${undone.length ? `<h3>${esc(tr('revCarry'))}</h3><div class="chipgrid" id="tmChips">${undone.map((g, i) => `<button type="button" class="qchip" data-tm="${i}">${catIcon(g.cat)}${esc(g.t)}</button>`).join('')}</div>` : ''}
    <div class="actionrow" style="margin-top:16px"><button type="button" class="btn ghost sm" data-act="review" data-k="${k}">${esc(tr('editReview'))}</button><button type="button" class="btn soft sm" data-act="close">${esc(tr('close'))}</button></div>
  </div>`, { type: 'report', k });
  const c = $('#tmChips');
  if (c) c.onclick = e => {
    const b = e.target.closest('[data-tm]'); if (!b || b.disabled) return;
    addGoalTo(addDays(k, 1), undone[+b.dataset.tm], false);
    b.disabled = true; b.style.opacity = 0.55; b.append(' ✓'); save();
  };
}

/* ============ Stats, Calendar & Badges Tabs ============ */
function periodStats(a, b) {
  const days = []; for (let k = a; k <= b; k = addDays(k, 1)) days.push(k);
  const withGoals = days.filter(k => S.days[k] && (S.days[k].goals || []).length);
  const pcts = withGoals.map(k => pctOfKey(k));
  const byDow = Array.from({ length: 7 }, () => []);
  withGoals.forEach(k => byDow[satIdx(k)].push(pctOfKey(k)));
  const cat = {}, groups = {}, bins = [0, 0, 0, 0];
  let planned = 0, done = 0;
  for (const k of withGoals) for (const g of S.days[k].goals) {
    planned++; if (g.done) done++;
    const ce = cat[g.cat] || (cat[g.cat] = { planned: 0, prog: 0 }); ce.planned++; ce.prog += gProgress(g);
    const tk = titleKey(g);
    const ge = groups[tk] || (groups[tk] = { t: g.t, cat: g.cat, n: 0, prog: 0, full: 0, days: {} });
    ge.n++; ge.prog += gProgress(g); if (g.done) ge.full++; ge.days[k] = { p: gProgress(g), d: g.done };
    if (g.done && g.doneH != null) bins[binOfHour(g.doneH)]++;
  }
  const best = withGoals.length ? withGoals.reduce((x, y) => pctOfKey(y) > pctOfKey(x) ? y : x) : null;
  return { a, b, days, withGoals, pcts, avg: avg(pcts), active: withGoals.filter(k => pctOfKey(k) >= 30).length, full: withGoals.filter(k => pctOfKey(k) >= 90).length, planned, done, best, byDow, cat, groups, bins };
}
function weatherMoodInsight() {
  const cool = [], warm = [];
  for (const k of allKeys()) {
    const d = S.days[k];
    if (!d?.weather || !d?.review?.mood) continue;
    if (d.weather.temp >= 28) warm.push(d.review.mood);
    else if (d.weather.temp <= 20) cool.push(d.review.mood);
  }
  if (!cool.length || !warm.length) return '';
  return L() === 'ar'
    ? `ارتباط الطقس والمزاج: متوسط مزاجك في الأجواء المعتدلة/الباردة ${(avg(cool)).toFixed(1)}/5 وفي الدافئة ${(avg(warm)).toFixed(1)}/5.`
    : `Weather × Mood: avg mood is ${(avg(cool)).toFixed(1)}/5 on cooler days vs ${(avg(warm)).toFixed(1)}/5 on warm days.`;
}
function lineChart(vals, labels) {
  const isAr = L() === 'ar', W = 340, H = 176, pl = 8, pr = 34, pt = 12, pb = 26, iw = W - pl - pr, ih = H - pt - pb, n = vals.length;
  const x = i => isAr ? (W - pr - (n === 1 ? iw / 2 : i * iw / (n - 1))) : (pl + (n === 1 ? iw / 2 : i * iw / (n - 1)));
  const y = v => pt + (100 - clamp(v, 0, 100)) / 100 * ih;
  let g = '';
  for (const v of [0, 50, 100]) g += `<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${isAr ? W - 2 : W - 2}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  const runs = []; let cur = [];
  vals.forEach((v, i) => { if (v === null) { if (cur.length) runs.push(cur); cur = []; } else cur.push([x(i), y(v), v, i]); });
  if (cur.length) runs.push(cur);
  let area = '', line = '', dots = '';
  for (const r of runs) {
    if (r.length > 1) {
      const pts = r.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`);
      line += `<polyline class="line" points="${pts.join(' ')}"/>`;
      area += `<polygon class="area" points="${pts.join(' ')} ${r[r.length - 1][0].toFixed(1)},${y(0)} ${r[0][0].toFixed(1)},${y(0)}"/>`;
    }
    for (const p of r) dots += `<circle class="dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.6"><title>${esc(labels[p[3]].t)}: ${round(p[2])}%</title></circle>`;
  }
  const xl = labels.map((l, i) => (l.s ? `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(l.s)}</text>` : '')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}${area}${line}${dots}${xl}</svg>`;
}
function barRow(label, v, txt) {
  return `<div class="brow"><span class="nm">${label}</span><div class="bar"><i style="width:${clamp(v, 0, 100).toFixed(0)}%"></i></div><span class="v">${esc(txt)}</span></div>`;
}
function rangeInfo() {
  const t0 = tKey(), { range, off } = ui.stats, p = parseK(t0);
  if (range === 'week') {
    const a = addDays(weekStart(t0), off * 7), b = addDays(a, 6);
    return { a, b, label: `${fmtDateShort(a, L())} – ${fmtDateShort(b, L())}` };
  }
  if (range === 'month') {
    const mm = p.m - 1 + off, y = p.y + Math.floor(mm / 12), m = ((mm % 12) + 12) % 12 + 1;
    return { a: K(y, m, 1), b: K(y, m, daysInMonth(y, m)), label: `${MONTHS[L()][m - 1]} ${y}`, y, m };
  }
  const y = p.y + off;
  return { a: K(y, 1, 1), b: K(y, 12, 31), label: `${y}`, y };
}
function renderStats() {
  const R = rangeInfo(), cur = periodStats(R.a, R.b), page = $('#page-stats');
  const hasAny = allKeys().some(k => (S.days[k].goals || []).length);
  const vals = cur.days.map(k => pctOfKey(k));
  const labs = cur.days.map((k, i) => ({ t: fmtDateShort(k, L()), s: ui.stats.range === 'week' ? DOW_SHORT_SAT[L()][i] : ((i + 1) % 5 === 0 || i === 0 ? String(parseK(k).d) : '') }));
  const cats = Object.entries(cur.cat).sort((a, b) => b[1].planned - a[1].planned).map(([c, e]) => barRow(`${catIcon(c)} ${esc(catName(c))}`, e.prog / e.planned * 100, pc(e.prog / e.planned * 100))).join('');
  const dows = cur.byDow.map((a, i) => { const v = avg(a); return barRow(DOW_SAT[L()][i], v === null ? 0 : v, v === null ? '—' : pc(v)); }).join('');
  const wm = weatherMoodInsight();

  page.innerHTML = `<div class="tabcol">
    <div class="rangebar">
      <div class="seg" role="tablist">${[['week', tr('statsWeek')], ['month', tr('statsMonth')], ['year', tr('statsYear')]].map(([r, label]) => `<button type="button" role="tab" data-act="statsRange" data-r="${r}" aria-selected="${ui.stats.range === r}">${esc(label)}</button>`).join('')}</div>
      <div class="nav-arrows"><button type="button" class="icon-btn" data-act="statsNav" data-d="-1">${ico('s-prev')}</button><span class="period num">${esc(R.label)}</span><button type="button" class="icon-btn" data-act="statsNav" data-d="1">${ico('s-next')}</button></div>
    </div>
    ${!hasAny ? `<section class="card"><div class="empty"><svg viewBox="0 0 80 60"><use href="#i-envelope"/></svg><b>${esc(tr('statsNoData'))}</b><span class="tiny">${esc(tr('statsNoDataSub'))}</span></div></section>` : `
      <section class="card"><div class="card-h"><h2>${ico('s-chart')}${esc(tr('statsDailyChart'))}</h2></div>${lineChart(vals, labs)}</section>
      <div class="kpis">
        <div class="kpi"><b class="num">${cur.avg === null ? '—' : pc(cur.avg)}</b><span>${esc(tr('statsAvg'))}</span></div>
        <div class="kpi"><b class="num">${cur.active}/${cur.withGoals.length}</b><span>${esc(tr('statsActive'))}</span></div>
        <div class="kpi"><b class="num">${cur.done}/${cur.planned}</b><span>${esc(tr('statsDone'))}</span></div>
        <div class="kpi"><b class="num">${cur.best ? pc(pctOfKey(cur.best)) : '—'}</b><span>${esc(tr('statsBest'))}</span></div>
      </div>
      ${wm ? `<section class="card"><p>${esc(wm)}</p></section>` : ''}
      <div class="two">
        <section class="card"><div class="card-h"><h3>${esc(tr('statsByCat'))}</h3></div><div class="bars">${cats || '—'}</div></section>
        <section class="card"><div class="card-h"><h3>${esc(tr('statsByDow'))}</h3></div><div class="bars">${dows}</div></section>
      </div>
    `}
  </div>`;
}

function cellStyle(l) {
  if (l === 0) return '';
  if (l === 1) return 'background:color-mix(in srgb,var(--primary) 20%,var(--card-2))';
  if (l === 2) return 'background:color-mix(in srgb,var(--primary) 45%,var(--card-2))';
  if (l === 3) return 'background:var(--primary);color:var(--on-accent)';
  return 'background:var(--primary);color:var(--on-accent);box-shadow:inset 0 0 0 2.5px var(--gold)';
}
function renderCal() {
  const p = parseK(tKey()), mm = p.m - 1 + ui.cal.off, y = p.y + Math.floor(mm / 12), m = ((mm % 12) + 12) % 12 + 1;
  const n = daysInMonth(y, m), first = K(y, m, 1), t0 = tKey(), ps = periodStats(first, K(y, m, n));
  let cells = DOW_SHORT_SAT[L()].map(d => `<div class="dn">${esc(d)}</div>`).join('');
  for (let i = 0; i < satIdx(first); i++) cells += '<div class="cell blank"></div>';
  for (let d = 1; d <= n; d++) {
    const k = K(y, m, d), day = S.days[k], pcv = pctOfKey(k);
    const l = pcv === null ? 0 : pcv >= 90 ? 4 : pcv >= 60 ? 3 : pcv >= 30 ? 2 : 1;
    const cyDot = S.wellness?.cycleEnabled
      ? (isPeriodDay(S.wellness, k) ? '<i class="cy-dot"></i>' : (isPredictedPeriodDay(S.wellness, k) ? '<i class="cy-dot pred"></i>' : ''))
      : '';
    cells += `<button type="button" class="cell ${k === t0 ? 'today' : ''} ${k > t0 ? 'future' : ''}" style="${cellStyle(l)}" data-act="openDay" data-k="${k}"><b class="num">${d}</b>${pcv !== null ? `<small>${round(pcv)}%</small>` : ''}${day?.review?.at ? '<i class="rv"></i>' : ''}${cyDot}</button>`;
  }
  $('#page-cal').innerHTML = `<div class="tabcol">
    <div class="rangebar">
      <div class="nav-arrows"><button type="button" class="icon-btn" data-act="calNav" data-d="-1">${ico('s-prev')}</button><span class="period">${esc(MONTHS[L()][m - 1])} ${y}</span><button type="button" class="icon-btn" data-act="calNav" data-d="1">${ico('s-next')}</button></div>
    </div>
    <div class="mini"><span class="pill">${ico('s-target')}${esc(tr('calAvg'))} ${ps.avg === null ? '—' : pc(ps.avg)}</span><span class="pill">${ico('s-flame')}${esc(tr('calFull', { n: ps.full }))}</span><button type="button" class="pill btn-pill" data-act="wellnessOpen">${ico('s-wellness')}${esc(tr('wellnessMenu'))}</button></div>
    <section class="card"><div class="cal">${cells}</div>
      <div class="legend"><span>${esc(tr('less'))}</span>${[0, 1, 2, 3, 4].map(l => `<i style="${cellStyle(l) || 'background:var(--track)'}"></i>`).join('')}<span>${esc(tr('more'))}</span>${S.wellness?.cycleEnabled ? `<span style="margin-inline-start:10px"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#C96B84;vertical-align:middle"></i> ${esc(tr('cycleDot'))}</span>` : ''}</div>
    </section>
    <p class="tiny muted">${esc(tr('calHint'))}</p>
  </div>`;
}

function renderAch() {
  const xp = xpInfo(), got = BADGES.filter(b => S.badges[b.id]).length;
  $('#page-ach').innerHTML = `<div class="tabcol">
    <section class="card"><div class="levelbox"><img class="ach-hero-art" src="./images/trophy-bloom.webp" alt="Achievements" width="68" height="68" decoding="async"><div style="flex:1;min-width:0"><span class="tiny muted">${esc(tr('levelShort', { lv: xp.level, name: xp.name }))}</span><h3>${esc(xp.name)}</h3><div class="lvl" style="margin:8px 0 4px"><i style="width:${round(xp.pct * 100)}%"></i></div><span class="tiny muted">${xp.xp} XP${xp.next ? ` · ${esc(tr('pointsToNext', { p: xp.toNext, n: xp.next.n }))}` : ''}</span></div></div><p class="tiny muted" style="margin-top:10px">${esc(tr('achPoints'))}</p></section>
    <div class="card-h" style="margin:4px 4px 0"><h2>${ico('s-trophy')}${esc(tr('achTitle'))}</h2><span class="tiny muted">${got} / ${BADGES.length}</span></div>
    <div class="badges">${BADGES.map(b => { const on = S.badges[b.id]; return `<div class="badge ${on ? '' : 'lock'}">${on ? '' : ico('s-lock').replace('class="ico"', 'class="ico lk"')}<div class="bi"><svg style="color:${b.c}"><use href="#${b.ic}"/></svg></div><b>${esc(b[L()])}</b><small>${esc(b.desc[L()])}</small></div>`; }).join('')}</div>
  </div>`;
}

function showTab(tab) {
  ui.tab = tab;
  $$('.page').forEach(p => { p.hidden = p.dataset.page !== tab; });
  $$('#nav button').forEach(b => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#fab').hidden = (tab === 'stats' || tab === 'ach');
  renderTab(tab);
  window.scrollTo({ top: 0, behavior: 'auto' });
}
function renderTab(tab) {
  if (tab === 'today') renderToday();
  else if (tab === 'stats') renderStats();
  else if (tab === 'cal') renderCal();
  else if (tab === 'ach') renderAch();
}

/* ============ Settings Sheet ============ */
function applyTheme() {
  const th = S.settings?.theme;
  if (th === 'light' || th === 'dark' || th === 'auto') {
    document.documentElement.dataset.theme = th;
  } else {
    document.documentElement.dataset.theme = 'light';
  }
}
function openSettings() {
  const th = S.settings?.theme || 'light';
  const compGender = S.settings?.companionGender === 'male' ? 'male' : 'female';
  const voiceGender = S.settings?.voiceGender === 'male' ? 'male' : 'female';
  const voiceName = ensureVoicePreset(voiceGender);
  const cObj = findCountry(S.profile.countryCode, L());
  const locHtml = `${cObj ? flagImgHTML(cObj.code, cObj.name) : ''} <span>${esc(S.profile.cityDisplay || S.profile.city)}${cObj ? ', ' + esc(cObj.name) : ''}</span>`;

  openSheet(`
    <h2>${esc(tr('setTitle'))}</h2>
    <div class="field"><label>${esc(tr('setLang'))}</label>
      <div class="seg" id="setLangSeg">${[['ar', 'العربية'], ['en', 'English']].map(([v, n]) => `<button type="button" data-lg="${v}" aria-selected="${L() === v}">${n}</button>`).join('')}</div>
    </div>
    <div class="field"><label for="setName">${esc(tr('setName'))}</label><input id="setName" class="inp" maxlength="24" value="${esc(S.name)}"></div>
    <div class="field"><label>${esc(tr('setLocation'))}</label>
      <button type="button" class="subtle-row" id="setLocBtn"><span style="display:inline-flex;align-items:center;gap:7px">${locHtml}</span><span class="tiny muted">${esc(tr('changeLocation'))}</span></button>
    </div>
    <div class="field"><label>${esc(tr('setTheme'))}</label>
      <div class="seg" id="setThemeSeg">${[['light', tr('themeLight')], ['auto', tr('themeAuto')], ['dark', tr('themeDark')]].map(([v, n]) => `<button type="button" data-th="${v}" aria-selected="${th === v}">${esc(n)}</button>`).join('')}</div>
    </div>
    <div class="comp-card">
      <b style="font-size:.96rem">${esc(tr('companionSettingsTitle'))}</b>
      <div class="field" style="margin:0">
        <label style="font-size:.82rem">${esc(tr('companionStyleLabel'))}</label>
        <div class="comp-choice-grid">
          <button type="button" class="comp-choice" data-comp-gender="female" aria-pressed="${compGender === 'female'}">
            <img src="./images/bloomie-avatar.webp" alt="Bloomie" width="30" height="30"><span>${esc(L() === 'en' ? 'Bloomie' : 'بلوم')}</span>
          </button>
          <button type="button" class="comp-choice" data-comp-gender="male" aria-pressed="${compGender === 'male'}">
            <img src="./images/companion-male.webp" alt="Kareem" width="30" height="30"><span>${esc(L() === 'en' ? 'Kareem' : 'كريم')}</span>
          </button>
        </div>
      </div>
      <div class="field" style="margin:0">
        <label style="font-size:.82rem">${esc(tr('voiceGenderLabel'))}</label>
        <div class="seg" id="setVoiceGenderSeg">
          <button type="button" data-voice-gender="female" aria-selected="${voiceGender === 'female'}">${esc(tr('voiceFemale'))}</button>
          <button type="button" data-voice-gender="male" aria-selected="${voiceGender === 'male'}">${esc(tr('voiceMale'))}</button>
        </div>
      </div>
      <div class="field" style="margin:0">
        <label for="setVoiceName" style="font-size:.82rem">${esc(tr('voicePresetLabel'))}</label>
        <div class="ai-compose">
          <select id="setVoiceName" class="inp" style="min-height:42px;font-size:.9rem">
            ${VOICE_PRESETS[voiceGender].map(v => `<option value="${esc(v)}" ${voiceName === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
          <button type="button" class="btn soft sm" id="setVoiceTestBtn" data-lbl-idle="${esc(tr('voiceTestBtn'))}" data-lbl-stop="${esc(tr('voiceStop'))}">${esc(tr('voiceTestBtn'))}</button>
        </div>
      </div>
      <span class="tiny muted">${esc(tr('voiceFallbackNote'))}</span>
    </div>
    <h3 style="margin:14px 0 6px;font-size:.98rem">${esc(tr('setOptional'))}</h3>
    <div class="toggle">
      <div><b>${esc(tr('setCycleToggle'))}</b><div class="tiny muted">${esc(tr('setCycleSub'))}</div></div>
      <button type="button" class="sw" role="switch" id="setCycleSw" aria-checked="${Boolean(S.wellness?.cycleEnabled)}"></button>
    </div>
    <button type="button" class="btn soft sm" style="margin-top:8px" data-act="wellnessOpen">${ico('s-wellness')}${esc(tr('wellnessMenu'))}</button>
    <h3 style="margin:16px 0 6px;font-size:.98rem">${esc(tr('setSyncTitle'))}</h3>
    <p class="tiny muted" style="margin-bottom:8px">${esc(tr('setSyncSub'))}</p>
    <div class="sync-id-box">
      <span class="sync-code">${esc(S.syncId)}</span>
      <button type="button" class="btn soft sm" id="setCopyId">${ico('s-copy')}${esc(tr('obCopyId'))}</button>
    </div>
    <div class="actionrow" style="margin-top:8px">
      <button type="button" class="btn soft sm" id="setSyncNow">${ico('s-sync')}${esc(tr('setSyncNow'))}</button>
    </div>
    <div class="field"><label for="setLinkIn">${esc(tr('setLinkLabel'))}</label>
      <div class="ai-compose"><input id="setLinkIn" class="inp" dir="ltr" placeholder="BD-XXXX-XXXX-XXXX"><button type="button" class="btn soft sm" id="setLinkBtn">${esc(tr('setLinkBtn'))}</button></div>
    </div>
    <div class="actionrow" style="margin-top:12px">
      ${!isStandaloneApp() ? `<button type="button" class="btn soft sm" id="setInstallBtn">${ico('s-install')}${esc(tr('installAppBtn'))}</button>` : ''}
      <button type="button" class="btn soft sm" data-act="remindersOpen">${ico('s-bell')}${esc(tr('remindersLabel'))}</button>
      <button type="button" class="btn soft sm" data-act="feedback">${ico('s-feedback')}${esc(tr('footerFeedback'))}</button>
      <button type="button" class="btn ghost sm" id="setOwnerBtn">${esc(tr('ownerTitle'))}</button>
    </div>
    <div class="subtle-row" style="margin-top:12px">
      <div style="min-width:0">
        <b style="font-size:.9rem">${esc(tr('updateVersionLbl'))}</b>
        <div class="tiny muted" dir="ltr">v${esc(APP_VERSION)}</div>
      </div>
      <button type="button" class="btn soft sm" id="setCheckUpdateBtn">${ico('s-sync')}${esc(tr('updateCheckBtn'))}</button>
    </div>
    <div style="margin-top:10px;text-align:center">
      <a class="tiny-link" href="./privacy.html" target="_blank" rel="noopener noreferrer">${esc(L() === 'en' ? 'Privacy Policy & Data Deletion' : 'سياسة الخصوصية وحذف البيانات')}</a>
    </div>
    <h3 style="margin:16px 0 6px;font-size:.98rem">${esc(tr('setDataTitle'))}</h3>
    <div class="actionrow">
      <button type="button" class="btn soft sm" id="setExport">${ico('s-save')}${esc(tr('setExport'))}</button>
      <button type="button" class="btn soft sm" id="setImport">${ico('s-up')}${esc(tr('setImport'))}</button>
    </div>
    <input type="file" id="impFile" accept=".json,application/json" hidden>
    <div class="actionrow" style="margin-top:18px">
      <button type="button" class="btn danger sm" id="setReset">${ico('s-trash')}${esc(tr('setReset'))}</button>
      <button type="button" class="btn" style="margin-inline-start:auto" data-act="close">${esc(tr('done'))}</button>
    </div>
  `, { type: 'settings' });

  $('#setLangSeg').onclick = e => {
    const b = e.target.closest('[data-lg]'); if (!b) return;
    S.lang = b.dataset.lg; localizeDefaultCity(S.lang); applyStaticLang(); save(); renderTab(ui.tab); openSettings();
  };
  $('#setName').addEventListener('input', e => { S.name = e.target.value.trim().slice(0, 24); save(); if (ui.tab === 'today') { renderHero(); renderMsg(); } });
  $('#setLocBtn').onclick = openLocationSheet;
  $('#setThemeSeg').onclick = e => {
    const b = e.target.closest('[data-th]'); if (!b) return;
    S.settings.theme = b.dataset.th; applyTheme(); save();
    $$('#setThemeSeg button').forEach(x => x.setAttribute('aria-selected', x === b));
  };
  sheetCleanup = () => stopActiveAudio();
  $$('[data-comp-gender]').forEach(b => {
    b.onclick = () => {
      S.settings.companionGender = b.dataset.compGender === 'male' ? 'male' : 'female';
      syncCompanionAvatar();
      save();
      $$('[data-comp-gender]').forEach(x => x.setAttribute('aria-pressed', x === b));
    };
  });
  $$('[data-voice-gender]').forEach(b => {
    b.onclick = () => {
      const g = b.dataset.voiceGender === 'male' ? 'male' : 'female';
      S.settings.voiceGender = g;
      S.settings.voiceName = ensureVoicePreset(g);
      stopActiveAudio();
      save();
      openSettings();
    };
  });
  const vnSel = $('#setVoiceName');
  if (vnSel) vnSel.onchange = () => { S.settings.voiceName = vnSel.value; stopActiveAudio(); save(); };
  const vtBtn = $('#setVoiceTestBtn');
  if (vtBtn) {
    vtBtn.onclick = () => {
      const sample = L() === 'en'
        ? (S.settings.companionGender === 'male'
          ? `Hey${nm()}, I'm Kareem. Wishing you a calm and focused day ahead.`
          : `Hey${nm()}, I'm Bloomie. Wishing you a gentle and lovely day ahead.`)
        : (S.settings.companionGender === 'male'
          ? `أهلًا${nm()}، أنا كريم. أتمنى لكِ يومًا هادئًا ومثمرًا.`
          : `أهلًا${nm()}، أنا بلوم. أتمنى لكِ يومًا لطيفًا وهادئًا.`);
      speakText(sample, vtBtn);
    };
  }
  $('#setCycleSw').onclick = () => {
    S.wellness.cycleEnabled = !S.wellness.cycleEnabled; save(); renderHero(); if (ui.tab === 'cal') renderCal(); openSettings();
  };
  $('#setCopyId').onclick = () => { navigator.clipboard?.writeText(S.syncId).catch(() => {}); toast(tr('obCopied')); };
  $('#setSyncNow').onclick = async () => {
    const p = await doSyncPush();
    const q = await doSyncPull(true);
    toast(p.ok || q.ok ? tr('setSyncOk') : tr('setSyncFail'));
    renderTab(ui.tab);
  };
  $('#setLinkBtn').onclick = async () => {
    const nid = normalizeSyncId($('#setLinkIn').value);
    if (!isValidSyncId(nid)) { toast(tr('setBadId')); return; }
    S.syncId = nid;
    saveNow(false);
    const r = await doSyncPull(true);
    toast(r.ok ? tr('setSyncOk') : tr('setSyncFail'));
    closeSheet(); renderTab(ui.tab);
  };
  $('#setOwnerBtn').onclick = openOwnerInsightsSheet;
  const cuBtn = $('#setCheckUpdateBtn');
  if (cuBtn) cuBtn.onclick = () => runUpdateCheck({ manual: true });
  const sib = $('#setInstallBtn');
  if (sib) sib.onclick = handleInstallClick;
  $('#setExport').onclick = () => {
    saveNow(false);
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `bloomday-backup-${tKey()}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('#setImport').onclick = () => $('#impFile').click();
  $('#impFile').onchange = e => {
    const f = e.target.files?.[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const o = JSON.parse(rd.result); if (!o || typeof o.days !== 'object') throw new Error('invalid');
        S = migrate(mergeStates(S, o)); saveNow(); applyTheme(); applyStaticLang(); closeSheet(); renderTab(ui.tab);
        toast(tr('setSyncOk'));
      } catch { toast(L() === 'ar' ? 'ملف غير صالح' : 'Invalid backup file'); }
    };
    rd.readAsText(f);
  };
  $('#setReset').onclick = e => armBtn(e.currentTarget, tr('setResetConfirm'), () => {
    S = defState(); saveNow(false); applyTheme(); applyStaticLang(); ui.ob = { step: 1, restoreOpen: false }; closeSheet(true); showTab('today'); setTimeout(openOnboard, 250);
  });
}

/* ============ Action Dispatcher ============ */
const ACT = {
  goalToggle(el) { const g = findGoal(el.dataset.k, el.dataset.id); if (!g) return; const on = !g.done; markDone(g, on); if (on) sparkFx(el); afterChange(el.dataset.k); },
  goalPlus(el) { const g = findGoal(el.dataset.k, el.dataset.id); if (!g) return; g.count = Math.min(g.target, (g.count || 0) + stepOf(g)); g.updatedAt = Date.now(); sparkFx(el); if (g.count >= g.target) markDone(g, true); afterChange(el.dataset.k); },
  goalTimer(el) {
    const k = el.dataset.k, g = findGoal(k, el.dataset.id); if (!g) return;
    if (g.timer) { g.count = (g.count || 0) + timerElapsedMin(g); g.timer = null; }
    else { for (const o of (S.days[k]?.goals || [])) if (o.timer) { o.count = (o.count || 0) + timerElapsedMin(o); o.timer = null; } g.timer = Date.now(); }
    g.updatedAt = Date.now(); afterChange(k, { silent: true });
  },
  goalMenu(el) { openGoalMenu(el.dataset.k, el.dataset.id); },
  energy(el) {
    const v = +el.dataset.v, d = getDay(tKey(), true);
    d.mood = { ...(d.mood || {}), morning: v, at: Date.now() };
    save(); toast(ENERGY[v - 1].reply[L()]); renderEnergy(); renderRing(); renderSuggestions(); renderMsg();
    const emMap = { 1: 'tired', 2: 'calm', 3: 'steady', 4: 'motivated', 5: 'happy' };
    sendEmotionCheckin({
      syncId: S.syncId, dayKey: tKey(), emotion: emMap[v] || 'steady', intensity: v <= 2 ? 4 : 3,
      energy: v, weatherTemp: S.weatherCache?.current?.temp ?? null, weatherCode: S.weatherCache?.current?.code ?? null
    }, getApiBase());
  },
  energyOpen() { renderEnergy(true); $('#energyCard').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' }); },
  sugAdd(el) { const s = ui.sug[+el.dataset.i]; if (!s) return; addGoalTo(tKey(), s, false); sparkFx(el); afterChange(tKey(), { silent: true }); },
  ritual(el) {
    const r = (RITUALS[L()] || []).find(x => x.id === el.dataset.id); if (!r) return;
    r.goals.forEach(txt => addGoalTo(tKey(), parseGoal(txt, L()), false));
    afterChange(tKey(), { silent: true }); toast(tr('ritualApplied', { name: r.name }));
  },
  add() { openAddSheet(tKey()); },
  addDay(el) { openAddSheet(el.dataset.k); },
  goalView(el) { ui.goalView = el.dataset.v === 'timeline' ? 'timeline' : 'list'; renderGoals(); },
  apptAdd(el) { openAppointmentSheet(el.dataset.k || tKey(), null); },
  apptEdit(el) { openAppointmentSheet(el.dataset.k || tKey(), el.dataset.id); },
  apptIcs(el) {
    const k = el.dataset.k || tKey();
    const ap = getAppointments(k).find(a => a.id === el.dataset.id);
    if (ap && downloadAppointmentICS(ap, k, L())) {
      toast(L() === 'ar' ? 'تم تحميل ملف الموعد .ics ♡' : 'Downloaded appointment .ics ♡');
    }
  },
  focusOpen(el) { openFocusSheet(el.dataset.k || tKey(), el.dataset.id); },
  close() { closeSheet(); },
  report(el) { openReport(el.dataset.k); },
  review(el) { openReview(el.dataset.k); },
  openDay(el) { openDaySheet(el.dataset.k); },
  statsRange(el) { ui.stats.range = el.dataset.r; ui.stats.off = 0; renderStats(); },
  statsNav(el) { ui.stats.off = Math.min(0, ui.stats.off + (+el.dataset.d)); renderStats(); },
  calNav(el) { ui.cal.off += (+el.dataset.d); renderCal(); },
  aiOpen: () => openAiSheet(''),
  aiPrompt(el) { openAiSheet(el.dataset.p || ''); },
  calmOpen: openCalmSheet,
  remindersOpen: openRemindersSheet,
  wellnessOpen: openWellnessSheet,
  cycleOpen: openWellnessSheet,
  printOpen: openPrintableStudio,
  studyOpen: openStudyStudio,
  feedback: openFeedbackSheet,
  async syncNow() { const p = await doSyncPush(); toast(p.ok ? tr('setSyncOk') : tr('setSyncFail')); }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = ACT[el.dataset.act]; if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sheetState) closeSheet();
});

/* ============ Self-Hosted OTA & Seamless PWA Auto-Updater ============ */
let pendingOtaApply = null;
let swUpdateWaiting = null;
let swRefreshing = false;

function showUpdateBanner({ text, actionLabel, onAction }) {
  if (typeof document === 'undefined') return;
  let bar = document.getElementById('updateBanner');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'updateBanner';
    bar.className = 'update-banner';
    const appEl = document.getElementById('app');
    if (appEl) appEl.prepend(bar);
    else document.body.prepend(bar);
  }
  bar.innerHTML = `<span>${esc(text)}</span><div style="display:flex;gap:6px;flex:none"><button type="button" class="btn sm" id="updNowBtn">${esc(actionLabel)}</button><button type="button" class="icon-btn" id="updDismissBtn" style="width:30px;height:30px" aria-label="${esc(tr('close'))}">×</button></div>`;
  const go = $('#updNowBtn');
  if (go) go.onclick = onAction;
  const dis = $('#updDismissBtn');
  if (dis) dis.onclick = () => bar.remove();
}

async function runUpdateCheck({ manual = false } = {}) {
  if (manual) toast(tr('updateChecking'));
  // Web/PWA: also nudge Service Worker update check
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    } catch { /* ignore */ }
  }
  const info = await checkForAppUpdate({
    apiBase: getApiBase(),
    currentVersion: APP_VERSION,
    nativeVersionCode: NATIVE_VERSION_CODE,
    onboarded: Boolean(S.onboarded) || manual
  });
  if (info.status === 'ota-available') {
    if (isNativeApp()) {
      const staged = await downloadAndStageNativeOta(info, {
        state: S,
        syncPushFn: (st) => syncPush(st, getApiBase())
      });
      if (staged.ok) {
        pendingOtaApply = staged.applyNow;
        showUpdateBanner({
          text: tr('updateReadyBanner', { v: info.version }),
          actionLabel: tr('updateNowBtn'),
          onAction: async () => {
            savePreUpdateBackup(S, APP_VERSION);
            try { await syncPush(S, getApiBase()); } catch { /* offline safe */ }
            if (pendingOtaApply) await pendingOtaApply();
          }
        });
        return;
      }
    } else {
      showUpdateBanner({
        text: tr('updateReadyBanner', { v: info.version }),
        actionLabel: tr('updateNowBtn'),
        onAction: async () => {
          savePreUpdateBackup(S, APP_VERSION);
          try { await syncPush(S, getApiBase()); } catch { /* offline safe */ }
          if (swUpdateWaiting) swUpdateWaiting.postMessage({ type: 'SKIP_WAITING' });
          else location.reload();
        }
      });
      return;
    }
  } else if (info.status === 'native-update-required' && isNativeApp()) {
    showUpdateBanner({
      text: tr('updateNativeBanner', { v: info.version }),
      actionLabel: tr('updateDownloadBtn'),
      onAction: () => { window.open(info.releaseUrl, '_blank', 'noopener,noreferrer'); }
    });
    return;
  }
  if (manual) {
    toast(tr('updateLatest', { v: APP_VERSION }));
  }
}

/* ============ Clock, Reminders & Startup ============ */
function tickAll() {
  renderClock(); renderLeft();
  const tk = tKey();
  if (lastKey && tk !== lastKey) { lastKey = tk; ui.celebrated = null; ui.lastPct = null; ensureToday(); renderTab(ui.tab); }
  lastKey = tk; tickN++;
  const day = S.days[tk];
  if (day) {
    let running = false;
    for (const g of (day.goals || [])) if (g.timer) {
      running = true;
      const b = $(`[data-bar="${g.id}"]`); if (b) b.style.width = `${(gProgress(g) * 100).toFixed(0)}%`;
      const pt = $(`[data-prog="${g.id}"]`); if (pt) pt.textContent = progText(g, timerElapsedMin(g), L());
      if (!g.done && gProgress(g) >= 1) { markDone(g, true); afterChange(tk); }
    }
    if (running && tickN % 15 === 0 && ui.tab === 'today') renderRing();
  }
  if (tickN % 30 === 0 && S.onboarded) {
    checkDueReminders(S, pNow(), tk, S.weatherCache, (_rem, msg) => toast(msg));
  }
  if (tickN % 60 === 0 && ui.tab === 'today') renderHero();
}

async function init() {
  const loaded = await loadLocalState(defState, migrate);
  S = migrate(loaded.state);
  storageOK = loaded.storageOK;
  applyTheme();
  applyStaticLang();
  ensureToday();
  lastKey = tKey();

  $$('#nav button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('#btnSettings').addEventListener('click', openSettings);
  $('#btnAi').addEventListener('click', () => openAiSheet(''));
  $('#btnCalm').addEventListener('click', openCalmSheet);
  const bw = $('#btnWellness'); if (bw) bw.addEventListener('click', openWellnessSheet);
  const bp = $('#btnPrint'); if (bp) bp.addEventListener('click', openPrintableStudio);
  const bs = $('#btnStudy'); if (bs) bs.addEventListener('click', openStudyStudio);
  $('#btnReminders').addEventListener('click', openRemindersSheet);
  $('#locBtn').addEventListener('click', openLocationSheet);
  syncCompanionAvatar();

  showTab('today');
  checkBadges(true);
  // Tell CapacitorUpdater that this bundle booted cleanly (prevents rollback!)
  notifyNativeAppReady();
  setInterval(tickAll, 1000);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            swUpdateWaiting = nw;
            showUpdateBanner({
              text: tr('updateReadyBanner', { v: APP_VERSION }),
              actionLabel: tr('updateNowBtn'),
              onAction: async () => {
                savePreUpdateBackup(S, APP_VERSION);
                try { await syncPush(S, getApiBase()); } catch { /* offline safe */ }
                nw.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          }
        });
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          reg.update().catch(() => {});
          if (S.onboarded) runUpdateCheck({ manual: false });
        }
      });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swRefreshing) return;
      swRefreshing = true;
      location.reload();
    });
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (ev.data?.type === 'BLOOMDAY_OPEN') {
        if (ev.data.open === 'ai') openAiSheet('');
        else if (ev.data.open === 'add') openAddSheet(tKey());
      }
    });
  }

  const instBtn = $('#installBannerBtn');
  const syncInstallBtn = () => {
    if (!instBtn) return;
    instBtn.hidden = isStandaloneApp() || !canInstallPWA();
  };
  if (instBtn) {
    instBtn.addEventListener('click', handleInstallClick);
    syncInstallBtn();
    onInstallAvailabilityChange(syncInstallBtn);
  }

  const openParam = new URLSearchParams(location.search).get('open');
  refreshWeather(false);
  if (!S.onboarded) {
    setTimeout(openOnboard, 250);
  } else {
    flushPendingFeedback();
    setTimeout(() => runUpdateCheck({ manual: false }), 2500);
    fetchUnderstanding(S.syncId, getApiBase()).then(u => {
      if (u.ok && u.understanding) { liveUnderstanding = u.understanding; if (ui.tab === 'today') renderMsg(); }
    });
    doSyncPull(true).then(r => { if (r.ok && r.found) renderTab(ui.tab); });
    if (openParam === 'ai') setTimeout(() => openAiSheet(''), 200);
    else if (openParam === 'add') setTimeout(() => openAddSheet(tKey()), 200);
  }
}

init();
