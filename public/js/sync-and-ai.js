import { sanitizeStudyNotebooks } from './study.js';
import { getFeatureFlags, isOutboundAllowed } from './feature-flags.js';
import {
  LS_KEY, LEGACY_LS_KEY, PRE_UPDATE_LS_KEY, SENSITIVE_LS_KEY, OUTBOX_LS_KEY,
  DELETE_RECEIPT_LS_KEY, PENDING_DELETE_LS_KEY, OWNERSHIP_PROOF_LS_KEY,
  WRITE_FREEZE_LS_KEY, REVOCATION_EPOCH_LS_KEY,
  IDB_NAME, IDB_STORE, IDB_STATE_KEY, IDB_PRE_UPDATE_KEY, IDB_SENSITIVE_KEY, IDB_OUTBOX_KEY,
  SYNC_CHARSET, UNSAFE_KEYS, SENSITIVE_ENTITY_TYPES,
  MAX_OUTBOX_BATCH_OPS, MAX_OUTBOX_BATCH_BYTES, SENSITIVE_CATEGORIES, DEFAULT_SYNC_STATE,
  RETENTION_TABLE, TOOL_CONTEXT_ALLOWLIST, ALL_SAFE_SYNC_FIELDS, FORBIDDEN_EXPORT_KEYS,
  hasWindow, hasLS, hasIDB, readLsJson, writeLsJson, removeLsKey,
  isWriteFrozen, setWriteFrozen, checkOutboundGate,
  stripUnsafeObjectKeys, utf8ByteLength, deepClone, randomToken, shortId,
  normTopic, matchesForgotten, canonicalString, compareCodeUnits, compareRecords,
  recordTextValue, addConflict, generateSyncId, normalizeSyncId, isValidSyncId,
  isValidCandidateStateShape, isSensitiveMessage, getApiBase,
} from './sync-utils.js';
import {
  SYNC_CHANNEL_NAME, WRITE_LOCK_NAME, LS_META_KEY, IDB_META_KEY, STORAGE_NOTIFY_KEY,
  WIPE_EPOCH_LS_KEY, IDB_WIPE_EPOCH_KEY, getWipeEpoch, getLoadedWipeEpoch, setLoadedWipeEpoch, bumpWipeEpoch,
  getTabId, countStateDays, buildLocalStateMeta, readLsMirrorMeta,
  writeLsMirrorWithTrim, withWriteLock, broadcastStateUpdated, broadcastWipe, subscribeStateUpdates, closeSyncChannel,
} from './storage-lock.js';
import { mergeStates, mergeVaultStatesNonDestructive } from './sync-merge.js';
export {
  MAX_OUTBOX_BATCH_OPS, MAX_OUTBOX_BATCH_BYTES, SENSITIVE_CATEGORIES, DEFAULT_SYNC_STATE,
  RETENTION_TABLE, TOOL_CONTEXT_ALLOWLIST,
  isWriteFrozen, setWriteFrozen,
  stripUnsafeObjectKeys, canonicalString, generateSyncId, normalizeSyncId, isValidSyncId, getApiBase,
} from './sync-utils.js';
export {
  SYNC_CHANNEL_NAME, WRITE_LOCK_NAME, LS_META_KEY, IDB_META_KEY, STORAGE_NOTIFY_KEY,
  WIPE_EPOCH_LS_KEY, IDB_WIPE_EPOCH_KEY, getWipeEpoch, getLoadedWipeEpoch, setLoadedWipeEpoch, bumpWipeEpoch,
  getTabId, countStateDays, withWriteLock, broadcastStateUpdated, broadcastWipe, subscribeStateUpdates, closeSyncChannel,
} from './storage-lock.js';
export * from './sync-merge.js';
export * from './ai-memory-privacy.js';

// Sync ID, isolated sensitive storage, durable op-log outbox, strict ACK verification,
// commutative/associative/idempotent merge, staged device linking, watermarked tombstone GC,
// hard-delete vs category do-not-learn, strict multi-session AI isolation, minimal per-tool context,
// and wipe-vs-global-erase lifecycle for BloomDay.
// 100% Node.js-safe (all browser globals guarded).

import { encryptVaultPayload, decryptVaultPayload, pushChunkedVaultEnvelope } from './vault-crypto.js';
export * from './vault-crypto.js';

export const CONTINUITY_STATES = Object.freeze({
  saved_local: { ar: 'اتحفظ على الجهاز', en: 'Saved on this device' },
  waiting_sync: { ar: 'في انتظار المزامنة', en: 'Waiting to sync' },
  synced: { ar: 'تمت المزامنة • الوقت', en: 'Synced • time' },
  needs_review: { ar: 'في تعديلين محتاجين مراجعتك', en: 'Two edits need review' },
  storage_full: { ar: 'التغيير لم يُحفظ. راجعي المساحة', en: 'Change not saved. Check storage' },
  attachment_pending: { ar: 'النص محفوظ، الصورة لسه بترفع', en: 'Text saved. Photo pending' },
  verified_backup: { ar: 'آخر نسخة تم التحقق منها • التاريخ', en: 'Last verified backup • date' }
});

export const CONFLICT_MESSAGES = Object.freeze(CONTINUITY_STATES.needs_review);
export const ALLOWED_TELEMETRY_SECTIONS = Object.freeze(['today', 'habits', 'weekly', 'space', 'study', 'companion', 'kitchen', 'money', 'travel', 'style', 'play', 'printable',
  'ach', 'fx', 'outfit', 'palettes', 'ideas', 'roadmap', 'customize']);
function telemetryFields(input) {
  const sectionSeconds = {};
  for (const key of ALLOWED_TELEMETRY_SECTIONS) {
    const value = input.sectionSeconds?.[key];
    if (Number.isFinite(value)) sectionSeconds[key] = Math.min(2147483647, Math.max(0, Math.trunc(value)));
  }
  const sectionDeltaSeconds = {};
  if (input.sectionDeltaSeconds && typeof input.sectionDeltaSeconds === 'object' && !Array.isArray(input.sectionDeltaSeconds)) {
    for (const key of ALLOWED_TELEMETRY_SECTIONS) {
      const value = input.sectionDeltaSeconds[key];
      if (Number.isFinite(value) && value > 0) sectionDeltaSeconds[key] = Math.min(2147483647, Math.trunc(value));
    }
  }
  const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
  const version = text(input.appVersion, 32);
  const sessionId = text(input.sessionId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    countryCode: text(input.countryCode, 8).toUpperCase().replace(/[^A-Z0-9-]/g, ''),
    sectionSeconds,
    ...(Object.keys(sectionDeltaSeconds).length ? { sectionDeltaSeconds } : {}),
    ...(sessionId ? { sessionId } : {}),
    isOnline: input.isOnline === true,
    platform: ['web', 'android', 'ios', 'windows'].includes(input.platform) ? input.platform : 'web',
    appVersion: /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(version) ? version : '7.0.0',
    lang: input.lang === 'en' ? 'en' : 'ar'
  };
}

// Reuse the legacy database lookup hash without transmitting the PBKDF2 password.
async function vaultAddress(id) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizeSyncId(id)));
  return 'sha256:' + Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
function syncAuthHeaders(syncId, opts = {}, headerId = syncId) {
  const proof = opts?.ownershipProof || getOwnershipProof({ createIfMissing: false, pairingCode: syncId });
  return { ...(opts?.headers || {}), 'X-Bloom-Sync-Id': headerId, ...(proof ? { 'X-Bloom-Ownership-Proof': proof } : {}) };
}

async function vaultRequest(url, opts, payload) {
  const body = payload && JSON.stringify(payload);
  const reqHeaders = {
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(opts?.headers && typeof opts.headers === 'object' ? opts.headers : {}),
  };
  const response = await (opts.fetchImpl || globalThis.fetch)(url, {
    method: body ? 'POST' : 'GET', cache: 'no-store', redirect: 'error',
    signal: opts.signal || AbortSignal.timeout?.(15000),
    ...(Object.keys(reqHeaders).length ? { headers: reqHeaders } : {}),
    ...(body ? { body,
      keepalive: opts.keepalive === true && new TextEncoder().encode(body).length <= 65536 } : {})
  });
  if (response.status === 304) {
    return { ok: true, status: 304, notModified: true };
  }
  if (response.status === 409 && url.endsWith('/api/vault/push')) {
    let data;
    try { data = await response.json(); } catch { /* A bodyless 409 is still a conflict. */ }
    return { ok: false, status: 409, conflict: true,
      serverRevision: data?.serverRevision ?? data?.revision ?? null,
      serverUpdatedAt: data?.serverUpdatedAt ?? data?.updatedAt ?? null };
  }
  const data = await response.json();
  return response.ok && data?.ok === true ? data :
    { ok: false, status: response.status, revoked: response.status === 410, error: data?.error || 'Request failed' };
}

const NON_SENSITIVE_EXCLUDED_VAULT_KEYS = Object.freeze([
  'syncId', 'ownershipProof', 'pairingCode', 'authToken', 'apiKey', 'pushSubscription',
  'weatherCache', 'localOnly', 'consent', 'tempChat', 'reportedAiOutputs',
  'pendingComplaints', 'complaints', 'expenses', 'income', 'incomeEntries',
  'transactions', 'faithFavorites', 'reframeFavorites', 'faith', 'finance', 'privateChats'
]);

function pickWellnessCycleOnly(wellness) {
  if (!wellness || typeof wellness !== 'object' || Array.isArray(wellness)) return null;
  const out = {};
  for (const [k, v] of Object.entries(wellness)) {
    if (k.startsWith('cycle') || k === 'periodStarts' || k === 'periodLength' || k === 'symptomLogs' || k === 'shareCycleWithAi') {
      out[k] = deepClone(v);
    }
  }
  return Object.keys(out).length ? out : null;
}

function buildEncryptedVaultSnapshot(state, consent, opts = {}) {
  const includeSensitive = consent?.sensitiveSync === true && state?.consent?.sensitiveSync !== false && state?.wellness?.cycleEnabled === true;
  const snapshot = buildSafeSyncPayload(state, { sensitiveSync: includeSensitive });
  for (const key of NON_SENSITIVE_EXCLUDED_VAULT_KEYS) delete snapshot[key];
  delete snapshot.sensitiveState;
  if (includeSensitive) {
    const cycleWellness = pickWellnessCycleOnly(state?.wellness) || pickWellnessCycleOnly(opts?.sensitiveState?.wellness);
    if (cycleWellness) snapshot.wellness = cycleWellness;
  } else {
    delete snapshot.wellness;
    for (const k of Object.keys(snapshot)) {
      if (k.startsWith('cycle')) delete snapshot[k];
    }
    if (snapshot.printable && typeof snapshot.printable === 'object') delete snapshot.printable.includeCycle;
  }
  return { snapshot, includeSensitive };
}

