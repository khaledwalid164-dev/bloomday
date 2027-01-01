// Cross-tab write lock, BroadcastChannel/storage notifications, and quota-safe LS mirror helper.
// Zero circular imports; 100% Node.js-safe (all browser globals guarded).
import { LS_KEY, hasWindow, hasLS, randomToken } from './sync-utils.js';

export const SYNC_CHANNEL_NAME = 'bloomday-sync-v11';
export const WRITE_LOCK_NAME = 'bloomday-state-write';
export const LS_META_KEY = `${LS_KEY}.meta`;
export const IDB_META_KEY = 'state_v2_meta';
export const STORAGE_NOTIFY_KEY = 'bloomday.v2.notify';
export const WIPE_EPOCH_LS_KEY = 'bloomday_wipe_epoch_v1';
export const IDB_WIPE_EPOCH_KEY = 'bloomday_wipe_epoch';

const TRIM_DAY_WINDOWS = Object.freeze([365, 180, 90, 30, 7, 0]);
let cachedTabId = '';
let cachedChannel = null;
let inTabLockTail = Promise.resolve();
let memWipeEpoch = 0;
let loadedWipeEpoch = 0;

export function getWipeEpoch() {
  if (!hasLS()) return memWipeEpoch;
  try {
    const raw = window.localStorage.getItem(WIPE_EPOCH_LS_KEY);
    if (!raw) return memWipeEpoch;
    const n = raw.startsWith('{') ? Number(JSON.parse(raw)?.epoch) : Number(raw);
    return Number.isInteger(n) && n >= 0 ? Math.max(memWipeEpoch, n) : memWipeEpoch;
  } catch { return memWipeEpoch; }
}
export function getLoadedWipeEpoch() { return loadedWipeEpoch; }
export function setLoadedWipeEpoch(epoch) {
  const n = Math.max(0, Math.trunc(Number(epoch) || 0));
  loadedWipeEpoch = n;
  memWipeEpoch = Math.max(memWipeEpoch, n);
  return loadedWipeEpoch;
}
export function bumpWipeEpoch(minEpoch = 0) {
  const base = Math.max(getWipeEpoch(), Number.isInteger(minEpoch) && minEpoch >= 0 ? minEpoch : 0);
  const next = base + 1;
  memWipeEpoch = next;
  if (hasLS()) {
    try { window.localStorage.setItem(WIPE_EPOCH_LS_KEY, String(next)); } catch { /* memWipeEpoch guards same tab */ }
  }
  return next;
}

export function getTabId() {
  if (!cachedTabId) {
    const raw = typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 12) : randomToken(6);
    cachedTabId = `tab_${raw}`;
  }
  return cachedTabId;
}

export const countStateDays = (state) =>
  state?.days && typeof state.days === 'object' && !Array.isArray(state.days)
    ? Object.keys(state.days).length : 0;

export function isQuotaError(err) {
  if (!err) return false;
  const code = Number(err.code || 0);
  const name = String(err.name || '');
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || code === 22 || code === 1014 || /quota/i.test(String(err.message || ''));
}

export function buildLocalStateMeta(state, stateSeq, opts = {}) {
  const daysCount = Number.isFinite(Number(opts.daysCount)) ? Number(opts.daysCount) : countStateDays(state);
  return {
    stateSeq: Number.isSafeInteger(stateSeq) && stateSeq >= 0 ? stateSeq : 0,
    updatedAt: Number(opts.updatedAt ?? state?.updatedAt ?? Date.now()),
    daysCount,
    _lsTrimmed: opts.trimmed === true,
    mirrorDaysCount: Number.isFinite(Number(opts.mirrorDaysCount)) ? Number(opts.mirrorDaysCount) : daysCount,
    tabId: String(opts.tabId || getTabId()),
    writtenAt: Date.now()
  };
}

export function readLsMirrorMeta(lsKey = LS_KEY) {
  if (!hasLS()) return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(`${lsKey}.meta`) || 'null');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}

function buildTrimmedMirrorCopy(state, meta, dayLimit, chatLimit) {
  const copy = { ...state };
  delete copy.weatherCache;
  const dayObj = state?.days && typeof state.days === 'object' && !Array.isArray(state.days) ? state.days : {};
  const keys = Object.keys(dayObj).sort().reverse().slice(0, dayLimit);
  const days = {};
  for (const k of keys) days[k] = dayObj[k];
  copy.days = days;
  if (Array.isArray(copy.aiChat)) copy.aiChat = chatLimit > 0 ? copy.aiChat.slice(-chatLimit) : [];
  if (Array.isArray(copy.chat)) copy.chat = chatLimit > 0 ? copy.chat.slice(-chatLimit) : [];
  Object.assign(copy, { _lsTrimmed: true, stateSeq: meta.stateSeq, updatedAt: meta.updatedAt, daysCount: meta.daysCount, mirrorDaysCount: keys.length });
  return { copy, mirrorDaysCount: keys.length };
}

const writeMetaSafe = (lsKey, meta) => {
  try { window.localStorage.setItem(`${lsKey}.meta`, JSON.stringify(meta)); } catch { /* embedded in mirror */ }
};

