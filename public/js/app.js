// BloomDay v8 · local-first bilingual shell
import { loadUnifiedMediaCatalog, resolveAnyPhotoAsset, getSectionPhotos, renderPhotoCardHtml } from './media-1100.js';
import { createNavStack, pushHistoryGuard, saveSpaceViewState, consumeSpaceViewState, getUiMode, setUiMode } from './ui-nav-stack.js';
import { mountFaithV10, loadFaith100Hope } from './ui-faith-mushaf.js';
import { searchAppKnowledge, validateBloomRoute, parseAiDeepLinks, cleanAiDisplayText } from './ai-app-index.js';
import { renderAchievementsPage } from './ui-achievements.js';
import { renderTravelStudio, pickSpotlightTripCard } from './ui-space-travel.js';
import { renderKitchenStudio, pickSpotlightRecipeCard } from './ui-space-kitchen.js';
import { renderMoneyStudio } from './ui-space-money.js';
import { renderStyleStudio, renderPlayStudio, pickSpotlightStyleCard, pickSpotlightPlayCard } from './ui-space-style-play.js';
import { loadWardrobePalettes } from './outfit-style.js';
import { loadPlayPack } from './play-hobbies.js';
import { loadTravelPack, filterTrips } from './travel-planner.js';
import * as continuity from './sync-and-ai.js';
import { flagOf, flagImgHTML, getSortedCountries, findCountry } from '../data/countries.js';
import { getMajorCities, findMajorCity, searchLocalCities } from '../data/cities.js';
import { getFeatureFlags, isOutboundAllowed } from './feature-flags.js';
import { applySpaceCardCounts, bindSpaceCardClicks, mountSpaceCardCovers, ensureSugCarousel } from './catalog-counts.js';
import { t, applyLang, toWesternDigits, CATS, MOODS, ENERGY, LEVELS, BADGES, LIB, RITUALS, REV_TAGS, GRATITUDE_PROMPTS, norm,
  parseGoal, readFeelings, targetText, progText, timeLabel, durText, nowParts, K, parseK, addDays, dowOf,
  diffDays, dowShortOrder, daysInMonth, todayKey, fmtDate, fmtClock, phaseOf, greetOf,
  binOfHour, BIN_NAMES, DOW, MONTHS } from './i18n.js';
import { searchCities, fetchWeather, describeWeather, weatherInsights, getWeatherHeroMood, setWeatherConsent, getWeatherOfflineMessage } from './weather.js';
import { generateSyncId, normalizeSyncId, isValidSyncId, createDefaultLocalState, mergeVaultStatesNonDestructive,
  getLastStateSeq, saveLocalStateDurable, commitLocalState, CONFLICT_MESSAGES, savePreUpdateBackupToIdb, loadLocalState, eraseLocalDevice,
  deleteAllDataEverywhere, queryDeleteReceipt, retryPendingDelete, resetAfterConfirmedDelete,
  mergeStates, buildScrubbedExport, disableCycleTracking, stageDeviceLink, commitDeviceLink, cancelDeviceLink,
  getApiBase, getDoNotLearnCategories, setDoNotLearnCategory, hardDeleteTextEverywhere, deleteChatMessage,
  redactChatMessagePart, deleteChatMessages, addAiMemory, deleteAiMemory, clearAllAiData, filterMessagesByScope,
  filterMemoriesByScope, buildAiContext, askAiCompanion, transcribeVoiceBlob,
  synthesizeVoiceTts, analyzeStudySources, askStudyQuestion, submitFeedback, fetchUnderstanding,
  forgetUnderstandingTrait, sendEmotionCheckin, fetchVapidPublicKey, subscribeBackgroundPush, updatePushPreferences,
  unsubscribeBackgroundPush, sendTestPush, buildProactiveCheckin } from './sync-and-ai.js';
import { MAX_STUDY_BYTES, MAX_STUDY_SOURCES, MAX_TEXT_CHARS_PER_SOURCE, prepareStudySourceFromFile,
  normalizeStudySource, stripBinaryFromSources, sanitizeClassification, createStudyNotebook, sanitizeStudyNotebooks,
  buildNotebookLmExportMarkdown, renderMindMapHTML } from './study.js';
import { bindNativeBackButton, onInstallAvailabilityChange, isNativeApp, isStandaloneApp, isIOS, canInstallPWA,
  promptInstallPWA, urlBase64ToUint8Array, reconcileOnLifecycleEvent } from './native-bridge.js';
import { defWellness, CYCLE_SYMPTOMS, CYCLE_FLOWS, getTodayCycleLog, logCycleSymptoms, getCycleStatus,
  logPeriodStart, removePeriodStart, isPeriodDay, isPredictedPeriodDay, getMedicalCycleGuidance, defReminders, checkDueReminders,
  requestNotificationPermission, downloadICS, downloadAppointmentICS, calmBreathingHTML, mountCalmBreathing } from './wellness.js';
import { defPrintable, syncPrintableFromState, applyPrintablePatch, renderPrintableA4HTML, triggerSinglePagePrint } from './printable.js';
import { APP_VERSION, NATIVE_VERSION_CODE, savePreUpdateBackupVerified, notifyNativeAppReady, checkForAppUpdate, downloadAndStageNativeOta } from './ota-updater.js';
import { normalizeWeekStart, snoozeOccurrence, editHabitSeries, projectDayOccurrences, applyHabitEvent,
  undoSingleEvent, computeWeeklyProgress, applyRitualTemplate, computeStreaks, getLightDayTarget, mergeTombstones } from './habits-engine.js';
import { mountFaithReader } from './faith-reader.js';
import { createKitchenSession, filterRecipes } from './kitchen.js';
import { toMinorUnits, CURRENCY_DECIMALS } from './spending-ledger.js';
import { ROADMAP_MODULE_CATALOG, createRoadmapState, isModuleEnabled, setModuleKillSwitch, pinModuleToToday,
  runRoadmapModule, createExamPlan, createTrip, createEncryptedCapsuleAsync, openEncryptedCapsuleAsync,
  CAPSULE_CLOCK_DISCLAIMER, buildYearReview, createWallet, addSavingsEntry, getSavingsSummary,
  STARTER_ROUTINE_TEMPLATES, importRoutineTemplate } from './roadmap-modules.js';
import { createGoalSheetsController } from './ui-goal-sheets.js';
import { createAiActionsController } from './ui-ai-actions.js';
import { createAiCompanionController } from './ui-ai-companion.js';
import { createStudyStudioController } from './ui-study-studio.js';
import { createStudioAndSheetsController } from './ui-studio-and-sheets.js';
import { createHabitsAndModalsController } from './ui-habits-and-modals.js';
import { createRoadmapBindingsController } from './ui-roadmap-bindings.js';
import { createSettingsPrivacyController } from './ui-settings-privacy.js';
import { subscribeStateUpdates, getWipeEpoch, getLoadedWipeEpoch, setLoadedWipeEpoch } from './storage-lock.js';
import { evaluateTimedGoalCompletion, buildTimedGoalGuardModalHtml, startGoalTimer, getGoalTimerMode,
  shouldPromptUniversalCompletion, buildUniversalCompletionModalHtml, bindUniversalCompletionModal, formatRemainingTargetArEn } from './goal-timer-guard.js';
import { BADGES_V12, computeBadgeCurrentV12 } from './badges-catalog.js';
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
const honestPct = (done, total) => { if (!total || total <= 0) return null; if (done >= total) return 100; return Math.min(99, Math.floor((done / total) * 100)); };
const nm = () => (S.name ? (L() === 'ar' ? ` يا ${S.name}` : `, ${S.name}`) : '');
const catName = c => (CATS[c] || CATS.general).n[L()];
const catStyle = c => { const x = CATS[c] || CATS.general; return `--tint:${x.tint};--fg:${x.fg}`; };
const catIcon = (c, extra = '') => `<span class="ic ${extra}" style="${catStyle(c)}">${ico((CATS[c] || CATS.general).ic)}</span>`;
const titleKey = g => norm(g?.t || '').replace(/\s+/g, ' ');
const activeFlags = () => {
  if (S?.localOnly !== false || globalThis.BLOOM_FLAGS?.BLOOM_LOCAL_ONLY === true) { return getFeatureFlags({ BLOOM_LOCAL_ONLY: true }); }
  return getFeatureFlags({
    BLOOM_LOCAL_ONLY: false,
    BLOOM_SYNC_REMOTE: Boolean(S?.consent?.sync),
    BLOOM_AI_CLOUD: Boolean(S?.consent?.aiCloud || S?.consent?.ai || S?.consent?.studyAi || S?.consent?.voice),
    BLOOM_EXTERNAL_MEDIA: Boolean(S?.consent?.weather || S?.consent?.externalMedia),
    BLOOM_PUSH_REMOTE: Boolean(S?.consent?.push)
  });
};
const canCloudSync = () => Boolean(S?.localOnly === false && S?.consent?.sync === true && isOutboundAllowed('sync', activeFlags()));
const canWeatherFetch = () => Boolean(S?.localOnly === false && S?.consent?.weather === true && isOutboundAllowed('weather', activeFlags()));
function safeFlagHTML(code, name, w = 22) {
  const lc = String(code || '').trim().toLowerCase();
  if (/^[a-z]{2}$/.test(lc)) {
    const h = Math.round(w * 0.68);
    const fb = esc(flagOf(code));
    return `<img class="flag-img" src="images/flags/${lc}.webp" width="${w}" height="${h}" alt="${esc(name || '')}" decoding="async" onerror="this.replaceWith(document.createTextNode('${fb}'))">`;
  }
  return `<span class="flag-emoji" aria-hidden="true">${esc(flagOf(code))}</span>`;
}
function safeModule(label, fn, fallbackHtml = '') {
  try { return fn(); } catch (err) {
    console.warn(`[BloomDay] module isolated (${label}):`, err);
    return fallbackHtml || `<div class="module-card"><span class="tiny muted">${esc(L() === 'ar' ? `تعذّر عرض ${label} مؤقتًا — تواصل بقية الأقسام العمل طبيعيًا.` : `${label} is temporarily unavailable — Today continues working normally.`)}</span></div>`;
  }
}
const VOICE_PRESETS = {
  female: ['Kore', 'Aoede', 'Leda', 'Zephyr', 'Autonoe'],
  male: ['Charon', 'Puck', 'Fenrir', 'Orus', 'Algenib']
};

function companionAvatarSrc() { return S?.settings?.companionGender === 'male' ? './images/companion-male.webp' : './images/bloomie-avatar.webp'; }
function syncCompanionAvatar() { const btn = $('#btnAi'); if (btn) btn.setAttribute('aria-label', companionTitle()); }
function ensureVoicePreset(gender) {
  const g = gender === 'male' ? 'male' : 'female';
  const presets = VOICE_PRESETS[g];
  const cur = S?.settings?.voiceName;
  return presets.includes(cur) ? cur : presets[0];
}
function companionTitle() {
  const custom = typeof S?.assistantName === 'string' ? S.assistantName.trim() : '';
  if (custom) return custom;
  return tr('hubAssistant');
}
function defaultConsent() {
  return {
    sync: true, telemetry: true, weather: true, ai: true, aiCloud: true, studyAi: true, voice: true,
    externalMedia: true, push: true, sensitiveSync: false,
    shareCycle: false, shareLocation: false, shareWeather: false,
    shareMood: false, shareChat: false, includeStudy: false, includePrintable: false
  };
}
function defaultSessions() { return [{ id: 'default', title: '', ephemeral: false, pinned: false, createdAt: Date.now() }]; }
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
  } catch { return false; }
}

/* ============ State & Persistence ============ */
function defState() {
  const base = createDefaultLocalState();
  return {
    ...base,
    v: 6,
    syncId: base.syncId || generateSyncId(),
    localOnly: false,
    _userSetLocalOnly: false,
    syncState: 'local',
    serverRevision: 0,
    assistantName: '',
    updatedAt: Date.now(),
    name: '',
    lang: 'ar',
    profile: { isAdult18Plus: false, countryCode: 'EG', city: 'Cairo', cityDisplay: 'القاهرة', lat: 30.0444, lon: 31.2357, tz: 'Africa/Cairo' },
    _v102AdvDefaults: true,
    created: null,
    onboarded: false,
    demoMode: false,
    days: {},
    repeats: [],
    habitRules: [],
    habitEvents: [],
    habitTombstones: [],
    restDays: [],
    lightDays: [],
    routines: [],
    badges: {},
    settings: {
      theme: 'light', fontSize: 'md', reduceMotion: false, dataSaver: false,
      weekStart: 6, units: 'metric', ai: true, aiTone: 'gentle', aiLength: 'concise',
      voiceGender: 'female', voiceName: 'Kore', companionGender: 'female',
      lockScreenPrivacy: true, faithEnabled: false, showReminderText: true, checkinNudges: true, dailyPicks: true,
      cardOrder: ['hero', 'ring', 'energy', 'pinned', 'sug', 'goals', 'msg', 'finish']
    },
    consent: defaultConsent(),
    wellness: { ...defWellness(), cycleEnabled: false },
    reminders: defReminders('ar'),
    lastReminderFired: {},
    weatherCache: null,
    aiChat: [],
    aiMemories: [],
    chatSessions: defaultSessions(),
    activeSessionId: 'default',
    doNotLearnCategories: [],
    reportedAiOutputs: [],
    deletedChatIds: [],
    deletedMemoryIds: [],
    deletedGoalIds: [],
    deletedApptIds: [],
    deletedReminderIds: [],
    forgottenTopics: [],
    studyNotebooks: [],
    deletedNotebookIds: [],
    printable: defPrintable('ar'),
    voiceDialect: 'auto',
    pushSettings: { enabled: true, proactiveEnabled: true, quietStart: '23:00', quietEnd: '07:30', telegramChatId: '', endpoint: '' },
    pendingFeedback: [],
    kitchenState: null, ledgerState: null, outfitState: null, roadmapState: createRoadmapState(), playState: null,
    dietPlan: null, incomeEntries: [], savingsGoal: {}, mushafBookmark: null, faithFavorites: [], reframeFavorites: [],
    lastGreetKey: null
  };
}

