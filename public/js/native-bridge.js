// @ts-check
/**
 * @typedef {Event & {prompt(): void, userChoice: Promise<{outcome: string}>}} InstallPrompt
 * @typedef {{on?: {hour?: number, minute?: number}, at?: Date|string, allowWhileIdle?: boolean}} Schedule
 * @typedef {{id?: string|number, key?: string, module?: string, enabled?: boolean, privacyMode?: boolean, private?: boolean, sensitive?: boolean, notificationId?: number, schedule?: Schedule, time?: string, body?: string, label?: Record<string,string>, title?: string, notifTitle?: string, extra?: Record<string,unknown>}} Reminder
 * @typedef {Reminder[]|{notifications: Reminder[]}|null} Pending
 * @typedef {() => Promise<{display: string}>} PermissionCheck
 * @typedef {{cancel?(input: {notifications: {id:number}[]}): Promise<void>, schedule?(input: {notifications: Reminder[]}): Promise<void>, getPending?(): Promise<Pending>, checkPermissions?: PermissionCheck, requestPermissions?: PermissionCheck}} NotificationPlugin
 * @typedef {{plugin?: NotificationPlugin, module?: string, lang?: string, reason?: string, privacyMode?: boolean, tz?: string, scopeToModule?: boolean, forceReschedule?: boolean, requestPermission?: boolean}} NotificationOptions
 * @typedef {{writeFile?(opts:{path:string,data:string,directory:string,recursive?:boolean}):Promise<{uri?:string}>,getUri?(opts:{path:string,directory:string}):Promise<{uri?:string}>}} FilesystemPlugin
 * @typedef {{share?(opts:{title?:string,text?:string,url?:string,files?:string[],dialogTitle?:string}):Promise<{activityType?:string}>}} SharePlugin
 * @typedef {Window & {Capacitor?: {isNativePlatform?(): boolean, Plugins?: {LocalNotifications?: NotificationPlugin, Filesystem?: FilesystemPlugin, Share?: SharePlugin}}}} NativeWindow
 */

// Lightweight native app wrapper bridge (Capacitor Android/iOS + Web PWA Install prompt).
// Zero runtime dependencies; 100% Node.js-safe.
// Implements namespaced notification ID reconciliation (BD-26, X15) and lock-screen privacy masking.

export const BD_NOTIF_RANGE_START = 100000;
export const BD_NOTIF_RANGE_END = 199999;

export const BD_NOTIF_SUBRANGES = Object.freeze({
  reminders: Object.freeze({ start: 100000, end: 119999 }),
  habits: Object.freeze({ start: 120000, end: 139999 }),
  study: Object.freeze({ start: 140000, end: 159999 }),
  timers: Object.freeze({ start: 160000, end: 179999 }),
  capsule: Object.freeze({ start: 180000, end: 199999 })
});

const SENSITIVE_MODULES = new Set(['capsule', 'cycle', 'wellness', 'private']);

/** @type {InstallPrompt|null} */
let deferredPrompt = null;
/** @type {Set<(available:boolean)=>void>} */
const installListeners = new Set();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = /** @type {InstallPrompt} */ (e);
    installListeners.forEach((fn) => {
      try { fn(true); } catch { /* ignore */ }
    });
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installListeners.forEach((fn) => {
      try { fn(false); } catch { /* ignore */ }
    });
  });
}

/** @param {(available:boolean)=>void} fn */
export function onInstallAvailabilityChange(fn) {
  if (typeof fn !== 'function') return () => {};
  installListeners.add(fn);
  return () => installListeners.delete(fn);
}

/** @typedef {{remove:()=>void|Promise<void>}} BackSubscription */
/** @typedef {Window & {__bloomHandleBack?:()=>boolean|string, Capacitor?:{Plugins?:{App?:{addListener?:(event:'backButton', callback:()=>boolean)=>BackSubscription|Promise<BackSubscription>}}}}} BackHost */

/** @type {(()=>void)|undefined} */
let releaseBack;

/**
 * Accept synchronous navigation actions or an explicit handled boolean.
 * @param {()=>boolean|string} handler
 */
