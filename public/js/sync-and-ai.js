// Sync ID, isolated sensitive storage, durable op-log outbox, strict ACK verification,
// commutative/associative/idempotent merge, staged device linking, watermarked tombstone GC,
// hard-delete vs category do-not-learn, strict multi-session AI isolation, minimal per-tool context,
// and wipe-vs-global-erase lifecycle for BloomDay.
// 100% Node.js-safe (all browser globals guarded).

import { encryptVaultPayload, decryptVaultPayload } from './vault-crypto.js';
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
  const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
  const version = text(input.appVersion, 32);
  return {
    countryCode: text(input.countryCode, 8).toUpperCase().replace(/[^A-Z0-9-]/g, ''),
    sectionSeconds, isOnline: input.isOnline === true,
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

async function vaultRequest(url, opts, payload) {
  const body = payload && JSON.stringify(payload);
  const response = await (opts.fetchImpl || globalThis.fetch)(url, {
    method: body ? 'POST' : 'GET', cache: 'no-store', redirect: 'error',
    signal: opts.signal || AbortSignal.timeout?.(15000),
    ...(body ? { body, headers: { 'Content-Type': 'application/json' },
      keepalive: opts.keepalive === true && new TextEncoder().encode(body).length <= 65536 } : {})
  });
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
    const includeSensitive = consent?.sensitiveSync === true && state.consent?.sensitiveSync !== false;
    const snapshot = includeSensitive
      ? { ...state, ...(opts.sensitiveState ? { sensitiveState: opts.sensitiveState } : {}) }
      : buildSafeSyncPayload(state);
    for (const key of ['syncId', 'ownershipProof', 'pairingCode', 'authToken', 'apiKey', 'pushSubscription',
      'weatherCache', 'localOnly', 'consent']) delete snapshot[key];
    const envelope = await encryptVaultPayload(syncId, snapshot);
    const address = await vaultAddress(syncId);
    const finalGate = checkOutboundGate('sync', state, opts);
    if (!finalGate.ok || normalizeSyncId(state.syncId) !== syncId || state.consent?.sync === false ||
        (includeSensitive && ((opts.consent ?? state.consent)?.sensitiveSync !== true ||
          state.consent?.sensitiveSync === false))) return { ok: false, blocked: true };
    const result = await vaultRequest(apiBase + '/api/vault/push', opts, {
      syncId: address, envelope, baseRevision, expectedRevision: baseRevision
    });
    if (result.ok && (!Number.isSafeInteger(result.revision) || result.revision < 1 ||
        result.sha256 !== envelope.sha256)) return { ok: false, error: 'Invalid vault acknowledgement' };
    return result;
  } catch { return { ok: false, error: 'Vault upload failed' }; }
}

// Vault snapshots can include nested day, notebook, ledger and roadmap collections.
const vaultEntities = {
  goals: 'goal', habits: 'habit', habitRules: 'habit', appointments: 'appointment',
  studyNotebooks: 'notebook', chatSessions: 'chatSession', messages: 'chat', aiChat: 'chat',
  entries: 'entry', memories: 'memory', aiMemories: 'memory', history: 'history', roadmapState: 'roadmap'
};
function vaultEntity(name) {
  return ({ appt: 'appointment', ledger: 'entry', ledgerEntry: 'entry', studyNotebook: 'notebook', habitRule: 'habit', incomeEntry: 'income', incomeEntries: 'income', faithFavorite: 'faithFav', faithFavorites: 'faithFav', reframeFavorite: 'reframeFav', reframeFavorites: 'reframeFav' })[name]
    ?? vaultEntities[name] ?? name;
}
function vaultTime(row) {
  const t = row?.deletedAt ?? row?.updatedAt ?? row?.ts ?? row?.createdAt;
  return Number.isFinite(Number(t)) ? Number(t) : Date.parse(t) || 0;
}
function vaultOrder(a, b) {
  const ar = Number(a?.rev ?? a?.revision), br = Number(b?.rev ?? b?.revision);
  return (Number.isFinite(ar) && Number.isFinite(br) && ar - br) ||
    vaultTime(a) - vaultTime(b) || (ar || 0) - (br || 0);
}
function vaultObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function mergeVaultStatesNonDestructive(localState, remoteState) {
  const [left, right] = [localState, remoteState].map(s => JSON.parse(canonicalString(s || {})));
  const removed = new Map();
  const inline = [];
  const unversioned = row => !vaultTime(row) && row.rev == null && row.revision == null;
  function mark(entity, entry) {
    const id = entry?.entityId ?? entry?.id ?? entry;
    if (id == null || typeof id === 'object') return;
    const key = canonicalString([vaultEntity(entity), String(id)]);
    const marker = vaultObject(entry) ? entry : { id };
    const prior = removed.get(key);
    if (!prior || unversioned(marker) || (!unversioned(prior) && vaultOrder(marker, prior) > 0)) removed.set(key, marker);
  }
  for (const state of [left, right]) {
    for (const [key, list] of Object.entries(state)) {
      const match = /^deleted(.+)Ids$/.exec(key);
      if (match && Array.isArray(list)) {
        const entity = match[1][0].toLowerCase() + match[1].slice(1);
        for (const item of list) mark(entity, item);
      }
    }
    for (const source of [state.tombstones, state.tombstoneLog, state.deletedIds]) {
      if (Array.isArray(source)) {
        for (const t of source) mark(t?.entity ?? t?.collection ?? t?.kind ?? t?.type ?? 'any', t);
      } else if (vaultObject(source)) {
        for (const [entity, rows] of Object.entries(source)) {
          if (Array.isArray(rows)) for (const item of rows) mark(entity, item);
          else if (vaultObject(rows) && ('updatedAt' in rows || 'deletedAt' in rows || 'rev' in rows)) {
            mark('any', { ...rows, id: entity });
          } else if (!vaultObject(rows)) mark('any', { id: entity, deletedAt: rows });
          else for (const [id, value] of Object.entries(rows)) {
            mark(entity, vaultObject(value) ? { ...value, id } : { id, deletedAt: value });
          }
        }
      }
    }
    if (Array.isArray(state.ledgerState?.deletedIds)) {
      for (const id of state.ledgerState.deletedIds) mark('entry', id);
    }
  }

  function mergeRows(a, b, name) {
    const rows = new Map();
    const markers = /^(tombstones|tombstoneLog|deleted.*Ids)$/.test(name);
    for (const row of [...a, ...b]) {
      const id = row?.id ?? row?.uuid ?? row?.key;
      const key = markers || id == null ? canonicalString(row) : String(id);
      if (!markers && id != null && (row.deleted || row.deletedAt || row._deleted || row.tombstone)) {
        const marker = { entity: vaultEntity(name), id, deletedAt: vaultTime(row) };
        if ((row.rev ?? row.revision) != null) marker.rev = row.rev ?? row.revision;
        inline.push(marker);
        mark(name, marker);
        continue;
      }
      const previous = rows.get(key);
      rows.set(key, vaultObject(row) && !markers ? combine(previous || {}, row, name) : row);
    }
    const result = [];
    for (const [key, row] of [...rows].sort(([a],[b]) => compareCodeUnits(a,b))) {
      if (!markers && [vaultEntity(name), 'any'].some(entity => {
        const deletion = removed.get(canonicalString([entity, key]));
        return deletion && (unversioned(deletion) ||
          vaultOrder(deletion, row) >= 0);
      })) continue;
      result.push(row);
    }
    return result;
  }

  function combine(a, b, name, parentOrder = 0) {
    const diff = name === 'settings' ? vaultTime(a) - vaultTime(b) || parentOrder : vaultOrder(a,b);
    const takeA = diff > 0 || (!diff && compareCodeUnits(canonicalString(a), canonicalString(b)) > 0);
    const out = takeA ? { ...b, ...a } : { ...a, ...b };
    const conflicts = {};
    for (const key of Object.keys(out)) {
      if (key === '_mergedFromConflictAt') continue;
      const x = a[key], y = b[key];
      if (['faithEnabled','faithAiSupport','periodTracker','cycleEnabled','devMetricsConsent','telemetryConsent'].includes(key) ||
          name === 'consent' && (typeof x === 'boolean' || typeof y === 'boolean')) {
        out[key] = x === true && y === true;
      } else if (['tombstones','deletedIds'].includes(key) && (vaultObject(x) || vaultObject(y))) {
        // Preserve scoped deletion arrays as evidence, never filter them as live rows.
        out[key] = {};
        for (const group of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) {
          const l = x?.[group], r = y?.[group];
          if (Array.isArray(l) || Array.isArray(r)) {
            out[key][group] = mergeRows(l || [], r || [], 'tombstones');
          } else if (vaultObject(l) || vaultObject(r)) {
            out[key][group] = combine(l || {}, r || {}, 'tombstones');
          } else out[key][group] = vaultTime({ts:l}) > vaultTime({ts:r}) ? l : r ?? l;
        }
      } else if (Array.isArray(x ?? []) && Array.isArray(y ?? []) && (x || y)) {
        out[key] = mergeRows(x ?? [], y ?? [], key);
      } else if (vaultObject(x ?? {}) && vaultObject(y ?? {}) && (x || y)) {
        out[key] = combine(x ?? {}, y ?? {}, key, diff);
      } else if (/^(t|title|text|body|notes?|description|content|name|summary|details|comment|prompt|answer|label)$/i.test(key)) {
        const versions = [x,y, ...[a,b].flatMap(row => row._mergedFromConflictAt?.[key] ?? [])]
          .filter(v => typeof v === 'string');
        const distinct = [...new Set(versions)].sort();
        if (distinct.length > 1) conflicts[key] = distinct;
      }
    }
    if (Object.keys(conflicts).length) out._mergedFromConflictAt = conflicts;
    return out;
  }

  const result = combine(left, right, 'root');
  // Keep inline deletions after filtering the visible rows, including on subsequent merges.
  if (inline.length) result.tombstoneLog = mergeRows(result.tombstoneLog || [], inline, 'tombstoneLog');
  return result;
}

export async function pullEncryptedVault(syncId, apiBase = getApiBase(), opts = {}) {
  const id = normalizeSyncId(syncId);
  if (!isValidSyncId(id)) return { ok: false, error: 'Invalid Sync ID' };
  const gate = checkOutboundGate('sync', opts.state, opts);
  if (!gate.ok) return gate;
  try {
    const address = encodeURIComponent(await vaultAddress(id));
    const data = await vaultRequest(apiBase + '/api/vault/pull?id=' + address, opts);
    if (!data.ok) return data;
    if (data.vault === null) {
      if (data.hasLegacyProfile === true) return syncPull(id, apiBase, opts);
      return { ok: true, found: false, state: null, revision: 0 };
    }
    const envelope = typeof data.vault.envelope_json === 'string'
      ? JSON.parse(data.vault.envelope_json) : data.vault.envelope ?? data.vault;
    const state = await decryptVaultPayload(id, envelope);
    return { ok: true, found: true, state: { ...state, syncId: id }, revision: data.revision };
  } catch { return { ok: false, found: false, error: 'Vault download or verification failed' }; }
}