function migrate(o) {
  const d = defState();
  if (!o || typeof o !== 'object') return d;
  const prevV = Number(o.v || 0);
  const out = { ...d, ...o, v: 6 };
  out.syncId = isValidSyncId(o.syncId) ? normalizeSyncId(o.syncId) : d.syncId;
  out._userSetLocalOnly = o._userSetLocalOnly === true;
  out.localOnly = o.localOnly === true;
  out.syncState = ['local', 'waiting', 'needs_review', 'synced', 'attachment_pending', 'verified_backup'].includes(o.syncState) ? o.syncState : 'local';
  out.serverRevision = Number.isFinite(Number(o.serverRevision)) ? Math.max(0, Number(o.serverRevision)) : 0;
  out.assistantName = typeof o.assistantName === 'string' && o.assistantName.trim() ? o.assistantName.trim().slice(0, 32) : '';
  out.lang = o.lang === 'en' ? 'en' : 'ar';
  const upgradedV102 = o._v102AdvDefaults !== true;
  out._v102AdvDefaults = true;
  const prevBoolOr = (val, fallback) => val === false ? false : (val === true ? true : fallback);
  out.profile = { ...d.profile, ...(o.profile || {}), isAdult18Plus: prevBoolOr(o.profile?.isAdult18Plus, false) };
  out.days = o.days && typeof o.days === 'object' ? o.days : {};
  out.repeats = Array.isArray(o.repeats) ? o.repeats : [];
  out.habitRules = Array.isArray(o.habitRules) ? o.habitRules : [];
  out.habitEvents = Array.isArray(o.habitEvents) ? o.habitEvents : [];
  out.habitTombstones = Array.isArray(o.habitTombstones) ? o.habitTombstones : [];
  out.restDays = Array.isArray(o.restDays) ? o.restDays : []; out.lightDays = Array.isArray(o.lightDays) ? o.lightDays : []; out.dayModeMeta = o.dayModeMeta && typeof o.dayModeMeta === 'object' && !Array.isArray(o.dayModeMeta) ? o.dayModeMeta : {};
  out.routines = Array.isArray(o.routines) ? o.routines : [];
  out.badges = o.badges && typeof o.badges === 'object' ? o.badges : {};
  out.settings = { ...d.settings, ...(o.settings || {}) };
  if (prevV < 4 && (!o.settings?.theme || o.settings.theme === 'auto')) out.settings.theme = 'light';
  out.settings.weekStart = normalizeWeekStart(out.settings.weekStart ?? 6);
  out.settings.fontSize = ['sm', 'md', 'lg'].includes(out.settings.fontSize) ? out.settings.fontSize : 'md';
  out.settings.reduceMotion = Boolean(out.settings.reduceMotion);
  out.settings.dataSaver = Boolean(out.settings.dataSaver);
  out.settings.units = out.settings.units === 'imperial' ? 'imperial' : 'metric';
  out.settings.aiTone = ['gentle', 'concise', 'coach'].includes(out.settings.aiTone) ? out.settings.aiTone : 'gentle';
  out.settings.aiLength = ['short', 'concise', 'detailed'].includes(out.settings.aiLength) ? out.settings.aiLength : 'concise';
  out.settings.companionGender = out.settings.companionGender === 'male' ? 'male' : 'female';
  out.settings.voiceGender = out.settings.companionGender;
  out.settings.lockScreenPrivacy = prevBoolOr(o.settings?.lockScreenPrivacy, true);
  out.settings.faithEnabled = o.settings?.faithEnabled === true;
  delete out.settings.faithAiSupport;
  out.settings.showReminderText = prevBoolOr(o.settings?.showReminderText, true);
  out.settings.checkinNudges = prevBoolOr(o.settings?.checkinNudges, true);
  out.dietPlan = o.dietPlan && typeof o.dietPlan === 'object' ? o.dietPlan : null;
  out.incomeEntries = Array.isArray(o.incomeEntries) ? o.incomeEntries : [];
  out.savingsGoal = o.savingsGoal && typeof o.savingsGoal === 'object' && !Array.isArray(o.savingsGoal) ? o.savingsGoal : {};
  out.mushafBookmark = o.mushafBookmark && typeof o.mushafBookmark === 'object' ? o.mushafBookmark : null;
  out.faithFavorites = Array.isArray(o.faithFavorites) ? o.faithFavorites : [];
  out.reframeFavorites = Array.isArray(o.reframeFavorites) ? o.reframeFavorites : [];
  const presetList = VOICE_PRESETS[out.settings.voiceGender] || VOICE_PRESETS.female;
  out.settings.voiceName = presetList.includes(out.settings.voiceName) ? out.settings.voiceName : presetList[0];
  out.settings.cardOrder = Array.isArray(out.settings.cardOrder) && out.settings.cardOrder.length ? out.settings.cardOrder : d.settings.cardOrder;
  out.consent = { ...defaultConsent(), ...(o.consent || {}) };
  if (prevV < 6 && o._userSetLocalOnly !== true) {
    // Automatic working defaults for legacy saves without overriding explicit refusals; never enable sensitive consents.
    out.localOnly = o.localOnly === true;
    out._userSetLocalOnly = o.localOnly === true;
    out.consent = {
      ...out.consent,
      sync: prevBoolOr(o.consent?.sync, true),
      telemetry: prevBoolOr(o.consent?.telemetry, true),
      weather: prevBoolOr(o.consent?.weather, true),
      ai: prevBoolOr(o.consent?.ai, true),
      aiCloud: prevBoolOr(o.consent?.aiCloud, true),
      studyAi: prevBoolOr(o.consent?.studyAi, true),
      voice: prevBoolOr(o.consent?.voice, true),
      externalMedia: prevBoolOr(o.consent?.externalMedia, true),
      push: prevBoolOr(o.consent?.push, true)
    };
  } else if (upgradedV102) {
    out.consent = { ...out.consent, telemetry: prevBoolOr(o.consent?.telemetry, true), push: prevBoolOr(o.consent?.push, true) };
  }
  out.wellness = { ...defWellness(), ...(o.wellness || {}), cycleEnabled:o.wellness?.cycleEnabled === true };
  const hasIncomingReminders = Array.isArray(o.reminders) && o.reminders.length > 0;
  if (hasIncomingReminders && out._cleared?.reminders) {
    out._cleared = { ...out._cleared, reminders: false };
    if (out.fieldMeta?.reminders) out.fieldMeta = { ...out.fieldMeta, reminders: { ...out.fieldMeta.reminders, cleared: false } };
  }
  out.reminders = (o._cleared?.reminders && !hasIncomingReminders) ? [] : (Array.isArray(o.reminders) ? o.reminders : defReminders(out.lang));
  out.lastReminderFired = o.lastReminderFired && typeof o.lastReminderFired === 'object' ? o.lastReminderFired : {};
  out.aiChat = Array.isArray(o.aiChat) ? o.aiChat : [];
  out.aiMemories = Array.isArray(o.aiMemories) ? o.aiMemories : [];
  out.chatSessions = Array.isArray(o.chatSessions) && o.chatSessions.length ? o.chatSessions : defaultSessions();
  const rawSid = typeof o.activeSessionId === 'string' && o.activeSessionId ? o.activeSessionId : '';
  out.activeSessionId = out.chatSessions.some(s => s && s.id === rawSid) ? rawSid : out.chatSessions[0].id;
  out.doNotLearnCategories = Array.isArray(o.doNotLearnCategories) ? o.doNotLearnCategories : [];
  out.reportedAiOutputs = Array.isArray(o.reportedAiOutputs) ? o.reportedAiOutputs : [];
  out.deletedChatIds = Array.isArray(o.deletedChatIds) ? o.deletedChatIds : [];
  out.deletedMemoryIds = Array.isArray(o.deletedMemoryIds) ? o.deletedMemoryIds : [];
  out.deletedGoalIds = Array.isArray(o.deletedGoalIds) ? o.deletedGoalIds : [];
  out.deletedApptIds = Array.isArray(o.deletedApptIds) ? o.deletedApptIds : [];
  out.deletedReminderIds = Array.isArray(o.deletedReminderIds) ? o.deletedReminderIds : [];
  out.forgottenTopics = Array.isArray(o.forgottenTopics) ? o.forgottenTopics : [];
  out.studyNotebooks = sanitizeStudyNotebooks(o.studyNotebooks);
  out.deletedNotebookIds = Array.isArray(o.deletedNotebookIds) ? o.deletedNotebookIds : [];
  out.printable = o.printable && typeof o.printable === 'object' ? applyPrintablePatch(defPrintable(out.lang), o.printable) : defPrintable(out.lang);
  out.voiceDialect = typeof o.voiceDialect === 'string' && o.voiceDialect ? o.voiceDialect : 'auto';
  out.pushSettings = {
    ...d.pushSettings,
    ...(o.pushSettings || {}),
    enabled: prevBoolOr(o.pushSettings?.enabled, true),
    proactiveEnabled: prevBoolOr(o.pushSettings?.proactiveEnabled, true)
  };
  out.pendingFeedback = Array.isArray(o.pendingFeedback) ? o.pendingFeedback : [];
  out.roadmapState = o.roadmapState && typeof o.roadmapState === 'object' ? createRoadmapState(o.roadmapState) : createRoadmapState();
  out.demoMode = Boolean(o.demoMode);
  out.updatedAt = Number(o.updatedAt || Date.now());
  return out;
}
let S = defState();
let storageOK = null;
let saveTimer = null;
let syncTimer = null;
let sheetState = null;
let sheetCleanup = null;
let toastTimer = null;
let lastKey = null;
let tickN = 0;
let liveUnderstanding = null;
let lastAiSource = '';
let activeSpeechRec = null;
let sheetOpenerEl = null;
let faithMounted = null;
const ui = {
  tab: 'today', cal: {off:0},
  goalView: 'list',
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
  spaceSection: 'overview',
  custQuery: '',
  helpQuery: '',
  welcomePreview: 'habits',
  stagedLink: null,
  lastDeleteReceipt: null,
  ob: { step: 1, restoreOpen: false, countryQ: '', cityResults: [], cityQ: '' }
};
let editVersion = 0;
let lastSynced = 0;
let pendingPush;
let vaultRevision;
let vaultOwner;
let syncedEditVersion = -1;
let lastPullAt = 0;
let lastHeartbeatAt = 0;
let lastHeartbeatSectionsJson = '';
let lastOtaCheckAt = 0;
let lastSwUpdateAt = 0;
try { lastOtaCheckAt = Number(globalThis.localStorage?.getItem?.('bloomday.lastOtaCheckAt') || 0) || 0; } catch { /* ignore */ }
const SYNC_DEBOUNCE_MS = 2500;
const PULL_COOLDOWN_MS = 60_000;
const HEARTBEAT_MIN_COOLDOWN_MS = 180_000;
const HEARTBEAT_SAME_DELTA_COOLDOWN_MS = 900_000;
const SW_UPDATE_COOLDOWN_MS = 1_800_000;
const OTA_CHECK_COOLDOWN_MS = 21_600_000;
const syncReady = () => canCloudSync() && isValidSyncId(S.syncId);
let writeInFlight = false, writeQueued = false;
const writeWaiters = [];
async function writeDevice() {
  if (writeInFlight) {
    writeQueued = true;
    return new Promise(resolve => writeWaiters.push(resolve));
  }
  writeInFlight = true;
  let saved = false;
  try {
    storageOK = null;
    updateSyncPill();
    // Drain directly. Calling writeDevice here would wait on our own lock.
    do {
      writeQueued = false;
      const snap = S, sv = typeof editVersion === 'number' ? editVersion : 0;
      try {
        const res = typeof commitLocalState === 'function' ? await commitLocalState(snap) : { ok: await saveLocalStateDurable(snap) === true };
        if (res?.staleWipeEpoch) { saved = false; clearTimeout(saveTimer); clearTimeout(syncTimer); setLoadedWipeEpoch(res.wipeEpoch); S = defState(); vaultOwner = vaultRevision = undefined; renderTab(ui.tab); break; }
        saved = res?.ok === true;
        if (saved) {
          if (res.merged && res.state) S = migrate({ ...(sv !== editVersion || S !== snap ? mergeStates(res.state, S) : res.state), stateSeq: res.stateSeq });
          S.stateSeq = Math.max(Number(S.stateSeq || 0), Number(res.stateSeq ?? getLastStateSeq() ?? 0));
        }
      } catch { saved = false; }
    } while (writeQueued);
  } finally {
    writeInFlight = false;
    storageOK = saved;
    for (const resolve of writeWaiters.splice(0)) resolve(saved);
    updateSyncPill();
  }
  return saved;
}
function persist(triggerCloud = true) {
  S.updatedAt = Date.now();
  if (triggerCloud && syncReady()) { editVersion++; scheduleSyncPush(); } else if (!syncReady()) { S.syncState = 'local'; clearTimeout(syncTimer); }
  return writeDevice();
}
function save(triggerCloud = true) { clearTimeout(saveTimer); saveTimer = setTimeout(() => persist(triggerCloud), 150); }
function saveNow(triggerCloud = true) { clearTimeout(saveTimer); return persist(triggerCloud); }
function scheduleSyncPush() {
  if (!canCloudSync()) return;
  clearTimeout(syncTimer);
  S.syncState = 'waiting';
  syncTimer = setTimeout(() => doSyncPush(), SYNC_DEBOUNCE_MS);
}
const pullProfile = (...args) => continuity.pullEncryptedVault(...args);
const pushProfile = (...args) => continuity.pushEncryptedVault(...args);
function applySilentRemoteMerge(remoteState, id, nextRevision) {
  const merged = mergeVaultStatesNonDestructive(S, remoteState);
  const hideKeep = Boolean(S.settings?.hideAmounts) && !(Number.isFinite(Number(merged.settings?.hideAmountsUpdatedAt)) && Number(merged.settings.hideAmountsUpdatedAt) > Number(S.settings?.hideAmountsUpdatedAt || 0));
  S = migrate({ ...merged, syncId: id, deviceId: S.deviceId, consent: S.consent, localOnly: S.localOnly,
    wellness: S.wellness, pushSettings: S.pushSettings, settings: { ...merged.settings, faithEnabled: S.settings.faithEnabled, ...(hideKeep ? { hideAmounts: true } : {}) } });
  delete S._syncConflict;
  if (Number.isSafeInteger(nextRevision) && nextRevision >= 0) {
    vaultOwner = id; vaultRevision = nextRevision;
    S._vaultOwner = id; S._vaultRevision = nextRevision; S.serverRevision = nextRevision;
  }
  applyTheme(); applyStaticLang();
}
let consecutive304Retry = 0, terminalSyncError = false;
async function doSyncPush(keepalive = false, { force = false } = {}) {
  if (!syncReady()) return { ok: false, reason: 'local-only' };
  if (!force && S.syncState === 'synced' && syncedEditVersion === editVersion && vaultOwner === S.syncId) {
    return { ok: true, skipped: true };
  }
  clearTimeout(syncTimer);
  if (pendingPush) { const previous = await pendingPush; if (!syncReady() || S.syncState !== 'waiting' || pendingPush) return previous; }
  const id = S.syncId;
  let needsFollowUpPush = false;
  S.syncState = 'waiting';
  updateSyncPill();
  pendingPush = (async () => {
    try {
      let baseRev = vaultOwner === id ? vaultRevision : (S._vaultOwner === id ? S._vaultRevision : 0);
      for (let attempt = 0; attempt < 3; attempt++) {
        const attemptVersion = editVersion;
        const result = await continuity.pushEncryptedVault(S, getApiBase(), { consent: S.consent, keepalive, baseRevision: Number.isSafeInteger(baseRev) && baseRev >= 0 ? baseRev : 0 });
        if (!syncReady() || S.syncId !== id) return { ok: false };
        if (result.ok) {
          terminalSyncError = false; consecutive304Retry = 0;
          vaultOwner = id; vaultRevision = result.revision;
          S._vaultOwner = id; S._vaultRevision = result.revision; S.serverRevision = result.revision;
          delete S._syncConflict;
          syncedEditVersion = Math.max(syncedEditVersion, attemptVersion);
          if (attemptVersion === editVersion) { lastSynced = Date.now(); S.syncState = result.attachmentPending ? 'attachment_pending' : 'synced'; }
          else { S.syncState = 'waiting'; needsFollowUpPush = true; }
          await writeDevice();
          return result;
        }
        if (result.status === 409 || result.conflict) {
          // Silent lossless auto-merge: pull remote, merge without data loss, adopt revision, and retry.
          const pulled = await pullProfile(id, getApiBase(), { state: S, consent: S.consent });
          if (pulled.ok && pulled.state && syncReady() && S.syncId === id) {
            baseRev = Number.isSafeInteger(pulled.revision) ? pulled.revision : (Number.isSafeInteger(result.serverRevision) ? result.serverRevision : baseRev);
            applySilentRemoteMerge(pulled.state, id, baseRev);
            await writeDevice();
            continue;
          }
        }
        if ([401, 410, 413, 422].includes(result.status)) terminalSyncError = true;
        return result;
      }
      return { ok: false, reason: 'merge-retry-exhausted' };
    } catch { return { ok: false }; }
  })();
  const result = await pendingPush;
  pendingPush = null;
  if (needsFollowUpPush && syncReady()) scheduleSyncPush();
  updateSyncPill();
  return result;
}
async function doSyncPull(merge = true) {
  if (!canCloudSync() || !isValidSyncId(S.syncId)) { S.syncState = 'local'; updateSyncPill(); return { ok: false, reason: 'local-only' }; }
  updateSyncPill();
  if (pendingPush) await pendingPush;
  if (!syncReady()) return { ok: false };
  if (S._syncConflict) return { ok: false, conflict: true };
  const id = S.syncId;
  const version = editVersion;
  const unsent = S.syncState === 'waiting';
  const previousRevision = vaultRevision;
  const knownRevision = vaultOwner === id && Number.isSafeInteger(vaultRevision) && vaultRevision > 0 ? vaultRevision : 0;
  const r = await pullProfile(id, getApiBase(), { state: S, consent: S.consent, knownRevision });
  if (!syncReady() || S.syncId !== id) return { ok: false };
  if (pendingPush || S._syncConflict || previousRevision !== vaultRevision) return { ok: false, reason: 'superseded' };
  if (r.ok) { vaultOwner = id; vaultRevision = r.revision ?? 0; lastPullAt = Date.now(); }
  if (r.revoked) { S.localOnly = true; S.consent.sync = false; S.syncState = 'local'; await writeDevice(); updateSyncPill(); return r; }
  if (r.ok && r.unchanged) {
    if (!unsent && version === editVersion) { syncedEditVersion = editVersion; S.syncState = 'synced'; lastSynced = Date.now(); consecutive304Retry = 0; }
    else if (unsent && !pendingPush && !terminalSyncError && consecutive304Retry < 2) { consecutive304Retry++; scheduleSyncPush(); }
    updateSyncPill();
    return { ok: true, found: true, unchanged: true };
  }
  if (r.ok && r.found && r.state && merge) {
    // Silent lossless merge: remote snapshot cannot grant consent or change device identity.
    applySilentRemoteMerge(r.state, id, r.revision ?? r.serverRevision);
    S.syncState = 'synced';
    lastSynced = Date.now();
    if (unsent || version !== editVersion || r.revision == null) scheduleSyncPush(); else syncedEditVersion = editVersion;
    await writeDevice();
    updateSyncPill();
    return { ok: true, found: true };
  }
  if (r.ok && !r.found) scheduleSyncPush();
  S.syncState = 'waiting';
  updateSyncPill();
  return r;
}
async function verifyUpdateBackup(...args) {
  const backup = await savePreUpdateBackupVerified(...args);
  if (backup.verified && backup.savedAt) { S.verifiedBackupAt = backup.savedAt; S.syncState = 'verified_backup'; updateSyncPill(); }
  return backup;
}
function syncLabel() {
  if (storageOK === false) return tr('storage_full');
  if (storageOK == null) return '…';
  if (S.syncState === 'attachment_pending' || S.attachmentPending === true) return tr('attachment_pending');
  const numLoc = L() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
  if (S.syncState === 'verified_backup' && Number.isFinite(S.verifiedBackupAt)) {
    return tr('verified_backup').replace(/التاريخ|date/, toWesternDigits(new Date(S.verifiedBackupAt).toLocaleDateString(numLoc)));
  }
  if (!syncReady()) return tr('saved_local');
  if (S.syncState === 'synced' && lastSynced) {
    return tr('syncedTime').replace(/الوقت|time/, toWesternDigits(new Date(lastSynced).toLocaleTimeString(numLoc, { hour: '2-digit', minute: '2-digit' })));
  }
  return tr('waiting_sync');
}
function updateSyncPill() {
  const lbl = syncLabel();
  const el = $('#syncPillTxt');
  if (el) el.textContent = lbl;
  const dot = $('#syncPillDot');
  if (dot) dot.className = 'badge-dot' + (storageOK && syncReady() && S.syncState === 'synced' ? '' : ' off');
  const pill = $('#btnSyncPill');
  if (pill) { delete pill.dataset.conflict; pill.setAttribute('aria-label', lbl); pill.setAttribute('title', lbl); pill.onclick = openPrivacy; }
}

