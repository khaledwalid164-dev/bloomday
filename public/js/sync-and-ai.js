// Sync ID, dual localStorage + IndexedDB backup, deterministic tombstone merge,
// AI Companion with explicit per-message & memory deletion privacy, and Feedback client.
// 100% Node.js-safe (all browser globals guarded).

import { readFeelings } from './i18n.js';
import { sanitizeStudyNotebooks } from './study.js';

const LS_KEY = 'bloomday.v2';
const LEGACY_LS_KEY = 'bloomday.v1';
const PRE_UPDATE_LS_KEY = 'bloomday.v2.pre_update_bak';
const IDB_NAME = 'bloomday_db';
const IDB_STORE = 'kv';
const IDB_STATE_KEY = 'state_v2';
const IDB_PRE_UPDATE_KEY = 'pre_update_bak';
const SYNC_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function stripUnsafeObjectKeys(val, depth = 0) {
  if (val === null || typeof val !== 'object') return val;
  if (depth > 12) return Array.isArray(val) ? [] : {};
  if (Array.isArray(val)) {
    return val.map(item => stripUnsafeObjectKeys(item, depth + 1));
  }
  const out = {};
  for (const key of Object.keys(val)) {
    if (UNSAFE_KEYS.has(key)) continue;
    out[key] = stripUnsafeObjectKeys(val[key], depth + 1);
  }
  return out;
}

const hasWindow = () => typeof window !== 'undefined' && window !== null;
const hasLS = () => {
  try { return hasWindow() && typeof window.localStorage !== 'undefined'; } catch { return false; }
};
const hasIDB = () => {
  try { return hasWindow() && typeof window.indexedDB !== 'undefined'; } catch { return false; }
};

function shortId() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

function normTopic(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesForgotten(text, forgottenNorms) {
  if (!forgottenNorms || !forgottenNorms.size) return false;
  const nt = normTopic(text);
  if (!nt) return false;
  for (const ft of forgottenNorms) {
    if (ft && (nt === ft || nt.includes(ft) || ft.includes(nt))) return true;
  }
  return false;
}

/* ============ 1. Sync ID Helpers ============ */
export function generateSyncId() {
  const bytes = new Uint8Array(12);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 12; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const chunk = (start) => {
    let s = '';
    for (let i = start; i < start + 4; i++) s += SYNC_CHARSET[bytes[i] % SYNC_CHARSET.length];
    return s;
  };
  return `BD-${chunk(0)}-${chunk(4)}-${chunk(8)}`;
}

export function normalizeSyncId(id) {
  return String(id || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidSyncId(id) {
  return /^BD-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizeSyncId(id));
}

/* ============ 2. Dual Local Storage (localStorage + real IndexedDB) ============ */
function openIDB() {
  return new Promise((resolve, reject) => {
    if (!hasIDB()) return reject(new Error('no indexedDB'));
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) {
      reject(e);
    }
  });
}

async function idbPutKey(key, value) {
  try {
    const db = await openIDB();
    return await new Promise((res) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    });
  } catch {
    return false;
  }
}

async function idbGetKey(key) {
  try {
    const db = await openIDB();
    return await new Promise((res) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const q = tx.objectStore(IDB_STORE).get(key);
      q.onsuccess = () => { db.close(); res(q.result ?? null); };
      q.onerror = () => { db.close(); res(null); };
    });
  } catch {
    return null;
  }
}

async function idbPut(json) {
  return idbPutKey(IDB_STATE_KEY, json);
}

async function idbGet() {
  return idbGetKey(IDB_STATE_KEY);
}

export async function savePreUpdateBackupToIdb(state, version = '5.2.0') {
  if (!state || typeof state !== 'object' || !hasIDB()) return false;
  try {
    const clean = stripUnsafeObjectKeys({ ...state });
    delete clean.weatherCache;
    return await idbPutKey(IDB_PRE_UPDATE_KEY, {
      savedAt: Date.now(),
      fromVersion: String(version || '5.2.0'),
      state: clean
    });
  } catch {
    return false;
  }
}

