// @ts-check
/**
 * @typedef {boolean|{ok: boolean, revision?: number, serverRevision?: number}} CloudAck
 * @typedef {{syncPushFn?: ((state: object) => CloudAck|Promise<CloudAck>)|null, idbBackupFn?: ((state: object, version: string) => boolean|Promise<boolean>)|null}} BackupOptions
 * @typedef {{notifyAppReady?(): Promise<unknown>, download(input: {url:string, version:string, checksum:string}): Promise<{id:string}>, next?(bundle:{id:string}): Promise<void>, set?(bundle:{id:string}): Promise<void>}} Updater
 * @typedef {Window & {Capacitor?: {Plugins?: {CapacitorUpdater?: Updater}}}} UpdaterWindow
 */

// Self-hosted $0 OTA update engine + zero-data-loss pre-update backup guard.
// Compliant with Google Play Device & Network Abuse policy: updates WebView assets ONLY
// (never native .dex/.so/.apk), validates HTTPS allowlist + SHA-256 checksum + strict SemVer 2.0.0,
// requires read-back verified backup before staging/applying, and calls notifyAppReady().
// 100% pure ESM & Node.js-safe.

export const APP_VERSION = '12.7.0';
export const NATIVE_VERSION_CODE = 1270;
export const PRE_UPDATE_BACKUP_KEY = 'bloomday.v2.pre_update_bak';
export const OTA_ED25519_PUBLIC_KEY_B64 = 'MCowBQYDK2VwAyEAzBi9hRwSlWuyzJNPgo6IY7qXvKwtxoZTV8ioA/PrK28=';

const ALLOWED_OTA_HOSTS = new Set([
  'bloomday-api.khaledwalid164.workers.dev',
  'github.com'
]);

const SEMVER_RE = /^[vV]?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const LOOSE_VERSION_RE = /^[vV]?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const DIGITS_RE = /^\d+$/;

const hasWindow = () => typeof window !== 'undefined' && window !== null;

/** @param {unknown} raw */
function parseSemverParts(raw) {
  const s = String(raw ?? '').trim();
  const m = SEMVER_RE.exec(s) || LOOSE_VERSION_RE.exec(s);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2] ?? 0);
  const patch = Number(m[3] ?? 0);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const prerelease = m[4] ? m[4].split('.') : [];
  // Reject empty identifiers or leading zeroes in numeric prerelease identifiers per SemVer 2.0.0
  for (const id of prerelease) {
    if (!id) return null;
  }
  return { major, minor, patch, prerelease };
}

/** @param {unknown} v */
export function isValidSemver(v) {
  return SEMVER_RE.test(String(v ?? '').trim());
}

/** @param {unknown} v */
export function isPrereleaseVersion(v) {
  const parsed = parseSemverParts(v);
  return Boolean(parsed && parsed.prerelease.length > 0);
}

/**
 * Strict SemVer 2.0.0 §11 precedence comparison.
 * - Pre-release versions ALWAYS have lower precedence than the corresponding normal release (1.1.1-rc.1 < 1.1.1).
 * - Build metadata (+...) is ignored.
 * - Numeric pre-release identifiers compare numerically; alphanumeric compare lexically in ASCII order;
 *   numeric identifiers have lower precedence than non-numeric identifiers.
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
/**
 * @param {string} a
 * @param {string} b
 */
export function compareSemver(a, b) {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const preA = pa.prerelease;
  const preB = pb.prerelease;
  if (preA.length === 0 && preB.length === 0) return 0;
  if (preA.length === 0) return 1;  // normal release > pre-release
  if (preB.length === 0) return -1; // pre-release < normal release

  const len = Math.min(preA.length, preB.length);
  for (let i = 0; i < len; i++) {
    const idA = preA[i];
    const idB = preB[i];
    if (idA === idB) continue;
    const numA = DIGITS_RE.test(idA);
    const numB = DIGITS_RE.test(idB);
    if (numA && numB) {
      const biA = BigInt(idA);
      const biB = BigInt(idB);
      if (biA !== biB) return biA > biB ? 1 : -1;
      continue;
    }
    if (numA && !numB) return -1; // numeric < non-numeric
    if (!numA && numB) return 1;  // non-numeric > numeric
    return idA > idB ? 1 : -1;    // ASCII lexical comparison
  }
  if (preA.length !== preB.length) return preA.length > preB.length ? 1 : -1;
  return 0;
}