function detectPlatform() {
  try { const native = globalThis.Capacitor?.getPlatform?.(); if (['android', 'ios', 'windows'].includes(native)) return native; } catch { /* Browser fallback */ }
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return /windows/i.test(ua) ? 'windows' : 'web';
}
const isRainyWmoCode = (c) => { const n = Number(c); return Number.isFinite(n) && ((n >= 51 && n <= 67) || (n >= 80 && n <= 82) || n >= 95); };
const sectionMs = Object.create(null), lastSentSectionSec = Object.create(null);
const telemetrySessionId = globalThis.crypto?.randomUUID?.() || `ts-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
let activeSection, sectionStart, timerOwner;
function markSection() {
  const now = performance.now();
  const owner = S?.localOnly === false && globalThis.BLOOM_FLAGS?.BLOOM_LOCAL_ONLY !== true && S.consent?.telemetry === true && isValidSyncId(S.syncId) ? S.syncId : null;
  if (timerOwner !== owner) {
    for (const k of Object.keys(sectionMs)) delete sectionMs[k];
    for (const k of Object.keys(lastSentSectionSec)) delete lastSentSectionSec[k];
    timerOwner = owner;
  } else if (activeSection) sectionMs[activeSection] = (sectionMs[activeSection] || 0) + now - sectionStart;
  sectionStart = now; activeSection = null;
  if (!owner || document.hidden) return;
  if (sheetState) { if (sheetState.type === 'study') activeSection = 'study'; if (sheetState.type === 'printable') activeSection = 'printable'; return; }
  if (['today', 'habits', 'weekly', 'ach'].includes(ui.tab)) activeSection = ui.tab;
  if (ui.tab === 'space') {
    const sections = { overview:'space', study:'study', kitchen:'kitchen', money:'money', spending:'money', fx:'money', travel:'travel', outfit:'style', palettes:'style', play:'play', ideas:'play', printable:'printable' };
    activeSection = sections[ui.spaceSection || 'overview'];
  }
}
async function heartbeat({ reason = 'interval' } = {}) {
  markSection();
  if (!timerOwner || !continuity.sendDeveloperHeartbeat) return;
  const now = Date.now(), sectionSeconds = Object.fromEntries(Object.entries(sectionMs).map(([k, ms]) => [k, Math.floor(ms / 1000)]));
  const sectionDeltaSeconds = {};
  for (const [k, v] of Object.entries(sectionSeconds)) { const d = Math.max(0, v - (lastSentSectionSec[k] || 0)); if (d > 0) sectionDeltaSeconds[k] = d; }
  const sig = JSON.stringify(sectionSeconds);
  if (lastHeartbeatAt > 0 && now - lastHeartbeatAt < HEARTBEAT_MIN_COOLDOWN_MS) return;
  if (reason !== 'hide' && sig === lastHeartbeatSectionsJson && now - lastHeartbeatAt < HEARTBEAT_SAME_DELTA_COOLDOWN_MS) return;
  try {
    const res = await continuity.sendDeveloperHeartbeat({ syncId: S.syncId, displayName: S.name, countryCode: S.profile?.countryCode || S.profile?.country, sessionId: telemetrySessionId, sectionSeconds, sectionDeltaSeconds, isOnline: !document.hidden, platform: detectPlatform(), appVersion: APP_VERSION, lang: L() }, getApiBase(), { state: S, consent: S.consent });
    if (res?.ok !== false) { lastHeartbeatAt = now; lastHeartbeatSectionsJson = sig; for (const [k, v] of Object.entries(sectionSeconds)) lastSentSectionSec[k] = v; }
  } catch { /* Optional diagnostics must never interrupt a save. */ }
}
setInterval(() => { if (!document.hidden) heartbeat(); }, 300000);

let activeSwReg = null;
function hasDirtySyncEdits() {
  return syncReady() && (S.syncState === 'waiting' || editVersion !== syncedEditVersion || vaultOwner !== S.syncId);
}
function flushOnExit() { if (!S) return; saveNow(false); if (hasDirtySyncEdits()) void doSyncPush(true); }
window.addEventListener('pagehide', flushOnExit);
window.addEventListener('online', async () => {
  if (!syncReady()) return;
  await doSyncPull(true);
  flushPendingFeedback();
  if (hasDirtySyncEdits()) await doSyncPush();
});
window.addEventListener('focus', () => {
  if (!document.hidden && hasDirtySyncEdits()) void doSyncPush();
});
document.addEventListener('visibilitychange', () => {
  if (!S) return;
  const hidden = document.hidden || document.visibilityState === 'hidden';
  if (hidden) {
    heartbeat({ reason: 'hide' });
    flushOnExit();
    return;
  }
  tickAll();
  heartbeat({ reason: 'show' });
  const now = Date.now();
  if (S.onboarded) {
    if (canCloudSync() && now - lastPullAt >= PULL_COOLDOWN_MS) {
      flushPendingFeedback();
      doSyncPull(true).then((r) => { if (r.ok && r.found && !r.unchanged) renderTab(ui.tab); });
    }
    if (canWeatherFetch()) refreshWeather(false);
    if (activeSwReg && now - lastSwUpdateAt >= SW_UPDATE_COOLDOWN_MS) {
      lastSwUpdateAt = now;
      activeSwReg.update().catch(() => {});
    }
    if (S.localOnly === false && now - lastOtaCheckAt >= OTA_CHECK_COOLDOWN_MS) {
      runUpdateCheck({ manual: false });
    }
  }
});

/* ============ Goals & Days Engine ============ */
function getDay(k, create) {
  let d = S.days[k];
  if (!d && create) { d = S.days[k] = { goals: [] }; if (k >= tKey()) { for (const r of S.repeats) d.goals.push(newGoalFrom(r, true, k)); } }
  return d || null;
}
function newGoalFrom(tpl, fromRepeat, dayKey = '') {
  const rid = tpl.rid || (fromRepeat ? tpl.id : null);
  return {
    id: (fromRepeat && rid && dayKey) ? `occ_${rid}_${dayKey}` : uid(),
    t: tpl.t, cat: tpl.cat || 'general', kind: tpl.kind || 'check', target: tpl.target || 1, unit: tpl.unit || '',
    time: tpl.time || null, count: 0, done: false, doneAt: null, doneH: null, timer: null,
    rep: Boolean(fromRepeat || tpl.rep), rid, note: '', at: Date.now(), updatedAt: Date.now()
  };
}
const timerElapsedMin = g => (g.timer ? (Date.now() - g.timer) / 60000 : 0);
function gProgress(g) {
  if (g.done) return 1;
  if (g.kind === 'check') return 0;
  return clamp(((g.count || 0) + (g.kind === 'time' ? timerElapsedMin(g) : 0)) / (g.target || 1), 0, 1);
}
function dayPct(day) { if (!day || !day.goals || !day.goals.length) return null; return (sum(day.goals.map(gProgress)) / day.goals.length) * 100; }
const pctOfKey = k => dayPct(S.days[k]);
function dayStats(day) { const gs = (day && day.goals) || []; return { n: gs.length, done: gs.filter(g => g.done).length, pct: dayPct(day) }; }
function markDone(g, on) {
  if (on) {
    g.prevCount = Number(g.count || 0);
    if (g.timer) { g.count = (g.count || 0) + timerElapsedMin(g); g.timer = null; }
    g.done = true; g.doneAt = Date.now(); g.doneH = pNow().h;
    if (g.kind !== 'check') g.count = Math.max(g.count || 0, g.target);
  } else {
    g.done = false; g.doneAt = null; g.doneH = null;
    // BD-14: exact inverse undo restores prior actual count (e.g. 1/8 -> done -> undo -> 1/8)
    if (g.kind !== 'check') {
      if (typeof g.prevCount === 'number' && Number.isFinite(g.prevCount)) { g.count = Math.max(0, Math.min(g.target, g.prevCount)); delete g.prevCount; } else if (g.count >= g.target) { g.count = 0; }
    }
  }
  g.progressUpdatedAt = g.updatedAt = Date.now();
}
function allKeys() { return Object.keys(S.days).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort(); }
function ensureToday() { const k = tKey(); if (!S.created) S.created = k; getDay(k, true); return k; }

/* ============ Stats / Streaks / Levels ============ */
const activeDay = k => { const p = pctOfKey(k); return p !== null && p >= 30; };
function streakInfo() {
  const t0 = tKey(), first = S.created || t0;
  let cur = t0;
  if (!activeDay(cur)) cur = addDays(cur, -1);
  let s = 0, gap = 0;
  while (cur >= first) { if (activeDay(cur)) { s++; gap = 0; } else { gap++; if (gap >= 2) break; } cur = addDays(cur, -1); }
  return s;
}
function bestStreak() {
  const ks = allKeys(); if (!ks.length) return 0;
  const t0 = tKey(); let run = 0, gap = 0, best = 0;
  for (let k = ks[0]; k <= t0; k = addDays(k, 1)) {
    if (activeDay(k)) { run++; gap = 0; best = Math.max(best, run); } else if (k !== t0) { gap++; if (gap >= 2) run = 0; }
  }
  return best;
}
function lowRun() {
  const t0 = tKey(), first = S.created || t0; let n = 0;
  for (let k = addDays(t0, -1); k >= first && n < 30; k = addDays(k, -1)) { const p = pctOfKey(k); if (p === null || p < 30) n++; else break; }
  return n;
}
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
    if (st.n > 0 && st.done === st.n) full++;
    if (d.review && d.review.at) reviews++;
    for (const g of (d.goals || [])) if (g.done && g.doneH != null) { if (g.doneH >= 4 && g.doneH < 9) early++; if (g.doneH >= 22 || g.doneH < 4) late++; }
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
function catDone() { const c = {}; for (const k of allKeys()) for (const g of (S.days[k].goals || [])) if (g.done) c[g.cat] = (c[g.cat] || 0) + 1; return c; }
function hadComeback() {
  let seen = false, low = 0;
  for (const k of allKeys()) { if (k > tKey()) break; if (activeDay(k)) { if (seen && low >= 2) return true; seen = true; low = 0; } else if (seen) low++; }
  return false;
}
function checkBadges(silent = false) {
  const x = { tt: totals(), best: Math.max(bestStreak(), streakInfo()), xp: xpInfo(), cat: catDone(), comeback: hadComeback() };
  const fresh = [];
  for (const b of BADGES) { if (!S.badges[b.id] && b.test(x)) { S.badges[b.id] = tKey(); fresh.push(b); } }
  if (fresh.length) {
    save();
    if (!silent) {
      setTimeout(() => toast(L() === 'ar' ? `وسام جديد: ${fresh[0].ar} ✨` : `New badge: ${fresh[0].en} ✨`), 400);
      showerFx();
    }
    if (ui.tab !== 'today') renderTab(ui.tab);
  }
}

/* ============ Suggestions & Contextual Coach ============ */
function suggestions() {
  const t0 = tKey(), day = getDay(t0, true), have = new Set((day.goals || []).map(titleKey));
  const h = pNow().h, dw = dowOf(t0), energy = day.mood?.morning;
  const out = [], used = new Set(have);
  const add = (g, why) => { const k = norm(g.t); if (!g.t || used.has(k) || out.length >= 8) return; used.add(k); out.push({ ...g, why }); };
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
  const hist = Object.values(stats) .filter(e => e.n >= 2 || e.yMiss)
    .sort((a, b) => (b.sameDow * 3 + b.n + (b.yMiss ? 4 : 0)) - (a.sameDow * 3 + a.n + (a.yMiss ? 4 : 0)));
  for (const e of hist.slice(0, 3)) {
    const g = e.g;
    add({ t: g.t, cat: g.cat, kind: g.kind, target: g.target, unit: g.unit, time: g.time },
      e.yMiss ? (L() === 'ar' ? 'تأجّل أمس' : 'from yesterday') : (L() === 'ar' ? 'من عاداتك' : 'your habit'));
  }
  // 3. Balance / energy
  if (energy && energy <= 2) { add(parseGoal(L() === 'ar' ? 'وقت لنفسي 15 دقيقة' : '15 minutes for yourself', L()), L() === 'ar' ? 'طاقة منخفضة' : 'gentle step'); }
  const cats = new Set((day.goals || []).map(g => g.cat));
  if (!cats.has('water')) add(parseGoal(L() === 'ar' ? 'شرب الماء 8 أكواب' : 'Drink 8 cups of water', L()), L() === 'ar' ? 'صحتك' : 'hydration');
  if (h >= 18) add(parseGoal(L() === 'ar' ? 'تخطيط الغد 5 دقائق' : 'Plan tomorrow 5 minutes', L()), L() === 'ar' ? 'ختام لطيف' : 'evening prep');
  const flat = Object.values(LIB[L()]).flat();
  const seed = hash(t0);
  for (let i = 0; out.length < 6 && i < flat.length; i++) { add(parseGoal(flat[(seed + i * 7) % flat.length], L()), L() === 'ar' ? 'فكرة لليوم' : 'idea'); }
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
  if (n > 0 && st.done === n) return isAr ? `أنهيتِ كل أهداف اليوم (${st.done}/${n})! وفيتِ بوعدك لنفسك${nm()}. خذي راحة لطيفة ثم قيّمي يومك.` : `You finished every goal today (${st.done}/${n})${nm()}! Take cozy rest, then review your day.`;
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
  setWeatherConsent({ optedIn: Boolean(S.consent?.weather), localOnly: activeFlags().BLOOM_LOCAL_ONLY, externalMedia: Boolean(S.consent?.externalMedia) });
  if (!canWeatherFetch()) { renderWeatherCard(); return; }
  const cache = S.weatherCache;
  const fresh = cache && cache.fetchedAt && (Date.now() - cache.fetchedAt < 20 * 60 * 1000)
    && Math.abs(Number(cache.lat) - Number(S.profile.lat)) < 0.05
    && Math.abs(Number(cache.lon) - Number(S.profile.lon)) < 0.05;
  if (fresh && !force) { renderWeatherCard(); return; }
  try {
    const w = await fetchWeather(S.profile.lat, S.profile.lon, S.profile.tz, getApiBase());
    S.weatherCache = w;
    const d = getDay(tKey(), false);
    if (d && w.current) d.weather = { fetchedAt: w.fetchedAt, temp: w.current.temp, tempC: w.current.temp, code: w.current.code, isRainy: isRainyWmoCode(w.current.code) || Number(w.daily?.[0]?.rainProb || 0) >= 45 };
    void writeDevice();
    if (ui.tab === 'today') { renderWeatherCard(); renderSuggestions(); }
  } catch { renderWeatherCard(); }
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
    info.cycle = { ...(cy || {}), todayLog: todayLog || { flow: '', symptoms: [] }, flow: todayLog?.flow || '', symptoms: todayLog?.symptoms || [] };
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
    const reason = canWeatherFetch() ? 'offline' : 'local-only';
    el.innerHTML = `<div class="weather-main"><span class="tiny muted">${esc(getWeatherOfflineMessage(L(), reason))}</span>${!canWeatherFetch() ? `<button type="button" class="weather-toggle" data-act="spaceOpen" data-sec="privacy">${esc(L() === 'ar' ? 'الخصوصية' : 'Privacy')}</button>` : ''}</div>`;
    return;
  }
  const cur = w.current;
  if (heroEl) heroEl.dataset.weather = getWeatherHeroMood(cur.code, cur.isDay);
  const info = describeWeather(cur.code, cur.isDay, L());
  const ins = weatherInsights(w, pNow().h, L());
  const nowP = pNow();
  const curHourKey = `${tKey()}T${String(nowP.h).padStart(2, '0')}`;
  const allHourly = Array.isArray(w.hourly) ? w.hourly : [];
  const rawStartIdx = allHourly.findIndex(x => String(x.time || '').slice(0, 13) >= curHourKey);
  const nextHours = rawStartIdx >= 0 ? allHourly.slice(rawStartIdx, rawStartIdx + 6) : [];
  el.hidden = false;
  el.innerHTML = ` <button type="button" class="weather-main" id="weatherToggleBtn" aria-expanded="${ui.weatherOpen}"> ${weatherImgTag(info, 'weather-art')} <div class="weather-meta">
        <b><span class="num">${cur.temp}°</span><span class="w-label">${esc(info.label)}</span></b>
        <small>${esc(tr('feelsLike', { t: cur.feelsLike }))} · ${esc(tr('humidity', { h: cur.humidity }))} · ${esc(tr('wind', { w: cur.wind }))}</small> </div>
      <span class="weather-toggle">${esc(ui.weatherOpen ? tr('forecastHide') : tr('forecastShow'))}</span> </button> ${ins.outfitTip ? `<div class="weather-tip">${esc(ins.outfitTip)}</div>` : ''} ${nextHours.length ? `
      <div class="weather-hourly"> ${nextHours.map((hItem, idx) => { const hh = Number(String(hItem.time || '').slice(11, 13) || 0); const hi = describeWeather(hItem.code, hh >= 6 && hh < 19, L());
          const lbl = idx === 0 ? (L() === 'ar' ? 'الآن' : 'Now') : `${String(hh).padStart(2, '0')}:00`;
          return `<div class="wh-slot"><small>${esc(lbl)}</small>${weatherImgTag(hi, 'weather-art-sm')}<b>${hItem.temp}°</b>${hItem.rainProb >= 20 ? `<small>💧${hItem.rainProb}%</small>` : ''}</div>`; }).join('')} </div> ` : ''}
    ${ui.weatherOpen ? ` <div class="weather-forecast"> ${(w.daily || []).slice(0, 5).map((d, i) => { const di = describeWeather(d.code, true, L());
          const weekday = DOW[L()][dowOf(d.date)];
          const dayLabel = i === 0 ? (L() === 'ar' ? 'اليوم' : 'Today') : (L() === 'ar' ? weekday : weekday.slice(0, 3));
          return `<div class="wf-day"><small>${esc(dayLabel)}</small>${weatherImgTag(di, 'weather-art-sm')}<b>${d.max}°/${d.min}°</b>${d.rainProb >= 20 ? `<small>💧${d.rainProb}%</small>` : ''}</div>`; }).join('')} </div>
      ${ins.outlookTips.length ? `<div class="weather-tip">${ins.outlookTips.map(esc).join('<br>')}</div>` : ''}
      <button type="button" class="weather-plan-btn" data-act="aiPrompt" data-p="${esc(tr('aiQuick1'))}">${ico('s-ai')}${esc(tr('weatherPlanBtn'))}</button> ` : ''} `;
  const btn = $('#weatherToggleBtn');
  if (btn) btn.onclick = () => { ui.weatherOpen = !ui.weatherOpen; renderWeatherCard(); };
}

/* ============ Static Language Bindings ============ */
function switchLanguage(lang) {
  S.lang = lang; localizeDefaultCity(lang); applyStaticLang(); renderTab(ui.tab); saveNow();
  if (isNativeApp()) reconcileOnLifecycleEvent('locale',S.reminders,lang,{privacyMode:S.settings.lockScreenPrivacy !== false,tz:tz()});
}
function applyStaticLang() {
  const isAr = L() === 'ar';
  applyLang(L());
  $('#brandSub').textContent = isAr ? 'مساحتكِ اليومية الهادئة' : 'Your calm local-first daily space';
  const skip = $('#skipToMain'); if (skip) skip.textContent = isAr ? 'تخطي إلى المحتوى الرئيسي' : 'Skip to main content';
  const lang = $('#btnLangTop');
  lang.textContent = isAr ? 'EN' : 'AR';
  lang.lang = isAr ? 'en' : 'ar';
  lang.setAttribute('aria-label', tr('hubLang'));
  updateSyncPill();
  $('#btnAi').setAttribute('aria-label', companionTitle());
  syncCompanionAvatar();
  const calm = $('#btnCalmCare');
  const calmLabel = isAr ? 'العناية والهدوء' : 'Calm & Self-Care';
  calm?.setAttribute('aria-label', calmLabel);
  calm?.setAttribute('title', calmLabel);
  $('#btnSettings').setAttribute('aria-label', tr('hubMenu'));
  $('#sugCardTitle span').textContent = tr('sugTitle');
  $('#goalsCardTitle span').textContent = tr('goalsTitle');
  $('#btnAddGoalTop span').textContent = tr('newGoal');
  $('#fab span').textContent = tr('newGoal');
  $('#footerFeedbackBtn span').textContent = tr('footerFeedback');
  const fPriv = $('#footerPrivacyLink span');
  if (fPriv) fPriv.textContent = isAr ? 'الخصوصية وحذف البيانات' : 'Privacy & Data Deletion';
  const clk = $('#clock');
  if (clk) clk.setAttribute('aria-label', isAr ? 'الوقت الآن' : 'Current time');
  const instTxt = $('#installBannerTxt');
  if (instTxt) instTxt.textContent = tr('installShort');
  const nav = $('#nav');
  if (nav) nav.setAttribute('aria-label', tr('navAriaLabel'));
  const navLabels = { today: tr('tabToday'), habits: tr('tabHabits'), ach: tr('tabAch'), weekly: tr('tabWeekly'), space: tr('tabSpace') };
  $$('#nav button').forEach(b => { const sp = b.querySelector('span'); if (sp && navLabels[b.dataset.tab]) sp.textContent = navLabels[b.dataset.tab]; });
  Object.entries(navLabels).forEach(([tab, label]) => {
    const sec = $(`#page-${tab}`);
    if (sec) sec.setAttribute('aria-label', label);
  });
  const demoTxt = $('#demoBannerTxt');
  const demoBtn = $('#demoExitBtn');
  if (demoTxt) demoTxt.textContent = isAr ? 'تتصفحين أمثلة تجريبية مؤقتة.' : 'Exploring temporary demo preview items.';
  if (demoBtn) demoBtn.textContent = isAr ? 'إنهاء المعاينة التجريبية' : 'Exit demo preview';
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
  const remG = (!g.done && (g.kind === 'time' || (g.kind === 'count' && g.target > 1)) && (g.count || 0) > 0 && (g.count || 0) < g.target)
    ? formatRemainingTargetArEn(g, g.count || 0, L()) : null;
  if (remG) sub.push(`<span class="space-status" data-rem="${g.id}">${esc(remG.message)}</span>`);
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
    const tLabel = L() === 'ar'
      ? (running ? `إيقاف مؤقت ${g.t}` : `تشغيل مؤقت ${g.t}`)
      : (running ? `Pause timer for ${g.t}` : `Start timer for ${g.t}`);
    helper = `<button type="button" class="step sm ${running ? 'plus' : ''}" data-act="goalTimer" data-id="${g.id}" data-k="${k}" aria-label="${esc(tLabel)}">${ico(running ? 's-pause' : 's-play').replace('class="ico"', 'class="ico" style="fill:currentColor"')}</button>`;
  }
  const focusBtn = (!g.done && showMenu)
    ? `<button type="button" class="tl-mini-btn" data-act="focusOpen" data-id="${g.id}" data-k="${k}" aria-label="${esc(tr('focusStart'))}">${ico('s-focus')}</button>`
    : '';
  const menuAttr = showMenu ? `role="button" tabindex="0" data-act="goalMenu" data-id="${g.id}" data-k="${k}"` : '';
  return `<article class="goal ${g.done ? 'done' : ''}" data-gid="${g.id}"> ${catIcon(g.cat)} <div class="g-main" ${menuAttr}> <div class="g-t">${esc(g.t)}</div> ${sub.length ? `<div class="g-sub">${sub.join('')}</div>` : ''}
      ${g.kind !== 'check' ? `<div class="g-bar"><i data-bar="${g.id}" style="width:${p.toFixed(0)}%"></i></div>` : ''} </div>
    <div class="g-act">${focusBtn}${helper}<button type="button" class="chk" data-act="goalToggle" data-id="${g.id}" data-k="${k}" aria-pressed="${g.done}" aria-label="${esc(g.t)}">${ico('s-check')}</button></div> </article>`;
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
  if (idx >= 0) d.appointments[idx] = normalized; else d.appointments.push(normalized);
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