export function bindNativeBackButton(handler) {
  if (typeof window === 'undefined') return () => {};
  releaseBack?.();
  const host = /** @type {BackHost} */ (window);
  const previous = host.__bloomHandleBack;
  const back = () => {
    if (host.__bloomHandleBack !== back) return false;
    try {
      const action = handler();
      // Android's WebView callback compares the serialized result to "true".
      return isNativeApp() ? Boolean(action) : action;
    } catch { return false; }
  };
  host.__bloomHandleBack = back;
  /** @type {Promise<BackSubscription|undefined>|undefined} */
  let listener;
  try {
    listener = Promise.resolve(host.Capacitor?.Plugins?.App?.addListener?.('backButton', () => Boolean(back())))
      .catch(() => undefined);
  } catch { /* The direct WebView hook also works without the App plugin. */ }
  const dispose = () => {
    if (releaseBack !== dispose) return;
    releaseBack = undefined;
    if (host.__bloomHandleBack === back) {
      if (previous) host.__bloomHandleBack = previous;
      else delete host.__bloomHandleBack;
    }
    void listener?.then(sub => sub?.remove()).catch(() => {});
  };
  releaseBack = dispose;
  return dispose;
}

export function isNativeApp() {
  try {
    return typeof window !== 'undefined' && Boolean(/** @type {NativeWindow} */ (window).Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function isStandaloneApp() {
  try {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.matchMedia?.('(display-mode: standalone)')?.matches
      || /** @type {Navigator & {standalone?:boolean}} */ (window.navigator)?.standalone === true
      || isNativeApp()
    );
  } catch {
    return false;
  }
}

export function isIOS() {
  try {
    if (typeof navigator === 'undefined') return false;
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

export function canInstallPWA() {
  return Boolean(deferredPrompt) || (isIOS() && !isStandaloneApp());
}

export async function promptInstallPWA() {
  if (deferredPrompt) {
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPrompt = null;
      installListeners.forEach((fn) => {
        try { fn(false); } catch { /* ignore */ }
      });
      return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch {
      return 'dismissed';
    }
  }
  if (isIOS() && !isStandaloneApp()) return 'ios-guide';
  return 'unavailable';
}

/** @param {unknown} id */
export function isOwnedNotificationId(id) {
  const num = Number(id);
  return Number.isInteger(num) && num >= BD_NOTIF_RANGE_START && num <= BD_NOTIF_RANGE_END;
}

export function getModuleRange(moduleName = 'reminders') {
  const key = String(moduleName || 'reminders').toLowerCase();
  return BD_NOTIF_SUBRANGES[/** @type {keyof typeof BD_NOTIF_SUBRANGES} */ (key)] || BD_NOTIF_SUBRANGES.reminders;
}

/** @param {string} str */
function fnv1a32(str) {
  let hash = 0x811c9dc5;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** @param {string|number} itemKey */
export function stableNotificationId(moduleName = 'reminders', itemKey = '', fallbackIndex = 0) {
  if (isOwnedNotificationId(itemKey)) return Number(itemKey);
  const range = getModuleRange(moduleName);
  const span = range.end - range.start + 1;
  const key = `${String(moduleName || 'reminders')}:${String(itemKey || `idx_${fallbackIndex}`)}`;
  return range.start + (fnv1a32(key) % span);
}

/** @param {string} timeStr */
function parseHourMinute(timeStr) {
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function neutralLockScreenCopy(lang = 'ar') {
  return lang === 'en'
    ? { title: 'BloomDay', body: 'You have a private reminder.' }
    : { title: 'BloomDay', body: 'لديكِ تذكير خاص.' };
}

/**
 * @param {Reminder} item
 * @param {NotificationOptions} options
 */
export function buildOwnedNotification(item, options = {}, index = 0) {
  if (!item || item.enabled === false) return null;
  const lang = options.lang === 'en' ? 'en' : 'ar';
  const moduleName = String(item.module || options.module || 'reminders').toLowerCase();
  const explicitPrivacyOff = options.privacyMode === false || (options.privacyMode === undefined && item.privacyMode === false);
  const isSensitive = Boolean(
    options.privacyMode === true
    || item.privacyMode === true
    || item.sensitive
    || item.private
    || SENSITIVE_MODULES.has(moduleName)
    || !explicitPrivacyOff
  );

  let id = null;
  if (isOwnedNotificationId(item.notificationId)) {
    id = Number(item.notificationId);
  } else if (isOwnedNotificationId(item.id)) {
    id = Number(item.id);
  } else {
    id = stableNotificationId(moduleName, item.id ?? item.key ?? item.time ?? index, index);
  }

  let schedule = item.schedule || null;
  if (!schedule && item.time) {
    const hm = parseHourMinute(item.time);
    if (!hm) return null;
    schedule = { on: { hour: hm.hour, minute: hm.minute }, allowWhileIdle: true };
  }
  if (!schedule) return null;

  const rawBody = (typeof item.body === 'string' && item.body)
    || item.label?.[lang]
    || item.title
    || (lang === 'en' ? 'Gentle BloomDay check-in' : 'تذكير لطيف من المساعد');
  const rawTitle = (typeof item.notifTitle === 'string' && item.notifTitle)
    || (typeof item.title === 'string' && item.body ? item.title : '')
    || (lang === 'en' ? 'BloomDay' : 'المساعد');

  const copy = isSensitive
    ? neutralLockScreenCopy(lang)
    : { title: rawTitle, body: rawBody };

  return {
    id,
    title: copy.title,
    body: copy.body,
    schedule,
    extra: {
      ...(item.extra && typeof item.extra === 'object' ? item.extra : {}),
      bloomOwned: true,
      module: moduleName,
      itemId: item.id !== undefined ? String(item.id) : String(id),
      privacyMasked: isSensitive,
      locale: lang,
      ...(options.tz ? { tz: String(options.tz) } : {})
    }
  };
}

/** @param {Pending} existingPending */
function extractPendingList(existingPending) {
  if (Array.isArray(existingPending)) return existingPending;
  if (Array.isArray(existingPending?.notifications)) return existingPending.notifications;
  return [];
}

/** @param {Reminder} n */
function signatureForNotification(n) {
  const on = n?.schedule?.on || {};
  const at = n?.schedule?.at ? String(n.schedule.at) : '';
  return JSON.stringify({
    h: on.hour ?? null,
    m: on.minute ?? null,
    at,
    title: n?.title ?? '',
    body: n?.body ?? '',
    masked: Boolean(n?.extra?.privacyMasked),
    locale: n?.extra?.locale ?? '',
    tz: n?.extra?.tz ?? ''
  });
}

/**
 * @param {number} id
 * @param {NotificationOptions} options
 */
function isInScope(id, options = {}) {
  if (!isOwnedNotificationId(id)) return false;
  if (options.scopeToModule && options.module) {
    const r = getModuleRange(options.module);
    return Number(id) >= r.start && Number(id) <= r.end;
  }
  return true;
}

/**
 * Diffs desired BloomDay notifications against existing pending system notifications.
 * Strictly cancels ONLY stale/changed IDs inside [100000..199999] (never cancelAll,
 * never touches foreign module notification IDs such as 88).
 */
/**
 * @param {Reminder[]} desiredItems
 * @param {Pending} existingPending
 * @param {NotificationPlugin|null} plugin
 * @param {NotificationOptions} options
 */
export async function reconcileOwnedNotifications(desiredItems = [], existingPending = [], plugin = null, options = {}) {
  const items = Array.isArray(desiredItems) ? desiredItems : [];
  const pendingList = extractPendingList(existingPending);

  const desiredMap = new Map();
  items.forEach((item, idx) => {
    const built = buildOwnedNotification(item, options, idx);
    if (!built) return;
    // Collision guard inside the module's subrange
    if (desiredMap.has(built.id)) {
      const range = getModuleRange(built.extra.module);
      let candidate = built.id;
      const maxSteps = range.end - range.start + 1;
      for (let step = 1; step < maxSteps; step++) {
        candidate = range.start + ((built.id - range.start + step) % maxSteps);
        if (!desiredMap.has(candidate)) {
          built.id = candidate;
          break;
        }
      }
    }
    desiredMap.set(built.id, built);
  });

  const existingOwnedMap = new Map();
  const preservedForeignIds = [];
  for (const p of pendingList) {
    const numId = Number(p?.id);
    if (!Number.isInteger(numId)) continue;
    if (isOwnedNotificationId(numId)) {
      if (isInScope(numId, options)) {
        existingOwnedMap.set(numId, p);
      }
    } else {
      preservedForeignIds.push(numId);
    }
  }

  const toCancel = [];
  const toSchedule = [];

  // Stale owned IDs (deleted/disabled) or owned IDs whose schedule/copy/locale/TZ changed
  for (const [id, existing] of existingOwnedMap.entries()) {
    const desired = desiredMap.get(id);
    if (!desired) {
      toCancel.push({ id });
    } else if (options.forceReschedule || signatureForNotification(existing) !== signatureForNotification(desired)) {
      toCancel.push({ id });
      toSchedule.push(desired);
    }
  }

  // Brand-new desired owned IDs not currently pending
  for (const [id, desired] of desiredMap.entries()) {
    if (!existingOwnedMap.has(id)) {
      toSchedule.push(desired);
    }
  }

  try {
    if (toCancel.length && plugin?.cancel) {
      await plugin.cancel({ notifications: toCancel });
    }
    if (toSchedule.length && plugin?.schedule) {
      await plugin.schedule({ notifications: toSchedule });
    }
    return {
      ok: true,
      scheduledIds: toSchedule.map((n) => n.id),
      cancelledIds: toCancel.map((n) => n.id),
      activeIds: Array.from(desiredMap.keys()),
      preservedForeignIds,
      reason: options.reason || 'reconcile'
    };
  } catch (err) {
    return {
      ok: false,
      scheduledIds: [],
      cancelledIds: [],
      activeIds: [],
      preservedForeignIds,
      reason: options.reason || 'reconcile',
      error: String(/** @type {Error} */ (err)?.message || err || 'reconcile-failed')
    };
  }
}

/**
 * @param {Reminder[]} reminders
 * @param {NotificationOptions} opts
 */
export async function scheduleNativeReminders(reminders = [], lang = 'ar', opts = {}) {
  const plugin = opts.plugin || (isNativeApp() ? /** @type {NativeWindow} */ (window).Capacitor?.Plugins?.LocalNotifications : null);
  if (!plugin) return false;
  try {
    const enabled = (Array.isArray(reminders) ? reminders : []).filter((r) => r && r.enabled !== false && (r.time || r.schedule));
    // BD-26: Do not prompt for notification permission merely because a list exists or is empty.
    if (enabled.length > 0 && opts.requestPermission !== false) {
      if (plugin.checkPermissions) {
        const current = await plugin.checkPermissions().catch(() => null);
        if (current?.display === 'granted') {
          // already granted
        } else if (plugin.requestPermissions) {
          const perm = await plugin.requestPermissions();
          if (perm?.display && perm.display !== 'granted') return false;
        }
      } else if (plugin.requestPermissions) {
        const perm = await plugin.requestPermissions();
        if (perm?.display && perm.display !== 'granted') return false;
      }
    } else if (plugin.checkPermissions) {
      const current = await plugin.checkPermissions().catch(() => null);
      if (current?.display && current.display !== 'granted') {
        // Still attempt cancellation of stale owned reminders without prompting if supported.
        const pendingOnly = await plugin.getPending?.().catch(() => null);
        const res = await reconcileOwnedNotifications([], pendingOnly, plugin, { ...opts, lang, module: opts.module || 'reminders' });
        return res.ok;
      }
    }

    const pending = await plugin.getPending?.().catch(() => null);
    const result = await reconcileOwnedNotifications(enabled, pending, plugin, {
      ...opts,
      lang,
      module: opts.module || 'reminders'
    });
    return result.ok;
  } catch {
    return false;
  }
}

/**
 * @param {string} event
 * @param {Reminder[]} items
 * @param {NotificationOptions} opts
 */
export async function reconcileOnLifecycleEvent(event, items = [], lang = 'ar', opts = {}) {
  const allowed = new Set(['add', 'edit', 'delete', 'restore', 'locale', 'tz', 'boot']);
  const reason = allowed.has(event) ? event : 'reconcile';
  const forceReschedule = reason === 'restore' || reason === 'locale' || reason === 'tz' || reason === 'boot';
  return scheduleNativeReminders(items, lang, { ...opts, reason, forceReschedule });
}

/** @param {unknown} raw */
function sanitizeNativeFilename(raw, fallback = 'BloomDay-Planner.pdf') {
  const cleaned = String(raw || '').trim().replace(/^.*[\\/]/, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : fallback;
}

/** @param {string} raw */
function stripDataUrlBase64(raw) {
  return String(raw || '').trim().replace(/^data:[^;,]+;base64,/i, '').replace(/\s+/g, '');
}

/**
 * Writes base64 data to the first permitted Capacitor Filesystem directory and resolves a shareable URI.
 * @param {FilesystemPlugin} fs
 * @param {string} safeName
 * @param {string} data
 * @param {string[]} dirs
 */
async function writeToFirstAvailableDir(fs, safeName, data, dirs) {
  /** @type {unknown} */ let lastErr = null;
  for (const directory of dirs) {
    try {
      const res = await fs.writeFile?.({ path: safeName, data, directory, recursive: true });
      let uri = res?.uri || '';
      if (!uri && fs.getUri) {
        const resolved = await fs.getUri({ path: safeName, directory }).catch(() => null);
        uri = resolved?.uri || '';
      }
      return { ok: true, uri, directory };
    } catch (err) {
      lastErr = err;
    }
  }
  return { ok: false, error: String(/** @type {Error} */ (lastErr)?.message || lastErr || 'Native file write failed') };
}

/**
 * Safely saves a base64 file using Capacitor Filesystem when present (no crash in browsers/PWA).
 * Falls back cleanly from DOCUMENTS to CACHE to DATA on Android/iOS scoped storage restrictions.
 * @param {{filename?:string, base64?:string, mimeType?:string}} [opts]
 */
export async function saveFileNative({ filename = 'BloomDay-Planner.pdf', base64 = '', mimeType = 'application/pdf' } = {}) {
  if (typeof window === 'undefined') return { ok: false, unavailable: true, error: 'Window unavailable' };
  const fs = /** @type {NativeWindow} */ (window).Capacitor?.Plugins?.Filesystem;
  if (!fs?.writeFile) return { ok: false, unavailable: true, error: 'Filesystem plugin unavailable' };
  const safeName = sanitizeNativeFilename(filename);
  const data = stripDataUrlBase64(base64);
  if (!data) return { ok: false, error: 'Missing file data' };
  const written = await writeToFirstAvailableDir(fs, safeName, data, ['DOCUMENTS', 'CACHE', 'DATA']);
  if (written.ok) return { ok: true, uri: written.uri || '', path: safeName, directory: written.directory, mimeType };
  return { ok: false, error: written.error || 'Native file save failed' };
}

/**
 * Safely writes a file to CACHE (or DATA fallback) and opens the native Capacitor Share sheet.
 * @param {{filename?:string, base64?:string, mimeType?:string, title?:string, text?:string}} [opts]
 */
export async function shareFileNative({ filename = 'BloomDay-Planner.pdf', base64 = '', mimeType = 'application/pdf', title = 'BloomDay Planner', text = '' } = {}) {
  if (typeof window === 'undefined') return { ok: false, unavailable: true, error: 'Window unavailable' };
  const plugins = /** @type {NativeWindow} */ (window).Capacitor?.Plugins;
  const fs = plugins?.Filesystem;
  const share = plugins?.Share;
  if (!fs?.writeFile || !share?.share) return { ok: false, unavailable: true, error: 'Share/Filesystem plugin unavailable' };
  const safeName = sanitizeNativeFilename(filename);
  const data = stripDataUrlBase64(base64);
  if (!data) return { ok: false, error: 'Missing file data' };
  const written = await writeToFirstAvailableDir(fs, safeName, data, ['CACHE', 'DATA']);
  if (!written.ok) return { ok: false, error: written.error || 'Native file write failed' };
  const uri = written.uri || '';
  try {
    await share.share({ title, text, url: uri || undefined, files: uri ? [uri] : undefined, dialogTitle: title });
    return { ok: true, uri, path: safeName, directory: written.directory, mimeType };
  } catch (err) {
    const msg = String(/** @type {Error} */ (err)?.message || err || 'Native share failed');
    if (/** @type {Error} */ (err)?.name === 'AbortError' || /cancel/i.test(msg)) {
      return { ok: true, cancelled: true, uri, path: safeName, directory: written.directory, mimeType };
    }
    return { ok: false, error: msg };
  }
}

/** @param {string} base64String */
export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