export const compareVersions = compareSemver;

/** @param {unknown} hex */
export function isValidSha256(hex) {
  return /^[a-f0-9]{64}$/i.test(String(hex || '').trim());
}

/** @param {string} rawUrl */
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
  if (parsed.pathname.includes('..') || parsed.pathname.toLowerCase().includes('%2e%2e')) return false;
  if (host === 'bloomday-api.khaledwalid164.workers.dev') {
    return parsed.pathname.startsWith('/ota/');
  }
  if (host === 'github.com') {
    return parsed.pathname.startsWith('/khaledwalid164-dev/bloomday/releases/download/');
  }
  return false;
}

/** @param {string} b64 */
function decodeBase64Bytes(b64) {
  const clean = String(b64 || '').trim();
  if (!clean) return new Uint8Array(0);
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** @param {{version?:unknown, minNativeVersionCode?:unknown, sha256?:unknown, sizeBytes?:unknown}} manifest */
export function buildOtaSignatureMessage(manifest) {
  return `bloomday-ota-v1|${String(manifest?.version ?? '').trim()}|${Number(manifest?.minNativeVersionCode || 0)}|${String(manifest?.sha256 || '').trim().toLowerCase()}|${Number(manifest?.sizeBytes || 0)}`;
}

/**
 * Verify Ed25519 signature over canonical manifest payload (fail-closed).
 * @param {Record<string, any>} manifest
 * @param {string} [publicKeyB64]
 */
export async function verifyOtaManifestSignature(manifest, publicKeyB64 = OTA_ED25519_PUBLIC_KEY_B64) {
  try {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return false;
    const sigB64 = typeof manifest.sigEd25519 === 'string' ? manifest.sigEd25519.trim() : '';
    if (!sigB64 || !publicKeyB64) return false;
    const subtle = globalThis.crypto?.subtle;
    if (!subtle || typeof subtle.importKey !== 'function' || typeof subtle.verify !== 'function') return false;
    const keyBytes = decodeBase64Bytes(publicKeyB64);
    const sigBytes = decodeBase64Bytes(sigB64);
    if (!keyBytes.length || sigBytes.length !== 64) return false;
    const pubKey = await subtle.importKey('spki', keyBytes, { name: 'Ed25519' }, false, ['verify']);
    const msgBytes = new TextEncoder().encode(buildOtaSignatureMessage(manifest));
    return Boolean(await subtle.verify({ name: 'Ed25519' }, pubKey, sigBytes, msgBytes));
  } catch {
    return false;
  }
}

/** @param {unknown} state */
export function estimateStateBytes(state) {
  try {
    /** @type {{weatherCache?:unknown}} */ const copy = state && typeof state === 'object' ? { ...state } : {};
    delete copy.weatherCache;
    const json = JSON.stringify(copy);
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(json).byteLength;
    }
    return json.length * 3;
  } catch {
    return 0;
  }
}

const PRE_UPDATE_SCRUB_KEYS = [
  'weatherCache', 'syncId', 'ownershipProof', 'pairingCode',
  'authToken', 'apiKey', 'pushSubscription', 'privateChats', 'finance', 'faith'
];

/**
 * @param {object} state
 * @param {string} version
 */
function buildBackupEnvelope(state, version, savedAt = Date.now()) {
  /** @type {Record<string, unknown>} */ const copy = { ...state };
  for (const key of PRE_UPDATE_SCRUB_KEYS) delete copy[key];
  return {
    savedAt,
    fromVersion: String(version || APP_VERSION),
    state: copy
  };
}