function hhmmToMin(s) { const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); if (!m) return 9999; return Number(m[1]) * 60 + Number(m[2]); }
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
      rows.push(`<div class="tl-row"> <div class="tl-time">${esc(it.time)}</div> <div class="tl-card appt"> <div class="tl-body" data-act="apptEdit" data-id="${esc(a.id)}" data-k="${k}"> <div class="tl-title">${esc(a.title)}</div>
            <div class="tl-sub"><span>🕒 ${esc(range)}</span>${a.location ? `<span>📍 ${esc(a.location)}</span>` : ''}</div> </div> <div class="tl-actions">
            <button type="button" class="tl-mini-btn" data-act="apptIcs" data-id="${esc(a.id)}" data-k="${k}" aria-label="${esc(tr('apptIcs'))}">${ico('s-cal')}</button>
            <button type="button" class="tl-mini-btn" data-act="apptEdit" data-id="${esc(a.id)}" data-k="${k}" aria-label="${esc(tr('save'))}">${ico('s-edit')}</button> </div> </div> </div>`);
    } else {
      const g = it.data;
      rows.push(`<div class="tl-row"> <div class="tl-time">${esc(it.time || '••:••')}</div> <div class="tl-card goal ${g.done ? 'tl-done' : ''}"> <div class="tl-body" data-act="goalMenu" data-id="${esc(g.id)}" data-k="${k}">
            <div class="tl-title">${esc(g.t)}</div> <div class="tl-sub"><span>${esc(catName(g.cat))}</span>${g.kind !== 'check' ? `<span>${esc(progText(g, timerElapsedMin(g), L()))}</span>` : ''}</div> </div> <div class="tl-actions">
            ${!g.done ? `<button type="button" class="tl-mini-btn" data-act="focusOpen" data-id="${esc(g.id)}" data-k="${k}" aria-label="${esc(tr('focusStart'))}">${ico('s-focus')}</button>` : ''}
            <button type="button" class="chk" style="width:36px;height:36px" data-act="goalToggle" data-id="${esc(g.id)}" data-k="${k}" aria-pressed="${g.done}" aria-label="${esc(g.t)}">${ico('s-check')}</button> </div> </div> </div>`);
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
  if (!grouped || sorted.every(g => !g.time)) { return sorted.map(g => goalRow(g, k, showMenu)).join(''); }
  const buckets = { morning: [], noon: [], evening: [], anytime: [] };
  for (const g of sorted) {
    if (g.time === 'morning') buckets.morning.push(g);
    else if (g.time === 'noon') buckets.noon.push(g); else if (g.time === 'evening' || g.time === 'night') buckets.evening.push(g); else buckets.anytime.push(g);
  }
  const defs = [
    ['morning', `🌅 ${tr('groupMorning')}`],
    ['noon', `☀️ ${tr('groupNoon')}`],
    ['evening', `🌙 ${tr('groupEvening')}`],
    ['anytime', `✨ ${tr('groupAnytime')}`]
  ];
  return defs .filter(([key]) => buckets[key].length)
    .map(([key, label]) => `<div class="goal-group-h">${esc(label)}</div>${buckets[key].map(g => goalRow(g, k, showMenu)).join('')}`)
    .join('');
}

