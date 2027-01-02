// Extracted from sync-and-ai.js (Wave 35 modularization): shared pure leaf helpers & constants.
// Zero circular imports; 100% Node.js-safe.
import {
  getFeatureFlags,
  hasExplicitRuntimeFlags,
  isOutboundAllowed,
  checkLocalOnlyOrConsent
} from './feature-flags.js';

export const LS_KEY = 'bloomday.v2';
export const LEGACY_LS_KEY = 'bloomday.v1';
export const PRE_UPDATE_LS_KEY = 'bloomday.v2.pre_update_bak';
export const SENSITIVE_LS_KEY = 'bloomday.v2.sensitive';
export const OUTBOX_LS_KEY = 'bloomday.v2.outbox';
export const DELETE_RECEIPT_LS_KEY = 'bloomday.v2.delete_receipt';
export const PENDING_DELETE_LS_KEY = 'bloomday.v2.pending_delete';
export const OWNERSHIP_PROOF_LS_KEY = 'bloomday.v2.ownership_proof';
export const WRITE_FREEZE_LS_KEY = 'bloomday.v2.write_freeze';
export const REVOCATION_EPOCH_LS_KEY = 'bloomday.v2.revocation_epoch';

export const IDB_NAME = 'bloomday_db';
export const IDB_STORE = 'kv';
export const IDB_STATE_KEY = 'state_v2';
export const IDB_PRE_UPDATE_KEY = 'pre_update_bak';
export const IDB_SENSITIVE_KEY = 'sensitive_v2';
export const IDB_OUTBOX_KEY = 'outbox_v2';

export const SYNC_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const SENSITIVE_ENTITY_TYPES = new Set(['wellness', 'cycle', 'symptom', 'period', 'faith', 'finance', 'private_chat']);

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

export const ALL_SAFE_SYNC_FIELDS = Object.freeze([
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

export const FORBIDDEN_EXPORT_KEYS = new Set([
  'syncId', 'weatherCache', 'ownershipProof', 'pairingCode', 'authToken',
  'apiKey', 'pushSubscription', 'privateChats', 'faith', 'finance'
]);

// Process-local fallback guards (used when localStorage is unavailable, e.g. Node tests / private mode)
// Shared process-local write-freeze state (also accessible by sync-and-ai.js without circular imports)
let memWriteFreeze = null;
export const hasWindow = () => typeof window !== 'undefined' && window !== null;
export const hasLS = () => {
  try { return hasWindow() && typeof window.localStorage !== 'undefined' && window.localStorage !== null; } catch { return false; }
};
export const hasIDB = () => {
  try { return hasWindow() && typeof window.indexedDB !== 'undefined' && window.indexedDB !== null; } catch { return false; }
};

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

export function utf8ByteLength(str) {
  const s = String(str ?? '');
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(s).byteLength;
  }
  return s.length * 3;
}

export function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  try {
    if (typeof structuredClone === 'function') return structuredClone(obj);
  } catch { /* fallback below */ }
  return JSON.parse(JSON.stringify(obj));
}

export function randomToken(bytesLen = 32) {
  const bytes = new Uint8Array(bytesLen);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytesLen; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

export function shortId() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export function normTopic(text) {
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

export function matchesForgotten(text, forgottenNorms) {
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

export function unionCap(a = [], b = [], cap = 500) {
  const seen = new Set();
  const out = [];
  for (const id of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(String(id));
  }
  return out.length > cap ? out.slice(out.length - cap) : out;
}

export function unionSorted(a = [], b = []) {
  const seen = new Set();
  for (const id of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!id) continue;
    seen.add(String(id));
  }
  return Array.from(seen).sort(compareCodeUnits);
}

export function compareCodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Safe symmetric comparison of two versioned records. Returns >0 if `b` wins over `a`, <0 if `a` wins, 0 if identical. */
export function compareRecords(a, b, tsFn) {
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

export function recordTextValue(rec) {
  if (!rec || typeof rec !== 'object') return null;
  if (typeof rec.t === 'string') return rec.t;
  if (typeof rec.text === 'string') return rec.text;
  if (typeof rec.title === 'string') return rec.title;
  return null;
}

export function addConflict(conflictsMap, entity, id, recA, recB, ts, rev, dayKey = null) {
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


export function readLsJson(key) {
  if (!hasLS()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch { return null; }
}
export function writeLsJson(key, val) {
  if (!hasLS()) return false;
  try { window.localStorage.setItem(key, JSON.stringify(val)); return true; } catch { return false; }
}
export function removeLsKey(key) {
  if (!hasLS()) return false;
  try { window.localStorage.removeItem(key); return true; } catch { return false; }
}

export function isWriteFrozen() {
  const stored = readLsJson(WRITE_FREEZE_LS_KEY);
  if (stored && typeof stored === 'object') return stored.frozen === true;
  return Boolean(memWriteFreeze && memWriteFreeze.frozen === true);
}
export function setWriteFrozen(frozen, reason = '') {
  const rec = { frozen: Boolean(frozen), reason: String(reason || ''), at: Date.now() };
  memWriteFreeze = rec;
  writeLsJson(WRITE_FREEZE_LS_KEY, rec);
  return rec.frozen;
}

export function checkOutboundGate(category, state, opts = {}) {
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

const CANDIDATE_KNOWN_KEYS = [
  'v', 'schemaVersion', 'syncId', 'days', 'updatedAt', 'name', 'lang',
  'profile', 'settings', 'reminders', 'repeats', 'aiChat', 'aiMemories',
  'studyNotebooks', 'habitRules', 'ledgerState'
];
const CANDIDATE_PLAIN_OBJ_KEYS = [
  'settings', 'profile', 'wellness', 'badges', 'printable',
  'fieldMeta', '_cleared', 'dayModeMeta', 'ledgerState'
];
const CANDIDATE_ARRAY_KEYS = [
  'reminders', 'repeats', 'aiChat', 'aiMemories', 'studyNotebooks',
  'habitRules', 'habitEvents', 'habitTombstones', 'restDays', 'lightDays',
  'deletedChatIds', 'deletedMemoryIds', 'deletedGoalIds', 'deletedApptIds',
  'deletedNotebookIds', 'deletedRepeatIds', 'deletedReminderIds', 'forgottenTopics'
];
const isPlainRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function isValidCandidateStateShape(obj) {
  if (!isPlainRecord(obj)) return false;
  if (!CANDIDATE_KNOWN_KEYS.some(k => Object.hasOwn(obj, k))) return false;
  if (obj.days !== undefined && !isPlainRecord(obj.days)) return false;
  for (const k of ['v', 'schemaVersion']) {
    if (obj[k] !== undefined && (!Number.isInteger(obj[k]) || obj[k] < 1)) return false;
  }
  if (obj.updatedAt !== undefined && (typeof obj.updatedAt !== 'number' || !Number.isFinite(obj.updatedAt) || obj.updatedAt < 0)) return false;
  for (const k of ['syncId', 'name']) {
    if (obj[k] !== undefined && obj[k] !== null && typeof obj[k] !== 'string') return false;
  }
  if (obj.lang !== undefined && typeof obj.lang !== 'string') return false;
  for (const k of CANDIDATE_PLAIN_OBJ_KEYS) {
    if (obj[k] !== undefined && obj[k] !== null && !isPlainRecord(obj[k])) return false;
  }
  for (const k of CANDIDATE_ARRAY_KEYS) {
    if (obj[k] !== undefined && !Array.isArray(obj[k])) return false;
  }
  return true;
}

/** Create a safe local-only default state (BD-21). */

export function isSensitiveMessage(msg) {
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