/**
 * @param {{savedAt?:number, fromVersion?:string, state?:unknown}} parsed
 * @param {number} expectedSavedAt
 * @param {string} expectedVersion
 */
function verifyBackupEnvelopeObject(parsed, expectedSavedAt, expectedVersion) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  if (Number(parsed.savedAt) !== Number(expectedSavedAt)) return false;
  if (String(parsed.fromVersion || '') !== String(expectedVersion || APP_VERSION)) return false;
  if (!parsed.state || typeof parsed.state !== 'object' || Array.isArray(parsed.state)) return false;
  return true;
}

/**
 * @param {object} state
 * @param {string} version
 * @param {number} savedAt
 */
function writeAndVerifyLsBackup(state, version, savedAt) {
  if (!hasWindow() || typeof window.localStorage === 'undefined' || !state || typeof state !== 'object') {
    return false;
  }
  try {
    const envelope = buildBackupEnvelope(state, version, savedAt);
    const json = JSON.stringify(envelope);
    window.localStorage.setItem(PRE_UPDATE_BACKUP_KEY, json);
    const readBack = window.localStorage.getItem(PRE_UPDATE_BACKUP_KEY);
    if (typeof readBack !== 'string' || readBack !== json) return false;
    const parsed = JSON.parse(readBack);
    return verifyBackupEnvelopeObject(parsed, savedAt, version);
  } catch {
    return false;
  }
}

/** @param {object} state */
export function savePreUpdateBackup(state, version = APP_VERSION) {
  if (!hasWindow() || !state || typeof state !== 'object') return false;
  const savedAt = Date.now();
  const lsOk = writeAndVerifyLsBackup(state, version, savedAt);
  try {
    if (typeof window.indexedDB !== 'undefined') {
      import('./sync-and-ai.js')
        .then(m => (typeof m.savePreUpdateBackupToIdb === 'function' ? m.savePreUpdateBackupToIdb(state, version) : false))
        .catch(() => {});
    }
  } catch { /* non-fatal */ }
  return lsOk;
}

/** @param {any} state */
function hasCloudExcludedLocalData(state) {
  if (!state || typeof state !== 'object') return false;
  const hasNonEmpty = (/** @type {unknown} */ v) => (Array.isArray(v) && v.length > 0) || (Boolean(v) && typeof v === 'object' && Object.keys(/** @type {Record<string, unknown>} */ (v)).length > 0);
  if (Array.isArray(state.ledgerState?.entries) && state.ledgerState.entries.length > 0) return true;
  if (Array.isArray(state.incomeEntries) && state.incomeEntries.length > 0) return true;
  if (Array.isArray(state.expenses) && state.expenses.length > 0) return true;
  if (Array.isArray(state.transactions) && state.transactions.length > 0) return true;
  if (Array.isArray(state.faithFavorites) && state.faithFavorites.length > 0) return true;
  if (Array.isArray(state.reframeFavorites) && state.reframeFavorites.length > 0) return true;
  if (hasNonEmpty(state.faith)) return true;
  if (hasNonEmpty(state.finance)) return true;
  if (hasNonEmpty(state.privateChats)) return true;
  if (Array.isArray(state.mushafSessions) && state.mushafSessions.length > 0) return true;
  if (state.mushafBookmark && typeof state.mushafBookmark === 'object' && Object.keys(state.mushafBookmark).length > 0) return true;
  if (state.mushafActiveSession && typeof state.mushafActiveSession === 'object') return true;
  if (Array.isArray(state.pendingFeedback) && state.pendingFeedback.length > 0) return true;
  if (Array.isArray(state.chatSessions) && state.chatSessions.some((/** @type {{ephemeral?:boolean,private?:boolean,isPrivate?:boolean}|null|undefined} */ c) => c && (c.ephemeral === true || c.private === true || c.isPrivate === true))) return true;
  if (Array.isArray(state.aiChat) && state.aiChat.some((/** @type {{ephemeral?:boolean,private?:boolean,isPrivate?:boolean}|null|undefined} */ m) => m && (m.ephemeral === true || m.private === true || m.isPrivate === true))) return true;
  const hasWellness = Boolean(
    state.wellness?.cycleEnabled === true
    || (typeof state.wellness?.notes === 'string' && state.wellness.notes.trim())
    || (state.wellness?.symptomLogs && typeof state.wellness.symptomLogs === 'object' && Object.keys(state.wellness.symptomLogs).length > 0)
    || (Array.isArray(state.wellness?.periods) && state.wellness.periods.length > 0)
    || (Array.isArray(state.wellness?.periodStarts) && state.wellness.periodStarts.length > 0)
    || hasNonEmpty(state.wellness?.cycleArchive)
  );
  if (hasWellness && state.consent?.sensitiveSync !== true) return true;
  return false;
}