function localizeDefaultCity(lang = L()) {
  const cc = S.profile?.countryCode;
  const major = findMajorCity(cc, S.profile?.city || S.profile?.cityDisplay, lang) || findMajorCity(cc, S.profile?.cityDisplay || S.profile?.city, lang);
  if (major) { S.profile.city = major.en || S.profile.city; S.profile.cityDisplay = major.name || (lang === 'en' ? major.en : major.ar); return; }
  const cObj = findCountry(cc, lang);
  if (!cObj) return;
  const curDisp = norm(S.profile.cityDisplay || '');
  const curCity = norm(S.profile.city || '');
  const enDef = norm(cObj.defaultCityEn);
  const arDef = norm(cObj.defaultCityAr);
  if (!curDisp || curDisp === enDef || curDisp === arDef || curCity === enDef || curCity === arDef) { S.profile.cityDisplay = cObj.defaultCity; }
}

let heroMemo, clockMemo, leftMemo;
function heroSig(dayKey, st, hour) {
  const { countryCode, city, cityDisplay } = S.profile;
  const w = S.wellness;
  return JSON.stringify([phaseOf(hour), dayKey, st.n, st.done, st.pct, S.name, countryCode, city, cityDisplay,
    w?.cycleEnabled, w?.cycleLength, w?.periodLength, w?.periodStarts?.at(-1),
    S.weatherCache?.fetchedAt, L(), companionAvatarSrc()]);
}
function renderHero() {
  const p = pNow(), t0 = tKey(), day = getDay(t0, true), st = dayStats(day);
  $('#hero').dataset.phase = phaseOf(p.h);
  $('#greet').textContent = `${greetOf(p.h, L())}${nm()} ♡`;
  $('#greetSub').textContent = st.n === 0
    ? (L() === 'ar' ? 'ماذا تريدين أن تنجزي اليوم؟' : 'What gentle step would feel good today?')
    : st.n > 0 && st.done === st.n
      ? (L() === 'ar' ? 'أنجزتِ كل شيء — يوم يستحق الاحتفال.' : 'You completed everything today — well done.')
      : (L() === 'ar' ? `لديكِ ${st.n} أهداف اليوم — خطوة خطوة.` : `${st.n} goal(s) for today — one step at a time.`);
  $('#dateTxt').textContent = fmtDate(t0, L());
  localizeDefaultCity(L());
  const cObj = findCountry(S.profile.countryCode, L());
  const cityLabel = S.profile.cityDisplay || S.profile.city || (cObj ? cObj.defaultCity : '');
  $('#locTxt').innerHTML = cObj
    ? `${safeFlagHTML(cObj.code, cObj.name)} <span>${esc(cityLabel)}${L() === 'ar' ? '، ' : ', '}${esc(cObj.name)}</span>`
    : esc(cityLabel);
  renderClock();
  const journey = S.created ? diffDays(t0, S.created) + 1 : 1;
  const streak = streakInfo();
  const cy = getCycleStatus(S.wellness, t0, L());
  const cyText = !cy ? tr('cycleTitle') : (cy.day == null ? (cy.phaseLabel || tr('cycleTitle')) : tr('cycleDayBadge', { d: cy.day, p: cy.phaseLabel }));
  syncCompanionAvatar();
  $('#heroChips').innerHTML = ` <span class="pill">${ico('s-target')}${esc(tr('dayJourney', { n: journey }))}</span> <span class="pill">${ico('s-clock')}<span id="leftTxt"></span></span>
    ${streak >= 1 ? `<span class="pill">${ico('s-flame')}${esc(streak === 1 ? tr('streakDay') : tr('streakDays', { n: streak }))}</span>` : ''}
    ${S.wellness?.cycleEnabled ? `<button type="button" class="pill btn-pill" data-act="wellnessOpen">${ico('s-droplet')}${esc(cyText)}</button>` : ''} `;
  renderLeft();
  renderWeatherCard();
  heroMemo = { el: $('#hero'), chips: $('#heroChips'), sig: heroSig(t0, st, p.h) };
}
function renderClock() {
  const c = fmtClock(pNow(), L());
  const el = $('#clock');
  const sig = `${c.t}<small>:${c.s}</small><span class="ap">${c.ap}</span>`;
  if (!el || (clockMemo?.el === el && clockMemo.sig === sig)) return;
  el.innerHTML = sig;
  clockMemo = { el, sig };
}
function renderLeft() {
  const p = pNow();
  const left = (24 - p.h) * 3600 - p.mi * 60 - p.s;
  const el = $('#leftTxt');
  const sig = tr('leftInDay', { t: durText(left, L()) });
  if (!el || (leftMemo?.el === el && leftMemo.sig === sig)) return;
  el.textContent = sig;
  leftMemo = { el, sig };
}
function renderRing() {
  const t0 = tKey(), day = getDay(t0, true), st = dayStats(day), xp = xpInfo();
  const isRest = (S.restDays || []).includes(t0);
  const isLight = (S.lightDays || []).includes(t0);
  const rawPct = st.n ? (honestPct(st.done, st.n) ?? 0) : (st.pct === null ? 0 : st.pct);
  const pct = isRest ? 0 : rawPct;
  const eObj = day.mood?.morning ? ENERGY[day.mood.morning - 1] : null;
  const isAr = L() === 'ar';
  $('#ringCard').innerHTML = `
    <div class="ring"><div style="position:absolute;inset:0">${ringSVG(ui.lastPct === null ? 0 : ui.lastPct)}</div><div class="mid"><b class="num">${isRest ? '—' : `${pct}%`}</b><span>${esc(isRest ? (isAr ? 'يوم راحة' : 'Rest Day') : tr('todayProgress'))}</span></div></div>
    <div class="ring-info"> <h3>${esc(tr('yourProgress'))}</h3>
      <p class="muted">${esc(isRest ? (isAr ? 'الراحة محفوظة ولا تنقص نسبتكِ.' : 'Rest day excluded from commitment denominator.') : (st.n ? tr('completedOf', { d: st.done, n: st.n }) : tr('addFirstGoal')))}</p> <div class="mini">
        <span class="pill">${ico('c-general')}${esc(tr('levelShort', { lv: xp.level, name: xp.name }))}</span>
        <button type="button" class="pill btn-pill" data-act="energyOpen">${eObj ? `${eObj.e} ${esc(eObj[L()])}` : esc(tr('myEnergy'))}</button>
        <button type="button" class="pill btn-pill" data-act="toggleLightDay" aria-pressed="${isLight}">${esc(isAr ? (isLight ? 'يوم خفيف ✓' : 'يوم خفيف') : (isLight ? 'Light Day ✓' : 'Light Day'))}</button>
        <button type="button" class="pill btn-pill" data-act="toggleRestDay" aria-pressed="${isRest}">${esc(isAr ? (isRest ? 'يوم راحة ✓' : 'راحة') : (isRest ? 'Rest Day ✓' : 'Rest Day'))}</button> </div>
      <div class="lvl"><i style="width:${round(xp.pct * 100)}%"></i></div> <span class="tiny muted">${esc(xp.next ? tr('pointsToNext', { p: xp.toNext, n: xp.next.n }) : tr('topLevel'))}</span> </div>
    <svg class="deco" style="inset-inline-end:10px;top:8px;width:24px;height:24px;color:var(--gold);opacity:.6" aria-hidden="true"><use href="#i-star"/></svg>`;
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
  const list = suggestions(), strip = $('#sugStrip');
  ui.sug = list;
  strip.innerHTML = list.map((g, i) => ` <button type="button" class="sug" data-act="sugAdd" data-i="${i}"> ${catIcon(g.cat)} <b>${esc(g.t)}</b> <small>${esc(targetText(g, L()) || timeLabel(g.time, L()) || '')}</small> <span class="why">${esc(g.why || '')}</span> </button>
  `).join('');
  ensureSugCarousel(strip, L());
  $('#ritualRow').innerHTML = (RITUALS[L()] || []).map(r =>
    `<button type="button" class="ritual-chip" data-act="ritual" data-id="${r.id}">${esc(r.name)}</button>`
  ).join('');
}
function renderGoals() {
  const tk = tKey();
  const appts = getAppointments(tk);
  const toolbar = ` <div class="goal-toolbar"> <div class="seg" role="tablist"> <button type="button" role="tab" data-act="goalView" data-v="list" aria-selected="${ui.goalView === 'list'}">${esc(tr('viewList'))}</button>
        <button type="button" role="tab" data-act="goalView" data-v="timeline" aria-selected="${ui.goalView === 'timeline'}">${esc(tr('viewTimeline'))}${appts.length ? ` (${appts.length})` : ''}</button> </div>
      <button type="button" class="btn soft sm" data-act="apptAdd" data-k="${tk}">${ico('s-appt')}<span>+ ${esc(tr('newAppt'))}</span></button> </div>`;
  const body = ui.goalView === 'timeline' ? timelineHTML(tk) : goalListHTML(tk, true, true);
  $('#goalList').innerHTML = toolbar + body;
}
function renderMsg() {
  const nowInfo = buildNowInfo();
  const check = buildProactiveCheckin(S, S.weatherCache, nowInfo, liveUnderstanding);
  $('#msgCard').innerHTML = ` <div class="who">${ico('s-mail')}${esc(tr('msgTitle'))}</div> <div class="txt"><p>${esc(check.text)}</p><p class="tiny muted" style="margin-top:6px">${esc(coachNow())}</p></div> <div class="checkin-chips">
      ${check.chips.map(ch => `<button type="button" class="checkin-chip" data-act="aiPrompt" data-p="${esc(ch.prompt)}">${esc(ch.label)}</button>`).join('')} </div> <div class="actionrow" style="margin-top:12px">
      <button type="button" class="btn soft sm" data-act="aiOpen">${ico('s-chat')}${esc(tr('askAiBtn'))}</button> <button type="button" class="btn ghost sm" data-act="calmOpen">${ico('s-breath')}${esc(tr('calmLabel'))}</button> </div>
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
      <button type="button" class="btn ${h >= 17 || (st.n > 0 && st.done === st.n) ? '' : 'soft'}" data-act="review" data-k="${t0}" ${st.n ? '' : 'disabled'}>${esc(tr('reviewBtn'))}</button>`;
  }
  if (yMissed) {
    html += `<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)"><span class="tiny muted">${esc(tr('yesterdayUnreviewed'))}</span> <button type="button" class="btn ghost sm" data-act="review" data-k="${y}" style="margin-inline-start:6px">${esc(tr('reviewNow'))}</button></div>`;
  }
  $('#finishCard').innerHTML = html;
}
function renderPinnedModulesCard() {
  const el = $('#pinnedModulesCard');
  if (!el) return;
  const pinnedIds = Array.isArray(S.roadmapState?.pinnedToToday) ? S.roadmapState.pinnedToToday : [];
  const enabledPinned = ROADMAP_MODULE_CATALOG.filter(m => pinnedIds.includes(m.id) && isModuleEnabled(m.id, S.roadmapState?.enabledModules));
  if (!enabledPinned.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  const isAr = L() === 'ar';
  el.innerHTML = ` <div class="card-h"><h2>${ico('s-space')}<span>${esc(isAr ? 'وحدات مثبّتة على اليوم' : 'Pinned Modules')}</span></h2></div> <div class="btn-row-wrap">
      ${enabledPinned.map(m => `<button type="button" class="pill btn-pill" data-act="spaceOpen" data-sec="roadmap">${esc(m.title[L()])}</button>`).join('')} </div>`;
}
function exitDemoMode() { S.demoMode = false; saveNow(false); renderToday(); }
function renderToday() {
  void renderDailyPicks();
  const todayPage = $('#page-today');
  const guide = todayPage?.querySelector('.how-pill');
  if (!guide) todayPage?.insertAdjacentHTML('afterbegin', howGuide('today')); else if (guide.lang !== L()) guide.outerHTML = howGuide('today');
  ensureToday();
  const demoBar = $('#demoBanner');
  if (demoBar) { demoBar.hidden = !S.demoMode; const exitBtn = $('#demoExitBtn'); if (exitBtn) exitBtn.onclick = exitDemoMode; }
  renderHero(); renderRing(); renderEnergy(); renderPinnedModulesCard(); renderSuggestions(); renderGoals(); renderMsg(); renderFinish();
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
function getFocusableIn(root) {
  if (!root) return [];
  return Array.from(root.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'))
    .filter(el => el.offsetParent !== null);
}
function handleSheetKeydown(e) {
  if (!sheetState || e.key !== 'Tab') return;
  const dialog = $('#sheetRoot .sheet');
  if (!dialog) return;
  const focusables = getFocusableIn(dialog);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}
function openSheet(html, state) {
  const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  closeSheet(true);
  sheetOpenerEl = prevFocus;
  const root = $('#sheetRoot');
  const wideCls = state?.wide ? ' sheet-wide' : '';
  root.innerHTML = `<div class="overlay" data-overlay><div class="sheet${wideCls}" role="dialog" aria-modal="true" tabindex="-1"><div class="grab"></div><button type="button" class="icon-btn x" data-act="close" aria-label="${esc(tr('close'))}">${ico('s-close')}</button><div id="sheetBody">${html}</div></div></div>`;
  $('[data-overlay]').addEventListener('mousedown', ev => { if (ev.target.hasAttribute('data-overlay')) closeSheet(); });
  document.addEventListener('keydown', handleSheetKeydown);
  const appEl = $('#app');
  if (appEl) appEl.inert = true;
  document.body.style.overflow = 'hidden';
  sheetState = state || { type: 'misc' };
  markSection();
  const dlg = $('#sheetRoot .sheet');
  if (dlg) {
    const firstCtrl = getFocusableIn(dlg)[0];
    if (firstCtrl) setTimeout(() => { try { firstCtrl.focus(); } catch { /* ignore */ } }, 10);
    else dlg.focus();
  }
}
function setSheetBody(html) { const b = $('#sheetBody'); if (b) b.innerHTML = html; }
function closeSheet(silent = false) {
  if (typeof sheetCleanup === 'function') { try { sheetCleanup(); } catch { /* ignore */ } sheetCleanup = null; }
  document.removeEventListener('keydown', handleSheetKeydown);
  $('#sheetRoot').innerHTML = '';
  const appEl = $('#app');
  if (appEl) appEl.inert = false;
  document.body.style.overflow = '';
  const st = sheetState; sheetState = null;
  markSection();
  const restoreEl = sheetOpenerEl;
  sheetOpenerEl = null;
  if (!silent && st && st.onClose) st.onClose();
  if (!silent && restoreEl && restoreEl.isConnected) {
    try { restoreEl.focus(); } catch { /* ignore */ }
  }
}

/* ============ Neural TTS Playback Controller (Cloud + Browser Fallback) ============ */
// Delegated to ./ui-ai-companion.js (Wave 36 modularization)
function resetSpeakBtn(..._a) { return _ctrl_ui_ai_companion_js.resetSpeakBtn(..._a); }
function stopActiveAudio(..._a) { return _ctrl_ui_ai_companion_js.stopActiveAudio(..._a); }
function fallbackBrowserSpeak(..._a) { return _ctrl_ui_ai_companion_js.fallbackBrowserSpeak(..._a); }
async function speakText(..._a) { return _ctrl_ui_ai_companion_js.speakText(..._a); }
function createVoiceController(..._a) { return _ctrl_ui_ai_companion_js.createVoiceController(..._a); }
function splitRedactChunks(..._a) { return _ctrl_ui_ai_companion_js.splitRedactChunks(..._a); }
function openAiSheet(..._a) { return _ctrl_ui_ai_companion_js.openAiSheet(..._a); }
/* ============ NotebookLM-Grade Smart Study Studio ============ */
// Delegated to ./ui-study-studio.js (Wave 36 modularization)
function buildActiveNotebookObject(..._a) { return _ctrl_ui_study_studio_js.buildActiveNotebookObject(..._a); }
function notebookPlanToActions(..._a) { return _ctrl_ui_study_studio_js.notebookPlanToActions(..._a); }
function openStudyStudio(..._a) { return _ctrl_ui_study_studio_js.openStudyStudio(..._a); }
/* ============ Calm, Reminders & Discreet Cycle Sheets ============ */
// Delegated to ./ui-studio-and-sheets.js (Wave 36 modularization)
function openCalmSheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openCalmSheet(..._a); }
async function enableBackgroundPushFlow(..._a) { return _ctrl_ui_studio_and_sheets_js.enableBackgroundPushFlow(..._a); }
function openRemindersSheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openRemindersSheet(..._a); }
function openInstallSheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openInstallSheet(..._a); }
function openWellnessSheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openWellnessSheet(..._a); }
function buildPrintableContext(..._a) { return _ctrl_ui_studio_and_sheets_js.buildPrintableContext(..._a); }
function buildMappedStateForPrintable(..._a) { return _ctrl_ui_studio_and_sheets_js.buildMappedStateForPrintable(..._a); }
function openPrintableStudio(..._a) { return _ctrl_ui_studio_and_sheets_js.openPrintableStudio(..._a); }
async function flushPendingFeedback(..._a) { return _ctrl_ui_studio_and_sheets_js.flushPendingFeedback(..._a); }
function openFeedbackSheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openFeedbackSheet(..._a); }
function openOwnerInsightsSheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openOwnerInsightsSheet(..._a); }
function bindCountryCityPicker(..._a) { return _ctrl_ui_studio_and_sheets_js.bindCountryCityPicker(..._a); }
function openLocationSheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openLocationSheet(..._a); }
function openOnboard(..._a) { return _ctrl_ui_studio_and_sheets_js.openOnboard(..._a); }
function openDaySheet(..._a) { return _ctrl_ui_studio_and_sheets_js.openDaySheet(..._a); }
function daySheetHTML(..._a) { return _ctrl_ui_studio_and_sheets_js.daySheetHTML(..._a); }
function openReview(..._a) { return _ctrl_ui_studio_and_sheets_js.openReview(..._a); }
function openReport(..._a) { return _ctrl_ui_studio_and_sheets_js.openReport(..._a); }
/* ============ Stats, Calendar & Badges Tabs ============ */
function weatherMoodInsight() {
  const cool = [], warm = [];
  for (const k of allKeys()) {
    const d = S.days[k];
    if (!d?.weather || !d?.review?.mood) continue;
    if (d.weather.temp >= 28) warm.push(d.review.mood); else if (d.weather.temp <= 20) cool.push(d.review.mood);
  }
  if (!cool.length || !warm.length) return '';
  return L() === 'ar'
    ? `ارتباط الطقس والمزاج: متوسط مزاجك في الأجواء المعتدلة/الباردة ${(avg(cool)).toFixed(1)}/5 وفي الدافئة ${(avg(warm)).toFixed(1)}/5.`
    : `Weather × Mood: avg mood is ${(avg(cool)).toFixed(1)}/5 on cooler days vs ${(avg(warm)).toFixed(1)}/5 on warm days.`;
}
function cellStyle(l) {
  if (l === 0) return 'color:var(--ink)';
  if (l === 1) return 'background:color-mix(in srgb,var(--primary) 22%,var(--card-2));color:var(--ink)';
  if (l === 2) return 'background:color-mix(in srgb,var(--primary) 42%,var(--card-2));color:var(--ink)';
  if (l === 3) return 'background:var(--primary);color:var(--on-accent)';
  return 'background:var(--primary);color:var(--on-accent);box-shadow:inset 0 0 0 2.5px var(--gold)';
}
function printText(text,title) {
  triggerSinglePagePrint(`<h1>${esc(title)}</h1><pre style="white-space:pre-wrap">${esc(text)}</pre>`,{title,lang:L(),dir:L()==='ar'?'rtl':'ltr'});
}
function renderAch() {
  const page = $('#page-ach'), year = Number(tKey().slice(0,4)), groups = new Map();
  const months = Array.from({length:12}, (_,i) => ({month:i+1, done:0}));
  for (const [key,day] of Object.entries(S.days)) {
    const month = months[Number(key.slice(5,7))-1];
    if (month && key.startsWith(year+'-')) month.done += dayStats(day).done;
    const temp = day.weather?.temp, mood = Number(day.review?.mood);
    if (!Number.isFinite(temp) || !(mood >= 1 && mood <= 5)) continue;
    const label = tr(temp >= 28 ? 'hubWarm' : temp <= 20 ? 'hubCool' : 'hubMild');
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(mood);
  }
  page.classList.add('bd-ach-root');
  const tStats = totals(); const bBest = bestStreak(); const bXp = xpInfo();
  renderAchievementsPage(page, {lang:L(), state:S, esc, stats:{...tStats, activeStreak:streakInfo(), bestStreak:bBest},
    getBadgeList:() => BADGES_V12.map(b => ({...b, current: computeBadgeCurrentV12(b, {...tStats, activeStreak:streakInfo(), bestStreak:bBest, level:bXp.level}, S)})),
    getMoodWeatherSummary:() => ({rows:Array.from(groups, ([weather,v]) => ({weather,count:v.length,avgMood:avg(v)}))}),
    getYearSummary:() => ({year,months}), onNavigateTab:showTab, onOpenAi:() => openAiSheet(''),
    onPrintYearSummary:summary => printText(summary.months.map(m => MONTHS[L()][m.month-1]+' · '+m.done).join('\n'), String(summary.year))});
}