function parseCandidateState(raw, unwrapState = false) {
  if (raw === null || raw === undefined) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (unwrapState) {
      return parsed.state && typeof parsed.state === 'object' && !Array.isArray(parsed.state)
        ? parsed.state
        : null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function loadLocalState(defStateFn, migrateFn) {
  let storageOK = false;
  const lsCandidates = [LS_KEY, `${LS_KEY}.bak`, LEGACY_LS_KEY, `${LEGACY_LS_KEY}.bak`];
  if (hasLS()) {
    storageOK = true;
    try {
      for (const key of lsCandidates) {
        const parsed = parseCandidateState(window.localStorage.getItem(key), false);
        if (parsed) {
          const state = typeof migrateFn === 'function' ? migrateFn(parsed) : parsed;
          return { state, storageOK };
        }
      }
    } catch {
      storageOK = false;
    }
  }
  if (hasIDB()) {
    const idbRaw = await Promise.race([idbGet(), new Promise(r => setTimeout(() => r(null), 800))]);
    if (idbRaw !== null && idbRaw !== undefined) storageOK = true;
    const parsed = parseCandidateState(idbRaw, false);
    if (parsed) {
      const state = typeof migrateFn === 'function' ? migrateFn(parsed) : parsed;
      return { state, storageOK };
    }
  }
  // Recovery fallback: pre-update snapshot from localStorage or IndexedDB
  if (hasLS()) {
    try {
      const preParsed = parseCandidateState(window.localStorage.getItem(PRE_UPDATE_LS_KEY), true);
      if (preParsed) {
        storageOK = true;
        const state = typeof migrateFn === 'function' ? migrateFn(preParsed) : preParsed;
        return { state, storageOK };
      }
    } catch { /* non-fatal */ }
  }
  if (hasIDB()) {
    const preRaw = await Promise.race([idbGetKey(IDB_PRE_UPDATE_KEY), new Promise(r => setTimeout(() => r(null), 800))]);
    const preParsed = parseCandidateState(preRaw, true);
    if (preParsed) {
      storageOK = true;
      const state = typeof migrateFn === 'function' ? migrateFn(preParsed) : preParsed;
      return { state, storageOK };
    }
  }
  return { state: defStateFn(), storageOK };
}

export function saveLocalState(state) {
  let ok = false;
  const json = JSON.stringify(state);
  if (hasLS()) {
    try {
      window.localStorage.setItem(LS_KEY, json);
      window.localStorage.setItem(`${LS_KEY}.bak`, json);
      ok = true;
    } catch {
      ok = false;
    }
  }
  if (hasIDB()) {
    idbPut(json);
    ok = true;
  }
  return ok;
}

/* ============ 3. Deterministic Multi-Device Merge (with Tombstones!) ============ */
function unionCap(a = [], b = [], cap = 500) {
  const seen = new Set();
  const out = [];
  for (const id of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(String(id));
  }
  return out.length > cap ? out.slice(out.length - cap) : out;
}

export function mergeStates(localState, remoteState) {
  const sanitizeStateBranch = (src) => {
    const o = src && typeof src === 'object' ? src : {};
    return {
      ...o,
      days: o.days && typeof o.days === 'object' ? stripUnsafeObjectKeys(o.days) : {},
      badges: o.badges && typeof o.badges === 'object' ? stripUnsafeObjectKeys(o.badges) : {},
      wellness: o.wellness && typeof o.wellness === 'object' ? stripUnsafeObjectKeys(o.wellness) : {},
      settings: o.settings && typeof o.settings === 'object' ? stripUnsafeObjectKeys(o.settings) : {},
      profile: o.profile && typeof o.profile === 'object' ? stripUnsafeObjectKeys(o.profile) : {},
      printable: o.printable && typeof o.printable === 'object' ? stripUnsafeObjectKeys(o.printable) : null,
      studyNotebooks: Array.isArray(o.studyNotebooks) ? stripUnsafeObjectKeys(o.studyNotebooks) : []
    };
  };
  const L = sanitizeStateBranch(localState);
  const R = sanitizeStateBranch(remoteState);
  const localTs = Number(L.updatedAt || 0);
  const remoteTs = Number(R.updatedAt || 0);
  const newer = remoteTs > localTs ? R : L;
  const older = remoteTs > localTs ? L : R;

  const deletedChatIds = unionCap(L.deletedChatIds, R.deletedChatIds);
  const deletedMemoryIds = unionCap(L.deletedMemoryIds, R.deletedMemoryIds);
  const deletedGoalIds = unionCap(L.deletedGoalIds, R.deletedGoalIds);
  const deletedApptIds = unionCap(L.deletedApptIds, R.deletedApptIds);
  const deletedNotebookIds = unionCap(L.deletedNotebookIds, R.deletedNotebookIds);
  const forgottenTopics = unionCap(L.forgottenTopics, R.forgottenTopics, 120);

  const chatTomb = new Set(deletedChatIds);
  const memTomb = new Set(deletedMemoryIds);
  const goalTomb = new Set(deletedGoalIds);
  const apptTomb = new Set(deletedApptIds);
  const notebookTomb = new Set(deletedNotebookIds);

  // Merge days, goals & appointments per day
  const allDays = new Set([...Object.keys(L.days || {}), ...Object.keys(R.days || {})]);
  const days = {};
  for (const k of allDays) {
    const dL = L.days?.[k];
    const dR = R.days?.[k];
    if (!dL && !dR) continue;
    const gMap = new Map();
    for (const g of [...(dL?.goals || []), ...(dR?.goals || [])]) {
      if (!g || !g.id || goalTomb.has(g.id)) continue;
      const prev = gMap.get(g.id);
      const gTs = Number(g.updatedAt || g.doneAt || g.at || 0);
      const pTs = prev ? Number(prev.updatedAt || prev.doneAt || prev.at || 0) : -1;
      if (!prev || gTs >= pTs) gMap.set(g.id, g);
    }
    const hadAppts = Array.isArray(dL?.appointments) || Array.isArray(dR?.appointments);
    const apptMap = new Map();
    for (const a of [...(dL?.appointments || []), ...(dR?.appointments || [])]) {
      if (!a || !a.id || apptTomb.has(a.id)) continue;
      const prev = apptMap.get(a.id);
      const aTs = Number(a.updatedAt || a.createdAt || a.at || 0);
      const pTs = prev ? Number(prev.updatedAt || prev.createdAt || prev.at || 0) : -1;
      if (!prev || aTs >= pTs) apptMap.set(a.id, a);
    }
    const revL = dL?.review;
    const revR = dR?.review;
    const review = Number(revR?.at || 0) > Number(revL?.at || 0) ? revR : (revL || revR);
    const mood = Number(dR?.mood?.at || 0) > Number(dL?.mood?.at || 0) ? dR?.mood : (dL?.mood || dR?.mood);
    const weather = Number(dR?.weather?.fetchedAt || 0) > Number(dL?.weather?.fetchedAt || 0)
      ? dR?.weather
      : (dL?.weather || dR?.weather);
    days[k] = {
      ...(older.days?.[k] || {}),
      ...(newer.days?.[k] || {}),
      goals: Array.from(gMap.values()),
      ...(hadAppts ? { appointments: Array.from(apptMap.values()) } : {}),
      ...(review ? { review } : {}),
      ...(mood ? { mood } : {}),
      ...(weather ? { weather } : {})
    };
  }

  // Merge AI chat excluding tombstones (editedAt/redacted wins over stale unredacted copies)
  const chatMap = new Map();
  for (const msg of [...(L.aiChat || []), ...(R.aiChat || [])]) {
    if (!msg || !msg.id || chatTomb.has(msg.id)) continue;
    const prev = chatMap.get(msg.id);
    const mTs = Math.max(Number(msg.editedAt || 0), Number(msg.ts || 0));
    const pTs = prev ? Math.max(Number(prev.editedAt || 0), Number(prev.ts || 0)) : -1;
    if (!prev || mTs > pTs || (mTs === pTs && msg.redacted && !prev.redacted)) {
      chatMap.set(msg.id, msg);
    }
  }
  const aiChat = Array.from(chatMap.values())
    .sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0))
    .slice(-200);

  // Merge AI memories excluding tombstones
  const memMap = new Map();
  for (const mem of [...(L.aiMemories || []), ...(R.aiMemories || [])]) {
    if (!mem || !mem.id || memTomb.has(mem.id)) continue;
    const prev = memMap.get(mem.id);
    if (!prev || Number(mem.ts || 0) >= Number(prev.ts || 0)) memMap.set(mem.id, mem);
  }
  const aiMemories = Array.from(memMap.values())
    .sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0))
    .slice(-100);

  // Merge study notebooks by id (excluding deletedNotebookIds, stripping any accidental dataBase64, cap 12)
  const nbCandidates = [
    ...(Array.isArray(L.studyNotebooks) ? L.studyNotebooks : []),
    ...(Array.isArray(R.studyNotebooks) ? R.studyNotebooks : [])
  ].filter(nb => nb && nb.id && !notebookTomb.has(nb.id));
  const studyNotebooks = sanitizeStudyNotebooks(nbCandidates);

  // Merge repeats by id
  const repMap = new Map();
  for (const rep of [...(older.repeats || []), ...(newer.repeats || [])]) {
    if (rep && rep.id) repMap.set(rep.id, rep);
  }

  // Merge badges keeping earliest date earned
  const badges = { ...(L.badges || {}) };
  for (const [bid, dt] of Object.entries(R.badges || {})) {
    if (!badges[bid] || (dt && dt < badges[bid])) badges[bid] = dt;
  }

  // Merge wellness.symptomLogs cleanly by YYYY-MM-DD
  const wL = L.wellness && typeof L.wellness === 'object' ? L.wellness : {};
  const wR = R.wellness && typeof R.wellness === 'object' ? R.wellness : {};
  const slL = wL.symptomLogs && typeof wL.symptomLogs === 'object' ? wL.symptomLogs : {};
  const slR = wR.symptomLogs && typeof wR.symptomLogs === 'object' ? wR.symptomLogs : {};
  const hadSymptomLogs = Boolean(wL.symptomLogs || wR.symptomLogs);
  const symptomLogs = {};
  for (const dk of new Set([...Object.keys(slL), ...Object.keys(slR)])) {
    const eL = slL[dk];
    const eR = slR[dk];
    if (!eL && !eR) continue;
    if (!eL) { symptomLogs[dk] = eR; continue; }
    if (!eR) { symptomLogs[dk] = eL; continue; }
    const tsL = Number(eL.updatedAt || eL.at || 0);
    const tsR = Number(eR.updatedAt || eR.at || 0);
    symptomLogs[dk] = tsR >= tsL ? eR : eL;
  }
  const wellness = {
    ...(older.wellness || {}),
    ...(newer.wellness || {}),
    ...(hadSymptomLogs ? { symptomLogs } : {})
  };

  // Keep newer printable studio config by updatedAt
  const pL = L.printable && typeof L.printable === 'object' ? L.printable : null;
  const pR = R.printable && typeof R.printable === 'object' ? R.printable : null;
  const printable = pL && pR
    ? (Number(pR.updatedAt || 0) > Number(pL.updatedAt || 0) ? pR : pL)
    : (pL || pR || null);

  // Earliest created date
  const created = [L.created, R.created].filter(Boolean).sort()[0] || null;

  // Preserve voice/companion customization settings cleanly
  const settings = { ...(older.settings || {}), ...(newer.settings || {}) };
  if (settings.voiceGender !== undefined) {
    settings.voiceGender = settings.voiceGender === 'male' ? 'male' : 'female';
  }
  if (settings.companionGender !== undefined) {
    settings.companionGender = settings.companionGender === 'male' ? 'male' : 'female';
  }
  if (settings.voiceName !== undefined) {
    settings.voiceName = String(settings.voiceName || '').trim().slice(0, 80);
  }

  return {
    ...older,
    ...newer,
    v: 2,
    syncId: normalizeSyncId(newer.syncId || older.syncId || generateSyncId()),
    updatedAt: Math.max(localTs, remoteTs),
    created,
    name: newer.name || older.name || '',
    lang: newer.lang || older.lang || 'ar',
    profile: { ...(older.profile || {}), ...(newer.profile || {}) },
    settings,
    wellness,
    ...(printable ? { printable } : {}),
    reminders: Array.isArray(newer.reminders) && newer.reminders.length ? newer.reminders : (older.reminders || []),
    days,
    repeats: Array.from(repMap.values()),
    badges,
    aiChat,
    aiMemories,
    studyNotebooks,
    deletedChatIds,
    deletedMemoryIds,
    deletedGoalIds,
    deletedApptIds,
    deletedNotebookIds,
    forgottenTopics
  };
}