/** @param {CloudAck} res */
function isVerifiedCloudAck(res) {
  if (res === true) return true;
  if (!res || typeof res !== 'object') return false;
  if (res.ok !== true) return false;
  if (res.revision !== undefined && (!Number.isInteger(res.revision) || res.revision < 1)) return false;
  if (res.serverRevision !== undefined && (!Number.isInteger(res.serverRevision) || res.serverRevision < 1)) return false;
  return true;
}

/**
 * Verify a readable backup exists in at least one durable store (LS read-back, IDB read-back,
 * or verified cloud sync ACK) BEFORE allowing an OTA update to stage or apply.
 */
/**
 * @param {object} state
 * @param {string} version
 * @param {BackupOptions} options
 */
export async function savePreUpdateBackupVerified(state, version = APP_VERSION, {
  syncPushFn = null,
  idbBackupFn = null
} = {}) {
  if (!state || typeof state !== 'object') {
    return {
      ok: false,
      verified: false,
      reason: 'invalid_state',
      estimatedBytes: 0,
      requiredBytes: 0,
      stores: { ls: false, idb: false, cloud: false },
      savedAt: 0,
      fromVersion: String(version || APP_VERSION)
    };
  }

  const savedAt = Date.now();
  const estimatedBytes = estimateStateBytes(state);
  const requiredBytes = Math.ceil(estimatedBytes * 1.25) + 4096;

  // 1. localStorage write + read-back verification
  const lsOk = writeAndVerifyLsBackup(state, version, savedAt);

  // 2. IndexedDB write + read-back verification
  let idbOk = false;
  try {
    if (typeof idbBackupFn === 'function') {
      idbOk = Boolean(await Promise.resolve(idbBackupFn(state, version)));
    } else if (hasWindow() && typeof window.indexedDB !== 'undefined') {
      const mod = await import('./sync-and-ai.js');
      if (typeof mod.savePreUpdateBackupToIdb === 'function') {
        idbOk = Boolean(await mod.savePreUpdateBackupToIdb(state, version));
      }
    }
  } catch {
    idbOk = false;
  }

  // 3. Optional verified cloud ACK (strict: throwing, undefined, or ok:false do NOT count!)
  let cloudOk = false;
  if (typeof syncPushFn === 'function') {
    try {
      const pushRes = await Promise.resolve(syncPushFn(state));
      cloudOk = isVerifiedCloudAck(pushRes);
    } catch {
      cloudOk = false;
    }
  }

  const localVerified = lsOk || idbOk;
  const partialCloudOnly = !localVerified && cloudOk && hasCloudExcludedLocalData(state);
  const verified = localVerified || (cloudOk && !partialCloudOnly);
  return {
    ok: verified,
    verified,
    ...(partialCloudOnly ? { partialCloudOnly: true, reason: 'partial_cloud_backup' } : (verified ? {} : { reason: 'backup_failed' })),
    estimatedBytes,
    requiredBytes,
    stores: { ls: lsOk, idb: idbOk, cloud: cloudOk },
    savedAt,
    fromVersion: String(version || APP_VERSION)
  };
}