// Delegated to ./ui-habits-and-modals.js (Wave 36 modularization)
function openStagedLinkModal(..._a) { return _ctrl_ui_habits_and_modals_js.openStagedLinkModal(..._a); }
function openDeleteChoiceModal(..._a) { return _ctrl_ui_habits_and_modals_js.openDeleteChoiceModal(..._a); }
function recurrenceLabel(..._a) { return _ctrl_ui_habits_and_modals_js.recurrenceLabel(..._a); }
function openHabitScopeSheet(..._a) { return _ctrl_ui_habits_and_modals_js.openHabitScopeSheet(..._a); }
function renderHabits(..._a) { return _ctrl_ui_habits_and_modals_js.renderHabits(..._a); }
function renderWeekly(..._a) { return _ctrl_ui_habits_and_modals_js.renderWeekly(..._a); }
/* ============ My Space Tab (`#page-space`) ============ */
const spaceText = (ar, en) => L() === 'ar' ? ar : en;
const localized = obj => esc(obj?.[L()] ?? obj?.en ?? '');
const spaceOptions = (choices, current) => Object.entries(choices).map(([key, label]) =>
  `<option value="${esc(key)}" ${key === current ? 'selected' : ''}>${esc(label)}</option>`).join('');
const spaceButton = (text, attrs = '') => `<button type="button" class="btn soft sm" ${attrs}>${esc(text)}</button>`;
const currencyOptions = () => spaceOptions(Object.fromEntries(Object.keys(CURRENCY_DECIMALS).map(c => [c,c])), 'EGP');
function researchPanel() {
  const t = spaceText;
  return `<details class="module-card"><summary>${t('بحث معمّق','Deep Research')}</summary> ${S.localOnly !== false ? t('الوضع المحلي مفعّل. البحث العام متوقف.','Local-only mode is on. Public research is disabled.') :
      `<form id="spResearch" class="space-stack"> <label>${t('موضوع عام فقط، من دون بيانات شخصية','Public topic only, without personal details')} <input class="inp" name="query" required maxlength="150" autocomplete="off"></label>
        <label><input type="checkbox" required name="optIn"> ${t('أوافق على إرسال هذا البحث العام فقط دون دفاتري','Send only this public query, without my notebooks')}</label>
        <button class="btn sm">${t('بحث عام','Search public sources')}</button><output></output> </form>`} </details>`;
}

async function submitResearch(event) {
  event.preventDefault();
  const form = event.currentTarget, t = spaceText;
  const query = form.elements.query.value.trim(), out = form.querySelector('output');
  if (S.localOnly !== false || !form.elements.optIn.checked) return;
  const privateTerms = /\b(my|mine|me|our|i|phone|address|password|email|private|ssn|sync_?id|secret|bearer|api[_ -]?key)\b|(?<![\u0600-\u06FF])(?:اسمي|رقمي|هاتفي|عنواني|حسابي|بريدي|كلمة المرور|بياناتي|أنا|دورتي|أعراضي|اعراضي|مذكراتي|يومياتي|تحاليل[يى]|تشخيصي|علاجي|موقع سكني)(?![\u0600-\u06FF])/i;
  if (!query || privateTerms.test(query) || /[@:/\\]|\bBD-[a-z0-9]{4}-/i.test(query) || query.replace(/\P{N}/gu, '').length > 4) {
    out.textContent = t('اكتبي موضوعًا عامًا فقط.','Use a public topic only.');
    return;
  }
  const button = form.querySelector('button');
  button.disabled = true;
  out.textContent = t('جارٍ البحث…','Searching…');
  try {
    const response = await fetch('/api/research/public', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, lang: L(), kind: 'public' })
    });
    if (response.status === 403) { out.textContent = t('البحث العام غير مسموح حاليًا.','Public research is currently blocked.'); return; }
    if (!response.ok) throw new Error();
    const data = await response.json();
    const lines = (data.items || []).slice(0, 8).map(i => [i.title || i.name, i.snippet || i.description || i.text, i.url].filter(Boolean).join(' · ')).filter(Boolean);
    out.textContent = lines.length ? [...lines, data.sourceUrl].join('\n') : t('لا توجد نتائج عامة متاحة.','No public results available.');
  } catch { out.textContent = t('البحث غير متاح. جرّبي البحث المحلي.','Research unavailable. Try local search.'); } finally { button.disabled = false; form.elements.optIn.checked = false; }
}