/* ============ 4. Cloud Sync Client ============ */
const PROD_API_BASE = 'https://bloomday-api.khaledwalid164.workers.dev';

export function getApiBase() {
  if (hasWindow() && typeof window.BLOOMDAY_API_BASE === 'string') {
    return window.BLOOMDAY_API_BASE.trim().replace(/\/+$/, '');
  }
  if (hasWindow()) {
    const isNativeCap = Boolean(
      (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform())
      || window.location?.protocol === 'capacitor:'
      || window.location?.protocol === 'file:'
    );
    if (isNativeCap) return PROD_API_BASE;
  }
  return '';
}

export async function syncPush(state, apiBase = getApiBase(), opts = {}) {
  if (!state || !isValidSyncId(state.syncId)) {
    return { ok: false, error: 'Invalid Sync ID' };
  }
  try {
    const clean = { ...state };
    delete clean.weatherCache; // keep cloud payload lean
    delete clean.syncId;       // never persist raw Sync ID inside cloud payload
    if (Array.isArray(clean.studyNotebooks)) {
      clean.studyNotebooks = sanitizeStudyNotebooks(clean.studyNotebooks);
    }
    const bodyStr = JSON.stringify({ syncId: normalizeSyncId(state.syncId), state: clean });
    const byteLen = typeof TextEncoder === 'function'
      ? new TextEncoder().encode(bodyStr).byteLength
      : bodyStr.length * 3;
    const fetchOpts = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bodyStr,
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    };
    if (opts?.keepalive && byteLen <= 60000) {
      fetchOpts.keepalive = true;
    }
    const res = await fetch(`${apiBase}/api/sync/push`, fetchOpts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
    return { ok: true, revision: data.revision, updatedAt: data.updatedAt, ignored: Boolean(data.ignored) };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline' };
  }
}

