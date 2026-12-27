// @ts-check
/**
 * Fail-closed feature flag & outbound network gating module for BloomDay.
 * Missing, malformed, or ambiguous configuration ALWAYS falls back to safe local-only defaults.
 * 100% pure ESM, Node.js-safe, Worker-safe, and browser/global-safe.
 */

/**
 * @typedef {'off' | 'opt_in' | 'local_only'} ProfileMemoryMode
 */

/**
 * @typedef {Object} BloomFeatureFlags
 * @property {boolean} BLOOM_LOCAL_ONLY
 * @property {boolean} BLOOM_AI_CLOUD
 * @property {boolean} BLOOM_BRIDGE_DISPATCH
 * @property {boolean} BLOOM_SYNC_REMOTE
 * @property {boolean} BLOOM_EXTERNAL_MEDIA
 * @property {boolean} BLOOM_PUSH_REMOTE
 * @property {boolean} BLOOM_ALLOW_BILLING
 * @property {number} BLOOM_MAX_USD
 * @property {ProfileMemoryMode} BLOOM_PROFILE_MEMORY
 * @property {boolean} BLOOM_SENSITIVE_SYNC
 */

/**
 * @typedef {Object} OutboundConsent
 * @property {boolean} [finance]
 * @property {boolean} [shareFinance]
 * @property {boolean} [privateChat]
 * @property {boolean} [tts]
 * @property {boolean} [stt]
 * @property {boolean} [sync]
 * @property {boolean} [ai]
 * @property {boolean} [aiCloud]
 * @property {boolean} [studyAi]
 * @property {boolean} [voice]
 * @property {boolean} [bridge]
 * @property {boolean} [externalMedia]
 * @property {boolean} [weather]
 * @property {boolean} [push]
 * @property {boolean} [sensitiveSync]
 * @property {boolean} [shareCycle]
 * @property {boolean} [shareLocation]
 * @property {boolean} [shareChat]
 * @property {boolean} [shareMood]
 * @property {boolean} [includeStudy]
 * @property {boolean} [includePrintable]
 */

/** @type {Readonly<BloomFeatureFlags>} */
export const DEFAULT_FEATURE_FLAGS = Object.freeze({
  BLOOM_LOCAL_ONLY: true,
  BLOOM_AI_CLOUD: false,
  BLOOM_BRIDGE_DISPATCH: false,
  BLOOM_SYNC_REMOTE: false,
  BLOOM_EXTERNAL_MEDIA: false,
  BLOOM_PUSH_REMOTE: false,
  BLOOM_ALLOW_BILLING: false,
  BLOOM_MAX_USD: 0,
  BLOOM_PROFILE_MEMORY: 'opt_in',
  BLOOM_SENSITIVE_SYNC: false
});

const FLAG_KEYS = /** @type {const} */ ([
  'BLOOM_LOCAL_ONLY',
  'BLOOM_AI_CLOUD',
  'BLOOM_BRIDGE_DISPATCH',
  'BLOOM_SYNC_REMOTE',
  'BLOOM_EXTERNAL_MEDIA',
  'BLOOM_PUSH_REMOTE',
  'BLOOM_ALLOW_BILLING',
  'BLOOM_MAX_USD',
  'BLOOM_PROFILE_MEMORY',
  'BLOOM_SENSITIVE_SYNC'
]);

const VALID_MEMORY_MODES = new Set(['off', 'opt_in', 'local_only']);

/**
 * Strictly parse a boolean feature flag. Any missing, malformed, or ambiguous value
 * falls back to `defaultValue` (fail-closed).
 * @param {unknown} value
 * @param {boolean} defaultValue
 * @returns {boolean}
 */
export function parseBoolFlag(value, defaultValue) {
  if (value === true) return true;
  if (value === false) return false;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return defaultValue;
}

/**
 * Strictly parse maximum USD budget. Any negative, non-finite, or unparseable value returns 0.
 * @param {unknown} value
 * @param {number} [defaultValue=0]
 * @returns {number}
 */
function parseMaxUsd(value, defaultValue = 0) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : defaultValue;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return defaultValue;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : defaultValue;
  }
  return defaultValue;
}

