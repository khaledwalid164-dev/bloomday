// Self-hosted $0 OTA update engine + zero-data-loss pre-update backup guard.
// Compliant with Google Play Device & Network Abuse policy: updates WebView assets ONLY
// (never native .dex/.so/.apk), validates HTTPS allowlist + SHA-256 checksum, delays checks
// until after onboarding, and calls notifyAppReady() for automatic crash rollback.
// 100% pure ESM & Node.js-safe.

export const APP_VERSION = '5.2.0';
export const NATIVE_VERSION_CODE = 520;
export const PRE_UPDATE_BACKUP_KEY = 'bloomday.v2.pre_update_bak';

const ALLOWED_OTA_HOSTS = new Set([
  'bloomday-api.khaledwalid164.workers.dev',
  'github.com',
  'objects.githubusercontent.com'
]);

const hasWindow = () => typeof window !== 'undefined' && window !== null;

export function compareSemver(a, b) {
  const parse = (v) => String(v || '0.0.0')
    .trim()
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .slice(0, 3)
    .map(n => {
      const num = parseInt(n, 10);
      return Number.isFinite(num) && num >= 0 ? num : 0;
    });
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function isValidSha256(hex) {
  return /^[a-f0-9]{64}$/i.test(String(hex || '').trim());
}

export function isAllowedOtaBundleUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_OTA_HOSTS.has(host)) return false;
  if (host === 'bloomday-api.khaledwalid164.workers.dev') {
    return parsed.pathname.startsWith('/ota/');
  }
  if (host === 'github.com') {
    return parsed.pathname.startsWith('/khaledwalid164-dev/bloomday/releases/');
  }
  return true;
}

export function savePreUpdateBackup(state, version = APP_VERSION) {
  if (!hasWindow() || !state || typeof state !== 'object') return false;
  let lsOk = false;
  try {
    const copy = { ...state };
    delete copy.weatherCache;
    window.localStorage.setItem(PRE_UPDATE_BACKUP_KEY, JSON.stringify({
      savedAt: Date.now(),
      fromVersion: version,
      state: copy
    }));
    lsOk = true;
  } catch {
    lsOk = false;
  }
  try {
    if (typeof window.indexedDB !== 'undefined') {
      import('./sync-and-ai.js')
        .then(m => (typeof m.savePreUpdateBackupToIdb === 'function' ? m.savePreUpdateBackupToIdb(state, version) : false))
        .catch(() => {});
    }
  } catch { /* non-fatal */ }
  return lsOk;
}

let appReadyNotified = false;
export async function notifyNativeAppReady() {
  if (appReadyNotified || !hasWindow()) return false;
  const updater = window.Capacitor?.Plugins?.CapacitorUpdater;
  if (!updater || typeof updater.notifyAppReady !== 'function') return false;
  try {
    await updater.notifyAppReady();
    appReadyNotified = true;
    return true;
  } catch {
    return false;
  }
}

export async function checkForAppUpdate({
  apiBase = '',
  currentVersion = APP_VERSION,
  nativeVersionCode = NATIVE_VERSION_CODE,
  onboarded = true,
  fetchImpl = globalThis.fetch
} = {}) {
  // Play Store review safety: never interrupt fresh-install onboarding or review sandboxes.
  if (!onboarded) {
    return { status: 'skipped-onboarding', version: currentVersion };
  }
  if (typeof fetchImpl !== 'function') {
    return { status: 'unavailable', version: currentVersion };
  }
  const base = String(apiBase || '').trim().replace(/\/+$/, '');
  const url = `${base}/api/ota/manifest`;
  let manifest;
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    if (!res || !res.ok) return { status: 'error', version: currentVersion };
    manifest = await res.json();
  } catch {
    return { status: 'offline', version: currentVersion };
  }

  if (!manifest || typeof manifest !== 'object' || Number(manifest.schema) !== 1 || !manifest.version) {
    return { status: 'invalid', version: currentVersion };
  }
  const latestVersion = String(manifest.version).trim();
  if (compareSemver(latestVersion, currentVersion) <= 0) {
    return { status: 'up-to-date', version: currentVersion, latestVersion };
  }

  const minNative = Number(manifest.minNativeVersionCode || 0);
  const notes = manifest.notes && typeof manifest.notes === 'object' ? manifest.notes : { ar: '', en: '' };
  if (Number.isFinite(minNative) && minNative > Number(nativeVersionCode || 0)) {
    return {
      status: 'native-update-required',
      version: latestVersion,
      minNativeVersionCode: minNative,
      releaseUrl: typeof manifest.releaseUrl === 'string' && /^https:\/\//i.test(manifest.releaseUrl)
        ? manifest.releaseUrl
        : 'https://github.com/khaledwalid164-dev/bloomday/releases/latest',
      notes
    };
  }

  const bundleUrl = String(manifest.bundleUrl || '').trim();
  const sha256 = String(manifest.sha256 || '').trim().toLowerCase();
  if (!isAllowedOtaBundleUrl(bundleUrl) || !isValidSha256(sha256)) {
    return { status: 'invalid-bundle', version: latestVersion };
  }

  return {
    status: 'ota-available',
    version: latestVersion,
    bundleUrl,
    sha256,
    sizeBytes: Number(manifest.sizeBytes || 0),
    notes
  };
}

export async function downloadAndStageNativeOta(updateInfo, {
  state = null,
  syncPushFn = null,
  updaterPlugin = null
} = {}) {
  if (!updateInfo || updateInfo.status !== 'ota-available') {
    return { ok: false, error: 'No OTA update available' };
  }
  if (!isAllowedOtaBundleUrl(updateInfo.bundleUrl) || !isValidSha256(updateInfo.sha256)) {
    return { ok: false, error: 'Invalid OTA bundle URL or SHA-256 checksum' };
  }
  const updater = updaterPlugin || (hasWindow() ? window.Capacitor?.Plugins?.CapacitorUpdater : null);
  if (!updater || typeof updater.download !== 'function') {
    return { ok: false, error: 'CapacitorUpdater plugin unavailable' };
  }

  // Zero-data-loss safeguard: snapshot local state + best-effort cloud push BEFORE staging
  if (state) {
    savePreUpdateBackup(state, APP_VERSION);
    if (typeof syncPushFn === 'function') {
      try { await Promise.resolve(syncPushFn(state)); } catch { /* offline safe */ }
    }
  }

  try {
    const bundle = await updater.download({
      url: updateInfo.bundleUrl,
      version: updateInfo.version,
      checksum: updateInfo.sha256
    });
    if (!bundle || !bundle.id) {
      return { ok: false, error: 'Download returned empty bundle' };
    }
    if (typeof updater.next === 'function') {
      await updater.next({ id: bundle.id });
    }
    return {
      ok: true,
      version: updateInfo.version,
      bundleId: bundle.id,
      applyNow: async () => {
        if (state) {
          savePreUpdateBackup(state, APP_VERSION);
          if (typeof syncPushFn === 'function') {
            try { await Promise.resolve(syncPushFn(state)); } catch { /* offline safe */ }
          }
        }
        if (typeof updater.set === 'function') {
          await updater.set({ id: bundle.id });
        }
        return true;
      }
    };
  } catch (e) {
    return { ok: false, error: e?.message || 'OTA download failed' };
  }
}