export async function syncPull(syncId, apiBase = getApiBase()) {
  const normId = normalizeSyncId(syncId);
  if (!isValidSyncId(normId)) {
    return { ok: false, found: false, error: 'Invalid Sync ID' };
  }
  try {
    const res = await fetch(`${apiBase}/api/sync/pull?id=${encodeURIComponent(normId)}`, {
      method: 'GET',
      signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, found: false, status: res.status, error: data.error || `HTTP ${res.status}` };
    const state = data.state && typeof data.state === 'object' ? { ...data.state, syncId: normId } : null;
    return {
      ok: true,
      found: Boolean(data.found && state),
      state,
      revision: data.revision || 0,
      updatedAt: data.updatedAt || 0
    };
  } catch (e) {
    return { ok: false, found: false, error: e?.message || 'offline' };
  }
}

/* ============ 5. Explicit AI Chat & Memory Deletion Controls ============ */
export function deleteChatMessage(state, msgId) {
  if (!state || !msgId) return state;
  state.aiChat = (Array.isArray(state.aiChat) ? state.aiChat : []).filter(m => m.id !== msgId);
  state.deletedChatIds = unionCap(state.deletedChatIds, [msgId]);
  state.updatedAt = Date.now();
  return state;
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeSnippetFromText(orig, rawSnippet) {
  const source = String(orig || '');
  const snippet = String(rawSnippet || '').trim();
  if (!snippet) return null;

  // 1. Exact match
  const exactIdx = source.indexOf(snippet);
  if (exactIdx >= 0) {
    return {
      removedSnippet: snippet,
      rawResult: source.slice(0, exactIdx) + source.slice(exactIdx + snippet.length)
    };
  }

  // 2. Case-insensitive match
  const ciRe = new RegExp(escapeRegExp(snippet), 'i');
  const ciMatch = source.match(ciRe);
  if (ciMatch && typeof ciMatch.index === 'number') {
    return {
      removedSnippet: ciMatch[0].trim(),
      rawResult: source.slice(0, ciMatch.index) + source.slice(ciMatch.index + ciMatch[0].length)
    };
  }

  // 3. Normalized whitespace fallback
  const tokens = snippet.split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (tokens.length > 0) {
    const wsRe = new RegExp(tokens.join('\\s+'), 'i');
    const wsMatch = source.match(wsRe);
    if (wsMatch && typeof wsMatch.index === 'number') {
      return {
        removedSnippet: wsMatch[0].trim(),
        rawResult: source.slice(0, wsMatch.index) + source.slice(wsMatch.index + wsMatch[0].length)
      };
    }
  }

  // 4. Arabic hamza/diacritic/tatweel-folded fallback
  const arDiac = '[\\u064B-\\u065F\\u0670\\u0640]*';
  const stripped = snippet.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
  const arFoldedParts = stripped.split(/\s+/).filter(Boolean).map(word =>
    Array.from(word).map(ch => {
      let pat;
      if (/[اأإآٱ]/.test(ch)) pat = '[اأإآٱ]';
      else if (/[وؤ]/.test(ch)) pat = '[وؤ]';
      else if (/[يىئ]/.test(ch)) pat = '[يىئ]';
      else if (/[هة]/.test(ch)) pat = '[هة]';
      else pat = escapeRegExp(ch);
      return pat + arDiac;
    }).join('')
  );
  if (arFoldedParts.length > 0) {
    const arRe = new RegExp(arFoldedParts.join('\\s+'), 'i');
    const arMatch = source.match(arRe);
    if (arMatch && typeof arMatch.index === 'number') {
      return {
        removedSnippet: arMatch[0].trim(),
        rawResult: source.slice(0, arMatch.index) + source.slice(arMatch.index + arMatch[0].length)
      };
    }
  }
  return null;
}

export function redactChatMessagePart(state, msgId, snippet, opts = { forget: true }) {
  if (!state || !msgId || !Array.isArray(state.aiChat)) {
    return { ok: false, deletedWhole: false, removedSnippet: '' };
  }
  const msg = state.aiChat.find(m => m && m.id === msgId);
  if (!msg) return { ok: false, deletedWhole: false, removedSnippet: '' };

  const rawSnippet = String(snippet || '').trim();
  if (!rawSnippet) return { ok: false, deletedWhole: false, removedSnippet: '' };

  const hit = removeSnippetFromText(msg.text, rawSnippet);
  if (!hit) return { ok: false, deletedWhole: false, removedSnippet: '', error: 'not-found' };

  const cleaned = hit.rawResult
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const shouldForget = opts?.forget !== false && rawSnippet.length >= 2;
  const nothingMeaningful = cleaned.length === 0 || /^[\s.,،؛;:!؟?\-–—()\[\]]+$/.test(cleaned);

  if (nothingMeaningful) {
    deleteChatMessage(state, msgId);
    if (shouldForget) {
      state.forgottenTopics = unionCap(state.forgottenTopics, [hit.removedSnippet.slice(0, 120)], 120);
    }
    return { ok: true, deletedWhole: true, removedSnippet: hit.removedSnippet };
  }

  const nextEdited = Math.max(Date.now(), Number(msg.editedAt || msg.ts || 0) + 1);
  msg.text = cleaned;
  msg.editedAt = nextEdited;
  msg.redacted = true;
  state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0));

  if (shouldForget) {
    state.forgottenTopics = unionCap(state.forgottenTopics, [hit.removedSnippet.slice(0, 120)], 120);
  }
  return { ok: true, deletedWhole: false, removedSnippet: hit.removedSnippet, text: cleaned };
}

export function deleteChatMessages(state, msgIds = [], opts = { forgetSnippets: false }) {
  if (!state || !Array.isArray(msgIds) || msgIds.length === 0) return 0;
  const ids = Array.from(new Set(msgIds.map(id => String(id || '').trim()).filter(Boolean)));
  if (!ids.length) return 0;
  const idSet = new Set(ids);
  const current = Array.isArray(state.aiChat) ? state.aiChat : [];
  const removed = [];
  const kept = [];
  for (const msg of current) {
    if (msg && idSet.has(msg.id)) removed.push(msg);
    else kept.push(msg);
  }
  state.aiChat = kept;
  state.deletedChatIds = unionCap(state.deletedChatIds, ids);
  if (opts?.forgetSnippets === true && removed.length) {
    const snippets = removed
      .map(m => String(m?.text || '').trim())
      .filter(txt => txt.length >= 2 && txt.length <= 120);
    if (snippets.length) {
      state.forgottenTopics = unionCap(state.forgottenTopics, snippets, 120);
    }
  }
  state.updatedAt = Date.now();
  return removed.length;
}

export function addAiMemory(state, text, category = 'preference') {
  if (!state) return null;
  const clean = String(text || '').trim().slice(0, 160);
  if (!clean) return null;
  const normKey = normTopic(clean);
  if (!normKey) return null;
  state.aiMemories = Array.isArray(state.aiMemories) ? state.aiMemories : [];
  state.forgottenTopics = Array.isArray(state.forgottenTopics) ? state.forgottenTopics : [];

  if (category === 'learned') {
    const fSet = new Set(state.forgottenTopics.map(normTopic).filter(Boolean));
    if (matchesForgotten(clean, fSet)) return null;
  } else if (category === 'preference') {
    // Explicit manual re-addition by the user lifts a matching forgotten block
    state.forgottenTopics = state.forgottenTopics.filter(ft => {
      const nft = normTopic(ft);
      return nft && nft !== normKey && !nft.includes(normKey) && !normKey.includes(nft);
    });
  }

  if (state.aiMemories.some(m => normTopic(m.text) === normKey)) {
    return null;
  }
  const item = { id: `mem_${shortId()}`, text: clean, category, ts: Date.now() };
  state.aiMemories.push(item);
  state.updatedAt = Date.now();
  return item;
}