/** Transparent gzip compression helper (prefix `'gz:'`, safe fallback to raw JSON when unsupported). */
export async function compressVaultJson(payloadOrJson) {
  const json = typeof payloadOrJson === 'string' ? payloadOrJson : JSON.stringify(payloadOrJson);
  if (typeof globalThis.CompressionStream !== 'function' || typeof globalThis.Blob !== 'function' || typeof globalThis.Response !== 'function') {
    return json;
  }
  try {
    const ab = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    const bytes = new Uint8Array(ab);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return `gz:${btoa(bin)}`;
  } catch {
    return json;
  }
}

/** Transparent gzip decompression helper for `'gz:'`-prefixed strings or raw JSON. */
export async function decompressVaultJson(encoded) {
  if (typeof encoded !== 'string') return encoded;
  if (!encoded.startsWith('gz:')) return JSON.parse(encoded);
  if (typeof globalThis.DecompressionStream !== 'function' || typeof globalThis.Blob !== 'function' || typeof globalThis.Response !== 'function') {
    throw new Error('Gzip decompression unavailable');
  }
  const bin = atob(encoded.slice(3));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  const ab = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(ab));
}

export async function pushEncryptedVault(state, apiBase = getApiBase(), opts = {}) {
  if (!isValidSyncId(state?.syncId)) return { ok: false, error: 'Invalid Sync ID' };
  const gate = checkOutboundGate('sync', state, opts);
  if (!gate.ok) return gate;
  const baseRevision = opts.baseRevision !== undefined ? opts.baseRevision : opts.expectedRevision ?? state.baseRevision ?? 0;
  if (!Number.isSafeInteger(baseRevision) || baseRevision < 0 ||
      (opts.expectedRevision !== undefined && opts.expectedRevision !== baseRevision)) {
    return { ok: false, error: 'Invalid base revision' };
  }
  const syncId = normalizeSyncId(state.syncId);
  const consent = opts.consent ?? state.consent;
  if (state.consent?.sync === false) return { ok: false, blocked: true, reason: 'consent_required' };
  try {
    const { snapshot, includeSensitive } = buildEncryptedVaultSnapshot(state, consent, opts);
    const envelope = await encryptVaultPayload(syncId, snapshot);
    const address = await vaultAddress(syncId);
    const finalGate = checkOutboundGate('sync', state, opts);
    if (!finalGate.ok || normalizeSyncId(state.syncId) !== syncId || state.consent?.sync === false ||
        (includeSensitive && ((opts.consent ?? state.consent)?.sensitiveSync !== true ||
          state.consent?.sensitiveSync === false))) return { ok: false, blocked: true };
    const ownershipProof = getOwnershipProof({ createIfMissing: true, pairingCode: syncId });
    const payloadObj = {
      syncId: address, envelope, baseRevision, expectedRevision: baseRevision,
      ...(ownershipProof ? { ownershipProof } : {})
    };
    const isLarge = utf8ByteLength(JSON.stringify(payloadObj)) > 1_200_000;
    let result = isLarge
      ? await pushChunkedVaultEnvelope({ base: apiBase, syncId: address, envelope, baseRevision, ownershipProof, fetchImpl: opts.fetchImpl || globalThis.fetch, signal: opts.signal })
      : await vaultRequest(apiBase + '/api/vault/push', opts, payloadObj);
    if (!result.ok && result.status === 413 && !isLarge) {
      result = await pushChunkedVaultEnvelope({ base: apiBase, syncId: address, envelope, baseRevision, ownershipProof, fetchImpl: opts.fetchImpl || globalThis.fetch, signal: opts.signal });
    }
    if (result.ok && (!Number.isSafeInteger(result.revision) || result.revision < 1 ||
        result.sha256 !== envelope.sha256)) return { ok: false, error: 'Invalid vault acknowledgement' };
    if (result.ok && hasLS()) { try { window.localStorage.setItem('bloomday_e2ee_bound', '1'); } catch { /* ignore */ } }
    return result;
  } catch { return { ok: false, error: 'Vault upload failed' }; }
}

export async function pullEncryptedVault(syncId, apiBase = getApiBase(), opts = {}) {
  const id = normalizeSyncId(syncId);
  if (!isValidSyncId(id)) return { ok: false, error: 'Invalid Sync ID' };
  const gate = checkOutboundGate('sync', opts.state, opts);
  if (!gate.ok) return gate;
  try {
    const address = await vaultAddress(id);
    const knownRev = Number.isSafeInteger(opts.knownRevision) && opts.knownRevision > 0 ? opts.knownRevision : 0;
    const isBound = knownRev > 0 || (Number.isSafeInteger(opts.vaultRevision) && opts.vaultRevision > 0) ||
      (Number.isSafeInteger(opts.state?._vaultRevision) && opts.state._vaultRevision > 0) ||
      (hasLS() && Boolean(window.localStorage.getItem('bloomday_e2ee_bound')));
    const headers = syncAuthHeaders(id, opts, address);
    if (knownRev > 0) headers['If-None-Match'] = `"rev-${knownRev}"`;
    const data = await vaultRequest(apiBase + '/api/vault/pull', { ...opts, headers });
    if (!data.ok) return data;
    if (data.notModified) return { ok: true, found: true, unchanged: true, state: null, revision: knownRev };
    if (data.vault === null) {
      if (data.hasLegacyProfile === true) {
        if (isBound) return { ok: false, error: 'e2ee_downgrade_blocked' };
        return syncPull(id, apiBase, opts);
      }
      return { ok: true, found: false, state: null, revision: 0 };
    }
    const envelope = typeof data.vault.envelope_json === 'string'
      ? JSON.parse(data.vault.envelope_json) : data.vault.envelope ?? data.vault;
    const state = await decryptVaultPayload(id, envelope);
    return { ok: true, found: true, state: { ...state, syncId: id }, revision: data.revision };
  } catch { return { ok: false, found: false, error: 'Vault download or verification failed' }; }
}

export function requestPersistentStorage(timeoutMs = 1200) {
  try {
    const persistFn = globalThis.navigator?.storage?.persist;
    if (typeof persistFn !== 'function') return Promise.resolve(false);
    let timer = null;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
      timer?.unref?.();
    });
    const req = Promise.resolve()
      .then(() => persistFn.call(globalThis.navigator.storage))
      .then(Boolean)
      .catch(() => false);
    return Promise.race([req, timeout]).finally(() => {
      if (timer !== null) clearTimeout(timer);
    });
  } catch {
    return Promise.resolve(false);
  }
}

export async function sendDeveloperHeartbeat(input, apiBase = getApiBase(), opts = {}) {
  const consentFlags = [opts.consent?.telemetry, opts.state?.consent?.telemetry,
    ...[opts, opts.state, input].flatMap(source => [source?.devMetricsConsent, source?.telemetryConsent])];
  const telemetryConsent = consentFlags.includes(true) && !consentFlags.includes(false);
  if ((opts.localOnly ?? opts.state?.localOnly ?? input?.localOnly) !== false ||
      input?.localOnly === true || !isValidSyncId(input?.syncId) ||
      telemetryConsent !== true) {
    return { ok: false, blocked: true };
  }
  const gate = checkOutboundGate('sync', opts.state, opts);
  if (!gate.ok) return gate;
  try {
    return await vaultRequest(apiBase + '/api/telemetry/heartbeat', opts, {
      syncId: await vaultAddress(input.syncId), ...telemetryFields(input)
    });
  } catch { return { ok: false, error: 'Heartbeat failed' }; }
}


let memRevocationEpoch = 0;
let memDeleteReceipt = null;
let memPendingDelete = null;
let memOwnershipProof = null;
let memSensitiveState = null;
let memOutboxOps = null;
const stagedLinkStore = new Map();

let memStateSeq = 0;
let lastKnownSeq = 0;
let lastMergedSeq = 0;
let loadedIdbTabId = null;
let loadedIdbSeq = 0;
let remoteStateDirty = false;
let crossTabUnsub = null;
let loadedFromDegradedPreview = false;
let pendingIdbHydration = null;
const IDB_TIMEOUT = Symbol('idb_timeout');

export function getLastStateSeq() {
  return lastKnownSeq;
}

export function initCrossTabSync(onRemoteUpdate) {
  if (crossTabUnsub) { crossTabUnsub(); crossTabUnsub = null; }
  crossTabUnsub = subscribeStateUpdates((msg) => {
    const seq = Number(msg?.stateSeq || 0);
    if (seq > lastKnownSeq) remoteStateDirty = true;
    if (typeof onRemoteUpdate === 'function') onRemoteUpdate(msg);
  });
  return () => {
    if (crossTabUnsub) { crossTabUnsub(); crossTabUnsub = null; }
  };
}

export function createDefaultLocalState(overrides = {}) {
  return {
    v: 2,
    syncId: generateSyncId(),
    localOnly: true,
    onboarded: false,
    isFreshDefault: true,
    updatedAt: Date.now(),
    created: new Date().toISOString().slice(0, 10),
    name: '',
    lang: 'ar',
    profile: {},
    settings: { faithAiSupport: false },
    wellness: { cycleEnabled: false, shareCycleWithAi: false },
    reminders: [],
    days: {},
    repeats: [],
    badges: {},
    aiChat: [],
    aiMemories: [],
    studyNotebooks: [],
    deletedChatIds: [],
    deletedMemoryIds: [],
    deletedGoalIds: [],
    deletedApptIds: [],
    deletedNotebookIds: [],
    deletedRepeatIds: [],
    deletedReminderIds: [],
    forgottenTopics: [],
    doNotLearnCategories: [],
    fieldMeta: {},
    _cleared: {},
    revocationEpoch: getRevocationEpoch(),
    ...overrides
  };
}

/* ============ 1b. BD-01: Ownership Proof, Write-Freeze, Revocation Epoch & Wipe vs Global Delete ============ */
export function createOwnershipProof() {
  const token = `op_${randomToken(32)}`;
  memOwnershipProof = { token, createdAt: Date.now() };
  writeLsJson(OWNERSHIP_PROOF_LS_KEY, memOwnershipProof);
  return token;
}

export function getOwnershipProof({ createIfMissing = true, pairingCode = '' } = {}) {
  const stored = readLsJson(OWNERSHIP_PROOF_LS_KEY) || memOwnershipProof;
  const normPair = normalizeSyncId(pairingCode);
  if (stored && typeof stored.token === 'string' && stored.token.length >= 24 && stored.token !== normPair) {
    return stored.token;
  }
  return createIfMissing ? createOwnershipProof() : null;
}

export function getRevocationEpoch() {
  const stored = readLsJson(REVOCATION_EPOCH_LS_KEY);
  const val = Number(stored?.epoch ?? memRevocationEpoch ?? 0);
  return Number.isInteger(val) && val >= 0 ? val : 0;
}

export function bumpRevocationEpoch(minEpoch = 0) {
  const next = Math.max(getRevocationEpoch(), Number.isInteger(minEpoch) ? minEpoch : 0) + 1;
  memRevocationEpoch = next;
  writeLsJson(REVOCATION_EPOCH_LS_KEY, { epoch: next, updatedAt: Date.now() });
  return next;
}