/**
 * @param {unknown} value
 * @param {ProfileMemoryMode} [defaultValue='opt_in']
 * @returns {ProfileMemoryMode}
 */
function parseProfileMemoryMode(value, defaultValue = 'opt_in') {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (VALID_MEMORY_MODES.has(normalized)) {
      return /** @type {ProfileMemoryMode} */ (normalized);
    }
  }
  return defaultValue;
}

/**
 * Read runtime flag bag from globalThis/window/process.env without throwing.
 * @returns {Record<string, unknown>}
 */
function readRuntimeFlagSource() {
  /** @type {Record<string, unknown>} */
  const collected = {};
  try {
    const procEnv = /** @type {{ process?: { env?: Record<string, unknown> } }} */ (globalThis).process?.env;
    if (procEnv && typeof procEnv === 'object') {
      for (const key of FLAG_KEYS) {
        if (Object.prototype.hasOwnProperty.call(procEnv, key) && procEnv[key] !== undefined) {
          collected[key] = procEnv[key];
        }
      }
    }
  } catch { /* ignore */ }
  try {
    const globalBag = /** @type {{ BLOOM_FLAGS?: unknown }} */ (globalThis).BLOOM_FLAGS;
    if (globalBag && typeof globalBag === 'object' && !Array.isArray(globalBag)) {
      const rec = /** @type {Record<string, unknown>} */ (globalBag);
      for (const key of FLAG_KEYS) {
        if (Object.prototype.hasOwnProperty.call(rec, key) && rec[key] !== undefined) {
          collected[key] = rec[key];
        }
      }
    }
  } catch { /* ignore */ }
  try {
    if (typeof window !== 'undefined' && window !== null) {
      const winBag = /** @type {{ BLOOM_FLAGS?: unknown }} */ (window).BLOOM_FLAGS;
      if (winBag && typeof winBag === 'object' && !Array.isArray(winBag)) {
        const rec = /** @type {Record<string, unknown>} */ (winBag);
        for (const key of FLAG_KEYS) {
          if (Object.prototype.hasOwnProperty.call(rec, key) && rec[key] !== undefined) {
            collected[key] = rec[key];
          }
        }
      }
    }
  } catch { /* ignore */ }
  return collected;
}

/**
 * Returns true if any explicit runtime feature flag source is configured.
 * @returns {boolean}
 */
export function hasExplicitRuntimeFlags() {
  return Object.keys(readRuntimeFlagSource()).length > 0;
}

/**
 * Resolve feature flags with fail-closed defaults on any missing or invalid value.
 * @param {Partial<Record<keyof BloomFeatureFlags, unknown>> | null | undefined} [overrides]
 * @returns {Readonly<BloomFeatureFlags>}
 */