export function deleteAiMemory(state, memId) {
  if (!state || !memId) return state;
  const list = Array.isArray(state.aiMemories) ? state.aiMemories : [];
  const target = list.find(m => m && m.id === memId);
  state.aiMemories = list.filter(m => m.id !== memId);
  state.deletedMemoryIds = unionCap(state.deletedMemoryIds, [memId]);
  if (target?.text) {
    state.forgottenTopics = unionCap(state.forgottenTopics, [String(target.text).trim()], 120);
  }
  state.updatedAt = Date.now();
  return state;
}

export function clearAllAiData(state) {
  if (!state) return state;
  const cIds = (state.aiChat || []).map(m => m.id).filter(Boolean);
  const mIds = (state.aiMemories || []).map(m => m.id).filter(Boolean);
  state.deletedChatIds = unionCap(state.deletedChatIds, cIds);
  state.deletedMemoryIds = unionCap(state.deletedMemoryIds, mIds);
  state.aiChat = [];
  state.aiMemories = [];
  state.updatedAt = Date.now();
  return state;
}

/* ============ 6. Privacy-Respecting AI Context & Companion ============ */
export function buildAiContext(state, weather = null, nowInfo = {}) {
  const s = state || {};
  const lang = s.lang === 'en' ? 'en' : 'ar';
  const chatTomb = new Set(s.deletedChatIds || []);
  const memTomb = new Set(s.deletedMemoryIds || []);
  const goalTomb = new Set(s.deletedGoalIds || []);
  const apptTomb = new Set(s.deletedApptIds || []);
  const forgottenNorms = new Set((s.forgottenTopics || []).map(normTopic).filter(Boolean));

  const dayKey = nowInfo.todayKey || '';
  let tomorrowKey = nowInfo.tomorrowKey || '';
  if (!tomorrowKey && /^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    const [yy, mm, dd] = dayKey.split('-').map(Number);
    tomorrowKey = new Date(Date.UTC(yy, mm - 1, dd + 1)).toISOString().slice(0, 10);
  }
  const day = dayKey && s.days?.[dayKey] ? s.days[dayKey] : { goals: [] };
  const activeGoals = (day.goals || []).filter(g => g && !goalTomb.has(g.id));
  const doneCount = activeGoals.filter(g => g.done).length;
  const openTitles = activeGoals.filter(g => !g.done).map(g => g.t).slice(0, 8);

  const pickAppts = (dk) => (dk && Array.isArray(s.days?.[dk]?.appointments) ? s.days[dk].appointments : [])
    .filter(a => a && a.id && !apptTomb.has(a.id))
    .slice(0, 15)
    .map(a => ({
      id: a.id,
      title: a.title || a.t || '',
      startTime: a.startTime || '',
      endTime: a.endTime || null,
      location: a.location || ''
    }));

  const memories = (s.aiMemories || [])
    .filter(m => m && m.id && !memTomb.has(m.id) && !matchesForgotten(m.text, forgottenNorms))
    .slice(-20)
    .map(m => ({ id: m.id, text: m.text, category: m.category || 'preference' }));

  const filteredChat = (s.aiChat || [])
    .filter(m => m && m.id && !chatTomb.has(m.id) && !matchesForgotten(m.text, forgottenNorms));
  const recentChat = filteredChat
    .slice(-24)
    .map(m => ({ role: m.role, text: String(m.text || '').slice(0, 700) }));

  let conversationDigest = '';
  if (filteredChat.length > 24) {
    const olderChat = filteredChat.slice(0, -24);
    const collected = [];
    let totalLen = 0;
    for (let i = olderChat.length - 1; i >= 0; i--) {
      const m = olderChat[i];
      const prefix = m.role === 'assistant' ? (lang === 'en' ? 'A' : 'م') : (lang === 'en' ? 'U' : 'س');
      const snippet = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 90);
      if (!snippet) continue;
      const entry = `${prefix}: ${snippet}`;
      const addedLen = collected.length ? entry.length + 3 : entry.length;
      if (totalLen + addedLen > 1200) break;
      collected.push(entry);
      totalLen += addedLen;
    }
    if (collected.length) {
      conversationDigest = collected.reverse().join(' | ');
    }
  }

  const ctx = {
    name: s.name || '',
    lang,
    companionGender: s.settings?.companionGender === 'male' ? 'male' : 'female',
    voiceGender: s.settings?.voiceGender === 'male' ? 'male' : 'female',
    location: {
      countryCode: s.profile?.countryCode || '',
      city: s.profile?.cityDisplay || s.profile?.city || '',
      tz: s.profile?.tz || 'UTC'
    },
    localTime: nowInfo.localTime || '',
    hour: typeof nowInfo.hour === 'number' ? nowInfo.hour : 12,
    phase: nowInfo.phase || 'morning',
    weather: weather && weather.current ? {
      temp: weather.current.temp,
      feelsLike: weather.current.feelsLike,
      humidity: weather.current.humidity,
      wind: weather.current.wind,
      code: weather.current.code,
      daily: (weather.daily || []).slice(0, 5)
    } : null,
    goals: {
      total: activeGoals.length,
      done: doneCount,
      openTitles,
      items: activeGoals.slice(0, 12).map(g => ({
        t: g.t,
        cat: g.cat,
        done: Boolean(g.done),
        kind: g.kind,
        count: g.count || 0,
        target: g.target || 1,
        time: g.time || null,
        ...(g.atTime ? { atTime: g.atTime } : {})
      }))
    },
    appointments: {
      today: pickAppts(dayKey),
      tomorrow: pickAppts(tomorrowKey)
    },
    energy: day.mood?.morning || null,
    streak: Number(nowInfo.streak || 0),
    memories,
    recentChat,
    ...(conversationDigest ? { conversationDigest } : {})
  };

  if (s.printable && typeof s.printable === 'object') {
    ctx.printable = {
      title: s.printable.title || '',
      subtitle: s.printable.subtitle || '',
      theme: s.printable.theme || 'rose',
      layout: s.printable.layout || 'daily',
      quote: s.printable.quote || '',
      priorities: Array.isArray(s.printable.priorities) ? s.printable.priorities.slice(0, 8) : [],
      blocks: Array.isArray(s.printable.blocks) ? s.printable.blocks.slice(0, 16) : [],
      habits: Array.isArray(s.printable.habits) ? s.printable.habits.slice(0, 10) : [],
      includeWater: s.printable.includeWater !== false,
      includeMood: s.printable.includeMood !== false,
      includeGratitude: s.printable.includeGratitude !== false,
      includeWeather: s.printable.includeWeather !== false,
      ...(s.wellness?.cycleEnabled === true ? { includeCycle: Boolean(s.printable.includeCycle) } : {})
    };
  }

  // Lightweight study summary (up to 5 active notebooks + top 3 key topics)
  const nbTomb = new Set(s.deletedNotebookIds || []);
  const activeNotebooks = (Array.isArray(s.studyNotebooks) ? s.studyNotebooks : [])
    .filter(nb => nb && nb.id && !nbTomb.has(nb.id));
  if (activeNotebooks.length > 0) {
    ctx.studySummary = activeNotebooks.slice(0, 5).map(nb => {
      const topicPool = Array.isArray(nb.analysis?.topics) && nb.analysis.topics.length
        ? nb.analysis.topics
        : (Array.isArray(nb.analysis?.keyPoints) ? nb.analysis.keyPoints : []);
      return {
        id: String(nb.id),
        title: String(nb.title || '').slice(0, 100),
        goal: String(nb.goal || '').slice(0, 140),
        keyTopics: topicPool.slice(0, 3).map(tp => String(tp || '').slice(0, 80)).filter(Boolean)
      };
    });
  }

  // Strict discreet privacy: OMIT ALL cycle fields unless explicitly opted in!
  if (s.wellness && s.wellness.cycleEnabled === true) {
    const todayLog = dayKey && s.wellness.symptomLogs?.[dayKey] ? s.wellness.symptomLogs[dayKey] : null;
    if (nowInfo.cycle || todayLog) {
      const symptoms = nowInfo.cycle?.symptoms ?? todayLog?.symptoms ?? [];
      const flow = nowInfo.cycle?.flow ?? todayLog?.flow ?? null;
      ctx.cycle = {
        ...(nowInfo.cycle ? {
          day: nowInfo.cycle.day,
          phase: nowInfo.cycle.phase,
          phaseLabel: nowInfo.cycle.phaseLabel,
          tip: nowInfo.cycle.tip
        } : {}),
        symptoms: Array.isArray(symptoms) ? symptoms : [],
        flow: flow || null
      };
    }
  }
  return ctx;
}