export function readLocalDeleteReceipt() {
  const stored = readLsJson(DELETE_RECEIPT_LS_KEY);
  if (stored && typeof stored === 'object') return stored;
  return memDeleteReceipt;
}

function writeLocalDeleteReceipt(receipt) {
  memDeleteReceipt = receipt;
  writeLsJson(DELETE_RECEIPT_LS_KEY, receipt);
  return receipt;
}

async function clearBloomCaches() {
  if (!hasWindow() || typeof window.caches === 'undefined' || !window.caches) return [];
  try {
    const keys = await window.caches.keys();
    const bloomKeys = keys.filter(k => String(k).startsWith('bloomday-'));
    await Promise.all(bloomKeys.map(k => window.caches.delete(k).catch(() => false)));
    return bloomKeys;
  } catch {
    return [];
  }
}

async function unsubscribeLocalPush() {
  try {
    if (!hasWindow() || typeof navigator === 'undefined' || !navigator.serviceWorker?.getRegistration) {
      return false;
    }
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
    if (sub && typeof sub.unsubscribe === 'function') {
      return await sub.unsubscribe();
    }
    return false;
  } catch {
    return false;
  }
}

/* ============ 2. Dual Local Storage (localStorage + real IndexedDB + Sensitive Isolation) ============ */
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

async function idbDeleteKey(key) {
  try {
    const db = await openIDB();
    return await new Promise((res) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    });
  } catch {
    return false;
  }
}

async function idbClearAll() {
  try {
    const db = await openIDB();
    return await new Promise((res) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    });
  } catch {
    return false;
  }
}

async function idbPutStateAndMeta(json, meta) {
  try {
    const db = await openIDB();
    return await new Promise((res) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(json, IDB_STATE_KEY);
      if (meta && typeof meta === 'object') store.put(meta, IDB_META_KEY);
      tx.oncomplete = () => { db.close(); res(true); };
      tx.onerror = () => { db.close(); res(false); };
    });
  } catch {
    return false;
  }
}

async function idbGetStateAndMeta() {
  try {
    const db = await openIDB();
    return await new Promise((res) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      let raw = null, meta = null, wipeEpoch = 0, pending = 3;
      const done = () => { if (--pending === 0) { db.close(); res({ raw, meta, wipeEpoch }); } };
      const qState = store.get(IDB_STATE_KEY);
      qState.onsuccess = () => { raw = qState.result ?? null; done(); };
      qState.onerror = () => done();
      const qMeta = store.get(IDB_META_KEY);
      qMeta.onsuccess = () => { meta = qMeta.result && typeof qMeta.result === 'object' ? qMeta.result : null; done(); };
      qMeta.onerror = () => done();
      const qEpoch = store.get(IDB_WIPE_EPOCH_KEY);
      qEpoch.onsuccess = () => { const n = Number(qEpoch.result || 0); wipeEpoch = Number.isInteger(n) && n >= 0 ? n : 0; done(); };
      qEpoch.onerror = () => done();
    });
  } catch {
    return { raw: null, meta: null, wipeEpoch: 0, failed: true };
  }
}

async function idbPut(json) {
  return idbPutKey(IDB_STATE_KEY, json);
}

async function idbGet() {
  return idbGetKey(IDB_STATE_KEY);
}