export function getFeatureFlags(overrides) {
  /** @type {Record<string, unknown>} */
  let merged = {};
  try {
    merged = readRuntimeFlagSource();
    if (overrides && typeof overrides === 'object' && !Array.isArray(overrides)) {
      for (const key of FLAG_KEYS) {
        if (Object.prototype.hasOwnProperty.call(overrides, key) && overrides[key] !== undefined) {
          merged[key] = overrides[key];
        }
      }
    }
  } catch {
    return DEFAULT_FEATURE_FLAGS;
  }

  const allowBilling = parseBoolFlag(merged.BLOOM_ALLOW_BILLING, DEFAULT_FEATURE_FLAGS.BLOOM_ALLOW_BILLING);
  const rawMaxUsd = parseMaxUsd(merged.BLOOM_MAX_USD, DEFAULT_FEATURE_FLAGS.BLOOM_MAX_USD);

  return Object.freeze({
    BLOOM_LOCAL_ONLY: parseBoolFlag(merged.BLOOM_LOCAL_ONLY, DEFAULT_FEATURE_FLAGS.BLOOM_LOCAL_ONLY),
    BLOOM_AI_CLOUD: parseBoolFlag(merged.BLOOM_AI_CLOUD, DEFAULT_FEATURE_FLAGS.BLOOM_AI_CLOUD),
    BLOOM_BRIDGE_DISPATCH: parseBoolFlag(merged.BLOOM_BRIDGE_DISPATCH, DEFAULT_FEATURE_FLAGS.BLOOM_BRIDGE_DISPATCH),
    BLOOM_SYNC_REMOTE: parseBoolFlag(merged.BLOOM_SYNC_REMOTE, DEFAULT_FEATURE_FLAGS.BLOOM_SYNC_REMOTE),
    BLOOM_EXTERNAL_MEDIA: parseBoolFlag(merged.BLOOM_EXTERNAL_MEDIA, DEFAULT_FEATURE_FLAGS.BLOOM_EXTERNAL_MEDIA),
    BLOOM_PUSH_REMOTE: parseBoolFlag(merged.BLOOM_PUSH_REMOTE, DEFAULT_FEATURE_FLAGS.BLOOM_PUSH_REMOTE),
    BLOOM_ALLOW_BILLING: allowBilling,
    BLOOM_MAX_USD: allowBilling ? rawMaxUsd : 0,
    BLOOM_PROFILE_MEMORY: parseProfileMemoryMode(merged.BLOOM_PROFILE_MEMORY, DEFAULT_FEATURE_FLAGS.BLOOM_PROFILE_MEMORY),
    BLOOM_SENSITIVE_SYNC: parseBoolFlag(merged.BLOOM_SENSITIVE_SYNC, DEFAULT_FEATURE_FLAGS.BLOOM_SENSITIVE_SYNC)
  });
}

/**
 * Normalize category alias for consistent fail-closed matching.
 * @param {unknown} category
 * @returns {string}
 */
function normalizeCategory(category) {
  return String(category || '').trim().toLowerCase().replace(/-/g, '_');
}

/**
 * Check whether outbound network egress is allowed for a given category under the resolved flags.
 * Unknown categories and `faith` are unconditionally denied.
 * @param {string} category
 * @param {Partial<Record<keyof BloomFeatureFlags, unknown>> | null | undefined} [flags]
 * @returns {boolean}
 */
export function isOutboundAllowed(category, flags) {
  const f = getFeatureFlags(flags);
  const cat = normalizeCategory(category);
  if (!cat || cat === 'faith') return false;
  if (f.BLOOM_LOCAL_ONLY !== false) return false;

  switch (cat) {
    case 'sync':
    case 'sync_remote':
      return f.BLOOM_SYNC_REMOTE === true;
    case 'sensitive_sync':
    case 'cycle':
    case 'wellness':
    case 'finance':
    case 'private_chat':
      return f.BLOOM_SYNC_REMOTE === true && f.BLOOM_SENSITIVE_SYNC === true;
    case 'ai':
    case 'ai_cloud':
    case 'study_ai':
    case 'voice':
    case 'tts':
    case 'stt':
      return f.BLOOM_AI_CLOUD === true;
    case 'bridge':
    case 'bridge_dispatch':
      return f.BLOOM_BRIDGE_DISPATCH === true;
    case 'media':
    case 'external_media':
    case 'weather':
    case 'fonts':
    case 'flags':
      return f.BLOOM_EXTERNAL_MEDIA === true;
    case 'push':
    case 'push_remote':
      return f.BLOOM_PUSH_REMOTE === true;
    case 'billing':
      return f.BLOOM_ALLOW_BILLING === true && f.BLOOM_MAX_USD > 0;
    default:
      return false;
  }
}

const SENSITIVE_CONSENT_CATEGORIES = new Set([
  'sensitive_sync',
  'cycle',
  'wellness',
  'finance',
  'private_chat'
]);

/**
 * Check explicit user consent for a specific outbound category.
 * @param {string} cat
 * @param {boolean | OutboundConsent | null | undefined} consent
 * @returns {boolean}
 */