function localCompanionReply(prompt, ctx) {
  const isAr = ctx.lang !== 'en';
  const nm = ctx.name ? (isAr ? ` يا ${ctx.name}` : `, ${ctx.name}`) : '';
  const city = ctx.location?.city ? (isAr ? ` في ${ctx.location.city}` : ` in ${ctx.location.city}`) : '';
  const parts = [];

  if (ctx.weather) {
    const temp = ctx.weather.temp;
    const rainNext = (ctx.weather.daily || []).slice(0, 3).some(d => Number(d.rainProb || 0) >= 50);
    if (temp >= 30) {
      parts.push(isAr
        ? `الجو${city} دافئ وحار الآن (${temp}°)، فخلي كوب الماء قريبًا منك وابدئي الأهداف الخفيفة أولًا.`
        : `It's quite warm${city} right now (${temp}°), so keep water close and pace yourself softly.`);
    } else if (temp <= 13) {
      parts.push(isAr
        ? `الجو${city} بارد الآن (${temp}°)، البسي شيئًا دافئًا وخذي استراحة بمشروب ساخن.`
        : `It's chilly${city} (${temp}°), so grab a cozy layer and a warm drink.`);
    } else {
      parts.push(isAr
        ? `الطقس${city} لطيف الآن (${temp}°)${rainNext ? ' مع احتمالية مطر خلال الأيام القادمة' : ''}.`
        : `Weather${city} is pleasant (${temp}°)${rainNext ? ' with a chance of rain in the coming days' : ''}.`);
    }
  } else {
    parts.push(isAr ? `أنا هنا معكِ${nm} ♡` : `I'm right here with you${nm} ♡`);
  }

  if (ctx.goals.openTitles.length) {
    parts.push(isAr
      ? `لديكِ ${ctx.goals.total - ctx.goals.done} أهداف متبقية اليوم — أنصحكِ تبدئي بخطوة صغيرة من «${ctx.goals.openTitles[0]}» لمدة 5 دقائق فقط.`
      : `You have ${ctx.goals.total - ctx.goals.done} open goal(s) today — start tiny with 5 gentle minutes on “${ctx.goals.openTitles[0]}”.`);
  } else if (ctx.goals.total > 0) {
    parts.push(isAr
      ? `ما شاء الله، أنهيتِ أهدافك اليوم (${ctx.goals.done}/${ctx.goals.total})! خذي وقتًا للراحة.`
      : `You completed all your goals today (${ctx.goals.done}/${ctx.goals.total})! Enjoy some guilt-free rest.`);
  } else {
    parts.push(isAr
      ? 'ابدئي بهدف واحد صغير سهل اليوم، وسنبني عليه بهدوء.'
      : 'Pick one tiny, cozy goal for today and we will build gently from there.');
  }

  if (ctx.memories.length) {
    const first = ctx.memories[ctx.memories.length - 1].text;
    parts.push(isAr ? `وبما أنك ذكرتِ: «${first}»، لنراعي ذلك في خطتك.` : `Keeping your note in mind: “${first}”.`);
  }

  if (ctx.cycle && ctx.cycle.tip) {
    parts.push(ctx.cycle.tip);
  }

  if (/متعب|تعبان|tired|exhausted|low energy/i.test(prompt)) {
    parts.push(isAr
      ? 'لا تقسي على نفسكِ عند التعب — جرّبي تنفس 4-4-6 من أيقونة الهدوء بالأعلى لدقيقتين فقط.'
      : 'Be extra kind when energy is low — try 2 minutes of 4-4-6 breathing from the calm button above.');
  }

  return parts.join('\n\n');
}