/** Save pre-update backup to IndexedDB WITH read-back verification (BD-28). */
export async function savePreUpdateBackupToIdb(state, version = '5.2.0') {
  if (!state || typeof state !== 'object' || !hasIDB()) return false;
  try {
    const clean = stripUnsafeObjectKeys({ ...state });
    delete clean.weatherCache;
    const savedAt = Date.now();
    const fromVersion = String(version || '5.2.0');
    const record = { savedAt, fromVersion, state: clean };
    const wrote = await idbPutKey(IDB_PRE_UPDATE_KEY, record);
    if (!wrote) return false;
    // Read-back verification
    const readBack = await idbGetKey(IDB_PRE_UPDATE_KEY);
    if (!readBack || typeof readBack !== 'object' || Array.isArray(readBack)) return false;
    if (Number(readBack.savedAt) !== savedAt) return false;
    if (String(readBack.fromVersion || '') !== fromVersion) return false;
    if (!readBack.state || typeof readBack.state !== 'object' || Array.isArray(readBack.state)) return false;
    return true;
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
      const inner = parsed.state;
      return isValidCandidateStateShape(inner) ? inner : null;
    }
    return isValidCandidateStateShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function pickAuthoritativeSnapshot(idbCand, lsCand) {
  if (idbCand && !lsCand) return idbCand;
  if (lsCand && !idbCand) return lsCand;
  if (!idbCand && !lsCand) return null;
  // NEVER let a trimmed localStorage mirror override a richer or untrimmed IDB snapshot.
  if (lsCand.trimmed) return idbCand;
  // NEVER let a smaller localStorage snapshot overwrite a richer IDB history (e.g. 731 vs 1,825 days).
  if (idbCand.daysCount > lsCand.daysCount) return idbCand;
  if (lsCand.seq > idbCand.seq && lsCand.daysCount >= idbCand.daysCount) return lsCand;
  if (idbCand.seq > lsCand.seq) return idbCand;
  if (lsCand.daysCount > idbCand.daysCount) return lsCand;
  if (lsCand.updatedAt > idbCand.updatedAt) return lsCand;
  return idbCand;
}

function readLsCandidate() {
  if (!hasLS()) return { candidate: null, ok: false };
  const lsCandidates = [LS_KEY, `${LS_KEY}.bak`, LEGACY_LS_KEY, `${LEGACY_LS_KEY}.bak`];
  const lsMeta = readLsMirrorMeta(LS_KEY);
  try {
    for (const key of lsCandidates) {
      const parsed = parseCandidateState(window.localStorage.getItem(key), false);
      if (parsed) {
        const isPrimary = key === LS_KEY;
        const meta = isPrimary ? lsMeta : null;
        const trimmed = Boolean(parsed._lsTrimmed === true || meta?._lsTrimmed === true);
        const daysCount = countStateDays(parsed);
        const seq = Number(parsed.stateSeq ?? meta?.stateSeq ?? 0);
        const updatedAt = Number(parsed.updatedAt ?? meta?.updatedAt ?? 0);
        return { candidate: { state: parsed, meta, source: 'ls', seq, daysCount, updatedAt, trimmed }, ok: true };
      }
    }
    return { candidate: null, ok: true };
  } catch {
    return { candidate: null, ok: false };
  }
}

export async function readLatestAuthoritativeState({ migrateFn, idbTimeoutMs = 2500 } = {}) {
  let idbCand = null, storageOK = false, idbTimedOut = false, idbPromise = null;
  if (hasIDB()) {
    idbPromise = idbGetStateAndMeta();
    let timer = null;
    const res = await Promise.race([idbPromise, new Promise(r => { timer = setTimeout(() => r(IDB_TIMEOUT), idbTimeoutMs); timer?.unref?.(); })])
      .finally(() => { if (timer !== null) clearTimeout(timer); });
    if (res === IDB_TIMEOUT) {
      idbTimedOut = true;
    } else {
      if (res && res.raw !== null && res.raw !== undefined) storageOK = true;
      if (res?.wipeEpoch) setLoadedWipeEpoch(Math.max(getWipeEpoch(), res.wipeEpoch));
      const parsed = res ? parseCandidateState(res.raw, false) : null;
      if (parsed) {
        const meta = res.meta && typeof res.meta === 'object' ? res.meta : null;
        idbCand = { state: parsed, meta, source: 'idb', seq: Number(meta?.stateSeq ?? parsed.stateSeq ?? 0), daysCount: countStateDays(parsed), updatedAt: Number(meta?.updatedAt ?? parsed.updatedAt ?? 0), trimmed: false };
      }
    }
  }
  const lsRes = readLsCandidate();
  if (lsRes.ok) storageOK = true;
  const hydration = idbTimedOut && idbPromise ? idbPromise.then((r) => {
    if (r?.wipeEpoch) setLoadedWipeEpoch(Math.max(getWipeEpoch(), r.wipeEpoch));
    const parsed = r ? parseCandidateState(r.raw, false) : null;
    if (!parsed) return null;
    const meta = r.meta && typeof r.meta === 'object' ? r.meta : null;
    return { state: typeof migrateFn === 'function' ? migrateFn(parsed) : parsed, meta, stateSeq: Number(meta?.stateSeq ?? parsed.stateSeq ?? 0), daysCount: countStateDays(parsed), wipeEpoch: Number(r.wipeEpoch || 0) };
  }).catch(() => null) : null;
  const winner = pickAuthoritativeSnapshot(idbCand, lsRes.candidate);
  if (!winner) return { snapshot: null, storageOK, idbTimedOut, degradedPreview: idbTimedOut, pendingIdbHydration: hydration };
  if (!hasIDB() && winner.trimmed) storageOK = false;
  const state = typeof migrateFn === 'function' ? migrateFn(winner.state) : winner.state;
  const degradedPreview = idbTimedOut;
  return {
    snapshot: { state, meta: winner.meta, source: winner.source, stateSeq: winner.seq, daysCount: winner.daysCount, updatedAt: winner.updatedAt, trimmed: winner.trimmed, degradedPreview, idbTimedOut },
    storageOK, idbTimedOut, degradedPreview, pendingIdbHydration: hydration
  };
}

export async function loadLocalState(defStateFn, migrateFn) {
  setLoadedWipeEpoch(getWipeEpoch());
  // BD-01: Never resurrect data from backups/pre_update_bak after a wipe or global delete receipt!
  const receipt = readLocalDeleteReceipt();
  if (receipt && (receipt.scope === 'everywhere' || receipt.scope === 'local') && receipt.blockResurrection === true) {
    const hasFreshLs = hasLS() && Boolean(parseCandidateState(window.localStorage.getItem(LS_KEY), false));
    const hasFreshIdb = !hasFreshLs && hasIDB() && Boolean(parseCandidateState(await Promise.race([idbGet(), new Promise(r => setTimeout(() => r(null), 500))]), false));
    if (!hasFreshLs && !hasFreshIdb) {
      return { state: defStateFn(), storageOK: hasLS() || hasIDB(), wiped: true, deleteReceipt: receipt, wipeEpoch: getWipeEpoch() };
    }
  }

  // Always await authoritative IndexedDB FIRST; never let older/smaller/_lsTrimmed LS override IDB.
  const primary = await readLatestAuthoritativeState({ migrateFn });
  const { snapshot } = primary;
  let storageOK = primary.storageOK;
  if (snapshot) {
    if (snapshot.stateSeq > lastKnownSeq) {
      lastKnownSeq = snapshot.stateSeq;
      memStateSeq = Math.max(memStateSeq, snapshot.stateSeq);
    }
    if (primary.idbTimedOut) {
      loadedFromDegradedPreview = true;
      pendingIdbHydration = primary.pendingIdbHydration;
    } else if (snapshot.source === 'idb') {
      loadedFromDegradedPreview = false;
      pendingIdbHydration = null;
      lastMergedSeq = snapshot.stateSeq;
      loadedIdbTabId = snapshot.meta?.tabId || null;
      loadedIdbSeq = Number(snapshot.meta?.stateSeq ?? snapshot.stateSeq ?? 0);
      remoteStateDirty = false;
    }
    return {
      state: snapshot.state, storageOK, source: snapshot.source, stateSeq: snapshot.stateSeq, daysCount: snapshot.daysCount,
      ...(snapshot.trimmed ? { trimmed: true } : {}),
      ...(primary.idbTimedOut ? { degradedPreview: true, idbTimedOut: true, pendingIdbHydration: primary.pendingIdbHydration } : {})
    };
  }
  if (primary.idbTimedOut) {
    loadedFromDegradedPreview = true;
    pendingIdbHydration = primary.pendingIdbHydration;
    return { state: defStateFn(), storageOK, source: 'default', degradedPreview: true, idbTimedOut: true, pendingIdbHydration: primary.pendingIdbHydration };
  }

  // Recovery fallback: pre-update snapshot from localStorage or IndexedDB (only when NOT wiped!)
  if (hasLS()) {
    try {
      const preParsed = parseCandidateState(window.localStorage.getItem(PRE_UPDATE_LS_KEY), true);
      if (preParsed) {
        storageOK = true;
        const state = typeof migrateFn === 'function' ? migrateFn(preParsed) : preParsed;
        return { state, storageOK, source: 'pre_update_ls' };
      }
    } catch { /* non-fatal */ }
  }
  if (hasIDB()) {
    const preRaw = await Promise.race([idbGetKey(IDB_PRE_UPDATE_KEY), new Promise(r => setTimeout(() => r(null), 800))]);
    const preParsed = parseCandidateState(preRaw, true);
    if (preParsed) {
      storageOK = true;
      const state = typeof migrateFn === 'function' ? migrateFn(preParsed) : preParsed;
      return { state, storageOK, source: 'pre_update_idb' };
    }
  }
  return { state: defStateFn(), storageOK, source: 'default' };
}

function sameDeleteReceipt(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.scope === b.scope
    && a.blockResurrection === b.blockResurrection
    && (a.deletedAt ?? a.at ?? a.ts ?? null) === (b.deletedAt ?? b.at ?? b.ts ?? null)
    && (a.receiptId ?? a.id ?? null) === (b.receiptId ?? b.id ?? null);
}

function clearLocalBlockIfUnchanged(snapshot) {
  if (isWriteFrozen()) return;
  const receipt = readLocalDeleteReceipt();
  if (receipt && receipt.scope === 'local' && receipt.blockResurrection && sameDeleteReceipt(snapshot, receipt)) {
    writeLocalDeleteReceipt({ ...receipt, blockResurrection: false });
  }
}

async function mergeBeforeWriteUnlocked(localState, mergeFn = mergeStates) {
  const { raw, meta } = hasIDB() ? await idbGetStateAndMeta() : { raw: null, meta: null };
  const idbState = parseCandidateState(raw, false);
  const baseStateSeq = Number(meta?.stateSeq ?? idbState?.stateSeq ?? 0);
  const effectiveMerge = typeof mergeFn === 'function' ? mergeFn : mergeStates;
  const merged = Boolean(idbState);
  const nextState = merged ? effectiveMerge(idbState, localState) : localState;
  const lsMeta = readLsMirrorMeta(LS_KEY);
  const stateSeq = Math.max(
    memStateSeq,
    lastKnownSeq,
    Number(localState?.stateSeq || 0),
    baseStateSeq,
    Number(lsMeta?.stateSeq || 0)
  ) + 1;
  return {
    state: nextState,
    stateSeq,
    baseStateSeq,
    merged,
    daysCount: countStateDays(nextState),
    updatedAt: Math.max(Number(nextState?.updatedAt || 0), Date.now()),
    idbMeta: meta,
    idbState
  };
}

/** Merge local edits against the latest authoritative IDB state under the cross-tab write lock. */
export function mergeBeforeWrite(localState, mergeFn = mergeStates) {
  return withWriteLock(() => mergeBeforeWriteUnlocked(localState, mergeFn));
}

async function commitLocalStateUnlocked(state, opts = {}, receiptSnapshot = readLocalDeleteReceipt()) {
  if (isWriteFrozen()) {
    return { ok: false, state, stateSeq: lastKnownSeq, daysCount: countStateDays(state), merged: false, lsTrimmed: false, idbOk: false, lsOk: false };
  }
  const idbPresent = hasIDB();
  const tabId = getTabId();
  let stateToPersist = state;
  let didMerge = false;
  let baseSeq = 0;
  let idbRes = null;
  let idbState = null;
  const hasActiveWipe = Boolean(receiptSnapshot && receiptSnapshot.blockResurrection === true && (receiptSnapshot.scope === 'local' || receiptSnapshot.scope === 'everywhere'));

  if (idbPresent) {
    idbRes = await idbGetStateAndMeta();
    const curWipe = Math.max(getWipeEpoch(), Number(idbRes?.wipeEpoch || 0));
    if (curWipe > getLoadedWipeEpoch() && opts.allowStaleWipe !== true) {
      return { ok: false, staleWipeEpoch: true, wipeEpoch: curWipe, state, stateSeq: lastKnownSeq, daysCount: countStateDays(state), merged: false, lsTrimmed: false, idbOk: false, lsOk: false };
    }
    const idbMeta = idbRes?.meta && typeof idbRes.meta === 'object' ? idbRes.meta : null;
    idbState = parseCandidateState(idbRes?.raw, false);
    const idbDays = countStateDays(idbState);
    const localDays = countStateDays(state);
    baseSeq = Number(idbMeta?.stateSeq ?? idbState?.stateSeq ?? 0);
    const localSeq = state?.stateSeq != null ? Number(state.stateSeq) : lastKnownSeq;
    const sameLoadedBaseline = Boolean(idbMeta?.tabId && idbMeta.tabId === loadedIdbTabId && baseSeq === loadedIdbSeq);
    const foreignTabWrite = Boolean(idbMeta?.tabId && idbMeta.tabId !== tabId && !sameLoadedBaseline && baseSeq >= localSeq && baseSeq > 0);
    const needMerge = opts.skipMerge !== true && Boolean(idbState) && (opts.forceMerge === true || loadedFromDegradedPreview || state?._lsTrimmed === true || (!hasActiveWipe && idbDays > localDays) || baseSeq > localSeq || foreignTabWrite || remoteStateDirty);
    if (needMerge) {
      const mergeFn = typeof opts.mergeFn === 'function' ? opts.mergeFn : mergeStates;
      stateToPersist = mergeFn(idbState, state);
      didMerge = true;
    }
    if (idbState && !hasActiveWipe && idbDays > countStateDays(stateToPersist)) {
      await idbPutKey(IDB_PRE_UPDATE_KEY, { savedAt: Date.now(), fromVersion: 'shrink_guard', state: stripUnsafeObjectKeys({ ...idbState }) });
      stateToPersist = { ...stateToPersist, days: { ...idbState.days, ...(stateToPersist.days || {}) } };
      didMerge = true;
    }
  } else if (getWipeEpoch() > getLoadedWipeEpoch() && opts.allowStaleWipe !== true) {
    return { ok: false, staleWipeEpoch: true, wipeEpoch: getWipeEpoch(), state, stateSeq: lastKnownSeq, daysCount: countStateDays(state), merged: false, lsTrimmed: false, idbOk: false, lsOk: false };
  }
  if (stateToPersist && (stateToPersist._lsTrimmed !== undefined || stateToPersist.mirrorDaysCount !== undefined)) {
    stateToPersist = { ...stateToPersist };
    delete stateToPersist._lsTrimmed;
    delete stateToPersist.mirrorDaysCount;
  }

  const lsMeta = readLsMirrorMeta(LS_KEY);
  const stateSeq = Math.max(
    memStateSeq, lastKnownSeq, Number(state?.stateSeq || 0), baseSeq, Number(lsMeta?.stateSeq || 0)
  ) + 1;
  const daysCount = countStateDays(stateToPersist);
  const updatedAt = Number(stateToPersist?.updatedAt || Date.now());
  const meta = buildLocalStateMeta(stateToPersist, stateSeq, { updatedAt, daysCount, tabId });
  const payloadJson = JSON.stringify({ ...stateToPersist, stateSeq, updatedAt, daysCount });

  // Fast backup mirror (safe against QuotaExceededError; trims ONLY LS mirror, never memory/IDB).
  const mirror = writeLsMirrorWithTrim(LS_KEY, stateToPersist, meta);

  let idbOk = false;
  if (idbPresent) idbOk = await idbPutStateAndMeta(payloadJson, meta);
  const partialMirror = !idbPresent && mirror.trimmed === true;
  const ok = idbPresent ? idbOk : (mirror.ok && !mirror.trimmed);
  if (ok) {
    if (idbPresent && idbOk) { loadedFromDegradedPreview = false; pendingIdbHydration = null; }
    memStateSeq = stateSeq; lastKnownSeq = stateSeq; lastMergedSeq = stateSeq;
    loadedIdbTabId = tabId; loadedIdbSeq = stateSeq; remoteStateDirty = false;
    clearLocalBlockIfUnchanged(receiptSnapshot);
    broadcastStateUpdated({ stateSeq, updatedAt, daysCount, tabId, source: idbPresent ? 'idb' : 'ls' });
  }
  return {
    ok, ...(partialMirror ? { partial: true, durability: 'partial_mirror' } : {}),
    state: stateToPersist, stateSeq, daysCount, updatedAt, merged: didMerge,
    lsTrimmed: mirror.trimmed, idbOk, lsOk: mirror.ok
  };
}

/** Commit state with automatic cross-tab lock, merge-before-write on foreign stateSeq, and broadcast. */
export function commitLocalState(state, opts = {}) {
  const receiptSnapshot = readLocalDeleteReceipt();
  return withWriteLock(() => commitLocalStateUnlocked(state, opts, receiptSnapshot));
}

/**
 * Synchronous helper: updates fast localStorage mirror safely and schedules durable IDB commit.
 * NEVER returns `true` when IndexedDB is present (since IDB has not resolved synchronously yet!).
 */
export function saveLocalState(state) {
  if (isWriteFrozen() || getWipeEpoch() > getLoadedWipeEpoch()) return false;
  const receiptSnapshot = readLocalDeleteReceipt();
  const lsMeta = readLsMirrorMeta(LS_KEY);
  const pendingSeq = Math.max(memStateSeq, lastKnownSeq, Number(state?.stateSeq || 0), Number(lsMeta?.stateSeq || 0)) + 1;
  const daysCount = countStateDays(state);
  const updatedAt = Number(state?.updatedAt || Date.now());
  const meta = buildLocalStateMeta(state, pendingSeq, { updatedAt, daysCount });
  const mirror = writeLsMirrorWithTrim(LS_KEY, state, meta);
  if (hasIDB()) {
    void withWriteLock(() => commitLocalStateUnlocked(state, {}, receiptSnapshot)).catch(() => {});
    // IndexedDB is authoritative: do NOT claim ok:true before the IDB transaction resolves.
    return false;
  }
  if (mirror.ok && !mirror.trimmed) {
    memStateSeq = pendingSeq;
    lastKnownSeq = pendingSeq;
    clearLocalBlockIfUnchanged(receiptSnapshot);
    broadcastStateUpdated({ stateSeq: pendingSeq, updatedAt, daysCount, source: 'ls' });
  }
  return mirror.ok && !mirror.trimmed;
}

export async function saveLocalStateDurable(state, opts = {}) {
  if (isWriteFrozen()) return false;
  const result = await commitLocalState(state, opts);
  return result.ok === true;
}

/* ============ 2b. BD-02: Isolated Local-Only Sensitive Storage ============ */
export async function saveSensitiveState(sensitiveData) {
  if (isWriteFrozen()) return false;
  const clean = stripUnsafeObjectKeys(sensitiveData && typeof sensitiveData === 'object' ? sensitiveData : {});
  const record = {
    v: 1,
    localOnly: true,
    updatedAt: Date.now(),
    wellness: clean.wellness && typeof clean.wellness === 'object' ? clean.wellness : {},
    faith: clean.faith && typeof clean.faith === 'object' ? clean.faith : {},
    finance: clean.finance && typeof clean.finance === 'object' ? clean.finance : {},
    privateChats: Array.isArray(clean.privateChats) ? clean.privateChats : []
  };
  memSensitiveState = deepClone(record);
  const lsOk = writeLsJson(SENSITIVE_LS_KEY, record);
  const idbOk = hasIDB() ? await idbPutKey(IDB_SENSITIVE_KEY, record) : false;
  const hasDurableStore = typeof globalThis.localStorage !== 'undefined' || hasIDB();
  return hasDurableStore ? (lsOk || idbOk) : true;
}

export async function loadSensitiveState() {
  const fromLs = readLsJson(SENSITIVE_LS_KEY);
  if (fromLs && typeof fromLs === 'object') return stripUnsafeObjectKeys(fromLs);
  if (hasIDB()) {
    const fromIdb = await idbGetKey(IDB_SENSITIVE_KEY);
    if (fromIdb && typeof fromIdb === 'object') return stripUnsafeObjectKeys(fromIdb);
  }
  return memSensitiveState ? deepClone(memSensitiveState) : {
    v: 1, localOnly: true, updatedAt: 0, wellness: {}, faith: {}, finance: {}, privateChats: []
  };
}

export async function clearSensitiveState() {
  memSensitiveState = null;
  removeLsKey(SENSITIVE_LS_KEY);
  if (hasIDB()) await idbDeleteKey(IDB_SENSITIVE_KEY);
  return true;
}

/**
 * Erase ALL BloomDay data on this local device ONLY (does NOT touch remote server). (BD-01)
 */
export async function eraseLocalDevice(opts = {}) {
  return withWriteLock(async () => {
    const wipedAt = Date.now(), receiptId = `local_${randomToken(12)}`, revocationEpoch = bumpRevocationEpoch();
    const idbEpoch = hasIDB() ? Number(await idbGetKey(IDB_WIPE_EPOCH_KEY) || 0) : 0;
    const wipeEpoch = bumpWipeEpoch(Number.isInteger(idbEpoch) ? idbEpoch : 0);
    const clearedStores = [];
    for (const k of [LS_KEY, `${LS_KEY}.bak`, LS_META_KEY, STORAGE_NOTIFY_KEY, LEGACY_LS_KEY, `${LEGACY_LS_KEY}.bak`, PRE_UPDATE_LS_KEY, SENSITIVE_LS_KEY, OUTBOX_LS_KEY, OWNERSHIP_PROOF_LS_KEY, 'bloomday_e2ee_bound']) {
      removeLsKey(k); clearedStores.push(`ls:${k}`);
    }
    if (hasLS()) {
      try {
        const extraKeys = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          if (key && key.startsWith('bloomday.') && key !== DELETE_RECEIPT_LS_KEY && key !== PENDING_DELETE_LS_KEY && key !== REVOCATION_EPOCH_LS_KEY && key !== WIPE_EPOCH_LS_KEY) extraKeys.push(key);
        }
        for (const k of extraKeys) { removeLsKey(k); clearedStores.push(`ls:${k}`); }
      } catch { /* ignore */ }
    }
    memSensitiveState = null; memOutboxOps = []; memOwnershipProof = null;
    memStateSeq = 0; lastKnownSeq = 0; lastMergedSeq = 0; remoteStateDirty = false;
    loadedFromDegradedPreview = false; pendingIdbHydration = null; stagedLinkStore.clear();
    if (hasIDB()) {
      if (await idbClearAll()) clearedStores.push(`idb:${IDB_NAME}`);
      await idbPutKey(IDB_WIPE_EPOCH_KEY, wipeEpoch);
    }
    const removedCaches = await clearBloomCaches();
    if (removedCaches.length) clearedStores.push(...removedCaches.map(c => `cache:${c}`));
    if (opts?.unsubscribePush !== false && await unsubscribeLocalPush()) clearedStores.push('push_subscription');
    setWriteFrozen(false, 'local_erase_complete');
    setLoadedWipeEpoch(wipeEpoch);
    const receipt = { ok: true, receiptId, scope: 'local', status: 'completed', wipedAt, revocationEpoch, wipeEpoch, blockResurrection: true, clearedStores };
    writeLocalDeleteReceipt(receipt);
    broadcastWipe({ wipeEpoch });
    return receipt;
  });
}