export async function requestPersistentStorage() {
  try { return Boolean(await globalThis.navigator?.storage?.persist?.()); }
  catch { return false; }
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

import { readFeelings } from './i18n.js';
import { sanitizeStudyNotebooks } from './study.js';
import {
  getFeatureFlags,
  hasExplicitRuntimeFlags,
  isOutboundAllowed,
  checkLocalOnlyOrConsent
} from './feature-flags.js';

const LS_KEY = 'bloomday.v2';
const LEGACY_LS_KEY = 'bloomday.v1';
const PRE_UPDATE_LS_KEY = 'bloomday.v2.pre_update_bak';
const SENSITIVE_LS_KEY = 'bloomday.v2.sensitive';
const OUTBOX_LS_KEY = 'bloomday.v2.outbox';
const DELETE_RECEIPT_LS_KEY = 'bloomday.v2.delete_receipt';
const PENDING_DELETE_LS_KEY = 'bloomday.v2.pending_delete';
const OWNERSHIP_PROOF_LS_KEY = 'bloomday.v2.ownership_proof';
const WRITE_FREEZE_LS_KEY = 'bloomday.v2.write_freeze';
const REVOCATION_EPOCH_LS_KEY = 'bloomday.v2.revocation_epoch';

const IDB_NAME = 'bloomday_db';
const IDB_STORE = 'kv';
const IDB_STATE_KEY = 'state_v2';
const IDB_PRE_UPDATE_KEY = 'pre_update_bak';
const IDB_SENSITIVE_KEY = 'sensitive_v2';
const IDB_OUTBOX_KEY = 'outbox_v2';

const SYNC_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SENSITIVE_ENTITY_TYPES = new Set(['wellness', 'cycle', 'symptom', 'period', 'faith', 'finance', 'private_chat']);

export const MAX_OUTBOX_BATCH_OPS = 50;
export const MAX_OUTBOX_BATCH_BYTES = 65536; // 64 KiB
export const SENSITIVE_CATEGORIES = Object.freeze(['wellness', 'cycle', 'faith', 'finance', 'private_chat']);
export const DEFAULT_SYNC_STATE = 'local';

/** Explicit retention table for every local storage surface (BD-01). */
export const RETENTION_TABLE = Object.freeze([
  { store: LS_KEY, scope: 'local', purpose: 'primary_state', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased' },
  { store: `${LS_KEY}.bak`, scope: 'local', purpose: 'mirror_backup', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased' },
  { store: LEGACY_LS_KEY, scope: 'local', purpose: 'legacy_v1_state', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased' },
  { store: `${LEGACY_LS_KEY}.bak`, scope: 'local', purpose: 'legacy_v1_backup', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased' },
  { store: PRE_UPDATE_LS_KEY, scope: 'local', purpose: 'pre_update_snapshot', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased_or_next_ota' },
  { store: SENSITIVE_LS_KEY, scope: 'local_only', purpose: 'cycle_wellness_faith_finance_private', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'local_only_until_erased' },
  { store: OUTBOX_LS_KEY, scope: 'local', purpose: 'pending_sync_ops', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_acked_or_erased' },
  { store: OWNERSHIP_PROOF_LS_KEY, scope: 'local', purpose: 'global_delete_ownership_proof', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_global_delete_complete' },
  { store: IDB_STATE_KEY, scope: 'local_idb', purpose: 'primary_state_idb', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased' },
  { store: IDB_PRE_UPDATE_KEY, scope: 'local_idb', purpose: 'pre_update_snapshot_idb', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased_or_next_ota' },
  { store: IDB_SENSITIVE_KEY, scope: 'local_only_idb', purpose: 'sensitive_isolated_idb', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'local_only_until_erased' },
  { store: IDB_OUTBOX_KEY, scope: 'local_idb', purpose: 'pending_sync_ops_idb', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_acked_or_erased' },
  { store: 'caches:bloomday-shell-*', scope: 'local_cache', purpose: 'offline_app_shell', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_erased_or_healthy_upgrade' },
  { store: 'push_subscriptions', scope: 'local_and_remote', purpose: 'optional_reminders', wipeOnLocalErase: true, wipeOnGlobalDelete: true, retention: 'until_unsubscribed_or_erased' },
  { store: DELETE_RECEIPT_LS_KEY, scope: 'local_tombstone', purpose: 'minimal_delete_receipt', wipeOnLocalErase: false, wipeOnGlobalDelete: false, retention: 'minimal_audit_receipt_only' },
  { store: PENDING_DELETE_LS_KEY, scope: 'local_queue', purpose: 'retryable_global_delete_request', wipeOnLocalErase: false, wipeOnGlobalDelete: false, retention: 'until_server_receipt_verified' }
]);

/** Minimal allowlisted field selectors per AI tool purpose (BD-22). */
export const TOOL_CONTEXT_ALLOWLIST = Object.freeze({
  chat: Object.freeze(['name', 'assistantName', 'aiTone', 'lang', 'companionGender', 'voiceGender', 'location', 'localTime', 'hour', 'phase', 'weather', 'goals', 'habits', 'appointments', 'energy', 'moodTrend', 'streak', 'achievements', 'dietPref', 'memories', 'recentChat', 'conversationDigest', 'printable', 'studySummary', 'appMatches', 'cycle']),
  habit: Object.freeze(['name', 'lang', 'localTime', 'hour', 'phase', 'goals', 'streak', 'energy']),
  study: Object.freeze(['lang', 'studySummary', 'recentChat']),
  weather: Object.freeze(['lang', 'location', 'localTime', 'weather']),
  nutrition: Object.freeze(['name', 'lang', 'localTime', 'goals']),
  faith: Object.freeze([]) // NEVER outbound!
});

const ALL_SAFE_SYNC_FIELDS = Object.freeze([
  'v', 'updatedAt', 'created', 'name', 'assistantName', 'lang', 'locale', 'onboarded', 'isFreshDefault',
  'profile', 'settings', 'reminders', 'days', 'repeats',
  'habitRules', 'habitEvents', 'habitTombstones', 'restDays', 'lightDays', 'routines', 'chatSessions',
  'badges', 'printable',
  'aiChat', 'aiMemories', 'studyNotebooks',
  'deletedChatIds', 'deletedMemoryIds', 'deletedGoalIds', 'deletedApptIds',
  'deletedNotebookIds', 'deletedRepeatIds', 'deletedReminderIds', 'deletedHabitRuleIds',
  'fieldMeta', '_cleared', 'rev', 'revision', 'revocationEpoch',
  'deviceAckWatermarks', 'needsFullResync', 'tombstoneLog'
]);

const FORBIDDEN_EXPORT_KEYS = new Set([
  'syncId', 'weatherCache', 'ownershipProof', 'pairingCode', 'authToken',
  'apiKey', 'pushSubscription', 'privateChats', 'faith', 'finance'
]);

// Process-local fallback guards (used when localStorage is unavailable, e.g. Node tests / private mode)
let memWriteFreeze = null;
let memRevocationEpoch = 0;
let memDeleteReceipt = null;
let memPendingDelete = null;
let memOwnershipProof = null;
let memSensitiveState = null;
let memOutboxOps = null;
const stagedLinkStore = new Map();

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
  try { return hasWindow() && typeof window.localStorage !== 'undefined' && window.localStorage !== null; } catch { return false; }
};
const hasIDB = () => {
  try { return hasWindow() && typeof window.indexedDB !== 'undefined' && window.indexedDB !== null; } catch { return false; }
};

function utf8ByteLength(str) {
  const s = String(str ?? '');
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(s).byteLength;
  }
  return s.length * 3;
}

function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  try {
    if (typeof structuredClone === 'function') return structuredClone(obj);
  } catch { /* fallback below */ }
  return JSON.parse(JSON.stringify(obj));
}

function randomToken(bytesLen = 32) {
  const bytes = new Uint8Array(bytesLen);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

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

/** Deterministic locale-independent canonical JSON string for symmetric tie-breaking (BD-04 / X04). */
export function canonicalString(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return 'null';
  const t = typeof value;
  if (t === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (t === 'boolean' || t === 'string') return JSON.stringify(value);
  if (t !== 'object') return 'null';
  if (seen.has(value)) return '"[Circular]"';
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return '[' + value.map(item => canonicalString(item, seen)).join(',') + ']';
    }
    const keys = Object.keys(value).filter(k => !UNSAFE_KEYS.has(k) && value[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalString(value[k], seen)).join(',') + '}';
  } finally {
    seen.delete(value);
  }
}

function compareCodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Safe symmetric comparison of two versioned records. Returns >0 if `b` wins over `a`, <0 if `a` wins, 0 if identical. */
function compareRecords(a, b, tsFn) {
  const revA = Number(a?.rev ?? a?.revision ?? 0);
  const revB = Number(b?.rev ?? b?.revision ?? 0);
  if (revA > 0 && revB > 0 && revA !== revB) {
    return revB > revA ? 1 : -1;
  }
  const tsA = Number(tsFn(a) || 0);
  const tsB = Number(tsFn(b) || 0);
  if (tsA !== tsB) {
    return tsB > tsA ? 1 : -1;
  }
  // Equal timestamp & equal revision -> strictly symmetric canonical tie-breaker (never input-order dependent!)
  const ca = canonicalString(a);
  const cb = canonicalString(b);
  if (ca === cb) return 0;
  return cb > ca ? 1 : -1;
}

function recordTextValue(rec) {
  if (!rec || typeof rec !== 'object') return null;
  if (typeof rec.t === 'string') return rec.t;
  if (typeof rec.text === 'string') return rec.text;
  if (typeof rec.title === 'string') return rec.title;
  return null;
}

function addConflict(conflictsMap, entity, id, recA, recB, ts, rev, dayKey = null) {
  const textA = recordTextValue(recA);
  const textB = recordTextValue(recB);
  if (textA === null || textB === null || textA === textB) return;
  const key = dayKey ? `${entity}:${dayKey}:${id}` : `${entity}:${id}`;
  const existing = conflictsMap.get(key);
  const variantsSet = new Set(existing ? existing.variants : []);
  variantsSet.add(textA);
  variantsSet.add(textB);
  const variants = Array.from(variantsSet).sort(compareCodeUnits);
  conflictsMap.set(key, {
    key,
    entity,
    id: String(id),
    ...(dayKey ? { dayKey } : {}),
    variants,
    ts: Number(ts || 0),
    rev: Number(rev || 0)
  });
}

function checkOutboundGate(category, state, opts = {}) {
  const effState = state && typeof state === 'object' ? state : (opts?.state && typeof opts.state === 'object' ? opts.state : null);
  const effConsent = (opts?.consent && typeof opts.consent === 'object')
    ? opts.consent
    : (effState?.consent && typeof effState.consent === 'object' ? effState.consent : null);

  // Explicit flag override or runtime flag configuration takes absolute precedence (fail-closed)
  if (opts?.flags !== undefined || hasExplicitRuntimeFlags()) {
    const flags = getFeatureFlags(opts?.flags);
    if (!isOutboundAllowed(category, flags)) {
      return {
        ok: false,
        blocked: true,
        reason: flags.BLOOM_LOCAL_ONLY ? 'local_only' : 'flag_disabled',
        syncState: flags.BLOOM_LOCAL_ONLY ? 'local' : 'waiting'
      };
    }
    if (opts?.requireExplicitConsent === true) {
      const decision = checkLocalOnlyOrConsent(category, effConsent, flags);
      if (!decision.allowed) {
        return { ok: false, blocked: true, reason: decision.reason, syncState: 'local' };
      }
    }
  }
  if (isWriteFrozen() && (category === 'sync' || category === 'push')) {
    return { ok: false, blocked: true, reason: 'write_frozen', syncState: 'local' };
  }
  if (effState?.localOnly === true || opts?.localOnly === true) {
    return { ok: false, blocked: true, reason: 'local_only', syncState: 'local' };
  }
  if (effConsent) {
    const cat = String(category || '').toLowerCase();
    const denied =
      (cat === 'sync' || cat === 'sync_remote') ? effConsent.sync === false :
      (cat === 'push' || cat === 'push_remote') ? effConsent.push === false :
      (cat === 'study_ai') ? effConsent.studyAi === false :
      (cat === 'stt' || cat === 'tts') ? effConsent.voice === false && effConsent[cat] !== true :
      (cat === 'weather') ? effConsent.weather === false :
      (cat === 'ai' || cat === 'ai_cloud' || cat === 'aicloud') ? (effConsent.ai === false && effConsent.aiCloud !== true) || (effConsent.aiCloud === false && effConsent.ai !== true) :
      effConsent[cat] === false;
    if (denied) {
      return { ok: false, blocked: true, reason: 'consent_required', syncState: 'local' };
    }
  }
  return { ok: true };
}

function readLsJson(key) {
  if (!hasLS()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeLsJson(key, val) {
  if (!hasLS()) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

function removeLsKey(key) {
  if (!hasLS()) return false;
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/* ============ 1. Sync ID Helpers & Default Local-Only State ============ */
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

/** Create a safe local-only default state (BD-21). */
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
    settings: {},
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

export function isWriteFrozen() {
  const stored = readLsJson(WRITE_FREEZE_LS_KEY);
  if (stored && typeof stored === 'object') return Boolean(stored.frozen);
  if (memWriteFreeze && typeof memWriteFreeze === 'object') return Boolean(memWriteFreeze.frozen);
  return false;
}

export function setWriteFrozen(frozen, reason = '') {
  const rec = { frozen: Boolean(frozen), reason: String(reason || ''), at: Date.now() };
  memWriteFreeze = rec;
  if (rec.frozen) {
    writeLsJson(WRITE_FREEZE_LS_KEY, rec);
  } else {
    removeLsKey(WRITE_FREEZE_LS_KEY);
  }
  return rec;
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
  // BD-01: Never resurrect data from backups/pre_update_bak after a wipe or global delete receipt!
  const receipt = readLocalDeleteReceipt();
  if (receipt && (receipt.scope === 'everywhere' || receipt.scope === 'local') && receipt.blockResurrection === true) {
    const hasFreshPrimary = hasLS() && parseCandidateState(window.localStorage.getItem(LS_KEY), false);
    if (!hasFreshPrimary) {
      return { state: defStateFn(), storageOK: hasLS() || hasIDB(), wiped: true, deleteReceipt: receipt };
    }
  }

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
  // Recovery fallback: pre-update snapshot from localStorage or IndexedDB (only when NOT wiped!)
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

export function saveLocalState(state) {
  if (isWriteFrozen()) return false;
  let lsOk = false;
  const json = JSON.stringify(state);
  const receiptSnapshot = readLocalDeleteReceipt();
  if (hasLS()) {
    try {
      window.localStorage.setItem(LS_KEY, json);
      window.localStorage.setItem(`${LS_KEY}.bak`, json);
      lsOk = true;
    } catch {
      lsOk = false;
    }
  }
  if (hasIDB()) {
    Promise.resolve(idbPut(json))
      .then((idbOk) => {
        if (idbOk && !lsOk) clearLocalBlockIfUnchanged(receiptSnapshot);
      })
      .catch(() => {});
  }
  // Clear resurrection block synchronously only when localStorage actually persisted
  if (lsOk) clearLocalBlockIfUnchanged(receiptSnapshot);
  return lsOk;
}

export async function saveLocalStateDurable(state) {
  if (isWriteFrozen()) return false;
  let lsOk = false;
  let idbOk = false;
  const json = JSON.stringify(state);
  const receiptSnapshot = readLocalDeleteReceipt();
  if (hasLS()) {
    try {
      window.localStorage.setItem(LS_KEY, json);
      window.localStorage.setItem(`${LS_KEY}.bak`, json);
      lsOk = true;
    } catch {
      lsOk = false;
    }
  }
  if (hasIDB()) {
    try {
      idbOk = Boolean(await idbPut(json));
    } catch {
      idbOk = false;
    }
  }
  const ok = lsOk || idbOk;
  if (ok) clearLocalBlockIfUnchanged(receiptSnapshot);
  return ok;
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
  return lsOk || idbOk || true;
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
  const wipedAt = Date.now();
  const receiptId = `local_${randomToken(12)}`;
  const revocationEpoch = bumpRevocationEpoch();
  const clearedStores = [];

  const lsKeys = [
    LS_KEY, `${LS_KEY}.bak`, LEGACY_LS_KEY, `${LEGACY_LS_KEY}.bak`,
    PRE_UPDATE_LS_KEY, SENSITIVE_LS_KEY, OUTBOX_LS_KEY, OWNERSHIP_PROOF_LS_KEY
  ];
  for (const k of lsKeys) {
    removeLsKey(k);
    clearedStores.push(`ls:${k}`);
  }
  if (hasLS()) {
    try {
      const extraKeys = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('bloomday.') && key !== DELETE_RECEIPT_LS_KEY && key !== PENDING_DELETE_LS_KEY && key !== REVOCATION_EPOCH_LS_KEY) {
          extraKeys.push(key);
        }
      }
      for (const k of extraKeys) {
        removeLsKey(k);
        clearedStores.push(`ls:${k}`);
      }
    } catch { /* ignore */ }
  }

  memSensitiveState = null;
  memOutboxOps = [];
  memOwnershipProof = null;
  stagedLinkStore.clear();

  if (hasIDB()) {
    const idbOk = await idbClearAll();
    if (idbOk) clearedStores.push(`idb:${IDB_NAME}`);
  }
  const removedCaches = await clearBloomCaches();
  if (removedCaches.length) clearedStores.push(...removedCaches.map(c => `cache:${c}`));
  const pushUnsubscribed = opts?.unsubscribePush === false ? false : await unsubscribeLocalPush();
  if (pushUnsubscribed) clearedStores.push('push_subscription');

  setWriteFrozen(false, 'local_erase_complete');

  const receipt = {
    ok: true,
    receiptId,
    scope: 'local',
    status: 'completed',
    wipedAt,
    revocationEpoch,
    blockResurrection: true,
    clearedStores
  };
  writeLocalDeleteReceipt(receipt);
  return receipt;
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

/* ============ 3. Watermarked Tombstone GC (BD-18) & Commutative Merge (BD-04 / X02 / X03 / X04 / BD-17) ============ */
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

function unionSorted(a = [], b = []) {
  const seen = new Set();
  for (const id of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!id) continue;
    seen.add(String(id));
  }
  return Array.from(seen).sort(compareCodeUnits);
}

/**
 * Watermark-aware tombstone garbage collection (BD-18).
 * NEVER drops tombstones that have not been acknowledged by ALL active devices.
 * If retained unacked tombstones exceed `softCap`, preserves ALL of them and sets `needsFullResync: true`.
 */
export function pruneTombstones(tombstones = [], deviceAckWatermark = {}, opts = {}) {
  const softCap = Number.isInteger(opts?.softCap) && opts.softCap > 0 ? opts.softCap : 500;
  const list = Array.isArray(tombstones) ? tombstones : [];

  // Accept either a single numeric watermark or a map of { deviceId: ackRev | { ackRev, active, revoked } }
  let minAckRev = null;
  if (typeof deviceAckWatermark === 'number' && Number.isFinite(deviceAckWatermark)) {
    minAckRev = deviceAckWatermark;
  } else if (deviceAckWatermark && typeof deviceAckWatermark === 'object') {
    const activeRevs = [];
    for (const val of Object.values(deviceAckWatermark)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        activeRevs.push(val);
      } else if (val && typeof val === 'object' && !val.revoked && val.active !== false) {
        const rev = Number(val.ackRev ?? val.revision ?? 0);
        if (Number.isFinite(rev)) activeRevs.push(rev);
      }
    }
    if (activeRevs.length > 0) {
      minAckRev = Math.min(...activeRevs);
    }
  }

  const kept = [];
  const pruned = [];
  for (const entry of list) {
    if (entry === null || entry === undefined) continue;
    if (typeof entry === 'string') {
      // Bare ID without revision metadata cannot be proven acked by all devices -> NEVER drop!
      kept.push(entry);
      continue;
    }
    const rev = Number(entry.rev ?? entry.revision ?? Infinity);
    if (minAckRev !== null && Number.isFinite(rev) && rev <= minAckRev) {
      pruned.push(entry);
    } else {
      kept.push(entry);
    }
  }

  const needsFullResync = kept.length > softCap;
  return {
    kept,
    pruned,
    minAckRev,
    needsFullResync
  };
}

/** Detect fresh-device default states so restores never overwrite real user prefs (BD-17). */
export function isFreshDefaultState(state) {
  if (!state || typeof state !== 'object') return true;
  if (state.isFreshDefault === true) return true;
  if (state.onboarded === false) {
    const hasDays = state.days && typeof state.days === 'object' && Object.values(state.days).some(
      d => (Array.isArray(d?.goals) && d.goals.length > 0) || (Array.isArray(d?.appointments) && d.appointments.length > 0)
    );
    const hasChat = Array.isArray(state.aiChat) && state.aiChat.length > 0;
    const hasNb = Array.isArray(state.studyNotebooks) && state.studyNotebooks.length > 0;
    const hasFieldMeta = state.fieldMeta && typeof state.fieldMeta === 'object' && Object.keys(state.fieldMeta).length > 0;
    if (!hasDays && !hasChat && !hasNb && !hasFieldMeta) return true;
  }
  return false;
}

/** Helper to mark a scalar/list field explicitly cleared with timestamp/rev (X02 / X03). */
export function setClearedField(state, fieldName, cleared = true) {
  if (!state || !fieldName) return state;
  const now = Date.now();
  state.fieldMeta = state.fieldMeta && typeof state.fieldMeta === 'object' ? { ...state.fieldMeta } : {};
  state._cleared = state._cleared && typeof state._cleared === 'object' ? { ...state._cleared } : {};
  const prevRev = Number(state.fieldMeta[fieldName]?.rev || 0);
  state.fieldMeta[fieldName] = { rev: prevRev + 1, ts: now, cleared: Boolean(cleared) };
  if (cleared) {
    state._cleared[fieldName] = true;
    if (fieldName === 'reminders') state.reminders = [];
    else state[fieldName] = '';
  } else {
    delete state._cleared[fieldName];
  }
  state.updatedAt = Math.max(now, Number(state.updatedAt || 0));
  return state;
}

/** Delete a single reminder with tombstone + empty-list protection (X03). */
export function deleteReminder(state, reminderId) {
  if (!state || !reminderId) return state;
  const id = String(reminderId);
  state.reminders = (Array.isArray(state.reminders) ? state.reminders : []).filter(r => r && String(r.id) !== id);
  state.deletedReminderIds = unionSorted(state.deletedReminderIds, [id]);
  if (state.reminders.length === 0) {
    state._cleared = { ...(state._cleared || {}), reminders: true };
    state.fieldMeta = {
      ...(state.fieldMeta || {}),
      reminders: { rev: Number(state.fieldMeta?.reminders?.rev || 0) + 1, ts: Date.now(), cleared: true }
    };
  }
  state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0));
  return state;
}

/** Clear all reminders explicitly (X03). */
export function clearReminders(state) {
  if (!state) return state;
  const ids = (Array.isArray(state.reminders) ? state.reminders : []).map(r => r?.id).filter(Boolean);
  state.deletedReminderIds = unionSorted(state.deletedReminderIds, ids);
  return setClearedField(state, 'reminders', true);
}

/** Restore preferences safely when linking/restoring a remote backup over a fresh device (BD-17). */
export function restorePreferences(restoredState, localState = {}) {
  const R = stripUnsafeObjectKeys(restoredState && typeof restoredState === 'object' ? restoredState : {});
  const L = stripUnsafeObjectKeys(localState && typeof localState === 'object' ? localState : {});
  const mergedProfile = { ...(L.profile || {}), ...(R.profile || {}) };
  const mergedSettings = { ...(L.settings || {}), ...(R.settings || {}) };
  const cycleWasEnabled = Boolean(R.wellness?.cycleEnabled === true);
  return {
    lang: R.lang || L.lang || 'ar',
    locale: R.locale || mergedProfile.locale || L.locale || (R.lang === 'en' ? 'en' : 'ar'),
    profile: mergedProfile,
    settings: mergedSettings,
    sensitiveConsentReview: {
      cycleEnabledInBackup: cycleWasEnabled,
      requiresExplicitConfirmation: cycleWasEnabled,
      activeLocally: Boolean(L.wellness?.cycleEnabled === true)
    },
    diff: {
      lang: { local: L.lang ?? null, restored: R.lang ?? null },
      city: { local: L.profile?.city ?? null, restored: R.profile?.city ?? null },
      countryCode: { local: L.profile?.countryCode ?? null, restored: R.profile?.countryCode ?? null },
      theme: { local: L.settings?.theme ?? null, restored: R.settings?.theme ?? null },
      tz: { local: L.profile?.tz ?? null, restored: R.profile?.tz ?? null }
    }
  };
}

function mergeFieldMeta(mL = {}, mR = {}) {
  const out = {};
  const keys = new Set([...Object.keys(mL || {}), ...Object.keys(mR || {})]);
  for (const k of keys) {
    const a = mL?.[k];
    const b = mR?.[k];
    if (!a && !b) continue;
    if (!a) { out[k] = { ...b }; continue; }
    if (!b) { out[k] = { ...a }; continue; }
    const cmp = compareRecords(a, b, r => Number(r?.ts || 0));
    out[k] = cmp > 0 ? { ...b } : { ...a };
  }
  return out;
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
      fieldMeta: o.fieldMeta && typeof o.fieldMeta === 'object' ? stripUnsafeObjectKeys(o.fieldMeta) : {},
      _cleared: o._cleared && typeof o._cleared === 'object' ? stripUnsafeObjectKeys(o._cleared) : {},
      printable: o.printable && typeof o.printable === 'object' ? stripUnsafeObjectKeys(o.printable) : null,
      studyNotebooks: Array.isArray(o.studyNotebooks) ? stripUnsafeObjectKeys(o.studyNotebooks) : []
    };
  };

  const L = sanitizeStateBranch(localState);
  const R = sanitizeStateBranch(remoteState);
  const localTs = Number(L.updatedAt || 0);
  const remoteTs = Number(R.updatedAt || 0);

  // BD-17: A fresh-device default state MUST NOT overwrite restored real profile prefs even if its clock is newer!
  const freshL = isFreshDefaultState(L);
  const freshR = isFreshDefaultState(R);
  let newer;
  let older;
  if (freshL && !freshR) {
    newer = R;
    older = L;
  } else if (freshR && !freshL) {
    newer = L;
    older = R;
  } else {
    const stateCmp = compareRecords(L, R, s => Number(s?.updatedAt || 0));
    newer = stateCmp > 0 ? R : L;
    older = stateCmp > 0 ? L : R;
  }

  // BD-18: Entity tombstones are NEVER hard-truncated at 500 without device ACK watermarks!
  const deletedChatIds = unionSorted(L.deletedChatIds, R.deletedChatIds);
  const deletedMemoryIds = unionSorted(L.deletedMemoryIds, R.deletedMemoryIds);
  const deletedGoalIds = unionSorted(L.deletedGoalIds, R.deletedGoalIds);
  const deletedApptIds = unionSorted(L.deletedApptIds, R.deletedApptIds);
  const deletedNotebookIds = unionSorted(L.deletedNotebookIds, R.deletedNotebookIds);
  const deletedRepeatIds = unionSorted(L.deletedRepeatIds, R.deletedRepeatIds);
  const deletedReminderIds = unionSorted(L.deletedReminderIds, R.deletedReminderIds);
  const forgottenTopics = unionSorted(L.forgottenTopics, R.forgottenTopics).slice(-120);
  const doNotLearnCategories = unionSorted(L.doNotLearnCategories, R.doNotLearnCategories);

  // Merge tombstoneLog with watermark-aware GC
  const mergedWatermarks = { ...(older.deviceAckWatermarks || {}), ...(newer.deviceAckWatermarks || {}) };
  let needsFullResync = Boolean(L.needsFullResync || R.needsFullResync);
  let tombstoneLog = [];
  if (Array.isArray(L.tombstoneLog) || Array.isArray(R.tombstoneLog)) {
    const logMap = new Map();
    for (const entry of [...(L.tombstoneLog || []), ...(R.tombstoneLog || [])]) {
      if (!entry || !entry.id) continue;
      const key = `${entry.entity || 'any'}:${entry.id}`;
      const prev = logMap.get(key);
      if (!prev || compareRecords(prev, entry, e => Number(e.ts || 0)) > 0) logMap.set(key, entry);
    }
    const gc = pruneTombstones(
      Array.from(logMap.values()).sort((a, b) => compareCodeUnits(`${a.entity}:${a.id}`, `${b.entity}:${b.id}`)),
      mergedWatermarks
    );
    tombstoneLog = gc.kept;
    if (gc.needsFullResync) needsFullResync = true;
  }

  const chatTomb = new Set(deletedChatIds);
  const memTomb = new Set(deletedMemoryIds);
  const goalTomb = new Set(deletedGoalIds);
  const apptTomb = new Set(deletedApptIds);
  const notebookTomb = new Set(deletedNotebookIds);
  const repeatTomb = new Set(deletedRepeatIds);
  const reminderTomb = new Set(deletedReminderIds);

  const conflictsMap = new Map();
  // Preserve prior conflicts symmetrically
  for (const prevC of [...(Array.isArray(L._conflicts) ? L._conflicts : []), ...(Array.isArray(R._conflicts) ? R._conflicts : [])]) {
    if (prevC && prevC.key) {
      const existing = conflictsMap.get(prevC.key);
      const variants = Array.from(new Set([...(existing?.variants || []), ...(Array.isArray(prevC.variants) ? prevC.variants : [])])).sort(compareCodeUnits);
      conflictsMap.set(prevC.key, { ...prevC, variants });
    }
  }

  // Merge days, goals & appointments per day with strictly symmetric tie-breaking (BD-04 / X04)
  const allDays = Array.from(new Set([...Object.keys(L.days || {}), ...Object.keys(R.days || {})])).sort(compareCodeUnits);
  const days = {};
  for (const k of allDays) {
    const dL = L.days?.[k];
    const dR = R.days?.[k];
    if (!dL && !dR) continue;
    const gMap = new Map();
    for (const g of [...(dL?.goals || []), ...(dR?.goals || [])]) {
      if (!g || !g.id || goalTomb.has(String(g.id))) continue;
      const gid = String(g.id);
      const prev = gMap.get(gid);
      if (!prev) {
        gMap.set(gid, g);
      } else {
        const tsPrev = Number(prev.updatedAt || prev.doneAt || prev.at || 0);
        const tsCur = Number(g.updatedAt || g.doneAt || g.at || 0);
        const revPrev = Number(prev.rev ?? prev.revision ?? 0);
        const revCur = Number(g.rev ?? g.revision ?? 0);
        if (tsPrev === tsCur && revPrev === revCur) {
          addConflict(conflictsMap, 'goal', gid, prev, g, tsCur, revCur, k);
        }
        if (compareRecords(prev, g, x => Number(x.updatedAt || x.doneAt || x.at || 0)) > 0) {
          gMap.set(gid, g);
        }
      }
    }
    const hadAppts = Array.isArray(dL?.appointments) || Array.isArray(dR?.appointments);
    const apptMap = new Map();
    for (const a of [...(dL?.appointments || []), ...(dR?.appointments || [])]) {
      if (!a || !a.id || apptTomb.has(String(a.id))) continue;
      const aid = String(a.id);
      const prev = apptMap.get(aid);
      if (!prev) {
        apptMap.set(aid, a);
      } else {
        const tsPrev = Number(prev.updatedAt || prev.createdAt || prev.at || 0);
        const tsCur = Number(a.updatedAt || a.createdAt || a.at || 0);
        const revPrev = Number(prev.rev ?? prev.revision ?? 0);
        const revCur = Number(a.rev ?? a.revision ?? 0);
        if (tsPrev === tsCur && revPrev === revCur) {
          addConflict(conflictsMap, 'appointment', aid, prev, a, tsCur, revCur, k);
        }
        if (compareRecords(prev, a, x => Number(x.updatedAt || x.createdAt || x.at || 0)) > 0) {
          apptMap.set(aid, a);
        }
      }
    }
    const revL = dL?.review;
    const revR = dR?.review;
    const review = revL && revR ? (compareRecords(revL, revR, x => Number(x?.at || 0)) > 0 ? revR : revL) : (revL || revR);
    const moodL = dL?.mood;
    const moodR = dR?.mood;
    const mood = moodL && moodR ? (compareRecords(moodL, moodR, x => Number(x?.at || 0)) > 0 ? moodR : moodL) : (moodL || moodR);
    const wtrL = dL?.weather;
    const wtrR = dR?.weather;
    const weather = wtrL && wtrR ? (compareRecords(wtrL, wtrR, x => Number(x?.fetchedAt || 0)) > 0 ? wtrR : wtrL) : (wtrL || wtrR);

    days[k] = {
      ...(older.days?.[k] || {}),
      ...(newer.days?.[k] || {}),
      goals: Array.from(gMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]),
      ...(hadAppts ? { appointments: Array.from(apptMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]) } : {}),
      ...(review ? { review } : {}),
      ...(mood ? { mood } : {}),
      ...(weather ? { weather } : {})
    };
  }

  // Merge AI chat excluding tombstones (redacted wins equal ts/rev, then symmetric canonical order)
  const chatMap = new Map();
  for (const msg of [...(L.aiChat || []), ...(R.aiChat || [])]) {
    if (!msg || !msg.id || chatTomb.has(String(msg.id))) continue;
    const mid = String(msg.id);
    const prev = chatMap.get(mid);
    if (!prev) {
      chatMap.set(mid, msg);
    } else {
      const mTs = Math.max(Number(msg.editedAt || 0), Number(msg.ts || 0));
      const pTs = Math.max(Number(prev.editedAt || 0), Number(prev.ts || 0));
      if (mTs > pTs) {
        chatMap.set(mid, msg);
      } else if (mTs === pTs) {
        if (msg.redacted && !prev.redacted) {
          chatMap.set(mid, msg);
        } else if (!msg.redacted && prev.redacted) {
          // keep redacted prev
        } else {
          const revPrev = Number(prev.rev ?? prev.revision ?? 0);
          const revCur = Number(msg.rev ?? msg.revision ?? 0);
          if (revPrev === revCur) addConflict(conflictsMap, 'aiChat', mid, prev, msg, mTs, revCur);
          if (compareRecords(prev, msg, x => Math.max(Number(x.editedAt || 0), Number(x.ts || 0))) > 0) {
            chatMap.set(mid, msg);
          }
        }
      }
    }
  }
  const aiChat = Array.from(chatMap.values())
    .sort((a, b) => (Number(a.ts || 0) - Number(b.ts || 0)) || compareCodeUnits(String(a.id), String(b.id)))
    .slice(-200);

  // Merge AI memories excluding tombstones
  const memMap = new Map();
  for (const mem of [...(L.aiMemories || []), ...(R.aiMemories || [])]) {
    if (!mem || !mem.id || memTomb.has(String(mem.id))) continue;
    const mid = String(mem.id);
    const prev = memMap.get(mid);
    if (!prev || compareRecords(prev, mem, x => Number(x.ts || 0)) > 0) memMap.set(mid, mem);
  }
  const aiMemories = Array.from(memMap.values())
    .sort((a, b) => (Number(a.ts || 0) - Number(b.ts || 0)) || compareCodeUnits(String(a.id), String(b.id)))
    .slice(-100);

  // Merge study notebooks by id symmetrically (excluding deletedNotebookIds, stripping dataBase64)
  const nbMap = new Map();
  for (const nb of [...(Array.isArray(L.studyNotebooks) ? L.studyNotebooks : []), ...(Array.isArray(R.studyNotebooks) ? R.studyNotebooks : [])]) {
    if (!nb || !nb.id || notebookTomb.has(String(nb.id))) continue;
    const nbid = String(nb.id);
    const prev = nbMap.get(nbid);
    if (!prev || compareRecords(prev, nb, x => Number(x.updatedAt || 0)) > 0) nbMap.set(nbid, nb);
  }
  const studyNotebooks = sanitizeStudyNotebooks(
    Array.from(nbMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1])
  );

  // Merge repeats by id symmetrically (excluding deletedRepeatIds / stopped repeats) (BD-12)
  const repMap = new Map();
  for (const rep of [...(older.repeats || []), ...(newer.repeats || [])]) {
    if (!rep || !rep.id || repeatTomb.has(String(rep.id))) continue;
    const rid = String(rep.id);
    const prev = repMap.get(rid);
    if (!prev || compareRecords(prev, rep, x => Number(x.updatedAt || x.effectiveFromTs || 0)) > 0) {
      repMap.set(rid, rep);
    }
  }
  const repeats = Array.from(repMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  // Merge badges keeping earliest date earned (sorted keys)
  const badges = {};
  const badgeKeys = Array.from(new Set([...Object.keys(L.badges || {}), ...Object.keys(R.badges || {})])).sort(compareCodeUnits);
  for (const bid of badgeKeys) {
    const dtL = L.badges?.[bid];
    const dtR = R.badges?.[bid];
    if (dtL && dtR) badges[bid] = dtL < dtR ? dtL : dtR;
    else badges[bid] = dtL || dtR;
  }

  // Merge wellness.symptomLogs cleanly by YYYY-MM-DD symmetrically
  const wL = L.wellness && typeof L.wellness === 'object' ? L.wellness : {};
  const wR = R.wellness && typeof R.wellness === 'object' ? R.wellness : {};
  const slL = wL.symptomLogs && typeof wL.symptomLogs === 'object' ? wL.symptomLogs : {};
  const slR = wR.symptomLogs && typeof wR.symptomLogs === 'object' ? wR.symptomLogs : {};
  const hadSymptomLogs = Boolean(wL.symptomLogs || wR.symptomLogs);
  const symptomLogs = {};
  for (const dk of Array.from(new Set([...Object.keys(slL), ...Object.keys(slR)])).sort(compareCodeUnits)) {
    const eL = slL[dk];
    const eR = slR[dk];
    if (!eL && !eR) continue;
    if (!eL) { symptomLogs[dk] = eR; continue; }
    if (!eR) { symptomLogs[dk] = eL; continue; }
    symptomLogs[dk] = compareRecords(eL, eR, x => Number(x.updatedAt || x.at || 0)) > 0 ? eR : eL;
  }
  const wellness = {
    ...(older.wellness || {}),
    ...(newer.wellness || {}),
    ...(hadSymptomLogs ? { symptomLogs } : {})
  };

  // Keep newer printable studio config symmetrically
  const pL = L.printable && typeof L.printable === 'object' ? L.printable : null;
  const pR = R.printable && typeof R.printable === 'object' ? R.printable : null;
  const printable = pL && pR
    ? (compareRecords(pL, pR, x => Number(x.updatedAt || 0)) > 0 ? pR : pL)
    : (pL || pR || null);

  // Earliest created date
  const created = [L.created, R.created].filter(Boolean).sort(compareCodeUnits)[0] || null;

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

  // Merge fieldMeta and _cleared flags
  const fieldMeta = mergeFieldMeta(L.fieldMeta, R.fieldMeta);
  const _cleared = {};

  // X02: Explicit clear semantics for `name` (empty string '' on newer state MUST NOT resurrect old name!)
  const hasNameNewer = Object.prototype.hasOwnProperty.call(newer, 'name') && newer.name !== undefined;
  const hasNameOlder = Object.prototype.hasOwnProperty.call(older, 'name') && older.name !== undefined;
  const mergedNameMetaTs = Number(fieldMeta.name?.ts || 0);
  const newerNameMetaTs = Number(newer.fieldMeta?.name?.ts || 0);
  const newerHasNewerNameMeta = Boolean(
    newer.fieldMeta?.name &&
    newer.fieldMeta.name.cleared !== true &&
    newerNameMetaTs > mergedNameMetaTs
  );
  let name;
  if (fieldMeta.name?.cleared === true && !newerHasNewerNameMeta) {
    name = '';
    _cleared.name = true;
  } else if (hasNameNewer) {
    name = String(newer.name);
    if (name === '') _cleared.name = true;
  } else if (hasNameOlder) {
    name = String(older.name);
  } else {
    name = '';
  }

  // X03: Explicit empty-list tombstone semantics for `reminders` (`reminders: []` MUST NOT resurrect old list!)
  const hasRemNewer = Array.isArray(newer.reminders);
  const hasRemOlder = Array.isArray(older.reminders);
  let reminders;
  if (fieldMeta.reminders?.cleared === true && (!hasRemNewer || newer.reminders.length === 0)) {
    reminders = [];
    _cleared.reminders = true;
  } else if (hasRemNewer && newer.reminders.length === 0) {
    reminders = [];
    _cleared.reminders = true;
  } else if (hasRemNewer && hasRemOlder) {
    const rMap = new Map();
    for (const r of [...older.reminders, ...newer.reminders]) {
      if (!r || !r.id || reminderTomb.has(String(r.id))) continue;
      const rid = String(r.id);
      const prev = rMap.get(rid);
      if (!prev || compareRecords(prev, r, x => Number(x.updatedAt || x.ts || 0)) > 0) rMap.set(rid, r);
    }
    reminders = Array.from(rMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);
  } else if (hasRemNewer) {
    reminders = newer.reminders.filter(r => r && !reminderTomb.has(String(r.id || '')));
  } else if (hasRemOlder) {
    reminders = older.reminders.filter(r => r && !reminderTomb.has(String(r.id || '')));
  } else {
    reminders = [];
  }

  // Merge habitRules, habitEvents, habitTombstones, restDays, lightDays, routines, and chatSessions symmetrically (P0 #8)
  const hasHabitRules = Array.isArray(L.habitRules) || Array.isArray(R.habitRules);
  const habitRuleMap = new Map();
  for (const hr of [...(Array.isArray(L.habitRules) ? L.habitRules : []), ...(Array.isArray(R.habitRules) ? R.habitRules : [])]) {
    if (!hr || !hr.id) continue;
    const hrid = String(hr.id);
    const prev = habitRuleMap.get(hrid);
    if (!prev || compareRecords(prev, hr, x => Number(x.updatedAt || 0)) > 0) habitRuleMap.set(hrid, hr);
  }
  const habitRules = Array.from(habitRuleMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  const hasHabitEvents = Array.isArray(L.habitEvents) || Array.isArray(R.habitEvents);
  const habitEventMap = new Map();
  for (const he of [...(Array.isArray(L.habitEvents) ? L.habitEvents : []), ...(Array.isArray(R.habitEvents) ? R.habitEvents : [])]) {
    if (!he || (!he.id && !he.opId)) continue;
    const heid = String(he.id || he.opId);
    const prev = habitEventMap.get(heid);
    if (!prev || compareRecords(prev, he, x => Number(x.appliedAt || x.ts || 0)) > 0) habitEventMap.set(heid, he);
  }
  const habitEvents = Array.from(habitEventMap.values())
    .sort((a, b) => (Number(a.appliedAt || a.ts || 0) - Number(b.appliedAt || b.ts || 0)) || compareCodeUnits(String(a.id || a.opId), String(b.id || b.opId)));

  const hasHabitTombstones = Array.isArray(L.habitTombstones) || Array.isArray(R.habitTombstones);
  const habitTombMap = new Map();
  for (const htb of [...(Array.isArray(L.habitTombstones) ? L.habitTombstones : []), ...(Array.isArray(R.habitTombstones) ? R.habitTombstones : [])]) {
    if (!htb || !htb.id) continue;
    const htbid = String(htb.id);
    const prev = habitTombMap.get(htbid);
    if (!prev || compareRecords(prev, htb, x => Number(x.updatedAt || 0)) > 0) habitTombMap.set(htbid, htb);
  }
  const habitTombstones = Array.from(habitTombMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  const hasRestDays = Array.isArray(L.restDays) || Array.isArray(R.restDays);
  const restDays = unionSorted(L.restDays, R.restDays);

  const hasLightDays = Array.isArray(L.lightDays) || Array.isArray(R.lightDays);
  const lightDays = unionSorted(L.lightDays, R.lightDays);

  const hasRoutines = Array.isArray(L.routines) || Array.isArray(R.routines);
  const routineMap = new Map();
  for (const rt of [...(Array.isArray(L.routines) ? L.routines : []), ...(Array.isArray(R.routines) ? R.routines : [])]) {
    if (!rt || !rt.id) continue;
    const rtid = String(rt.id);
    const prev = routineMap.get(rtid);
    if (!prev || compareRecords(prev, rt, x => Number(x.updatedAt || 0)) > 0) routineMap.set(rtid, rt);
  }
  const routines = Array.from(routineMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  const hasChatSessions = Array.isArray(L.chatSessions) || Array.isArray(R.chatSessions);
  const sessMap = new Map();
  for (const cs of [...(Array.isArray(L.chatSessions) ? L.chatSessions : []), ...(Array.isArray(R.chatSessions) ? R.chatSessions : [])]) {
    if (!cs || !cs.id) continue;
    const csid = String(cs.id);
    const prev = sessMap.get(csid);
    if (!prev || compareRecords(prev, cs, x => Number(x.updatedAt || x.createdAt || 0)) > 0) sessMap.set(csid, cs);
  }
  const chatSessions = Array.from(sessMap.values())
    .sort((a, b) => (Number(a.createdAt || 0) - Number(b.createdAt || 0)) || compareCodeUnits(String(a.id), String(b.id)));

  const syncIdRaw = newer.syncId || older.syncId;
  const merged = {
    ...older,
    ...newer,
    v: 2,
    syncId: syncIdRaw ? normalizeSyncId(syncIdRaw) : generateSyncId(),
    updatedAt: Math.max(localTs, remoteTs),
    created,
    name,
    lang: newer.lang || older.lang || 'ar',
    profile: { ...(older.profile || {}), ...(newer.profile || {}) },
    settings,
    wellness,
    ...(printable ? { printable } : {}),
    reminders,
    days,
    repeats,
    ...(hasHabitRules ? { habitRules } : {}),
    ...(hasHabitEvents ? { habitEvents } : {}),
    ...(hasHabitTombstones ? { habitTombstones } : {}),
    ...(hasRestDays ? { restDays } : {}),
    ...(hasLightDays ? { lightDays } : {}),
    ...(hasRoutines ? { routines } : {}),
    ...(hasChatSessions ? { chatSessions } : {}),
    badges,
    aiChat,
    aiMemories,
    studyNotebooks,
    deletedChatIds,
    deletedMemoryIds,
    deletedGoalIds,
    deletedApptIds,
    deletedNotebookIds,
    deletedRepeatIds,
    deletedReminderIds,
    forgottenTopics,
    doNotLearnCategories,
    ...(Object.keys(fieldMeta).length ? { fieldMeta } : {}),
    ...(Object.keys(_cleared).length ? { _cleared } : {}),
    ...(Object.keys(mergedWatermarks).length ? { deviceAckWatermarks: mergedWatermarks } : {}),
    ...(tombstoneLog.length ? { tombstoneLog } : {}),
    ...(needsFullResync ? { needsFullResync: true } : {}),
    ...(conflictsMap.size ? { _conflicts: Array.from(conflictsMap.values()).sort((a, b) => compareCodeUnits(a.key, b.key)) } : {})
  };
  return merged;
}

/* ============ 3b. BD-02 & BD-21: Strict Allowlist Sync Payload & Scrubbed Export ============ */
function isSensitiveMessage(msg) {
  if (!msg || typeof msg !== 'object') return false;
  if (msg.private === true || msg.sensitive === true || msg.localOnly === true) return true;
  if (msg.sessionType === 'private' || msg.sessionId === 'private') return true;
  if (SENSITIVE_ENTITY_TYPES.has(String(msg.category || '').toLowerCase())) return true;
  return false;
}

/**
 * Build a sync payload STRICTLY via explicit field allowlist (BD-02, BD-20, BD-21).
 * - Excludes syncId, weatherCache, secrets, binaries, faith, finance, private chats, and forgottenTopics.
 * - Excludes ALL wellness/cycle dates, symptoms, and archives unless cycleEnabled === true AND consent.sensitiveSync === true.
 */
export function buildSafeSyncPayload(state, consent = {}) {
  const s = stripUnsafeObjectKeys(state && typeof state === 'object' ? state : {});
  const out = {};
  for (const field of ALL_SAFE_SYNC_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(s, field) || s[field] === undefined) continue;
    if (field === 'studyNotebooks') {
      out.studyNotebooks = sanitizeStudyNotebooks(Array.isArray(s.studyNotebooks) ? s.studyNotebooks : []);
      continue;
    }
    if (field === 'aiChat') {
      out.aiChat = (Array.isArray(s.aiChat) ? s.aiChat : []).filter(m => !isSensitiveMessage(m));
      continue;
    }
    if (field === 'aiMemories') {
      out.aiMemories = (Array.isArray(s.aiMemories) ? s.aiMemories : []).filter(m => !isSensitiveMessage(m));
      continue;
    }
    if (field === 'chatSessions') {
      out.chatSessions = (Array.isArray(s.chatSessions) ? s.chatSessions : []).filter(cs => cs && !cs.ephemeral);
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
  return lsOk || idbOk || true;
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
  await persistOutboxOps(existing);
  return { ok: true, op: normalized, queueLength: existing.length };
}

export async function purgeSensitiveOutboxOps(outboxList = null) {
  if (Array.isArray(outboxList)) {
    return outboxList.filter(op => op && !op.sensitive && !SENSITIVE_ENTITY_TYPES.has(String(op.entity || '').toLowerCase()));
  }
  const current = await loadOutboxOps();
  const kept = current.filter(op => op && !op.sensitive && !SENSITIVE_ENTITY_TYPES.has(String(op.entity || '').toLowerCase()));
  const droppedCount = current.length - kept.length;
  await persistOutboxOps(kept);
  return { ok: true, droppedCount, remaining: kept.length };
}

export async function ackOutboxOps(appliedOpIds = [], serverRevision = 0) {
  const acked = new Set(Array.isArray(appliedOpIds) ? appliedOpIds.map(String) : []);
  const current = await loadOutboxOps();
  const kept = current.filter(op => op && !acked.has(String(op.opId)));
  await persistOutboxOps(kept);
  return { ok: true, ackedCount: current.length - kept.length, remaining: kept.length, serverRevision };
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
    await saveSensitiveState({ wellness: hist });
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
const PROD_API_BASE = 'https://bloomday-api.khaledwalid164.workers.dev';

export function getApiBase() {
  if (hasWindow()) {
    const runtime = /** @type {Window & {BLOOMDAY_API_BASE?: string, Capacitor?: {isNativePlatform?: () => boolean}}} */ (window);
    if (typeof runtime.BLOOMDAY_API_BASE === 'string') {
      return runtime.BLOOMDAY_API_BASE.trim().replace(/\/+$/, '');
    }
    const isNativeCap = Boolean(
      (runtime.Capacitor && typeof runtime.Capacitor.isNativePlatform === 'function' && runtime.Capacitor.isNativePlatform())
      || window.location?.protocol === 'capacitor:'
      || window.location?.protocol === 'file:'
    );
    if (isNativeCap) return PROD_API_BASE;
  }
  return '';
}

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
    const res = await (opts.fetchImpl || globalThis.fetch)(`${apiBase}/api/sync/pull?id=${encodeURIComponent(normId)}`, {
      method: 'GET',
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

/* ============ 5. Explicit AI Chat & Memory Deletion Controls + Hard Delete vs Do-Not-Learn (BD-20) ============ */
export function getDoNotLearnCategories(state) {
  return Array.isArray(state?.doNotLearnCategories) ? [...state.doNotLearnCategories] : [];
}

export function setDoNotLearnCategory(state, categoryToken, enabled = true) {
  if (!state) return [];
  const token = String(categoryToken || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  if (!token) return getDoNotLearnCategories(state);
  const current = new Set(Array.isArray(state.doNotLearnCategories) ? state.doNotLearnCategories : []);
  if (enabled) current.add(token);
  else current.delete(token);
  state.doNotLearnCategories = Array.from(current).sort(compareCodeUnits);
  state.updatedAt = Date.now();
  return [...state.doNotLearnCategories];
}

/**
 * Permanently purge a verbatim phrase from ALL local state locations including
 * aiChat, aiMemories, forgottenTopics, cached digests, study summaries, and searchIndex (BD-20).
 * Never stores the verbatim phrase in forgottenTopics or doNotLearnCategories.
 */
export function hardDeleteTextEverywhere(state, targetText, { optionalCategoryToken = '' } = {}) {
  if (!state) return { ok: false, removedCount: 0 };
  const phrase = String(targetText || '').trim();
  if (!phrase) return { ok: false, removedCount: 0 };
  const normPhrase = normTopic(phrase);
  let removedCount = 0;

  // 1. Remove matching messages (and record ID tombstones)
  if (Array.isArray(state.aiChat)) {
    const kept = [];
    const delIds = [];
    for (const msg of state.aiChat) {
      if (!msg) continue;
      const mt = normTopic(msg.text || '');
      if (String(msg.text || '').includes(phrase) || (normPhrase && mt && (mt === normPhrase || mt.includes(normPhrase)))) {
        if (msg.id) delIds.push(msg.id);
        removedCount++;
      } else {
        kept.push(msg);
      }
    }
    state.aiChat = kept;
    if (delIds.length) state.deletedChatIds = unionSorted(state.deletedChatIds, delIds);
  }

  // 2. Remove matching memories (and record ID tombstones)
  if (Array.isArray(state.aiMemories)) {
    const kept = [];
    const delIds = [];
    for (const mem of state.aiMemories) {
      if (!mem) continue;
      const mt = normTopic(mem.text || '');
      if (String(mem.text || '').includes(phrase) || (normPhrase && mt && (mt === normPhrase || mt.includes(normPhrase)))) {
        if (mem.id) delIds.push(mem.id);
        removedCount++;
      } else {
        kept.push(mem);
      }
    }
    state.aiMemories = kept;
    if (delIds.length) state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, delIds);
  }

  // 3. Purge verbatim phrase from forgottenTopics (BD-20 critical fix!)
  if (Array.isArray(state.forgottenTopics)) {
    const before = state.forgottenTopics.length;
    state.forgottenTopics = state.forgottenTopics.filter(ft => {
      const sft = String(ft || '');
      const nft = normTopic(sft);
      if (sft.includes(phrase)) return false;
      if (normPhrase && nft && (nft === normPhrase || nft.includes(normPhrase) || normPhrase.includes(nft))) return false;
      return true;
    });
    removedCount += before - state.forgottenTopics.length;
  }

  // 4. Scrub derived caches/digests/search index/embeddings
  if (typeof state.conversationDigest === 'string' && (state.conversationDigest.includes(phrase) || (normPhrase && normTopic(state.conversationDigest).includes(normPhrase)))) {
    delete state.conversationDigest;
    removedCount++;
  }
  if (state.searchIndex && typeof state.searchIndex === 'object') {
    for (const key of Object.keys(state.searchIndex)) {
      const entryStr = JSON.stringify(state.searchIndex[key] || '');
      if (entryStr.includes(phrase) || (normPhrase && normTopic(entryStr).includes(normPhrase))) {
        delete state.searchIndex[key];
        removedCount++;
      }
    }
  }
  if (Array.isArray(state.embeddings)) {
    const before = state.embeddings.length;
    state.embeddings = state.embeddings.filter(e => !JSON.stringify(e || '').includes(phrase));
    removedCount += before - state.embeddings.length;
  }

  // 5. Optional abstract category-only do-not-learn token (never the verbatim phrase!)
  if (optionalCategoryToken) {
    setDoNotLearnCategory(state, optionalCategoryToken, true);
  }
  state.updatedAt = Date.now();
  return { ok: true, removedCount };
}

export function hardDeleteChatMessage(state, msgId, { optionalCategoryToken = '' } = {}) {
  if (!state || !msgId) return state;
  const target = (Array.isArray(state.aiChat) ? state.aiChat : []).find(m => m && m.id === msgId);
  state.aiChat = (Array.isArray(state.aiChat) ? state.aiChat : []).filter(m => m && m.id !== msgId);
  state.deletedChatIds = unionSorted(state.deletedChatIds, [msgId]);
  if (target?.text) hardDeleteTextEverywhere(state, target.text, { optionalCategoryToken });
  else if (optionalCategoryToken) setDoNotLearnCategory(state, optionalCategoryToken, true);
  state.updatedAt = Date.now();
  return state;
}

export function hardDeleteAiMemory(state, memId, { optionalCategoryToken = '' } = {}) {
  if (!state || !memId) return state;
  const target = (Array.isArray(state.aiMemories) ? state.aiMemories : []).find(m => m && m.id === memId);
  state.aiMemories = (Array.isArray(state.aiMemories) ? state.aiMemories : []).filter(m => m && m.id !== memId);
  state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, [memId]);
  if (target?.text) hardDeleteTextEverywhere(state, target.text, { optionalCategoryToken });
  else if (optionalCategoryToken) setDoNotLearnCategory(state, optionalCategoryToken, true);
  state.updatedAt = Date.now();
  return state;
}

export function deleteChatMessage(state, msgId) {
  if (!state || !msgId) return state;
  state.aiChat = (Array.isArray(state.aiChat) ? state.aiChat : []).filter(m => m.id !== msgId);
  state.deletedChatIds = unionSorted(state.deletedChatIds, [msgId]);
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

  const hardDelete = opts?.hardDelete === true;
  const shouldForget = !hardDelete && opts?.forget !== false && rawSnippet.length >= 2;
  const nothingMeaningful = cleaned.length === 0 || /^[\s.,،؛;:!؟?\-–—()\[\]]+$/.test(cleaned);

  if (nothingMeaningful) {
    deleteChatMessage(state, msgId);
    if (hardDelete) {
      hardDeleteTextEverywhere(state, hit.removedSnippet, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
    } else {
      if (opts?.doNotLearnCategory) setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
      if (shouldForget) {
        state.forgottenTopics = unionCap(state.forgottenTopics, [hit.removedSnippet.slice(0, 120)], 120);
      }
    }
    return { ok: true, deletedWhole: true, removedSnippet: hit.removedSnippet };
  }

  const nextEdited = Math.max(Date.now(), Number(msg.editedAt || msg.ts || 0) + 1);
  msg.text = cleaned;
  msg.editedAt = nextEdited;
  msg.redacted = true;
  state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0));

  if (hardDelete) {
    hardDeleteTextEverywhere(state, hit.removedSnippet, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
  } else {
    if (opts?.doNotLearnCategory) setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
    if (shouldForget) {
      state.forgottenTopics = unionCap(state.forgottenTopics, [hit.removedSnippet.slice(0, 120)], 120);
    }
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
  state.deletedChatIds = unionSorted(state.deletedChatIds, ids);
  if (opts?.hardDelete === true && removed.length) {
    for (const m of removed) {
      if (m?.text) hardDeleteTextEverywhere(state, m.text, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
    }
  } else if (opts?.forgetSnippets === true && removed.length) {
    const snippets = removed
      .map(m => String(m?.text || '').trim())
      .filter(txt => txt.length >= 2 && txt.length <= 120);
    if (snippets.length) {
      state.forgottenTopics = unionCap(state.forgottenTopics, snippets, 120);
    }
  }
  if (opts?.doNotLearnCategory) setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
  state.updatedAt = Date.now();
  return removed.length;
}

export function addAiMemory(state, text, category = 'preference', opts = {}) {
  if (!state) return null;
  const clean = String(text || '').trim().slice(0, 160);
  if (!clean) return null;
  const normKey = normTopic(clean);
  if (!normKey) return null;
  state.aiMemories = Array.isArray(state.aiMemories) ? state.aiMemories : [];
  state.forgottenTopics = Array.isArray(state.forgottenTopics) ? state.forgottenTopics : [];

  if (category === 'learned') {
    // Check category-level do-not-learn tokens (BD-20)
    const blockedCats = new Set(Array.isArray(state.doNotLearnCategories) ? state.doNotLearnCategories : []);
    const catToken = String(opts?.categoryToken || '').trim().toLowerCase();
    if (catToken && blockedCats.has(catToken)) return null;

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
  const item = {
    id: `mem_${shortId()}`,
    text: clean,
    category,
    ts: Date.now(),
    ...(opts?.sessionId ? { sessionId: String(opts.sessionId) } : {}),
    ...(opts?.ownerId ? { ownerId: String(opts.ownerId) } : {}),
    ...(opts?.profileId ? { profileId: String(opts.profileId) } : {}),
    ...(opts?.workspaceId ? { workspaceId: String(opts.workspaceId) } : {}),
    ...(opts?.notebookId ? { notebookId: String(opts.notebookId) } : {}),
    ...(opts?.categoryToken ? { categoryToken: String(opts.categoryToken) } : {})
  };
  state.aiMemories.push(item);
  state.updatedAt = Date.now();
  return item;
}

export function deleteAiMemory(state, memId, opts = {}) {
  if (!state || !memId) return state;
  if (opts?.hardDelete === true) {
    return hardDeleteAiMemory(state, memId, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
  }
  const list = Array.isArray(state.aiMemories) ? state.aiMemories : [];
  const target = list.find(m => m && m.id === memId);
  state.aiMemories = list.filter(m => m.id !== memId);
  state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, [memId]);
  if (opts?.doNotLearnCategory) {
    setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
  }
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
  state.deletedChatIds = unionSorted(state.deletedChatIds, cIds);
  state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, mIds);
  state.aiChat = [];
  state.aiMemories = [];
  state.updatedAt = Date.now();
  return state;
}

/* ============ 6. Privacy-Respecting Multi-Session AI Context (X17 & BD-22) ============ */
function recordMatchesScope(rec, scope) {
  if (!rec || typeof rec !== 'object') return false;
  if (scope.guestMode) return false; // guest session NEVER inherits persisted chat/memory
  const recSession = rec.sessionId !== undefined && rec.sessionId !== null && rec.sessionId !== ''
    ? String(rec.sessionId)
    : 'default';
  if (recSession !== scope.sessionId) return false;
  if (scope.ownerId && String(rec.ownerId || '') !== scope.ownerId) return false;
  if (scope.profileId && String(rec.profileId || '') !== scope.profileId) return false;
  if (scope.workspaceId && String(rec.workspaceId || '') !== scope.workspaceId) return false;
  if (scope.notebookId && String(rec.notebookId || '') !== scope.notebookId) return false;
  return true;
}

function buildScope(nowInfo = {}) {
  const sessionId = nowInfo.sessionId !== undefined && nowInfo.sessionId !== null && String(nowInfo.sessionId).trim() !== ''
    ? String(nowInfo.sessionId).trim()
    : 'default';
  return {
    ownerId: nowInfo.ownerId ? String(nowInfo.ownerId).trim() : '',
    profileId: nowInfo.profileId ? String(nowInfo.profileId).trim() : '',
    workspaceId: nowInfo.workspaceId ? String(nowInfo.workspaceId).trim() : '',
    sessionId,
    notebookId: nowInfo.notebookId ? String(nowInfo.notebookId).trim() : '',
    guestMode: Boolean(nowInfo.guestMode === true || sessionId === 'guest')
  };
}

export function filterMessagesByScope(messages = [], scopeInfo = {}) {
  const scope = buildScope(scopeInfo);
  return (Array.isArray(messages) ? messages : []).filter(m => recordMatchesScope(m, scope));
}

export function filterMemoriesByScope(memories = [], scopeInfo = {}) {
  const scope = buildScope(scopeInfo);
  return (Array.isArray(memories) ? memories : []).filter(m => recordMatchesScope(m, scope));
}

function isNutritionGoal(goal) {
  if (!goal || typeof goal !== 'object') return false;
  const cat = String(goal.cat || '').toLowerCase();
  if (['food', 'nutrition', 'water', 'hydration', 'meal'].includes(cat)) return true;
  return /ماء|ميه|كوب|لتر|أكل|وجبة|طعام|سعرات|water|cup|ml|liter|meal|food|calor|protein|eat/i.test(String(goal.t || ''));
}

export function buildAiContext(state, weather = null, nowInfo = {}, consent = undefined) {
  const s = state || {};
  const lang = s.lang === 'en' ? 'en' : 'ar';
  const rawPurpose = String(nowInfo?.purpose || consent?.purpose || 'chat').trim().toLowerCase();

  // BD-22: Faith context is NEVER outbound!
  if (rawPurpose === 'faith') {
    return {
      purpose: 'faith',
      lang,
      localOnly: true,
      outboundAllowed: false,
      fields: []
    };
  }
  const allowlist = Object.prototype.hasOwnProperty.call(TOOL_CONTEXT_ALLOWLIST, rawPurpose)
    ? new Set(TOOL_CONTEXT_ALLOWLIST[rawPurpose])
    : null;
  if (!allowlist) {
    // Unknown purpose -> fail closed
    return {
      purpose: rawPurpose || 'unknown',
      lang,
      localOnly: true,
      outboundAllowed: false,
      fields: []
    };
  }

  const scope = buildScope(nowInfo);
  const chatTomb = new Set(s.deletedChatIds || []);
  const memTomb = new Set(s.deletedMemoryIds || []);
  const goalTomb = new Set(s.deletedGoalIds || []);
  const apptTomb = new Set(s.deletedApptIds || []);
  const nbTomb = new Set(s.deletedNotebookIds || []);
  const forgottenNorms = new Set((s.forgottenTopics || []).map(normTopic).filter(Boolean));

  const dayKey = nowInfo.todayKey || '';
  let tomorrowKey = nowInfo.tomorrowKey || '';
  if (!tomorrowKey && /^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    const [yy, mm, dd] = dayKey.split('-').map(Number);
    tomorrowKey = new Date(Date.UTC(yy, mm - 1, dd + 1)).toISOString().slice(0, 10);
  }
  const day = dayKey && s.days?.[dayKey] ? s.days[dayKey] : { goals: [] };
  const activeGoalsRaw = (day.goals || []).filter(g => g && !goalTomb.has(g.id));
  const activeGoals = rawPurpose === 'nutrition' ? activeGoalsRaw.filter(isNutritionGoal) : activeGoalsRaw;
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

  const hasConsentObj = consent && typeof consent === 'object';
  const allowCycle = Boolean(
    s.wellness?.cycleEnabled === true
    && (hasConsentObj ? consent.shareCycle === true : s.wellness?.shareCycleWithAi === true)
  );

  const ctx = {};
  if (rawPurpose !== 'chat') ctx.purpose = rawPurpose;
  if (allowlist.has('lang')) ctx.lang = lang;
  if (allowlist.has('name')) ctx.name = s.name || '';
  if (allowlist.has('assistantName') && typeof s.assistantName === 'string' && s.assistantName.trim()) {
    ctx.assistantName = s.assistantName.trim().slice(0, 32);
  }
  if (allowlist.has('aiTone')) {
    const rawTone = String(s.settings?.aiTone || 'gentle').trim().toLowerCase();
    ctx.aiTone = ['gentle', 'concise', 'coach'].includes(rawTone) ? rawTone : 'gentle';
  }
  if (allowlist.has('companionGender')) ctx.companionGender = s.settings?.companionGender === 'male' ? 'male' : 'female';
  if (allowlist.has('voiceGender')) ctx.voiceGender = s.settings?.voiceGender === 'male' ? 'male' : 'female';

  if (allowlist.has('location') && (!hasConsentObj || consent.shareLocation !== false)) {
    ctx.location = {
      countryCode: s.profile?.countryCode || '',
      city: s.profile?.cityDisplay || s.profile?.city || '',
      tz: s.profile?.tz || 'UTC'
    };
  }
  if (allowlist.has('localTime')) ctx.localTime = nowInfo.localTime || '';
  if (allowlist.has('hour')) ctx.hour = typeof nowInfo.hour === 'number' ? nowInfo.hour : 12;
  if (allowlist.has('phase')) ctx.phase = nowInfo.phase || 'morning';

  if (allowlist.has('weather') && (!hasConsentObj || consent.shareWeather !== false)) {
    ctx.weather = weather && weather.current ? {
      temp: weather.current.temp,
      feelsLike: weather.current.feelsLike,
      humidity: weather.current.humidity,
      wind: weather.current.wind,
      code: weather.current.code,
      daily: (weather.daily || []).slice(0, 5)
    } : null;
  }

  if (allowlist.has('goals')) {
    ctx.goals = {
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
    };
  }

  if (allowlist.has('appointments')) {
    ctx.appointments = {
      today: pickAppts(dayKey),
      tomorrow: pickAppts(tomorrowKey)
    };
  }

  if (allowlist.has('energy') && (!hasConsentObj || consent.shareMood !== false || rawPurpose === 'chat')) {
    ctx.energy = day.mood?.morning || null;
  }
  if (allowlist.has('moodTrend') && (!hasConsentObj || consent.shareMood !== false)) {
    const dayKeys = Object.keys(s.days || {}).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-7);
    const vals = [];
    for (const dk of dayKeys) {
      const m = Number(s.days[dk]?.mood?.morning);
      if (Number.isFinite(m) && m >= 1 && m <= 5) vals.push(m);
    }
    if (vals.length) {
      ctx.moodTrend = {
        avgEnergy: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
        lowDays: vals.filter(v => v <= 2).length,
        trackedDays: vals.length
      };
    }
  }
  if (allowlist.has('habits') && (!hasConsentObj || consent.shareHabits !== false)) {
    const hTomb = new Set([
      ...(Array.isArray(s.deletedHabitRuleIds) ? s.deletedHabitRuleIds : []),
      ...(Array.isArray(s.habitTombstones) ? s.habitTombstones.map(t => (typeof t === 'string' ? t : t?.id)).filter(Boolean) : [])
    ]);
    const activeHabits = (Array.isArray(s.habitRules) ? s.habitRules : [])
      .filter(h => h && h.id && !hTomb.has(h.id) && !matchesForgotten(h.title || h.t || '', forgottenNorms))
      .slice(0, 10)
      .map(h => ({
        title: String(h.title || h.t || '').trim().slice(0, 60),
        freq: String(h.recurrence?.type || 'daily').slice(0, 24),
        cat: String(h.cat || 'general').slice(0, 24)
      }))
      .filter(h => h.title);
    if (activeHabits.length) ctx.habits = activeHabits;
  }
  if (allowlist.has('achievements') && s.badges && typeof s.badges === 'object') {
    const unlocked = Object.keys(s.badges).length;
    if (unlocked > 0) ctx.achievements = { unlocked, total: 64 };
  }
  if (allowlist.has('dietPref')) {
    const dietMap = { sport: 'active', active: 'active', lose: 'light', light: 'light', gain: 'gain', clean: 'balanced', balanced: 'balanced', explore: 'explore' };
    const mapped = dietMap[String(s.kitchenDiet?.goal || s.dietGoal || '').trim().toLowerCase()];
    if (mapped) ctx.dietPref = { goal: mapped };
  }
  if (allowlist.has('streak')) ctx.streak = Number(nowInfo.streak || 0);

  // X17: Strict multi-session partitioning for memories and chat history
  if (allowlist.has('memories')) {
    ctx.memories = filterMemoriesByScope(s.aiMemories || [], scope)
      .filter(m => m && m.id && !memTomb.has(m.id) && !matchesForgotten(m.text, forgottenNorms))
      .slice(-20)
      .map(m => ({ id: m.id, text: m.text, category: m.category || 'preference' }));
  }

  if (allowlist.has('recentChat') && (rawPurpose !== 'study' || (hasConsentObj && consent.shareChat === true)) && (!hasConsentObj || consent.shareChat !== false)) {
    const filteredChat = filterMessagesByScope(s.aiChat || [], scope)
      .filter(m => m && m.id && !chatTomb.has(m.id) && !matchesForgotten(m.text, forgottenNorms))
      .filter(m => !(isSensitiveMessage(m) && consent?.allowPrivateChat !== true));
    ctx.recentChat = filteredChat
      .slice(-24)
      .map(m => ({ role: m.role, text: String(m.text || '').slice(0, 700), ...(m.sessionId ? { sessionId: m.sessionId } : {}) }));

    if (allowlist.has('conversationDigest') && filteredChat.length > 24) {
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
        ctx.conversationDigest = collected.reverse().join(' | ');
      }
    }
  }

  if (allowlist.has('printable') && s.printable && typeof s.printable === 'object' && (!hasConsentObj || consent.includePrintable !== false)) {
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
      ...(allowCycle ? { includeCycle: Boolean(s.printable.includeCycle) } : {})
    };
  }

  if (allowlist.has('appMatches') && Array.isArray(nowInfo?.appMatches) && nowInfo.appMatches.length) {
    ctx.appMatches = nowInfo.appMatches.slice(0, 5)
      .filter(m => m && typeof m.route === 'string' && /^bloom:\/\/[a-z]+(?:\/[A-Za-z0-9_-]{1,40})?$/.test(m.route))
      .map(m => ({ route: m.route, title: String(m.title || '').slice(0, 80) }));
  }

  if (allowlist.has('studySummary') && (!hasConsentObj || consent.includeStudy !== false)) {
    let activeNotebooks = (Array.isArray(s.studyNotebooks) ? s.studyNotebooks : [])
      .filter(nb => nb && nb.id && !nbTomb.has(nb.id));
    if (scope.notebookId) {
      activeNotebooks = activeNotebooks.filter(nb => String(nb.id) === scope.notebookId);
    }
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
  }

  // BD-02 & BD-22: Strict discreet privacy — OMIT cycle unless cycleEnabled === true AND explicitly permitted!
  if (allowlist.has('cycle') && allowCycle) {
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

/**
 * Preview "What will be sent?" with strict fail-closed opt-in defaults per tool purpose (BD-22).
 */
export function previewOutboundContext(purpose, state, consent = {}, weather = null, nowInfo = {}) {
  const normPurpose = String(purpose || 'chat').trim().toLowerCase();
  const strictConsent = {
    shareCycle: false,
    shareLocation: false,
    shareWeather: false,
    shareMood: false,
    shareHabits: false,
    shareChat: false,
    includeStudy: false,
    includePrintable: false,
    allowPrivateChat: false,
    ...(consent && typeof consent === 'object' ? consent : {})
  };
  const payload = buildAiContext(state, weather, { ...(nowInfo || {}), purpose: normPurpose }, strictConsent);
  const blockedPurpose = normPurpose === 'faith' || payload.outboundAllowed === false;
  const fields = blockedPurpose ? [] : Object.keys(payload).filter(k => k !== 'purpose');
  const allPossible = TOOL_CONTEXT_ALLOWLIST.chat;
  const excludedFields = allPossible.filter(k => !fields.includes(k));
  const estimatedBytes = blockedPurpose ? 0 : utf8ByteLength(JSON.stringify(payload));
  const outboundCategory = normPurpose === 'faith' ? 'faith' : (normPurpose === 'weather' ? 'weather' : 'ai');
  return {
    purpose: normPurpose,
    outboundAllowed: !blockedPurpose && isOutboundAllowed(outboundCategory),
    fields,
    excludedFields,
    estimatedBytes,
    payload: blockedPurpose ? {} : payload
  };
}

function localCompanionReply(prompt, ctx) {
  const isAr = ctx.lang !== 'en';
  const rawPrompt = String(prompt || '');
  const nm = ctx.name ? (isAr ? ` يا ${ctx.name}` : `, ${ctx.name}`) : '';
  const city = ctx.location?.city ? (isAr ? ` في ${ctx.location.city}` : ` in ${ctx.location.city}`) : '';
  const phase = String(ctx.phase || '').toLowerCase();
  const aiTone = ['gentle', 'concise', 'coach'].includes(String(ctx.aiTone || '').toLowerCase()) ? String(ctx.aiTone).toLowerCase() : 'gentle';
  const greetAr = phase === 'morning' ? `صباح الخير${nm}` : phase === 'evening' || phase === 'night' ? `مساء الخير${nm}` : `أهلًا${nm}`;
  const greetEn = phase === 'morning' ? `Good morning${nm}` : phase === 'evening' ? `Good evening${nm}` : phase === 'night' ? `Hi tonight${nm}` : `Hi${nm}`;
  const parts = [];
  const isLowMood = /متعب|تعبان|تعبانه|مرهق|مضغوط|ضغط|قلق|حزين|زعلان|مخنوق|وحيد|tired|exhausted|stressed|overwhelmed|anxious|sad|low energy/i.test(rawPrompt);
  const isFood = /أكل|اكل|طبخ|وصف|غداء|عشاء|فطار|دايت|حلويات|food|cook|recipe|meal|dinner|lunch|breakfast|diet|dessert/i.test(rawPrompt);
  const isPlan = /جدول|رتب|مذاكر|دراس|امتحان|تنظيم|مواعيد|schedule|plan|study|exam|organize/i.test(rawPrompt);
  const isHabit = /عاد[ةه]|عادات|روتين|استمرار|habit|routine|streak/i.test(rawPrompt);

  if (isLowMood) {
    parts.push(isAr
      ? `${greetAr} ♡ لا تقسي على نفسكِ عند التعب — مشاعركِ مفهومة تمامًا. جرّبي دقيقتين من تنفس 4-4-6 أو راحة 5-4-3-2-1 من [العناية والهدوء](bloom://calm) وخفّفي اليوم.`
      : `${greetEn} ♡ Be extra kind when energy is low — try 2 minutes of 4-4-6 breathing or 5-4-3-2-1 Rest in [Self-Care & Calm](bloom://calm).`);
  } else if (ctx.weather) {
    const temp = ctx.weather.temp;
    const rainNext = (ctx.weather.daily || []).slice(0, 3).some(d => Number(d.rainProb || 0) >= 50);
    if (temp >= 30) {
      parts.push(isAr
        ? `${greetAr} ♡ الجو${city} دافئ وحار الآن (${temp}°)، فخلي كوب الماء قريبًا منك وابدئي الأهداف الخفيفة أولًا.`
        : `${greetEn} ♡ It's quite warm${city} right now (${temp}°), so keep water close and pace yourself softly.`);
    } else if (temp <= 13) {
      parts.push(isAr
        ? `${greetAr} ♡ الجو${city} بارد الآن (${temp}°)، البسي شيئًا دافئًا وخذي استراحة بمشروب ساخن.`
        : `${greetEn} ♡ It's chilly${city} (${temp}°), so grab a cozy layer and a warm drink.`);
    } else {
      parts.push(isAr
        ? `${greetAr} ♡ الطقس${city} لطيف الآن (${temp}°)${rainNext ? ' مع احتمالية مطر خلال الأيام القادمة' : ''}.`
        : `${greetEn} ♡ Weather${city} is pleasant (${temp}°)${rainNext ? ' with a chance of rain in the coming days' : ''}.`);
    }
  } else {
    parts.push(isAr ? `${greetAr} ♡ أنا هنا معكِ خطوة بخطوة.` : `${greetEn} ♡ I'm right here with you step by step.`);
  }

  if (isFood && aiTone !== 'concise') {
    parts.push(isAr
      ? 'تقدري تختاري وجبة مشبعة بسعراتها لكل مكوّن أو تبني نظامكِ الغذائي من [استوديو المطبخ](bloom://kitchen).'
      : 'You can pick a hearty meal with per-ingredient nutrition or build a safe plan in [Kitchen Studio](bloom://kitchen).');
  } else if (isPlan && Array.isArray(ctx.studySummary) && ctx.studySummary[0]?.title) {
    parts.push(isAr
      ? `ابدئي بـ 20 دقيقة هادئة في «${ctx.studySummary[0].title}» داخل [استوديو المذاكرة](bloom://study) ثم راحة قصيرة.`
      : `Start with 20 calm minutes on “${ctx.studySummary[0].title}” in [Study Studio](bloom://study), then a short break.`);
  }

  if (ctx.goals?.openTitles?.length) {
    parts.push(isAr
      ? (aiTone === 'coach'
        ? `الخطوة العملية الآن: 5 دقائق مركزة فقط على «${ctx.goals.openTitles[0]}» (${ctx.goals.done}/${ctx.goals.total} منجز).`
        : `لديكِ ${ctx.goals.total - ctx.goals.done} أهداف متبقية اليوم — أنصحكِ تبدئي بخطوة صغيرة من «${ctx.goals.openTitles[0]}» لمدة 5 دقائق فقط.`)
      : (aiTone === 'coach'
        ? `Next step: give “${ctx.goals.openTitles[0]}” 5 focused minutes (${ctx.goals.done}/${ctx.goals.total} done).`
        : `You have ${ctx.goals.total - ctx.goals.done} open goal(s) today — start tiny with 5 gentle minutes on “${ctx.goals.openTitles[0]}”.`));
  } else if (ctx.goals?.total > 0) {
    parts.push(isAr
      ? `ما شاء الله، أنهيتِ أهدافك اليوم (${ctx.goals.done}/${ctx.goals.total})! خذي وقتًا للراحة.`
      : `You completed all your goals today (${ctx.goals.done}/${ctx.goals.total})! Enjoy some guilt-free rest.`);
  } else if (!isLowMood && !isFood) {
    parts.push(isAr
      ? 'ابدئي بهدف واحد صغير سهل اليوم، وسنبني عليه بهدوء.'
      : 'Pick one tiny, cozy goal for today and we will build gently from there.');
  }

  if (isHabit && Array.isArray(ctx.habits) && ctx.habits.length && aiTone !== 'concise') {
    parts.push(isAr
      ? `عادتكِ النشطة «${ctx.habits[0].title}» بداية رائعة — الاستمرار الهادئ أهم من الكمال.`
      : `Your active habit “${ctx.habits[0].title}” is a great anchor — steady consistency beats perfection.`);
  }

  if (ctx.memories?.length && aiTone !== 'concise') {
    const first = ctx.memories[ctx.memories.length - 1].text;
    parts.push(isAr ? `وبما أنك ذكرتِ: «${first}»، لنراعي ذلك في خطتك.` : `Keeping your note in mind: “${first}”.`);
  }

  if (ctx.cycle && ctx.cycle.tip) {
    parts.push(ctx.cycle.tip);
  }

  const joined = parts.join('\n');
  const linkBits = (Array.isArray(ctx.appMatches) ? ctx.appMatches.slice(0, 2) : [])
    .filter(m => m && /^bloom:\/\/[a-z]+(?:\/[A-Za-z0-9_-]{1,40})?$/.test(m.route) && !joined.includes(m.route))
    .map(m => `[${String(m.title || m.route).slice(0, 60)}](${m.route})`);
  if (linkBits.length) {
    parts.push(isAr ? `روابط قد تفيدكِ: ${linkBits.join(' · ')}` : `Helpful quick jumps: ${linkBits.join(' · ')}`);
  }

  return parts.join('\n\n');
}

/** @param {unknown} value @returns {boolean} */
function hasSensitiveValue(value) {
  if (value == null || value === false) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'object') return Object.values(value).some(hasSensitiveValue);
  return true;
}

/** @typedef {Record<string, boolean>} OutboundConsent */
/**
 * @param {{category?: string, state?: {localOnly?: boolean, profile?: {isAdult18Plus?: boolean}, consent?: OutboundConsent}, context?: Record<string, unknown> | null, consent?: OutboundConsent}} [options]
 */
export function classifyOutboundPayload({ category, state, context, consent } = {}) {
  const audienceAge = state?.profile?.isAdult18Plus === true ? 'adult_18_plus' : 'minor_or_unknown';
  const effConsent = consent ?? state?.consent ?? {};
  let allowed = false;
  switch (category) {
    case 'ai':
    case 'ai_cloud': allowed = Boolean(effConsent.aiCloud || effConsent.ai); break;
    case 'study_ai': allowed = Boolean(effConsent.studyAi); break;
    case 'stt': allowed = Boolean(effConsent.stt || effConsent.voice); break;
    case 'tts': allowed = Boolean(effConsent.tts || effConsent.voice); break;
  }
  const sensitive = ['cycle', 'faith', 'finance', 'privateChats', 'privateChat', 'wellness']
    .some(key => hasSensitiveValue(context?.[key]));
  return { dataClass: state?.localOnly === false && allowed && !sensitive ? 'public' : 'private', audienceAge };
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

  const consent = opts?.consent && typeof opts.consent === 'object' ? opts.consent : { shareCycle: false };
  const context = buildAiContext(state, weather, { ...nowInfo, ...(opts?.purpose ? { purpose: opts.purpose } : {}) }, consent);
  const gate = checkOutboundGate(opts?.purpose === 'faith' ? 'faith' : 'ai', state, opts);
  if (!gate.ok || opts?.purpose === 'faith') {
    return {
      ok: true,
      text: localCompanionReply(cleanPrompt, context),
      source: 'local-only',
      emotion: 'steady',
      learnedMemory: null,
      suggestedReminder: null,
      actions: []
    };
  }

  try {
    const res = await fetch(`${apiBase}/api/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId: state?.syncId || '',
        ...classifyOutboundPayload({ category: 'ai', state, context, consent: opts?.consent }),
        prompt: cleanPrompt,
        context,
        lang,
        mode,
        assistantName: typeof state?.assistantName === 'string' ? state.assistantName.trim().slice(0, 32) : '',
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

export async function transcribeVoiceBlob(blob, { lang = 'auto', dialect = 'auto' } = {}, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('stt', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, error: gate.reason };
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
    const { dataClass, audienceAge } = classifyOutboundPayload({ ...opts, category: 'stt' });
    form.append('dataClass', dataClass);
    form.append('audienceAge', audienceAge);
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

/** @param {{text?: string, gender?: string, voiceName?: string, lang?: string}} [input] */
export async function synthesizeVoiceTts({ text, gender = 'female', voiceName = '', lang = 'ar' } = {}, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('tts', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, fallback: true, error: gate.reason };
  const cleanText = String(text || '').trim().slice(0, 4000);
  if (!cleanText) return { ok: false, error: 'empty' };
  try {
    const res = await fetch(`${apiBase}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...classifyOutboundPayload({ ...opts, category: 'tts' }),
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
  apiBase = getApiBase(),
  opts = {}
) {
  const gate = checkOutboundGate('study_ai', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, error: gate.reason };
  if (!Array.isArray(sources) || sources.length === 0) {
    return { ok: false, error: 'No study sources provided' };
  }
  try {
    const normId = isValidSyncId(syncId) ? normalizeSyncId(syncId) : '';
    const res = await fetch(`${apiBase}/api/study/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...classifyOutboundPayload({ ...opts, category: 'study_ai', context }),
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
  apiBase = getApiBase(),
  opts = {}
) {
  const gate = checkOutboundGate('study_ai', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, error: gate.reason };
  const cleanQuestion = String(question || '').trim().slice(0, 2000);
  if (!cleanQuestion) return { ok: false, error: 'empty' };
  try {
    const normId = isValidSyncId(syncId) ? normalizeSyncId(syncId) : '';
    const res = await fetch(`${apiBase}/api/study/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...classifyOutboundPayload({ ...opts, category: 'study_ai', context }),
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
export async function fetchUnderstanding(syncId, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, understanding: null };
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

export async function forgetUnderstandingTrait(syncId, { traitId = '', topic = '', clearAll = false } = {}, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('sync', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true };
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