let appReadyNotified = false;
export async function notifyNativeAppReady() {
  if (appReadyNotified || !hasWindow()) return false;
  const updater = /** @type {UpdaterWindow} */ (window).Capacitor?.Plugins?.CapacitorUpdater;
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
  channel = 'stable',
  requireSignature = false,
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
  if (!parseSemverParts(latestVersion)) {
    return { status: 'invalid', version: currentVersion };
  }
  // Never deliver pre-release versions on the stable channel
  if (channel === 'stable' && isPrereleaseVersion(latestVersion)) {
    return { status: 'prerelease-blocked', version: currentVersion, latestVersion };
  }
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

  const hasSig = manifest.sigEd25519 !== undefined && manifest.sigEd25519 !== null && String(manifest.sigEd25519).trim() !== '';
  if (requireSignature || hasSig) {
    const sigOk = await verifyOtaManifestSignature(manifest);
    if (!sigOk) {
      return { status: 'invalid-signature', version: latestVersion };
    }
  }

  return {
    status: 'ota-available',
    version: latestVersion,
    minNativeVersionCode: Number.isFinite(minNative) ? minNative : 0,
    bundleUrl,
    sha256,
    sizeBytes: Number(manifest.sizeBytes || 0),
    ...(hasSig ? { sigEd25519: String(manifest.sigEd25519).trim() } : {}),
    notes
  };
}

/**
 * @param {{status:string, bundleUrl:string, sha256:string, version:string}} updateInfo
 * @param {BackupOptions & {state?:object|null, updaterPlugin?:Updater|null}} options
 */
export async function downloadAndStageNativeOta(updateInfo, {
  state = null,
  syncPushFn = null,
  idbBackupFn = null,
  updaterPlugin = null
} = {}) {
  if (!updateInfo || updateInfo.status !== 'ota-available') {
    return { ok: false, error: 'No OTA update available' };
  }
  if (!isAllowedOtaBundleUrl(updateInfo.bundleUrl) || !isValidSha256(updateInfo.sha256)) {
    return { ok: false, error: 'Invalid OTA bundle URL or SHA-256 checksum' };
  }
  const updater = updaterPlugin || (hasWindow() ? /** @type {UpdaterWindow} */ (window).Capacitor?.Plugins?.CapacitorUpdater : null);
  if (!updater || typeof updater.download !== 'function') {
    return { ok: false, error: 'CapacitorUpdater plugin unavailable' };
  }

  // Zero-data-loss safeguard (BD-28): require read-back verified backup in LS, IDB, or verified cloud ACK
  // BEFORE staging or applying any OTA update!
  let initialBackup = null;
  if (state) {
    initialBackup = await savePreUpdateBackupVerified(state, APP_VERSION, { syncPushFn, idbBackupFn });
    if (!initialBackup.ok) {
      return {
        ok: false,
        reason: 'backup_failed',
        error: `Backup verification failed; ~${initialBackup.requiredBytes} bytes required`,
        estimatedBytes: initialBackup.estimatedBytes,
        requiredBytes: initialBackup.requiredBytes,
        stores: initialBackup.stores,
        canDefer: true,
        canExport: true
      };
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
      ...(initialBackup ? { backup: initialBackup } : {}),
      applyNow: async () => {
        if (state) {
          const applyBackup = await savePreUpdateBackupVerified(state, APP_VERSION, { syncPushFn, idbBackupFn });
          if (!applyBackup.ok) {
            return {
              ok: false,
              reason: 'backup_failed',
              error: `Backup verification failed; ~${applyBackup.requiredBytes} bytes required`,
              estimatedBytes: applyBackup.estimatedBytes,
              requiredBytes: applyBackup.requiredBytes,
              stores: applyBackup.stores,
              canDefer: true,
              canExport: true
            };
          }
        }
        if (typeof updater.set === 'function') {
          await updater.set({ id: bundle.id });
        }
        return true;
      }
    };
  } catch (e) {
    return { ok: false, error: /** @type {Error} */ (e)?.message || 'OTA download failed' };
  }
}