// Delegated to ./ui-roadmap-bindings.js (Wave 36 modularization)
function roadmapForm(..._a) { return _ctrl_ui_roadmap_bindings_js.roadmapForm(..._a); }
function bindRoadmap(..._a) { return _ctrl_ui_roadmap_bindings_js.bindRoadmap(..._a); }
function howGuide(..._a) { return _ctrl_ui_roadmap_bindings_js.howGuide(..._a); }
function recentTools(..._a) { return _ctrl_ui_roadmap_bindings_js.recentTools(..._a); }
function roadmapPanel(..._a) { return _ctrl_ui_roadmap_bindings_js.roadmapPanel(..._a); }
function bindRoadmapTools(..._a) { return _ctrl_ui_roadmap_bindings_js.bindRoadmapTools(..._a); }
const TRAVEL_COUNTRIES = new Set(['EG', 'DZ', 'IN', 'BD']);
const isTravelSupported = cc => TRAVEL_COUNTRIES.has(String(cc || '').trim().toUpperCase());
const hubGroups = {Learn:['study','faith'], Care:['kitchen','outfit'], Manage:['money','printable'], Explore:['travel','play']};
const photoSections = {study:'09',faith:'19',kitchen:'01',outfit:'12',money:'13',printable:'08',travel:'04',play:'17'};
const studios = {travel:renderTravelStudio,kitchen:renderKitchenStudio,money:renderMoneyStudio,outfit:renderStyleStudio,play:renderPlayStudio};
const hubLabel = (id,suffix='') => tr('hub'+id[0].toUpperCase()+id.slice(1)+suffix);
const routeAlias = id => ({spending:'money',fx:'money',palettes:'outfit',ideas:'play'})[id] || id;
function moduleSetting(name) {
  if (name === 'periodTracker') return [S.wellness,'cycleEnabled'];
  if (name === 'showCalories') return [S.kitchenState ??= createKitchenSession({locale:L()}),name];
  return [S.settings,name];
}
function changeModule(name,value) {
  const [owner,key] = moduleSetting(name);
  owner[key] = value;
  if (name === 'hideAmounts') S.settings.hideAmountsUpdatedAt = Date.now();
  if (name === 'periodTracker' && !value) {
    const state = S;
    S.printable.includeCycle = false;
    S.consent.sensitiveSync = false;
    void disableCycleTracking(state,{deleteHistory:false}).then(() => { if (state === S) return saveNow(false); });
  }
  if (name === 'faithEnabled' && !value) { faithMounted?.destroy?.(); faithMounted = null; }
}
function navigateBloomRoute(rawRoute) {
  const v = validateBloomRoute(rawRoute); if (!v) return false;
  if (sheetState) closeSheet();
  const { section, id } = v;
  if (section === 'habits') { ui.habitCatalogCat = id || 'all'; showTab('habits'); return true; }
  if (section === 'achievements') { showTab('ach'); return true; }
  if (section === 'calm') { openCalmSheet(); return true; }
  if (section === 'privacy') { openPrivacy(); return true; }
  if (section === 'study') { openStudyStudio(); return true; }
  if (section === 'printable') { openPrintableStudio(); return true; }
  if (section === 'play' && /^game\/[a-z0-9_-]+$/i.test(id)) { ui.initialGameId = id.split('/')[1]; goSpace('play', id); return true; }
  if (section === 'travel' && !isTravelSupported(S.profile?.countryCode)) { toast(L() === 'ar' ? 'السفر غير متاح لهذه الدولة حاليًا.' : 'Travel is not available for this country yet.'); return false; }
  goSpace(section, id || undefined); return true;
}
function goSpace(raw='overview',initialId) {
  let id = routeAlias(raw);
  if (id === 'travel' && !isTravelSupported(S.profile?.countryCode)) id = 'overview';
  if (sheetState) closeSheet();
  if (id === 'privacy' || id === 'reminders') return openPrivacy();
  if (id === 'personal' || id === 'calm') return openCalmSheet();
  if (id === 'assistant') return openAiSheet('');
  if (id === 'customize') return openSettings();
  if (!Object.hasOwn(photoSections,id)) return restoreSpace(consumeSpaceViewState());
  ui.spaceRecent = [id,...(ui.spaceRecent || recentTools()).map(routeAlias).filter(k => k !== id && Object.hasOwn(photoSections,k))].slice(0,2);
  try { localStorage.setItem('bloomday.space.recent',JSON.stringify(ui.spaceRecent.filter(k => !['faith','money','personal'].includes(k)))); } catch {}
  const modal = {study:openStudyStudio,customize:openSettings,printable:openPrintableStudio}[id];
  if (modal) {
    if (ui.tab === 'space' && ui.spaceSection === 'overview') renderOverview($('#page-space'));
    return modal();
  }
  if (ui.tab === 'space' && ui.spaceSection === 'overview') saveSpaceViewState({scrollY:window.scrollY,query:$('#spaceSearchIn')?.value || ''});
  ui.spaceSection = id;
  ui.initialId = initialId;
  showTab('space');
}
function restoreSpace(view) {
  ui.spaceSection = 'overview';
  ui.spaceQuery = view?.query || '';
  showTab('space');
  requestAnimationFrame(() => { if (ui.tab === 'space' && ui.spaceSection === 'overview') window.scrollTo(0,view?.scrollY || 0); });
}
function bindNavigation() {
  let exitUntil = 0;
  const navStack = createNavStack({
    getState:() => ({tab:ui.tab,spaceSection:ui.spaceSection,overlayOpen:Boolean(sheetState)}),
    onCloseTopOverlay:closeSheet, onExitSpaceSub:restoreSpace, onSwitchTab:showTab, onConfirmExit:() => {}
  });
  function confirmExitOnce() { if (Date.now() < exitUntil) return false; exitUntil = Date.now()+2000; toast(tr('backAgain')); return true; }
  const back = () => {
    const action = navStack.handleBack();
    if (action === 'exit-confirm') return confirmExitOnce();
    exitUntil = 0;
    return action;
  };
  const dispose = pushHistoryGuard(window,() => { if (!back()) { dispose(); history.go(-2); } });
  bindNativeBackButton(back);
}
function renderOverview(page) {
  const supported = isTravelSupported(S.profile?.countryCode);
  const groups = Object.entries(hubGroups)
    .map(([group, ids]) => [group, ids.filter(id => supported || id !== 'travel')])
    .filter(([, ids]) => ids.length);
  const recent = [...new Set((ui.spaceRecent || recentTools()).map(routeAlias))]
    .filter(id => Object.hasOwn(photoSections,id) && (supported || id !== 'travel')).slice(0,2);
  page.innerHTML = `<div class="tabcol">${howGuide('space')}<input class="inp" type="search" id="spaceSearchIn" aria-label="${esc(tr('spaceSearch'))}" placeholder="${esc(tr('spaceSearch'))}">
    ${recent.length ? `<div class="actionrow"><strong>${tr('hubRecent')}</strong>${recent.map(id => spaceButton(hubLabel(id),`data-space-recent="${id}"`)).join('')}</div>` : ''}
    ${groups.map(([group,ids]) => `<section class="space-category"><h2>${tr('hub'+group)}</h2><div class="bd-space-grid">
      ${ids.map(id => `<article class="bd-space-card" data-space-card="${id}"><button type="button" data-space-sec="${id}">${hubLabel(id)}</button><small>${hubLabel(id,'Sub')}</small></article>`).join('')} </div></section>`).join('')}</div>`;
  const search = $('#spaceSearchIn'), cards = $$('.bd-space-card',page);
  search.value = ui.spaceQuery || '';
  search.oninput = () => {
    ui.spaceQuery = search.value;
    for (const card of cards) card.hidden = !norm(card.querySelector('button').textContent+' '+card.querySelector('small').textContent+' '+card.querySelector('button').dataset.spaceSec).includes(norm(search.value));
    for (const group of $$('.space-category',page)) group.hidden = !group.querySelector('article:not([hidden])');
  };
  search.oninput();
  for (const b of $$('[data-space-sec],[data-space-recent]',page)) b.onclick = () => goSpace(b.dataset.spaceSec || b.dataset.spaceRecent);
  bindSpaceCardClicks(page, goSpace);
  void applySpaceCardCounts(page, L(), () => search.oninput());
  void mountSpaceCardCovers(cards, { lang: L(), photoSections, esc, loadUnifiedMediaCatalog, getSectionPhotos, renderPhotoCardHtml });
}
function renderSpace() {
  if (ui.spaceSection === 'travel' && !isTravelSupported(S.profile?.countryCode)) ui.spaceSection = 'overview';
  const page = $('#page-space'), sec = ui.spaceSection, isAr = L() === 'ar';
  faithMounted?.destroy?.(); faithMounted = null;
  if (sec === 'overview') return renderOverview(page);
  const prefix = {travel:'trv',kitchen:'kit',money:'mon',outfit:'sty',play:'ply'}[sec] || 'care';
  page.innerHTML = `<div class="tabcol"><div class="card-h"><button type="button" class="btn soft" data-space-sec="overview">${tr('hubBack')}</button><h2>${hubLabel(sec)}</h2></div><div id="spaceTool" class="bd-${prefix}-root"></div></div>`;
  $('[data-space-sec]',page).onclick = () => restoreSpace(consumeSpaceViewState());
  const root = $('#spaceTool');
  if (studios[sec]) {
    const ctx = {state:S, lang:L(), esc, toast, saveNow, getApiBase, findCountry, getCountryFlagHtml:safeFlagHTML, printText,
      userCountry: String(S.profile?.countryCode || '').trim().toUpperCase(),
      initialTripId:ui.initialId, initialRecipeId:ui.initialId, initialId:ui.initialId, openFx:sec==='money'&&ui.initialId==='fx', onOpenAi:prompt => openAiSheet(prompt),
      onLogExpense:() => goSpace('money'), getWeatherSummary:() => {
        const w = S.days[tKey()]?.weather || (S.weatherCache?.current ? { ...S.weatherCache.current, tempC: S.weatherCache.current.temp } : null);
        if (!w) return null;
        return { ...w, tempC: w.tempC ?? w.temp, isRainy: w.isRainy !== undefined ? Boolean(w.isRainy) : isRainyWmoCode(w.code) };
      }};
    ui.initialId = undefined;
    Promise.resolve().then(() => studios[sec](root,ctx)).catch(() => { root.textContent = tr('hubFailed'); });
  } else if (sec === 'personal' || sec === 'faith') {
    const personal = sec === 'personal', setting = personal ? 'periodTracker' : 'faithEnabled';
    const [owner,key] = moduleSetting(setting), enabled = owner[key] === true;
    root.innerHTML = `<section class="card">${personal ? spaceButton(tr('calmLabel'),'data-act="calmOpen"') : ''}
      <div class="toggle"><span id="optionalLabel">${tr(personal?'hubCycle':'hubFaith')}</span><button type="button" class="sw" id="optionalSwitch" role="switch" aria-labelledby="optionalLabel" aria-checked="${enabled}"></button></div>
      ${personal && enabled ? spaceButton(tr('wellnessMenu'),'data-act="wellnessOpen"') : ''}</section><div id="readerHost"></div>`;
    $('#optionalSwitch').onclick = () => { changeModule(setting,!enabled); saveNow(); renderSpace(); renderHero(); };
    if (!personal && enabled) faithMounted = mountFaithV10($('#readerHost'),{lang:L(),state:S,saveNow,toast});
  } else if (sec === 'roadmap') {
    root.innerHTML = researchPanel() + roadmapPanel(isAr);
    $('#spResearch')?.addEventListener('submit',submitResearch);
    bindRoadmapTools(page);
  }
}
const dailyTools = [
  ['kitchen','pickMeal',pickSpotlightRecipeCard], ['outfit','pickStyle',pickSpotlightStyleCard],
  ['play','pickPlay',pickSpotlightPlayCard], ['travel','pickTrip',pickSpotlightTripCard]
];
async function alternatives(id,catalog,state,lang,country) {
  if (id === 'kitchen') {
    const {recipes} = await (await fetch('./data/recipes-bilingual.json')).json();
    return filterRecipes(recipes,{allergensExclude:state.kitchenState?.allergensExclude || []}).matched .map(m => m.recipe).filter(r => !r.imageMatchNote).map(r => ({id:r.recipeId,title:r.title[lang],asset:resolveAnyPhotoAsset(r.mediaPhotoId || r.imageId,catalog)}));
  }
  if (id === 'travel') {
    const cc = String(country || state?.profile?.countryCode || '').trim().toUpperCase();
    return filterTrips(await loadTravelPack(), cc ? { country: cc } : undefined).map(t => ({id:t.id,title:t['title_'+lang],asset:resolveAnyPhotoAsset(t.cover,catalog)}));
  }
  const items = await (id === 'outfit' ? loadWardrobePalettes() : loadPlayPack());
  return items.map(item => ({id:item.id,title:item[lang],asset:resolveAnyPhotoAsset(item.photo,catalog)}));
}
async function renderDailyPicks() {
  // Removed in BloomDay v9.0 to keep Today calm and focused.
  const host = $('#dailyPicksCard');
  if (host) { host.hidden = true; host.replaceChildren(); }
}
function refreshCountryViews() {
  renderTab(ui.tab);
  if (ui.tab !== 'today') void renderDailyPicks();
}
function showTab(tab) {
  const mapped = tab === 'stats' || tab === 'cal' ? 'weekly' : tab;
  if (ui.tab === 'space' && mapped !== 'space') {
    faithMounted?.destroy?.(); faithMounted = null;
    ui.spaceSection = 'overview'; consumeSpaceViewState(); $('#page-space').replaceChildren();
  }
  ui.tab = mapped;
  markSection();
  $$('.page').forEach(p => { p.hidden = p.dataset.page !== mapped; });
  $$('#nav button').forEach(b => { if (b.dataset.tab === mapped) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#fab').hidden = (mapped === 'weekly' || mapped === 'space' || mapped === 'ach');
  renderTab(mapped);
  window.scrollTo({ top: 0, behavior: 'auto' });
}
function renderTab(tab) {
  if (tab === 'today') renderToday();
  else if (tab === 'habits') renderHabits();
  else if (tab === 'weekly' || tab === 'stats' || tab === 'cal') renderWeekly(); else if (tab === 'ach') renderAch(); else if (tab === 'space') renderSpace();
}

/* ============ Settings Sheet ============ */
function applyTheme() {
  document.body.dataset.uiMode = getUiMode(S.settings);
  const th = S.settings?.theme;
  if (th === 'light' || th === 'dark' || th === 'auto') { document.documentElement.dataset.theme = th; } else { document.documentElement.dataset.theme = 'light'; }
}
// Delegated to ./ui-settings-privacy.js (Wave 36 modularization)
function openSettings(..._a) { return _ctrl_ui_settings_privacy_js.openSettings(..._a); }
function drawerSwitch(..._a) { return _ctrl_ui_settings_privacy_js.drawerSwitch(..._a); }
function openPrivacy(..._a) { return _ctrl_ui_settings_privacy_js.openPrivacy(..._a); }
/* ============ Action Dispatcher ============ */
const ACT = {
  goalToggle(el) {
    const k = el.dataset.k, g = findGoal(k, el.dataset.id); if (!g) return;
    const on = !g.done;
    if (on && shouldPromptUniversalCompletion(g)) {
      const initDone = g.kind === 'time' ? Math.min(g.target, (g.count || 0) + timerElapsedMin(g)) : (g.count || 0);
      openSheet(buildUniversalCompletionModalHtml(g, L(), { showTimerButton: g.kind === 'time', initialDone: initDone }), { type: 'goal-guard' });
      bindUniversalCompletionModal(document.getElementById('sheetBody'), { ...g, count: initDone }, L(), {
        onFull: () => { closeSheet(); markDone(g, true); sparkFx(el); afterChange(k); },
        onPartial: (val, remInfo) => {
          g.count = val; g.timer = null; g.timerStartedAt = null; g.done = false; g.doneAt = null; g.progressUpdatedAt = g.updatedAt = Date.now();
          closeSheet(); afterChange(k, { silent: true });
          toast(L() === 'ar' ? remInfo.messageAr : remInfo.messageEn);
        },
        onResumeTimer: () => {
          closeSheet();
          if (!g.timer && getGoalTimerMode(g) === 'countdown') Object.assign(g, startGoalTimer(g, Date.now()), { updatedAt: Date.now() });
          afterChange(k, { silent: true });
        }
      });
      return;
    }
    markDone(g, on); if (on) sparkFx(el); afterChange(k);
  },
  goalPlus(el) { const g = findGoal(el.dataset.k, el.dataset.id); if (!g) return; g.count = Math.min(g.target, (g.count || 0) + stepOf(g)); g.progressUpdatedAt = g.updatedAt = Date.now(); sparkFx(el); if (g.count >= g.target) markDone(g, true); afterChange(el.dataset.k); },
  goalTimer(el) {
    const k = el.dataset.k, g = findGoal(k, el.dataset.id); if (!g) return;
    if (g.timer) { g.count = (g.count || 0) + timerElapsedMin(g); g.timer = null; }
    else { for (const o of (S.days[k]?.goals || [])) if (o.timer) { o.count = (o.count || 0) + timerElapsedMin(o); o.timer = null; } g.timer = Date.now(); }
    g.progressUpdatedAt = g.updatedAt = Date.now(); afterChange(k, { silent: true });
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
    }, getApiBase(), { state: S, consent: S.consent || {} });
  },
  energyOpen() { renderEnergy(true); $('#energyCard').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' }); },
  sugAdd(el) { const s = ui.sug[+el.dataset.i]; if (!s) return; addGoalTo(tKey(), s, false); sparkFx(el); afterChange(tKey(), { silent: true }); },
  ritual(el) {
    const r = (RITUALS[L()] || []).find(x => x.id === el.dataset.id); if (!r) return;
    const tk = tKey();
    const d = getDay(tk, true);
    const parsedTpl = { ...r, goals: (r.goals || []).map(txt => parseGoal(txt, L())) };
    const res = applyRitualTemplate(d.goals, parsedTpl, tk);
    if (res.alreadyApplied) { toast(L() === 'ar' ? 'تم تطبيق هذا الروتين اليوم بالفعل ♡' : 'This ritual was already applied today ♡'); return; }
    d.goals = res.goals;
    afterChange(tk, { silent: true });
    toast(tr('ritualApplied', { name: r.name }));
  },
  toggleLightDay() {
    const tk = tKey(), cur = Array.isArray(S.lightDays) ? S.lightDays : [], on = !cur.includes(tk);
    S.lightDays = on ? [...cur, tk] : cur.filter(x => x !== tk);
    S.dayModeMeta = { ...(S.dayModeMeta || {}), [tk]: { ...(S.dayModeMeta?.[tk] || {}), light: on, lightTs: Date.now() } };
    saveNow(); renderRing(); if (ui.tab === 'habits') renderHabits(); if (ui.tab === 'weekly') renderWeekly();
  },
  toggleRestDay() {
    const tk = tKey(), cur = Array.isArray(S.restDays) ? S.restDays : [], on = !cur.includes(tk);
    S.restDays = on ? [...cur, tk] : cur.filter(x => x !== tk);
    S.dayModeMeta = { ...(S.dayModeMeta || {}), [tk]: { ...(S.dayModeMeta?.[tk] || {}), rest: on, restTs: Date.now() } };
    saveNow(); renderRing(); if (ui.tab === 'habits') renderHabits(); if (ui.tab === 'weekly') renderWeekly();
  },
  add() { openAddSheet(tKey()); },
  addDay(el) { openAddSheet(el.dataset.k); },
  goalView(el) { ui.goalView = el.dataset.v === 'timeline' ? 'timeline' : 'list'; renderGoals(); },
  apptAdd(el) { openAppointmentSheet(el.dataset.k || tKey(), null); },
  apptEdit(el) { openAppointmentSheet(el.dataset.k || tKey(), el.dataset.id); },
  apptIcs(el) {
    const k = el.dataset.k || tKey();
    const ap = getAppointments(k).find(a => a.id === el.dataset.id);
    if (ap && downloadAppointmentICS(ap, k, L())) { toast(L() === 'ar' ? 'تم تحميل ملف الموعد .ics ♡' : 'Downloaded appointment .ics ♡'); }
  },
  focusOpen(el) { openFocusSheet(el.dataset.k || tKey(), el.dataset.id); },
  close() { closeSheet(); },
  report(el) { openReport(el.dataset.k); },
  review(el) { openReview(el.dataset.k); },
  calNav(el) { ui.cal.off += Number(el.dataset.d); renderWeekly(); },
  openDay(el) { openDaySheet(el.dataset.k); },
  spaceOpen(el) { goSpace(el?.dataset?.sec); },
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
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetState) closeSheet(); });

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
    if (appEl) appEl.prepend(bar); else document.body.prepend(bar);
  }
  bar.innerHTML = `<span>${esc(text)}</span><div style="display:flex;gap:6px;flex:none"><button type="button" class="btn sm" id="updNowBtn">${esc(actionLabel)}</button><button type="button" class="icon-btn" id="updDismissBtn" style="width:30px;height:30px" aria-label="${esc(tr('close'))}">×</button></div>`;
  const go = $('#updNowBtn');
  if (go) go.onclick = onAction;
  const dis = $('#updDismissBtn');
  if (dis) dis.onclick = () => bar.remove();
}