function hasExplicitConsent(cat, consent) {
  if (consent === true) {
    return !SENSITIVE_CONSENT_CATEGORIES.has(cat);
  }
  if (!consent || typeof consent !== 'object') return false;
  switch (cat) {
    case 'sync':
    case 'sync_remote':
      return consent.sync === true;
    case 'sensitive_sync':
      return consent.sync === true && consent.sensitiveSync === true;
    case 'cycle':
    case 'wellness':
      return consent.sensitiveSync === true || consent.shareCycle === true;
    case 'finance':
      return consent.finance === true || consent.shareFinance === true;
    case 'private_chat':
      return consent.privateChat === true || consent.shareChat === true;
    case 'ai':
    case 'ai_cloud':
      return consent.ai === true || consent.aiCloud === true;
    case 'study_ai':
      return consent.studyAi === true;
    case 'voice':
      return consent.voice === true;
    case 'tts':
      return consent.tts === true || consent.voice === true;
    case 'stt':
      return consent.stt === true || consent.voice === true;
    case 'bridge':
    case 'bridge_dispatch':
      return consent.bridge === true;
    case 'media':
    case 'external_media':
      return consent.externalMedia === true;
    case 'weather':
      return consent.weather === true || consent.externalMedia === true;
    case 'push':
    case 'push_remote':
      return consent.push === true;
    default:
      return false;
  }
}

/**
 * Non-throwing policy evaluation for outbound egress.
 * @param {string} category
 * @param {boolean | OutboundConsent | null | undefined} [consent]
 * @param {Partial<Record<keyof BloomFeatureFlags, unknown>> | null | undefined} [flags]
 * @returns {{ ok: boolean, allowed: boolean, category: string, localOnly: boolean, reason: string }}
 */
export function checkLocalOnlyOrConsent(category, consent, flags) {
  const f = getFeatureFlags(flags);
  const cat = normalizeCategory(category);
  if (!cat || cat === 'faith') {
    return { ok: false, allowed: false, category: cat || 'unknown', localOnly: f.BLOOM_LOCAL_ONLY, reason: 'never_outbound' };
  }
  if (f.BLOOM_LOCAL_ONLY !== false) {
    return { ok: false, allowed: false, category: cat, localOnly: true, reason: 'local_only' };
  }
  if (!isOutboundAllowed(cat, f)) {
    return { ok: false, allowed: false, category: cat, localOnly: false, reason: 'flag_disabled' };
  }
  if (!hasExplicitConsent(cat, consent)) {
    return { ok: false, allowed: false, category: cat, localOnly: false, reason: 'consent_required' };
  }
  return { ok: true, allowed: true, category: cat, localOnly: false, reason: 'allowed' };
}

/**
 * Assert that outbound traffic for `category` is permitted by both flags and explicit consent.
 * Throws an Error with `.code = 'OUTBOUND_BLOCKED'` when blocked.
 * @param {string} category
 * @param {boolean | OutboundConsent | null | undefined} [consent]
 * @param {Partial<Record<keyof BloomFeatureFlags, unknown>> | null | undefined} [flags]
 * @returns {{ ok: true, allowed: true, category: string, localOnly: false, reason: 'allowed' }}
 */
export function assertLocalOnlyOrConsent(category, consent, flags) {
  const decision = checkLocalOnlyOrConsent(category, consent, flags);
  if (!decision.allowed) {
    const err = /** @type {Error & { code?: string, category?: string, reason?: string }} */ (
      new Error(`Outbound request blocked (${decision.category}: ${decision.reason})`)
    );
    err.code = 'OUTBOUND_BLOCKED';
    err.category = decision.category;
    err.reason = decision.reason;
    throw err;
  }
  return /** @type {{ ok: true, allowed: true, category: string, localOnly: false, reason: 'allowed' }} */ (decision);
}

try {
  const g = /** @type {Record<string, unknown>} */ (globalThis);
  if (!g.BloomFeatureFlags) {
    g.BloomFeatureFlags = Object.freeze({
      DEFAULT_FEATURE_FLAGS,
      parseBoolFlag,
      getFeatureFlags,
      hasExplicitRuntimeFlags,
      isOutboundAllowed,
      checkLocalOnlyOrConsent,
      assertLocalOnlyOrConsent
    });
  }
} catch { /* non-fatal in frozen realms */ }