/**
 * Permanently delete user data on BOTH this device AND remote server (BD-01).
 * Immediately freezes writes, bumps revocation epoch, uses decoupled ownership proof token,
 * persists retryable pending delete request, wipes all local stores + snapshots + caches + push subs,
 * and returns a queryable deletion receipt.
 */
export async function deleteAllDataEverywhere({
  syncId = '',
  ownershipProof = '',
  apiBase = getApiBase(),
  fetchImpl = globalThis.fetch,
  flags = undefined
} = {}) {
  const normId = normalizeSyncId(syncId);
  const requestedAt = Date.now();
  const receiptId = `del_${randomToken(16)}`;
  const requestId = `req_${randomToken(12)}`;

  // 1. Immediately freeze all writes before any network or local teardown
  setWriteFrozen(true, 'global_delete_requested');

  // 2. Bump revocation epoch monotonically so older devices are rejected
  const revocationEpoch = bumpRevocationEpoch();

  // 3. Decouple ownership proof from pairing code (syncId)
  const resolvedProof = String(ownershipProof || getOwnershipProof({ createIfMissing: true, pairingCode: normId }) || '');
  if (!resolvedProof || (normId && resolvedProof === normId)) {
    const errReceipt = {
      ok: false,
      receiptId,
      scope: 'everywhere',
      status: 'failed',
      error: 'Ownership proof must be independent from pairing code',
      revocationEpoch,
      requestedAt
    };
    return errReceipt;
  }

  // 4. Persist independent retryable deletion request record
  const pendingReq = {
    receiptId,
    requestId,
    syncId: isValidSyncId(normId) ? normId : '',
    ownershipProof: resolvedProof,
    revocationEpoch,
    requestedAt,
    attempts: 1,
    status: 'pending'
  };
  memPendingDelete = pendingReq;
  writeLsJson(PENDING_DELETE_LS_KEY, pendingReq);

  // 5. Wipe ALL local stores/backups/pre_update_bak/caches/push subscriptions immediately so offline data cannot resurrect
  const localWipe = await eraseLocalDevice({ unsubscribePush: true });
  // Re-assert write freeze while global delete is pending completion!
  setWriteFrozen(true, 'global_delete_in_progress');

  // 6. Attempt remote deletion (unless blocked by local-only flag or invalid/missing syncId/network)
  /** @type {{ok: boolean, offline?: boolean, reason?: string, status?: number, error?: string, deleted?: boolean, receiptId?: string, revocationEpoch?: number, deletedAt?: number}} */
  let remoteResult = { ok: false, offline: true, reason: 'no_remote_sync_id' };
  const flagBlocked = flags !== undefined && !isOutboundAllowed('sync', getFeatureFlags(flags));
  if (flagBlocked) {
    remoteResult = { ok: false, offline: true, reason: 'local_only' };
  } else if (isValidSyncId(normId) && typeof fetchImpl === 'function') {
    try {
      const res = await fetchImpl(`${String(apiBase || '').replace(/\/+$/, '')}/api/sync/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Ownership-Proof': resolvedProof,
          'X-Revocation-Epoch': String(revocationEpoch)
        },
        body: JSON.stringify({
          syncId: normId,
          ownershipProof: resolvedProof,
          requestId,
          receiptId,
          revocationEpoch
        }),
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined
      });
      const text = await res.text().catch(() => '');
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      if (res.ok && data && data.ok === true && (data.deleted === true || data.receiptId)) {
        remoteResult = {
          ok: true,
          deleted: true,
          receiptId: String(data.receiptId || receiptId),
          revocationEpoch: Math.max(revocationEpoch, Number(data.revocationEpoch || 0)),
          deletedAt: Number(data.deletedAt || Date.now())
        };
      } else {
        remoteResult = { ok: false, status: res.status, error: data?.error || `HTTP ${res.status}` };
      }
    } catch (e) {
      remoteResult = { ok: false, offline: true, error: e?.message || 'offline' };
    }
  }

  const finalStatus = remoteResult.ok ? 'completed' : 'pending_offline';
  const receipt = {
    ok: Boolean(remoteResult.ok),
    receiptId: remoteResult.receiptId || receiptId,
    requestId,
    scope: 'everywhere',
    status: finalStatus,
    requestedAt,
    completedAt: remoteResult.ok ? (remoteResult.deletedAt || Date.now()) : null,
    revocationEpoch: remoteResult.revocationEpoch || revocationEpoch,
    blockResurrection: true,
    clearedStores: localWipe.clearedStores,
    remote: remoteResult
  };
  writeLocalDeleteReceipt(receipt);
  if (remoteResult.ok) {
    setWriteFrozen(false, 'global_delete_confirmed');
    memPendingDelete = null;
    removeLsKey(PENDING_DELETE_LS_KEY);
    removeLsKey(OWNERSHIP_PROOF_LS_KEY);
    memOwnershipProof = null;
  } else {
    memPendingDelete = { ...pendingReq, lastError: remoteResult.error || remoteResult.reason || 'pending', status: finalStatus };
    writeLsJson(PENDING_DELETE_LS_KEY, memPendingDelete);
  }
  return receipt;
}

export function resetAfterConfirmedDelete(defStateFn = createDefaultLocalState) {
  const receipt = readLocalDeleteReceipt();
  if (receipt && receipt.scope === 'everywhere' && receipt.status === 'completed') {
    setWriteFrozen(false, 'global_delete_confirmed');
    writeLocalDeleteReceipt({ ...receipt, blockResurrection: true });
  }
  return typeof defStateFn === 'function' ? defStateFn() : createDefaultLocalState();
}

export async function queryDeleteReceipt(receiptId = '', { apiBase = getApiBase(), fetchImpl = globalThis.fetch } = {}) {
  const local = readLocalDeleteReceipt();
  if (local && (!receiptId || local.receiptId === receiptId) && local.status === 'completed') {
    return { ok: true, found: true, source: 'local', receipt: local };
  }
  const id = receiptId || local?.receiptId || '';
  if (id && typeof fetchImpl === 'function') {
    try {
      const res = await fetchImpl(`${String(apiBase || '').replace(/\/+$/, '')}/api/sync/delete-receipt/${encodeURIComponent(id)}`, {
        method: 'GET',
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
      });
      const text = await res.text().catch(() => '');
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      if (res.ok && data && data.ok === true && data.receipt) {
        return { ok: true, found: true, source: 'remote', receipt: data.receipt };
      }
    } catch { /* fall through to local pending receipt */ }
  }
  return { ok: Boolean(local), found: Boolean(local), source: 'local', receipt: local || null };
}

export async function retryPendingDelete({ apiBase = getApiBase(), fetchImpl = globalThis.fetch } = {}) {
  const pending = readLsJson(PENDING_DELETE_LS_KEY) || memPendingDelete;
  if (!pending || !pending.syncId) {
    return { ok: false, found: false, reason: 'no_pending_delete' };
  }
  return deleteAllDataEverywhere({
    syncId: pending.syncId,
    ownershipProof: pending.ownershipProof,
    apiBase,
    fetchImpl
  });
}


export function buildSafeSyncPayload(state, consent = {}) {
  const s = stripUnsafeObjectKeys(state && typeof state === 'object' ? state : {});
  const privateSessionIds = new Set(
    (Array.isArray(s.chatSessions) ? s.chatSessions : [])
      .filter(cs => cs && cs.id != null && (cs.ephemeral === true || cs.private === true || cs.isPrivate === true))
      .map(cs => String(cs.id))
  );
  const isEphemeralOrPrivateMsg = (m) => Boolean(
    m && (m.ephemeral === true || m.private === true || m.isPrivate === true || (m.sessionId != null && privateSessionIds.has(String(m.sessionId))))
  );
  const out = {};
  for (const field of ALL_SAFE_SYNC_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(s, field) || s[field] === undefined) continue;
    if (field === 'studyNotebooks') {
      out.studyNotebooks = sanitizeStudyNotebooks(Array.isArray(s.studyNotebooks) ? s.studyNotebooks : []);
      continue;
    }
    if (field === 'aiChat') {
      out.aiChat = (Array.isArray(s.aiChat) ? s.aiChat : []).filter(m => !isSensitiveMessage(m) && !isEphemeralOrPrivateMsg(m));
      continue;
    }
    if (field === 'chat') {
      out.chat = (Array.isArray(s.chat) ? s.chat : []).filter(m => !isSensitiveMessage(m) && !isEphemeralOrPrivateMsg(m));
      continue;
    }
    if (field === 'aiMemories') {
      out.aiMemories = (Array.isArray(s.aiMemories) ? s.aiMemories : []).filter(m => !isSensitiveMessage(m));
      continue;
    }
    if (field === 'chatSessions') {
      out.chatSessions = (Array.isArray(s.chatSessions) ? s.chatSessions : []).filter(cs => cs && !cs.ephemeral && !cs.private && !cs.isPrivate);
      continue;
    }
    if (field === 'settings' && s.settings && typeof s.settings === 'object') {
      const sCopy = deepClone(s.settings);
      // Do not propagate AI-hadith support toggle over sync (keep local default false).
      delete sCopy.faithAiSupport;
      out.settings = sCopy;
      continue;
    }
    if (field === 'printable' && s.printable && typeof s.printable === 'object') {
      const pCopy = { ...s.printable };
      if (!(s.wellness?.cycleEnabled === true && consent?.sensitiveSync === true)) {
        delete pCopy.includeCycle;
      }
      out.printable = pCopy;
      continue;
    }
    out[field] = deepClone(s[field]);
  }

  if (s.dayModeMeta && typeof s.dayModeMeta === 'object' && !Array.isArray(s.dayModeMeta)) out.dayModeMeta = deepClone(s.dayModeMeta);
  if (Array.isArray(s.removedRestDays)) out.removedRestDays = deepClone(s.removedRestDays);
  if (Array.isArray(s.removedLightDays)) out.removedLightDays = deepClone(s.removedLightDays);
  // BD-02: Cycle / wellness ONLY included when BOTH cycleEnabled === true AND explicit sensitiveSync consent === true!
  if (s.wellness?.cycleEnabled === true && consent?.sensitiveSync === true) {
    out.wellness = deepClone(s.wellness);
  }
  return out;
}

/**
 * Build a shareable scrubbed export without syncId, secrets, private/sensitive data, or forgotten phrases (BD-20, BD-21).
 */
export function buildScrubbedExport(state, opts = {}) {
  const safe = buildSafeSyncPayload(state, opts?.includeSensitive === true ? { sensitiveSync: true } : {});
  for (const key of FORBIDDEN_EXPORT_KEYS) delete safe[key];
  delete safe.deviceAckWatermarks;
  delete safe.tombstoneLog;
  if (opts?.includeProfileLocation !== true && safe.profile) {
    delete safe.profile.city;
    delete safe.profile.cityDisplay;
    delete safe.profile.lat;
    delete safe.profile.lon;
  }
  if (opts?.includeChat !== true) {
    delete safe.aiChat;
    delete safe.aiMemories;
    delete safe.chatSessions;
    delete safe.chat;
  }
  if (opts?.includeStudy !== true) {
    delete safe.studyNotebooks;
  }
  return {
    exportSchema: 1,
    scrubbed: true,
    exportedAt: new Date().toISOString(),
    data: safe
  };
}

/* ============ 3c. BD-03 & X05: Durable Op-Log Outbox & Strict ACK Verification ============ */
export function createSyncOp({
  ownerId = '',
  deviceId = 'device-local',
  entity = 'goal',
  entityId = '',
  operation = 'upsert',
  baseRevision = 0,
  payload = {},
  sensitive = false,
  consentVersion = 1,
  opId = '',
  ts = Date.now()
} = {}) {
  const isSens = Boolean(sensitive || SENSITIVE_ENTITY_TYPES.has(String(entity || '').toLowerCase()));
  return {
    opId: opId || `op_${shortId()}_${randomToken(4)}`,
    ownerId: String(ownerId || ''),
    deviceId: String(deviceId || 'device-local'),
    entity: String(entity || 'goal'),
    entityId: String(entityId || ''),
    operation: String(operation || 'upsert'),
    baseRevision: Number.isInteger(baseRevision) && baseRevision >= 0 ? baseRevision : 0,
    payload: stripUnsafeObjectKeys(payload),
    sensitive: isSens,
    consentVersion: Number.isInteger(consentVersion) ? consentVersion : 1,
    ts: Number(ts || Date.now()),
    status: 'pending'
  };
}

export async function loadOutboxOps() {
  const lsOps = readLsJson(OUTBOX_LS_KEY);
  if (Array.isArray(lsOps)) return lsOps;
  if (hasIDB()) {
    const idbOps = await idbGetKey(IDB_OUTBOX_KEY);
    if (Array.isArray(idbOps)) return idbOps;
  }
  return Array.isArray(memOutboxOps) ? deepClone(memOutboxOps) : [];
}

async function persistOutboxOps(ops) {
  const list = Array.isArray(ops) ? ops : [];
  memOutboxOps = deepClone(list);
  const lsOk = writeLsJson(OUTBOX_LS_KEY, list);
  const idbOk = hasIDB() ? await idbPutKey(IDB_OUTBOX_KEY, list) : false;
  const hasDurableStore = typeof globalThis.localStorage !== 'undefined' || hasIDB();
  return hasDurableStore ? (lsOk || idbOk) : true;
}

/**
 * @param {NonNullable<Parameters<typeof createSyncOp>[0]>} op
 * @param {{consent?: {sensitiveSync?: boolean}}} [options]
 */
export async function enqueueOutboxOp(op, { consent = {} } = {}) {
  if (isWriteFrozen()) return { ok: false, reason: 'write_frozen' };
  const normalized = op && op.opId ? op : createSyncOp(op);
  // BD-02: Drop/refuse sensitive ops when sensitive sync consent is not explicitly granted
  if (normalized.sensitive && consent?.sensitiveSync !== true) {
    return { ok: false, dropped: true, reason: 'sensitive_sync_disabled' };
  }
  const existing = await loadOutboxOps();
  if (!existing.some(item => item && item.opId === normalized.opId)) {
    existing.push(normalized);
  }
  const persisted = await persistOutboxOps(existing);
  if (!persisted) return { ok: false, reason: 'storage_write_failed', op: normalized, queueLength: existing.length };
  return { ok: true, op: normalized, queueLength: existing.length };
}

export async function purgeSensitiveOutboxOps(outboxList = null) {
  if (Array.isArray(outboxList)) {
    return outboxList.filter(op => op && !op.sensitive && !SENSITIVE_ENTITY_TYPES.has(String(op.entity || '').toLowerCase()));
  }
  const current = await loadOutboxOps();
  const kept = current.filter(op => op && !op.sensitive && !SENSITIVE_ENTITY_TYPES.has(String(op.entity || '').toLowerCase()));
  const droppedCount = current.length - kept.length;
  const persisted = await persistOutboxOps(kept);
  return { ok: persisted, ...(persisted ? {} : { reason: 'storage_write_failed' }), droppedCount, remaining: kept.length };
}

export async function ackOutboxOps(appliedOpIds = [], serverRevision = 0) {
  const acked = new Set(Array.isArray(appliedOpIds) ? appliedOpIds.map(String) : []);
  const current = await loadOutboxOps();
  const kept = current.filter(op => op && !acked.has(String(op.opId)));
  const persisted = await persistOutboxOps(kept);
  return { ok: persisted, ...(persisted ? {} : { reason: 'storage_write_failed' }), ackedCount: current.length - kept.length, remaining: kept.length, serverRevision };
}

/**
 * Chunk outbox ops into batches constrained by <= 50 ops AND <= 64 KiB UTF-8 JSON bytes (BD-03).
 * Single oversized ops are isolated with `oversized: true` so they never retry-loop forever.
 */
export function chunkOutboxBatches(ops = [], { maxOps = MAX_OUTBOX_BATCH_OPS, maxBytes = MAX_OUTBOX_BATCH_BYTES } = {}) {
  const list = Array.isArray(ops) ? ops : [];
  const batches = [];
  const oversized = [];
  let current = [];

  const measure = (arr) => utf8ByteLength(JSON.stringify({ batchId: 'b_000000000000', ops: arr }));

  for (const op of list) {
    if (!op || !op.opId) continue;
    const singleBytes = measure([op]);
    if (singleBytes > maxBytes) {
      oversized.push({ op, bytes: singleBytes, oversized: true });
      continue;
    }
    const candidate = [...current, op];
    if (candidate.length > maxOps || measure(candidate) > maxBytes) {
      if (current.length) {
        batches.push({
          batchId: `batch_${randomToken(8)}`,
          ops: current,
          opIds: current.map(o => o.opId),
          byteLength: measure(current)
        });
      }
      current = [op];
    } else {
      current = candidate;
    }
  }
  if (current.length) {
    batches.push({
      batchId: `batch_${randomToken(8)}`,
      ops: current,
      opIds: current.map(o => o.opId),
      byteLength: measure(current)
    });
  }
  return { batches, oversized };
}

/**
 * Strict sync ACK contract validator (BD-03 / X05).
 * NEVER reports success on HTTP 413, 204, 205, non-JSON/null body, ok !== true, invalid serverRevision,
 * or (for op-log batches) missing/mismatched batchId or missing appliedOpIds.
 */
export function verifySyncAck(res, body, expectedBatch = null) {
  if (!res || typeof res !== 'object') {
    return { ok: false, syncState: 'waiting', reason: 'missing_response' };
  }
  const status = Number(res.status || 0);
  if (status === 413) {
    return { ok: false, status, splitRequired: true, syncState: 'waiting', reason: 'payload_too_large' };
  }
  if (status === 409) {
    return { ok: false, status, conflict: true, syncState: 'needs_review', reason: 'revision_conflict' };
  }
  if (status === 429) {
    const retryAfter = Number(res.headers?.get?.('retry-after') || 0);
    return { ok: false, status, rateLimited: true, retryAfterSec: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 30, syncState: 'waiting', reason: 'rate_limited' };
  }
  if (!res.ok) {
    return { ok: false, status, syncState: 'waiting', reason: body?.error || `HTTP ${status}` };
  }
  if (status === 204 || status === 205) {
    return { ok: false, status, syncState: 'waiting', reason: 'empty_ack_204' };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status, syncState: 'waiting', reason: 'invalid_json_body' };
  }
  if (body.ok !== true) {
    return { ok: false, status, syncState: 'waiting', reason: body.error || 'ack_not_ok' };
  }
  const rawRev = body.serverRevision !== undefined ? body.serverRevision : body.revision;
  const serverRevision = Number(rawRev);
  if (!Number.isInteger(serverRevision) || serverRevision < 1) {
    return { ok: false, status, syncState: 'waiting', reason: 'invalid_server_revision' };
  }
  if (expectedBatch && typeof expectedBatch === 'object') {
    if (typeof body.batchId !== 'string' || body.batchId !== expectedBatch.batchId) {
      return { ok: false, status, syncState: 'waiting', reason: 'missing_or_mismatched_batch_id' };
    }
    if (!Array.isArray(body.appliedOpIds)) {
      return { ok: false, status, syncState: 'waiting', reason: 'missing_applied_op_ids' };
    }
    const appliedSet = new Set(body.appliedOpIds.map(String));
    const expectedIds = Array.isArray(expectedBatch.opIds)
      ? expectedBatch.opIds.map(String)
      : (Array.isArray(expectedBatch.ops) ? expectedBatch.ops.map(o => String(o.opId)) : []);
    const missing = expectedIds.filter(id => !appliedSet.has(id));
    if (missing.length > 0) {
      return { ok: false, status, syncState: 'needs_review', reason: 'partial_batch_ack', missingOpIds: missing };
    }
  }
  if (body.ignored === true) {
    return {
      ok: true,
      ignored: true,
      syncState: 'needs_review',
      revision: serverRevision,
      serverRevision,
      batchId: body.batchId || null,
      appliedOpIds: Array.isArray(body.appliedOpIds) ? body.appliedOpIds.map(String) : [],
      updatedAt: Number(body.updatedAt || 0)
    };
  }
  return {
    ok: true,
    ignored: false,
    syncState: 'synced',
    revision: serverRevision,
    serverRevision,
    batchId: body.batchId || null,
    appliedOpIds: Array.isArray(body.appliedOpIds) ? body.appliedOpIds.map(String) : [],
    updatedAt: Number(body.updatedAt || 0)
  };
}

/**
 * Push a single op-log batch with automatic 413 halving split and strict ACK validation (BD-03 / X05).
 */
export async function pushOutboxBatch(syncId, batch, apiBase = getApiBase(), opts = {}) {
  const normId = normalizeSyncId(syncId);
  if (!isValidSyncId(normId)) {
    return { ok: false, syncState: 'local', error: 'Invalid Sync ID' };
  }
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ...gate, error: gate.reason };
  const ops = Array.isArray(batch?.ops) ? batch.ops : [];
  if (!ops.length) return { ok: true, syncState: 'synced', appliedOpIds: [], serverRevision: 0 };

  const batchId = batch.batchId || `batch_${randomToken(8)}`;
  const opIds = ops.map(o => o.opId);
  const fetchFn = opts?.fetchImpl || globalThis.fetch;

  try {
    const res = await fetchFn(`${String(apiBase || '').replace(/\/+$/, '')}/api/sync/ops`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: normId, batchId, ops, expectedRevision: opts?.expectedRevision ?? 0 }),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    });
    const rawText = await res.text().catch(() => '');
    let data = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }
    const ack = verifySyncAck(res, data, { batchId, opIds });

    if (ack.splitRequired && ops.length > 1) {
      const mid = Math.ceil(ops.length / 2);
      const left = await pushOutboxBatch(normId, { ops: ops.slice(0, mid) }, apiBase, opts);
      if (!left.ok) {
        return left;
      }
      const rightOpts = { ...opts, expectedRevision: left.serverRevision ?? opts?.expectedRevision };
      const right = await pushOutboxBatch(normId, { ops: ops.slice(mid) }, apiBase, rightOpts);
      const allOk = left.ok && right.ok;
      return {
        ok: allOk,
        ...(right.status ? { status: right.status } : {}),
        ...(right.conflict ? { conflict: true } : {}),
        ...(right.error && !allOk ? { error: right.error } : {}),
        syncState: allOk ? 'synced' : (left.syncState === 'needs_review' || right.syncState === 'needs_review' ? 'needs_review' : 'waiting'),
        appliedOpIds: [...(left.appliedOpIds || []), ...(right.appliedOpIds || [])],
        serverRevision: Math.max(Number(left.serverRevision || 0), Number(right.serverRevision || 0)),
        split: true
      };
    }
    if (ack.ok && ack.appliedOpIds.length) {
      await ackOutboxOps(ack.appliedOpIds, ack.serverRevision);
    }
    return ack;
  } catch (e) {
    return { ok: false, syncState: 'waiting', error: e?.message || 'offline' };
  }
}

/* ============ 3d. BD-02: Disable Cycle Tracking & Sensitive Outbox Purge ============ */
export async function disableCycleTracking(state, { deleteHistory = false, outbox = null } = {}) {
  if (!state || typeof state !== 'object') return { ok: false };
  state.wellness = state.wellness && typeof state.wellness === 'object' ? { ...state.wellness } : {};
  state.wellness.cycleEnabled = false;
  state.wellness.shareCycleWithAi = false;

  // Immediately drop ALL pending sensitive outbox operations
  const purged = await purgeSensitiveOutboxOps(outbox);

  if (deleteHistory === true) {
    state.wellness = { cycleEnabled: false, shareCycleWithAi: false };
    state.sensitiveRevocationEpoch = bumpRevocationEpoch();
    await clearSensitiveState();
  } else {
    // Move sensitive history into isolated local-only store, strip from syncable state
    const hist = {
      cycleEnabled: false,
      periodStarts: Array.isArray(state.wellness.periodStarts) ? [...state.wellness.periodStarts] : [],
      symptomLogs: state.wellness.symptomLogs ? deepClone(state.wellness.symptomLogs) : {},
      cycleArchive: state.wellness.cycleArchive ? deepClone(state.wellness.cycleArchive) : []
    };
    const savedSens = await saveSensitiveState({ wellness: hist });
    if (!savedSens) return { ok: false, reason: 'storage_write_failed', deletedHistory: false, purged };
    state.wellness = { cycleEnabled: false, shareCycleWithAi: false };
  }
  state.updatedAt = Date.now();
  return { ok: true, deletedHistory: deleteHistory === true, purged };
}

/* ============ 3e. BD-05: Staged Device Linking (Never Mutate Before Explicit Commit) ============ */
function summarizeStateForLink(state) {
  const s = state && typeof state === 'object' ? state : {};
  const dayKeys = Object.keys(s.days || {});
  let goalsCount = 0;
  for (const dk of dayKeys) goalsCount += Array.isArray(s.days[dk]?.goals) ? s.days[dk].goals.length : 0;
  return {
    name: String(s.name || ''),
    lang: s.lang || 'ar',
    city: String(s.profile?.cityDisplay || s.profile?.city || ''),
    daysCount: dayKeys.length,
    goalsCount,
    notebooksCount: Array.isArray(s.studyNotebooks) ? s.studyNotebooks.length : 0,
    updatedAt: Number(s.updatedAt || 0),
    hasSensitive: Boolean(s.wellness?.cycleEnabled || (s.wellness?.periodStarts || []).length > 0)
  };
}

function collectGoalIds(state) {
  const set = new Set();
  for (const dk of Object.keys(state?.days || {})) {
    for (const g of state.days[dk]?.goals || []) {
      if (g && g.id) set.add(String(g.id));
    }
  }
  return set;
}

export function stageDeviceLink(candidateId, remoteState, localState) {
  const normId = normalizeSyncId(candidateId);
  if (!isValidSyncId(normId)) {
    return { ok: false, staged: false, error: 'Invalid Sync ID' };
  }
  if (!remoteState || typeof remoteState !== 'object') {
    return { ok: false, staged: false, error: 'Remote profile not found' };
  }
  const token = `link_${randomToken(16)}`;
  const expiresAt = Date.now() + 5 * 60 * 1000; // 5-minute short-lived single-use token
  const localSnap = deepClone(localState || {});
  const remoteSnap = deepClone(remoteState);
  const localGoalIds = collectGoalIds(localSnap);
  const remoteGoalIds = collectGoalIds(remoteSnap);
  const onlyLocalGoals = Array.from(localGoalIds).filter(id => !remoteGoalIds.has(id)).sort(compareCodeUnits);
  const onlyRemoteGoals = Array.from(remoteGoalIds).filter(id => !localGoalIds.has(id)).sort(compareCodeUnits);
  const sharedGoals = Array.from(localGoalIds).filter(id => remoteGoalIds.has(id)).sort(compareCodeUnits);

  const entry = {
    token,
    candidateId: normId,
    expiresAt,
    consumed: false,
    cancelled: false,
    localSnapshot: localSnap,
    remoteSnapshot: remoteSnap
  };
  stagedLinkStore.set(token, entry);

  const summary = {
    local: summarizeStateForLink(localSnap),
    remote: summarizeStateForLink(remoteSnap)
  };
  const diff = {
    name: { local: summary.local.name, remote: summary.remote.name },
    lang: { local: summary.local.lang, remote: summary.remote.lang },
    city: { local: summary.local.city, remote: summary.remote.city },
    onlyLocalGoalIds: onlyLocalGoals,
    onlyRemoteGoalIds: onlyRemoteGoals,
    sharedGoalIds: sharedGoals
  };

  return {
    ok: true,
    staged: true,
    token,
    candidateId: normId,
    expiresAt,
    summary,
    diff,
    rollbackSnapshot: deepClone(localSnap),
    commit: (mode) => commitDeviceLink({ token }, mode),
    cancel: () => cancelDeviceLink({ token })
  };
}

export function commitDeviceLink(stagedLink, mode = 'replace') {
  const token = stagedLink?.token;
  const entry = token ? stagedLinkStore.get(token) : null;
  if (!entry) return { ok: false, error: 'Staged link not found' };
  if (entry.cancelled) return { ok: false, error: 'Staged link was cancelled' };
  if (entry.consumed) return { ok: false, error: 'Staged link already used' };
  if (Date.now() > entry.expiresAt) {
    stagedLinkStore.delete(token);
    return { ok: false, error: 'Staged link expired' };
  }
  if (mode !== 'replace' && mode !== 'merge') {
    return { ok: false, error: 'Invalid link mode; expected replace or merge' };
  }

  entry.consumed = true;
  stagedLinkStore.delete(token);

  if (mode === 'replace') {
    const nextState = deepClone(entry.remoteSnapshot);
    nextState.syncId = entry.candidateId;
    nextState.isFreshDefault = false;
    nextState.onboarded = true;
    return {
      ok: true,
      mode: 'replace',
      syncId: entry.candidateId,
      state: nextState,
      rollbackSnapshot: deepClone(entry.localSnapshot)
    };
  }

  const merged = mergeStates(deepClone(entry.localSnapshot), deepClone(entry.remoteSnapshot));
  merged.syncId = entry.candidateId;
  merged.isFreshDefault = false;
  return {
    ok: true,
    mode: 'merge',
    syncId: entry.candidateId,
    state: merged,
    rollbackSnapshot: deepClone(entry.localSnapshot)
  };
}

export function cancelDeviceLink(stagedLink) {
  const token = stagedLink?.token;
  const entry = token ? stagedLinkStore.get(token) : null;
  if (!entry) return { ok: false, error: 'Staged link not found' };
  entry.cancelled = true;
  stagedLinkStore.delete(token);
  return { ok: true, cancelled: true, rollbackSnapshot: deepClone(entry.localSnapshot) };
}

/* ============ 4. Cloud Sync Client ============ */

export async function syncPush(state, apiBase = getApiBase(), opts = {}) {
  if (!state || !isValidSyncId(state.syncId)) {
    return { ok: false, syncState: 'local', error: 'Invalid Sync ID' };
  }
  const gate = checkOutboundGate('sync', state, opts);
  if (!gate.ok) {
    return { ok: false, blocked: true, reason: gate.reason, syncState: gate.syncState, error: gate.reason };
  }
  try {
    const clean = buildSafeSyncPayload(state, opts?.consent || {});
    const bodyStr = JSON.stringify({
      syncId: normalizeSyncId(state.syncId),
      state: clean,
      ...(opts?.expectedRevision !== undefined ? { expectedRevision: opts.expectedRevision } : {}),
      ...(opts?.batchId ? { batchId: opts.batchId } : {})
    });
    const byteLen = utf8ByteLength(bodyStr);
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
    const rawText = await res.text().catch(() => '');
    let data = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }
    const ack = verifySyncAck(res, data, opts?.expectedBatch || null);
    if (!ack.ok) {
      return {
        ok: false,
        status: res.status,
        syncState: ack.syncState,
        splitRequired: Boolean(ack.splitRequired),
        conflict: Boolean(ack.conflict),
        reason: ack.reason,
        error: data?.error || ack.reason || `HTTP ${res.status}`
      };
    }
    return {
      ok: true,
      syncState: ack.syncState,
      revision: ack.revision,
      serverRevision: ack.serverRevision,
      updatedAt: ack.updatedAt,
      ignored: ack.ignored,
      batchId: ack.batchId,
      appliedOpIds: ack.appliedOpIds
    };
  } catch (e) {
    return { ok: false, syncState: 'waiting', error: e?.message || 'offline' };
  }
}

export async function syncPull(syncId, apiBase = getApiBase(), opts = {}) {
  const normId = normalizeSyncId(syncId);
  if (!isValidSyncId(normId)) {
    return { ok: false, found: false, syncState: 'local', error: 'Invalid Sync ID' };
  }
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) {
    return { ok: false, found: false, blocked: true, reason: gate.reason, syncState: gate.syncState, error: gate.reason };
  }
  try {
    const res = await (opts.fetchImpl || globalThis.fetch)(`${apiBase}/api/sync/pull`, {
      method: 'GET',
      headers: syncAuthHeaders(normId, opts),
      signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    });
    const rawText = await res.text().catch(() => '');
    let data = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }
    if (!res.ok || !data || typeof data !== 'object') {
      return {
        ok: false,
        found: false,
        status: res.status,
        ...(data?.revoked !== undefined || res.status === 410 ? { revoked: Boolean(data?.revoked ?? true) } : {}),
        ...(data?.revocationEpoch !== undefined ? { revocationEpoch: Number(data.revocationEpoch) } : {}),
        syncState: data?.revoked || res.status === 410 ? 'revoked' : 'waiting',
        error: data?.error || `HTTP ${res.status}`
      };
    }
    const state = data.state && typeof data.state === 'object' ? { ...data.state, syncId: normId } : null;
    return {
      ok: true,
      found: Boolean(data.found && state),
      state,
      revision: Number(data.revision || 0),
      serverRevision: Number(data.serverRevision ?? data.revision ?? 0),
      updatedAt: Number(data.updatedAt || 0),
      ...(data.revoked !== undefined ? { revoked: Boolean(data.revoked) } : {}),
      ...(data.revocationEpoch !== undefined ? { revocationEpoch: Number(data.revocationEpoch) } : {}),
      syncState: data.revoked ? 'revoked' : 'synced'
    };
  } catch (e) {
    return { ok: false, found: false, syncState: 'waiting', error: e?.message || 'offline' };
  }
}


/* ============ 6b. Understanding, Emotional Check-ins & Push Client ============ */
const UNDERSTANDING_CACHE_TTL_MS = 10 * 60 * 1000;
const understandingCache = new Map();

export async function fetchUnderstanding(syncId, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, understanding: null };
  const normId = normalizeSyncId(syncId);
  if (!isValidSyncId(normId)) return { ok: false, understanding: null };
  const useCache = !opts?.force && !opts?.fetchImpl;
  if (useCache) {
    const hit = understandingCache.get(normId);
    if (hit && Date.now() < hit.expiresAt) return { ok: true, understanding: hit.understanding, cached: true };
  }
  try {
    const res = await (opts?.fetchImpl || fetch)(`${apiBase}/api/profile/understanding`, {
      headers: syncAuthHeaders(normId, opts),
      signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      const understanding = data.understanding || null;
      if (useCache) {
        if (understandingCache.size >= 32) understandingCache.clear();
        understandingCache.set(normId, { understanding, expiresAt: Date.now() + UNDERSTANDING_CACHE_TTL_MS });
      }
      return { ok: true, understanding };
    }
  } catch { /* offline */ }
  return { ok: false, understanding: null };
}

export async function forgetUnderstandingTrait(syncId, { traitId = '', topic = '', clearAll = false } = {}, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true };
  const normId = normalizeSyncId(syncId);
  if (!isValidSyncId(normId)) return { ok: false };
  understandingCache.delete(normId);
  try {
    const res = await (opts?.fetchImpl || fetch)(`${apiBase}/api/profile/understanding/forget`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...syncAuthHeaders(normId, opts) },
      body: JSON.stringify({ traitId, topic, clearAll }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), traits: data.traits || [] };
  } catch {
    return { ok: false };
  }
}

export async function sendEmotionCheckin(payload, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true };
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

export async function fetchVapidPublicKey(apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('push', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, publicKey: '', configured: false, telegramAvailable: false };
  try {
    const res = await fetch(`${apiBase}/api/push/vapid-public-key`, {
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return data;
  } catch { /* offline */ }
  return { ok: false, publicKey: '', configured: false, telegramAvailable: false };
}

export async function subscribeBackgroundPush(payload, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('push', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, channel: '', error: gate.reason };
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

export async function updatePushPreferences(payload, apiBase = getApiBase(), opts = {}) {
  return subscribeBackgroundPush({ ...payload, updatePreferencesOnly: true }, apiBase, opts);
}

export async function unsubscribeBackgroundPush(payload, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('push', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true };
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

export async function sendTestPush(syncId, lang = 'ar', apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('push', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, webpushSent: 0, telegramSent: 0 };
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
  const customName = typeof state?.assistantName === 'string' && state.assistantName.trim()
    ? state.assistantName.trim()
    : '';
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
      ? `أهلًا${nm} ♡ ${customName ? `أنا ${customName}` : 'أنا المساعد'}، جنبكِ دايمًا — طمّنيني عليكِ النهارده عاملة إيه؟`
      : `Hi${nm} ♡ ${customName || 'Assistant'} is right here with you — how are you really feeling today?`;
  }

  const chips = isAr
    ? [
      { label: 'الحمد لله بخير 💛', prompt: 'الحمد لله بخير النهارده، عايزة خطة لطيفة ليومي' },
      { label: 'متعبة شوية ☁️', prompt: 'أنا متعبة ومحتاجة كلام يطمني وخطة خفيفة جدًا' },
      { label: 'عايزة أفضفض 💬', prompt: customName ? `عايزة أفضفض معاكي شوية يا ${customName}` : 'عايزة أفضفض معاكي شوية' }
    ]
    : [
      { label: 'Doing well 💛', prompt: 'I’m feeling good today — help me plan gently!' },
      { label: 'A little tired ☁️', prompt: 'I’m feeling a bit tired and need kindness and a tiny plan' },
      { label: 'Just chat 💬', prompt: customName ? `I just want to chat and vent a little with you, ${customName}` : 'I just want to chat and vent a little' }
    ];

  return { text, chips };
}

/* ============ 7. Feedback & Owner Insights Client ============ */
export async function submitFeedback(payload, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, queued: true };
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

export async function fetchFeedbackSummary(ownerKey, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, status: 0, error: gate.reason };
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