async function runUpdateCheck({ manual = false } = {}) {
  if (S.localOnly !== false) {
    if (manual) toast(L() === 'ar' ? 'الوضع المحلي مفعّل — أوقفيه من الخصوصية لفحص التحديثات.' : 'Local-Only mode is active — enable updates in Privacy Hub.');
    return;
  }
  const now = Date.now();
  if (!manual && lastOtaCheckAt > 0 && now - lastOtaCheckAt < OTA_CHECK_COOLDOWN_MS) return;
  lastOtaCheckAt = now;
  try { globalThis.localStorage?.setItem?.('bloomday.lastOtaCheckAt', String(now)); } catch { /* ignore */ }
  if (manual) toast(tr('updateChecking'));
  // Web/PWA: also nudge Service Worker update check
  if ('serviceWorker' in navigator) {
    try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch { /* ignore */ }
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
        syncPushFn: canCloudSync() ? (st) => pushProfile(st, getApiBase(), { state: st, consent: S.consent || {} }) : null
      });
      if (staged.ok) {
        pendingOtaApply = staged.applyNow;
        showUpdateBanner({
          text: tr('updateReadyBanner', { v: info.version }),
          actionLabel: tr('updateNowBtn'),
          onAction: async () => {
            const bak = await verifyUpdateBackup(S, APP_VERSION, {
              syncPushFn: canCloudSync() ? (st) => pushProfile(st, getApiBase(), { state: st, consent: S.consent || {} }) : null
            });
            if (!bak.verified) {
              toast(L() === 'ar' ? 'تعذّر التحقق من النسخة الاحتياطية — أُجِّل التحديث حفاظًا على بياناتكِ.' : 'Backup verification failed — update deferred safely.');
              return;
            }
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
          const bak = await verifyUpdateBackup(S, APP_VERSION, {
            syncPushFn: canCloudSync() ? (st) => pushProfile(st, getApiBase(), { state: st, consent: S.consent || {} }) : null
          });
          if (!bak.verified) {
            toast(L() === 'ar' ? 'تعذّر التحقق من النسخة الاحتياطية — أُجِّل التحديث حفاظًا على بياناتكِ.' : 'Backup verification failed — update deferred safely.');
            return;
          }
          if (swUpdateWaiting) swUpdateWaiting.postMessage({ type: 'SKIP_WAITING' }); else location.reload();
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
  if (manual) { toast(tr('updateLatest', { v: APP_VERSION })); }
}

/* ============ Clock, Reminders & Startup ============ */
function tickAll() {
  if (document.hidden || document.visibilityState === 'hidden') return;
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
  if (tickN % 30 === 0 && S.onboarded) { checkDueReminders(S, pNow(), tk, S.weatherCache, (_rem, msg) => toast(msg)); }
  if (tickN % 60 === 0 && ui.tab === 'today') {
    const el = $('#hero'), chips = $('#heroChips');
    if (!el?.firstElementChild || !chips) { heroMemo = null; return; }
    if (heroMemo?.el !== el || heroMemo.chips !== chips || !chips.firstElementChild ||
        heroMemo.sig !== heroSig(tk, dayStats(day), pNow().h)) renderHero();
  }
}

const _appCtx = {
  goalTargetInput: target => `<input id="gTarget" class="inp num" type="number" step="any" min="0.1" max="999" value="${esc(target)}">`,
  readGoalTarget: () => parseFloat($('#gTarget').value),
  hasTomorrowRepeat: (tomorrow, r) => Boolean(r.g.rid) && tomorrow.goals.some(g => g.rid === r.g.rid),
  get S() { return S; }, set S(_v) { S = _v; },
  get storageOK() { return storageOK; }, set storageOK(_v) { storageOK = _v; },
  get sheetState() { return sheetState; }, set sheetState(_v) { sheetState = _v; },
  get sheetCleanup() { return sheetCleanup; }, set sheetCleanup(_v) { sheetCleanup = _v; },
  get lastAiSource() { return lastAiSource; }, set lastAiSource(_v) { lastAiSource = _v; },
  get activeSpeechRec() { return activeSpeechRec; }, set activeSpeechRec(_v) { activeSpeechRec = _v; },
  get liveUnderstanding() { return liveUnderstanding; }, set liveUnderstanding(_v) { liveUnderstanding = _v; },
  get vaultRevision() { return vaultRevision; }, set vaultRevision(_v) { vaultRevision = _v; },
  get vaultOwner() { return vaultOwner; }, set vaultOwner(_v) { vaultOwner = _v; },
  newGoalFrom, renderRing, renderGoals, renderFinish, renderEnergy, daySheetHTML, showerFx, checkBadges, catName, titleKey, sparkFx, markDone, upsertAppointment, removeAppointment, moduleSetting, renderDailyPicks,
  $, $$, L, VOICE_PRESETS, allKeys, applyStaticLang, applyTheme, armBtn, buildNowInfo, catIcon, cellStyle, changeModule, clamp, closeSheet, companionAvatarSrc, companionTitle, csvSafeCell, currencyOptions, dayStats, defState, defaultConsent, doSyncPush, downloadBlobFile, enableBackgroundPushFlow, ensureVoicePreset, esc, getAppointments, getDay, goSpace, goalListHTML, hash, honestPct, howGuide, ico, localizeDefaultCity, localized, migrate, navigateBloomRoute, openAiSheet, openCalmSheet, openDeleteChoiceModal, openLocationSheet, openOnboard, openOwnerInsightsSheet, openPrintableStudio, openPrivacy, openSheet, openStagedLinkModal, pc, pick, pullProfile, refreshCountryViews, refreshWeather, renderHero, renderMsg, renderPinnedModulesCard, renderSpace, renderSuggestions, renderTab, renderWeatherCard, renderWeekly, ringSVG, round, runUpdateCheck, safeFlagHTML, safeModule, save, saveNow, setSheetBody, showTab, spaceButton, spaceOptions, spaceText, speakText, stopActiveAudio, switchLanguage, syncCompanionAvatar, tKey, toast, totals, tr, tz, ui, uid, verifyUpdateBackup, weatherImgTag, weatherMoodInsight, writeDevice,
};
const { findGoal, addGoalTo, removeGoal, afterChange, openAddSheet, openGoalMenu, openAppointmentSheet, openFocusSheet } = createGoalSheetsController(_appCtx);
Object.assign(_appCtx, { findGoal, addGoalTo, removeGoal, afterChange });
const { executeAiActions, undoAiAction } = createAiActionsController(_appCtx);
Object.assign(_appCtx, { executeAiActions, undoAiAction });
const _ctrl_ui_ai_companion_js = createAiCompanionController(_appCtx);
const _ctrl_ui_study_studio_js = createStudyStudioController(_appCtx);
const _ctrl_ui_studio_and_sheets_js = createStudioAndSheetsController(_appCtx);
const _ctrl_ui_habits_and_modals_js = createHabitsAndModalsController(_appCtx);
const _ctrl_ui_roadmap_bindings_js = createRoadmapBindingsController(_appCtx);
const _ctrl_ui_settings_privacy_js = createSettingsPrivacyController(_appCtx);
async function init() {
  // BD-47: Never block startup waiting on Firefox's persistent-storage prompt.
  void Promise.resolve().then(() => continuity.requestPersistentStorage?.()).catch(() => {});
  const loaded = await loadLocalState(defState, migrate);
  S = migrate(loaded.state);
  if (S._vaultOwner && Number.isSafeInteger(S._vaultRevision)) { vaultOwner = S._vaultOwner; vaultRevision = S._vaultRevision; }
  storageOK = loaded.storageOK;
  if (loaded.degradedPreview && loaded.pendingIdbHydration) {
    Promise.resolve(loaded.pendingIdbHydration).then(async (h) => {
      if (!h?.state || getWipeEpoch() > getLoadedWipeEpoch()) return;
      S = migrate({ ...mergeStates(h.state, S), stateSeq: Math.max(Number(h.stateSeq || 0), Number(S.stateSeq || 0)) });
      delete S._lsTrimmed; await writeDevice(); renderTab(ui.tab); updateSyncPill();
    }).catch(() => {});
  }
  subscribeStateUpdates(async (msg) => {
    try {
      const resetWipe = (ep) => { clearTimeout(saveTimer); clearTimeout(syncTimer); setLoadedWipeEpoch(ep); S = defState(); vaultOwner = vaultRevision = undefined; renderTab(ui.tab); updateSyncPill(); };
      if (msg?.type === 'wipe' || getWipeEpoch() > getLoadedWipeEpoch()) return resetWipe(Math.max(getWipeEpoch(), Number(msg?.wipeEpoch || 0)));
      const fresh = await loadLocalState(defState, migrate);
      if (fresh?.wiped || getWipeEpoch() > getLoadedWipeEpoch()) return resetWipe(Math.max(getWipeEpoch(), Number(fresh?.wipeEpoch || 0)));
      if (fresh?.state && fresh.state.updatedAt > (S.updatedAt || 0)) {
        const merged = mergeStates(S, fresh.state);
        S = migrate({ ...merged, syncId: S.syncId, consent: S.consent, localOnly: S.localOnly, wellness: S.wellness });
        if (S._vaultOwner && Number.isSafeInteger(S._vaultRevision)) { vaultOwner = S._vaultOwner; vaultRevision = S._vaultRevision; }
        renderTab(ui.tab); updateSyncPill();
      }
    } catch { /* non-fatal cross-tab refresh */ }
  });
  document.addEventListener('pointerdown', (ev) => {
    const btn = ev.target instanceof Element ? ev.target.closest('button,.btn,.tab,.qchip,.ai-chip,.ai-deeplink-pill,.chip') : null;
    if (!btn || btn.disabled) return;
    btn.classList.add('bd-tap-flash');
    if (!reduceMotion()) { try { navigator.vibrate?.(10); } catch { /* ignore */ } }
    setTimeout(() => btn.classList.remove('bd-tap-flash'), 170);
  }, { passive: true });
  applyTheme();
  applyStaticLang();
  ensureToday();
  lastKey = tKey();
  $$('#nav button').forEach(b => b.onclick = () => b.dataset.tab === 'space' ? restoreSpace(consumeSpaceViewState()) : showTab(b.dataset.tab));
  $('#btnSettings').addEventListener('click', openSettings);
  $('#btnCalmCare')?.addEventListener('click', openCalmSheet);
  $('#btnAi').addEventListener('click', () => openAiSheet(''));
  $('#btnLangTop').onclick = () => switchLanguage(L() === 'ar' ? 'en' : 'ar');
  bindNavigation();
  $('#locBtn').addEventListener('click', openLocationSheet);
  syncCompanionAvatar();
  showTab('today');
  checkBadges(true);
  // Tell CapacitorUpdater that this bundle booted cleanly (prevents rollback!)
  notifyNativeAppReady();
  if (isNativeApp()) { reconcileOnLifecycleEvent('boot', S.reminders, L(), { privacyMode: S.settings?.lockScreenPrivacy !== false, tz: tz() }); }
  setInterval(tickAll, 1000);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      activeSwReg = reg;
      try { navigator.serviceWorker.controller?.postMessage({ type: 'BLOOM_APP_HEALTHY', version: APP_VERSION }); } catch { /* ignore */ }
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
                const bak = await verifyUpdateBackup(S, APP_VERSION, {
                  syncPushFn: canCloudSync() ? (st) => pushProfile(st, getApiBase(), { state: st, consent: S.consent || {} }) : null
                });
                if (!bak.verified) {
                  toast(L() === 'ar' ? 'تعذّر التحقق من النسخة الاحتياطية — أُجِّل التحديث حفاظًا على بياناتكِ.' : 'Backup verification failed — update deferred safely.');
                  return;
                }
                nw.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          }
        });
      });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (swRefreshing) return; swRefreshing = true; location.reload(); });
    navigator.serviceWorker.addEventListener('message', (ev) => {
      if (ev.data?.type === 'BLOOMDAY_OPEN') { if (ev.data.open === 'ai') openAiSheet(''); else if (ev.data.open === 'add') openAddSheet(tKey()); }
    });
  }
  const instBtn = $('#installBannerBtn');
  const syncInstallBtn = () => { if (!instBtn) return; instBtn.hidden = isStandaloneApp() || isNativeApp(); };
  if (instBtn) {
    instBtn.addEventListener('click', openInstallSheet);
    window.addEventListener('appinstalled', () => { instBtn.hidden = true; });
    window.matchMedia?.('(display-mode: standalone)')?.addEventListener?.('change', syncInstallBtn);
    syncInstallBtn();
    onInstallAvailabilityChange(syncInstallBtn);
  }
  const openParam = new URLSearchParams(location.search).get('open');
  refreshWeather(false);
  if (!S.onboarded) { setTimeout(openOnboard, 250); } else {
    flushPendingFeedback();
    if (S.localOnly === false) {
      setTimeout(() => runUpdateCheck({ manual: false }), 2500);
      fetchUnderstanding(S.syncId, getApiBase(), { state: S, consent: S.consent || {} }).then(u => {
        if (u.ok && u.understanding) { liveUnderstanding = u.understanding; if (ui.tab === 'today') renderMsg(); }
      });
    }
    doSyncPull(true).then(r => { if (r.ok && r.found) renderTab(ui.tab); });
    if (openParam === 'ai') setTimeout(() => openAiSheet(''), 200); else if (openParam === 'add') setTimeout(() => openAddSheet(tKey()), 200);
  }
}
init();