/** Write fast synchronous localStorage mirror WITHOUT mutating in-memory `state` or IndexedDB. */
export function writeLsMirrorWithTrim(lsKey, state, meta) {
  if (!hasLS()) return { ok: false, trimmed: false, mirrorDaysCount: 0 };
  const totalDays = meta.daysCount ?? countStateDays(state);
  const fullMeta = buildLocalStateMeta(state, meta.stateSeq, {
    updatedAt: meta.updatedAt, daysCount: totalDays, trimmed: false, mirrorDaysCount: totalDays, tabId: meta.tabId
  });
  let fullJson = '';
  try {
    fullJson = JSON.stringify({ ...state, stateSeq: fullMeta.stateSeq, updatedAt: fullMeta.updatedAt, daysCount: totalDays });
  } catch { return { ok: false, trimmed: false, mirrorDaysCount: 0 }; }
  for (const attempt of [0, 1]) {
    try {
      if (attempt === 1) { try { window.localStorage.removeItem(`${lsKey}.bak`); } catch { /* ignore */ } }
      window.localStorage.setItem(lsKey, fullJson);
      if (attempt === 0) { try { window.localStorage.setItem(`${lsKey}.bak`, fullJson); } catch { /* optional */ } }
      writeMetaSafe(lsKey, fullMeta);
      return { ok: true, trimmed: false, mirrorDaysCount: totalDays };
    } catch (err) {
      if (!isQuotaError(err)) return { ok: false, trimmed: false, mirrorDaysCount: 0 };
    }
  }
  for (const dayLimit of TRIM_DAY_WINDOWS) {
    const chatLimit = dayLimit >= 90 ? 40 : (dayLimit >= 7 ? 10 : 0);
    const { copy, mirrorDaysCount } = buildTrimmedMirrorCopy(state, fullMeta, dayLimit, chatLimit);
    try {
      window.localStorage.setItem(lsKey, JSON.stringify(copy));
      writeMetaSafe(lsKey, { ...fullMeta, _lsTrimmed: true, mirrorDaysCount });
      return { ok: true, trimmed: true, mirrorDaysCount };
    } catch (err) {
      if (!isQuotaError(err)) return { ok: false, trimmed: false, mirrorDaysCount: 0 };
    }
  }
  return { ok: false, trimmed: false, mirrorDaysCount: 0 };
}

/** Serialize state writes within this tab and across tabs via navigator.locks (graceful fallback). */
export function withWriteLock(fn, { lockName = WRITE_LOCK_NAME } = {}) {
  const prev = inTabLockTail;
  let release;
  inTabLockTail = new Promise((res) => { release = res; });
  return prev.then(async () => {
    try {
      const locks = globalThis.navigator?.locks;
      if (locks && typeof locks.request === 'function') {
        try { return await locks.request(lockName, { mode: 'exclusive' }, () => fn()); }
        catch { return await fn(); }
      }
      return await fn();
    } finally { release(); }
  });
}

function getSyncChannel() {
  if (cachedChannel) return cachedChannel;
  if (typeof globalThis.BroadcastChannel !== 'function') return null;
  try {
    const ch = new globalThis.BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.unref?.();
    return (cachedChannel = ch);
  } catch { return null; }
}

export function broadcastStateUpdated({ stateSeq = 0, updatedAt = Date.now(), daysCount = 0, tabId = getTabId(), source = 'idb' } = {}) {
  const msg = { type: 'state-updated', stateSeq, updatedAt, daysCount, tabId, source, at: Date.now() };
  try { getSyncChannel()?.postMessage(msg); } catch { /* ignore */ }
  if (hasLS()) {
    try { window.localStorage.setItem(STORAGE_NOTIFY_KEY, JSON.stringify(msg)); } catch { /* quota safe */ }
  }
  return msg;
}

export function broadcastWipe({ wipeEpoch = getWipeEpoch(), tabId = getTabId() } = {}) {
  const msg = { type: 'wipe', wipeEpoch, tabId, at: Date.now() };
  try { getSyncChannel()?.postMessage(msg); } catch { /* ignore */ }
  if (hasLS()) {
    try { window.localStorage.setItem(STORAGE_NOTIFY_KEY, JSON.stringify(msg)); } catch { /* quota safe */ }
  }
  return msg;
}

export function subscribeStateUpdates(onUpdate) {
  if (typeof onUpdate !== 'function') return () => {};
  const ownTab = getTabId();
  const seen = new Map();
  let seenWipe = 0;
  const emit = (payload, via) => {
    if (!payload || (payload.type !== 'state-updated' && payload.type !== 'wipe') || (payload.tabId && payload.tabId === ownTab)) return;
    if (payload.type === 'wipe') {
      const ep = Number(payload.wipeEpoch || 0);
      if (ep > 0 && ep <= seenWipe) return;
      if (ep > seenWipe) seenWipe = ep;
      onUpdate({ ...payload, via });
      return;
    }
    const seq = Number(payload.stateSeq || 0);
    if (payload.tabId && seq > 0 && seen.get(payload.tabId) === seq) return;
    if (payload.tabId && seq > 0) seen.set(payload.tabId, seq);
    onUpdate({ ...payload, via });
  };
  const ch = getSyncChannel();
  const onBc = (ev) => emit(ev?.data, 'bc');
  ch?.addEventListener?.('message', onBc);
  const onStorage = (ev) => {
    if (!ev || ev.key !== STORAGE_NOTIFY_KEY || !ev.newValue) return;
    try { emit(JSON.parse(ev.newValue), 'storage'); } catch { /* ignore */ }
  };
  if (hasWindow() && typeof window.addEventListener === 'function') window.addEventListener('storage', onStorage);
  return () => {
    ch?.removeEventListener?.('message', onBc);
    if (hasWindow() && typeof window.removeEventListener === 'function') window.removeEventListener('storage', onStorage);
  };
}

export function closeSyncChannel() {
  if (!cachedChannel) return;
  try { cachedChannel.close(); } catch { /* ignore */ }
  cachedChannel = null;
}