export async function askAiCompanion(prompt, state, weather = null, nowInfo = {}, apiBase = getApiBase(), opts = {}) {
  const cleanPrompt = String(prompt || '').trim();
  const lang = state?.lang === 'en' ? 'en' : 'ar';
  const mode = opts?.mode === 'printable' ? 'printable' : 'chat';
  const feel = readFeelings(cleanPrompt);
  if (feel.crisis && feel.crisis.length > 0) {
    return {
      ok: true,
      crisis: true,
      source: 'safety',
      actions: [],
      text: lang === 'en'
        ? 'I care about your safety more than any goal list. Please reach out right now to someone you trust or a local emergency/support helpline. You are not alone, and asking for help is real strength.'
        : 'سلامتك أهم من أي قائمة أهداف. من فضلكِ تحدّثي الآن مع شخص تثقين به أو مختص أو خط مساعدة/طوارئ في بلدك. لستِ وحدكِ وطلب المساعدة قوة حقيقية.'
    };
  }

  const context = buildAiContext(state, weather, nowInfo);
  try {
    const res = await fetch(`${apiBase}/api/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId: state?.syncId || '',
        prompt: cleanPrompt,
        context,
        lang,
        mode,
        companionGender: context.companionGender,
        voiceGender: context.voiceGender
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(18000) : undefined
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.text === 'string' && data.text.trim()) {
        return {
          ok: true,
          text: data.text.trim(),
          source: data.source || 'api',
          emotion: data.emotion || 'steady',
          learnedMemory: data.learnedMemory || null,
          suggestedReminder: data.suggestedReminder || null,
          actions: Array.isArray(data.actions) ? data.actions : []
        };
      }
    }
  } catch { /* fall back gracefully */ }

  return {
    ok: true,
    text: localCompanionReply(cleanPrompt, context),
    source: 'local-fallback',
    emotion: 'steady',
    learnedMemory: null,
    suggestedReminder: null,
    actions: []
  };
}

export async function transcribeVoiceBlob(blob, { lang = 'auto', dialect = 'auto' } = {}, apiBase = getApiBase()) {
  if (!blob || !Number(blob.size)) {
    return { ok: false, error: 'Empty audio' };
  }
  const mime = String(blob.type || 'audio/webm').toLowerCase();
  const ext = (mime.includes('mp4') || mime.includes('m4a')) ? 'm4a'
    : (mime.includes('mpeg') || mime.includes('mp3')) ? 'mp3'
    : (mime.includes('ogg') || mime.includes('opus')) ? 'ogg'
    : mime.includes('wav') ? 'wav'
    : mime.includes('flac') ? 'flac'
    : 'webm';
  try {
    const form = new FormData();
    form.append('file', blob, `voice.${ext}`);
    form.append('lang', lang === 'ar' || lang === 'en' ? lang : 'auto');
    form.append('dialect', String(dialect || 'auto').slice(0, 40));
    const res = await fetch(`${apiBase}/api/transcribe`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && typeof data.text === 'string' && data.text.trim()) {
      return { ok: true, text: data.text.trim(), source: data.source || 'api' };
    }
    return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline' };
  }
}

export async function synthesizeVoiceTts({ text, gender = 'female', voiceName = '', lang = 'ar' } = {}, apiBase = getApiBase()) {
  const cleanText = String(text || '').trim().slice(0, 4000);
  if (!cleanText) return { ok: false, error: 'empty' };
  try {
    const res = await fetch(`${apiBase}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanText,
        gender: gender === 'male' ? 'male' : 'female',
        voiceName: String(voiceName || '').trim().slice(0, 80),
        lang: lang === 'en' ? 'en' : 'ar'
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined
    });
    const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
    if (res.ok && ct.startsWith('audio/')) {
      const blob = await res.blob();
      return {
        ok: true,
        blob,
        mimeType: ct.split(';')[0],
        voiceName: res.headers?.get?.('x-voice-name') || voiceName || '',
        source: res.headers?.get?.('x-tts-provider') || 'api'
      };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return { ok: true, ...data };
    }
    return {
      ok: false,
      status: res.status,
      fallback: Boolean(data.fallback),
      error: data.error || `HTTP ${res.status}`
    };
  } catch (e) {
    return { ok: false, fallback: true, error: e?.message || 'offline' };
  }
}

export async function analyzeStudySources(
  { syncId = '', sources = [], goal = '', context = null, lang = 'ar', companionGender = 'female' } = {},
  apiBase = getApiBase()
) {
  if (!Array.isArray(sources) || sources.length === 0) {
    return { ok: false, error: 'No study sources provided' };
  }
  try {
    const normId = isValidSyncId(syncId) ? normalizeSyncId(syncId) : '';
    const res = await fetch(`${apiBase}/api/study/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId: normId,
        sources,
        goal: String(goal || '').trim().slice(0, 300),
        context: context && typeof context === 'object' ? context : null,
        lang: lang === 'en' ? 'en' : 'ar',
        companionGender: companionGender === 'male' ? 'male' : 'female'
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return {
        ok: true,
        analysis: data.analysis || data,
        source: data.source || 'api'
      };
    }
    return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline' };
  }
}

export async function askStudyQuestion(
  { syncId = '', sources = [], question = '', history = [], context = null, lang = 'ar', companionGender = 'female' } = {},
  apiBase = getApiBase()
) {
  const cleanQuestion = String(question || '').trim().slice(0, 2000);
  if (!cleanQuestion) return { ok: false, error: 'empty' };
  try {
    const normId = isValidSyncId(syncId) ? normalizeSyncId(syncId) : '';
    const res = await fetch(`${apiBase}/api/study/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId: normId,
        sources: Array.isArray(sources) ? sources : [],
        question: cleanQuestion,
        history: Array.isArray(history) ? history.slice(-12) : [],
        context: context && typeof context === 'object' ? context : null,
        lang: lang === 'en' ? 'en' : 'ar',
        companionGender: companionGender === 'male' ? 'male' : 'female'
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return {
        ok: true,
        answer: String(data.answer || data.text || '').trim(),
        citations: Array.isArray(data.citations) ? data.citations : [],
        source: data.source || 'api'
      };
    }
    return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline' };
  }
}

/* ============ 6b. Understanding, Emotional Check-ins & Push Client ============ */
export async function fetchUnderstanding(syncId, apiBase = getApiBase()) {
  const normId = normalizeSyncId(syncId);
  if (!isValidSyncId(normId)) return { ok: false, understanding: null };
  try {
    const res = await fetch(`${apiBase}/api/profile/understanding?id=${encodeURIComponent(normId)}`, {
      signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return { ok: true, understanding: data.understanding || null };
  } catch { /* offline */ }
  return { ok: false, understanding: null };
}

export async function forgetUnderstandingTrait(syncId, { traitId = '', topic = '', clearAll = false } = {}, apiBase = getApiBase()) {
  const normId = normalizeSyncId(syncId);
  if (!isValidSyncId(normId)) return { ok: false };
  try {
    const res = await fetch(`${apiBase}/api/profile/understanding/forget`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: normId, traitId, topic, clearAll }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), traits: data.traits || [] };
  } catch {
    return { ok: false };
  }
}

export async function sendEmotionCheckin(payload, apiBase = getApiBase()) {
  if (!payload || !isValidSyncId(payload.syncId)) return { ok: false };
  try {
    const res = await fetch(`${apiBase}/api/checkins/emotion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function fetchVapidPublicKey(apiBase = getApiBase()) {
  try {
    const res = await fetch(`${apiBase}/api/push/vapid-public-key`, {
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return data;
  } catch { /* offline */ }
  return { ok: false, publicKey: '', configured: false, telegramAvailable: false };
}

export async function subscribeBackgroundPush(payload, apiBase = getApiBase()) {
  try {
    const res = await fetch(`${apiBase}/api/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), channel: data.channel || '', error: data.error || '' };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline' };
  }
}

export async function updatePushPreferences(payload, apiBase = getApiBase()) {
  return subscribeBackgroundPush({ ...payload, updatePreferencesOnly: true }, apiBase);
}

export async function unsubscribeBackgroundPush(payload, apiBase = getApiBase()) {
  try {
    const res = await fetch(`${apiBase}/api/push/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function sendTestPush(syncId, lang = 'ar', apiBase = getApiBase()) {
  try {
    const res = await fetch(`${apiBase}/api/push/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: normalizeSyncId(syncId), lang }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), webpushSent: data.webpushSent || 0, telegramSent: data.telegramSent || 0 };
  } catch {
    return { ok: false, webpushSent: 0, telegramSent: 0 };
  }
}

export function buildProactiveCheckin(state, weather = null, nowInfo = {}, understanding = null) {
  const isAr = (state?.lang || 'ar') !== 'en';
  const nm = state?.name ? (isAr ? ` يا ${state.name}` : `, ${state.name}`) : '';
  const h = typeof nowInfo.hour === 'number' ? nowInfo.hour : 12;
  const baseline = understanding?.emotionalBaseline || 'steady';
  const temp = weather?.current?.temp;
  const lowMood = ['tired', 'stressed', 'sad', 'anxious', 'lonely'].includes(baseline);

  let text = '';
  if (lowMood) {
    text = isAr
      ? `طمّنيني عليكِ${nm} ♡ فاكراكِ وحسيت إنكِ كنتِ مضغوطة أو تعبانة قريب — عاملة إيه دلوقتي؟`
      : `Hey${nm} ♡ Just checking in — you seemed a little tired or heavy recently. How’s your heart today?`;
  } else if (typeof temp === 'number' && temp <= 13) {
    text = isAr
      ? `إزيك${nm}؟ الجو برد شوية دلوقتي (${temp}°) — جهّزي مشروب دافئ وطمّنيني يومكِ ماشي إزاي ♡`
      : `Hi${nm}! It’s chilly outside (${temp}°) — grab a cozy warm drink and tell me how today feels ♡`;
  } else if (typeof temp === 'number' && temp >= 31) {
    text = isAr
      ? `أهلًا${nm} ☀️ الجو حر دلوقتي (${temp}°) — شربتي ميه؟ خدي يومكِ بالراحة النهارده ♡`
      : `Hi${nm} ☀️ It’s warm today (${temp}°) — had a sip of water yet? Take it softly ♡`;
  } else if (h >= 21 || h < 5) {
    text = isAr
      ? `مساء الهدوء${nm} 🌙 قبل ما تنامي، حابة تحكيلي يومكِ كان إزاي النهارده؟`
      : `Cozy night${nm} 🌙 Before you rest, want to tell me how today felt?`;
  } else {
    text = isAr
      ? `أهلًا${nm} ♡ أنا بلوم، جنبكِ دايمًا — طمّنيني عليكِ النهارده عاملة إيه؟`
      : `Hi${nm} ♡ Bloomie’s right here with you — how are you really feeling today?`;
  }

  const chips = isAr
    ? [
      { label: 'الحمد لله بخير 💛', prompt: 'الحمد لله بخير النهارده، عايزة خطة لطيفة ليومي' },
      { label: 'متعبة شوية ☁️', prompt: 'أنا متعبة ومحتاجة كلام يطمني وخطة خفيفة جدًا' },
      { label: 'عايزة أفضفض 💬', prompt: 'عايزة أفضفض معاكي شوية يا بلوم' }
    ]
    : [
      { label: 'Doing well 💛', prompt: 'I’m feeling good today — help me plan gently!' },
      { label: 'A little tired ☁️', prompt: 'I’m feeling a bit tired and need kindness and a tiny plan' },
      { label: 'Just chat 💬', prompt: 'I just want to chat and vent a little with you, Bloomie' }
    ];

  return { text, chips };
}

/* ============ 7. Feedback & Owner Insights Client ============ */
export async function submitFeedback(payload, apiBase = getApiBase()) {
  const {
    syncId = '',
    lang = 'ar',
    text = '',
    message: rawMessage = '',
    category = 'auto',
    rating = null,
    surface = ''
  } = payload || {};
  const message = String(text || rawMessage || '').trim().slice(0, 2000);
  if (!message) return { ok: false, error: 'empty' };
  const numRating = Number(rating);
  const validRating = rating !== null && rating !== '' && Number.isFinite(numRating)
    ? Math.max(1, Math.min(5, Math.round(numRating)))
    : null;
  const cleanSurface = String(surface || '').trim().toLowerCase().slice(0, 32);
  try {
    const body = {
      syncId,
      lang,
      message,
      category,
      ...(validRating !== null ? { rating: validRating } : {}),
      ...(cleanSurface ? { surface: cleanSurface } : {})
    };
    const res = await fetch(`${apiBase}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return {
        ok: true,
        id: data.id,
        category: data.category,
        themes: data.themes || [],
        ...(data.rating !== undefined ? { rating: data.rating } : {}),
        ...(data.surface !== undefined ? { surface: data.surface } : {})
      };
    }
  } catch { /* queue locally */ }
  return { ok: false, queued: true };
}

export async function fetchFeedbackSummary(ownerKey, apiBase = getApiBase()) {
  try {
    const res = await fetch(`${apiBase}/api/admin/feedback-summary`, {
      method: 'GET',
      headers: { 'x-admin-token': String(ownerKey || '').trim() },
      signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
    return {
      ok: true,
      total: Number(data.total || 0),
      categories: Array.isArray(data.categories) ? data.categories : [],
      topThemes: Array.isArray(data.topThemes) ? data.topThemes : [],
      recent: Array.isArray(data.recent) ? data.recent : []
    };
  } catch (e) {
    return { ok: false, status: 0, error: e?.message || 'offline' };
  }
}
