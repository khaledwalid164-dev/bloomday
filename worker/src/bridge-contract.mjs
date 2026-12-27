// @ts-check
// BloomDay v5.2+ Narrow Public-Only Internal Bridge Contract (schema: 1).
// Matches 03-Architecture.md strictly:
// - Disabled by default (BLOOM_BRIDGE_DISPATCH=false)
// - Public queries ONLY (maximumCost: 0)
// - Rejects private payloads, syncId, owner dispatch, and Slack/Notion/Linear/Telegram forwarding
// - Injectable mock handler for 100% offline lab testing.

import { parseStrictBoolean } from './provider-registry.mjs';
import { rejectPrivateResearchQuery } from './deep-research.mjs';

export const BRIDGE_SCHEMA_VERSION = 1;

export const ALLOWED_BRIDGE_PURPOSES = Object.freeze([
  'catalog.paper',
  'catalog.book',
  'reference.wiki',
  'reference.wikidata',
  'art.public_domain',
  'food.barcode',
  'holiday.public',
  'weather.city_public'
]);

const ALLOWED_PURPOSE_SET = new Set(ALLOWED_BRIDGE_PURPOSES);
const ALLOWED_CONSENT_SCOPES = new Set([
  'crossref', 'openalex', 'europe_pmc', 'arxiv', 'open_library', 'gutendex',
  'wikipedia', 'wikidata', 'artic', 'met_museum', 'open_food_facts', 'nager_date', 'open_meteo'
]);
/** @type {Readonly<Record<string, Set<string>>>} */
const PURPOSE_ALLOWED_SCOPES = Object.freeze({
  'catalog.paper': new Set(['crossref', 'openalex', 'europe_pmc', 'arxiv']),
  'catalog.book': new Set(['open_library', 'gutendex']),
  'reference.wiki': new Set(['wikipedia']),
  'reference.wikidata': new Set(['wikidata']),
  'art.public_domain': new Set(['artic', 'met_museum']),
  'food.barcode': new Set(['open_food_facts']),
  'holiday.public': new Set(['nager_date']),
  'weather.city_public': new Set(['open_meteo'])
});

const ALLOWED_REQUEST_KEYS = new Set([
  'schema', 'opId', 'purpose', 'kind', 'query', 'locale', 'consentScope', 'expiresInSec', 'maximumCost'
]);

const FORBIDDEN_TARGET_RE = /\b(slack|notion|linear|telegram|discord|whatsapp|email|mail|smtp|dispatch|owner|live[_-]?sync|chat[_-]?sync|ai[_-]?agent[_-]?bridge|agent[_-]?dispatch|webhook)\b/i;

/**
 * Validate a narrow schema:1 public-only bridge request.
 * @param {any} req
 */
export function validateBridgeRequest(req) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) {
    return { ok: false, reason: 'invalid_request_object' };
  }
  for (const key of Object.keys(req)) {
    if (!ALLOWED_REQUEST_KEYS.has(key)) {
      return { ok: false, reason: `forbidden_or_unknown_field:${key}` };
    }
  }
  if (req.schema !== BRIDGE_SCHEMA_VERSION) {
    return { ok: false, reason: 'unsupported_schema_version' };
  }
  const opId = String(req.opId || '').trim();
  if (!/^[A-Za-z0-9._:-]{3,80}$/.test(opId)) {
    return { ok: false, reason: 'invalid_op_id' };
  }
  const purpose = String(req.purpose || '').trim();
  if (!ALLOWED_PURPOSE_SET.has(purpose)) {
    return { ok: false, reason: `disallowed_purpose:${purpose || 'empty'}` };
  }
  if (req.kind !== 'public') {
    return { ok: false, reason: 'kind_must_be_public' };
  }
  if (req.maximumCost !== 0) {
    return { ok: false, reason: 'maximum_cost_must_be_zero' };
  }
  const expiresInSec = Number(req.expiresInSec);
  if (!Number.isInteger(expiresInSec) || expiresInSec < 1 || expiresInSec > 120) {
    return { ok: false, reason: 'invalid_expires_in_sec' };
  }
  const locale = String(req.locale || 'en').trim().toLowerCase();
  if (locale !== 'ar' && locale !== 'en') {
    return { ok: false, reason: 'invalid_locale' };
  }
  /** @type {unknown[]} */
  const consentScope = Array.isArray(req.consentScope) ? req.consentScope : [];
  if (!consentScope.length || consentScope.length > 4) {
    return { ok: false, reason: 'invalid_consent_scope' };
  }
  const allowedForPurpose = PURPOSE_ALLOWED_SCOPES[purpose];
  for (const s of consentScope) {
    const scopeName = String(s || '').trim().toLowerCase();
    if (!ALLOWED_CONSENT_SCOPES.has(scopeName)) {
      return { ok: false, reason: `disallowed_consent_scope:${scopeName}` };
    }
    if (!allowedForPurpose || !allowedForPurpose.has(scopeName)) {
      return { ok: false, reason: `mismatched_consent_scope:${purpose}:${scopeName}` };
    }
  }
  const query = String(req.query || '').trim();
  if (!query || query.length > 240) {
    return { ok: false, reason: 'invalid_query_length' };
  }
  if (FORBIDDEN_TARGET_RE.test(query) || FORBIDDEN_TARGET_RE.test(opId)) {
    return { ok: false, reason: 'forbidden_external_dispatch_target' };
  }
  const privacy = rejectPrivateResearchQuery({ query, kind: 'public' });
  if (!privacy.ok) {
    return { ok: false, reason: privacy.reason || 'private_query_rejected' };
  }
  return {
    ok: true,
    request: {
      schema: BRIDGE_SCHEMA_VERSION,
      opId,
      purpose,
      kind: 'public',
      query,
      locale,
      consentScope: consentScope.map(s => String(s).trim().toLowerCase()),
      expiresInSec,
      maximumCost: 0
    }
  };
}

/**
 * Create a fail-closed narrow bridge client (disabled unless BLOOM_BRIDGE_DISPATCH=true).
 * @param {{
 *   env?: Record<string, any>,
 *   flags?: Record<string, any>,
 *   handler?: ((req: any, options: { signal?: AbortSignal, timeoutMs: number }) => Promise<{ result: any, sourceUrl?: string, evidence?: any, status?: string, retriable?: boolean }>) | null,
 *   now?: () => number,
 *   dedupeStore?: Map<string, { expiresAt: number, response: any }> | null
 * }} [opts]
 */
export function createBridgeClient({
  env = {},
  flags = {},
  handler = null,
  now = () => Date.now(),
  dedupeStore = null
} = {}) {
  const store = dedupeStore || new Map();

  /** @param {number} nowMs */
  function evictExpired(nowMs) {
    for (const [k, entry] of store.entries()) {
      if (!entry || entry.expiresAt <= nowMs) {
        store.delete(k);
      }
    }
  }

  return {
    isEnabled() {
      const merged = { ...(env || {}), ...(flags || {}) };
      const localOnly = parseStrictBoolean(merged.BLOOM_LOCAL_ONLY, true);
      const bridgeOn = parseStrictBoolean(merged.BLOOM_BRIDGE_DISPATCH, false);
      return !localOnly && bridgeOn;
    },

    /**
     * Dispatch a validated schema:1 public-only request.
     * @param {any} rawReq
     */
    async invoke(rawReq) {
      const nowMs = now();
      const retrievedAt = new Date(nowMs).toISOString();
      const defaultExpires = new Date(nowMs + 30_000).toISOString();

      evictExpired(nowMs);

      // Always validate schema & privacy before doing anything else.
      const check = validateBridgeRequest(rawReq);
      if (!check.ok || !check.request) {
        return {
          result: null,
          sourceUrl: '',
          retrievedAt,
          evidence: { reason: check.reason || 'invalid_request' },
          status: 'rejected',
          retriable: false,
          expiresAt: defaultExpires
        };
      }

      const req = check.request;
      const expiresAt = new Date(nowMs + req.expiresInSec * 1000).toISOString();

      // Disabled by default (BLOOM_BRIDGE_DISPATCH=false or BLOOM_LOCAL_ONLY=true).
      if (!this.isEnabled()) {
        return {
          result: null,
          sourceUrl: '',
          retrievedAt,
          evidence: { reason: 'bridge_dispatch_disabled' },
          status: 'disabled',
          retriable: false,
          expiresAt
        };
      }

      // Deduplicate by (opId, purpose) inside TTL window.
      const dedupeKey = `${req.purpose}::${req.opId}`;
      const existing = store.get(dedupeKey);
      if (existing && existing.expiresAt > nowMs) {
        return { ...existing.response, evidence: { ...(existing.response.evidence || {}), deduplicated: true } };
      }

      if (typeof handler !== 'function') {
        return {
          result: null,
          sourceUrl: '',
          retrievedAt,
          evidence: { reason: 'bridge_service_binding_unavailable' },
          status: 'unavailable',
          retriable: true,
          expiresAt
        };
      }

      const timeoutMs = req.expiresInSec * 1000;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      let timer = null;
      try {
        const timeoutPromise = new Promise((_, reject) => {
          timer = setTimeout(() => {
            try { controller?.abort(); } catch { /* noop */ }
            reject(new Error('bridge_handler_timeout'));
          }, timeoutMs);
        });
        const res = await Promise.race([
          Promise.resolve(handler(req, { signal: controller?.signal, timeoutMs })),
          timeoutPromise
        ]);
        const out = {
          result: res?.result ?? null,
          sourceUrl: String(res?.sourceUrl || ''),
          retrievedAt,
          evidence: res?.evidence && typeof res.evidence === 'object' ? res.evidence : { purpose: req.purpose, scope: req.consentScope },
          status: String(res?.status || 'ok'),
          retriable: Boolean(res?.retriable),
          expiresAt
        };
        store.set(dedupeKey, { expiresAt: nowMs + timeoutMs, response: out });
        return out;
      } catch (err) {
        return {
          result: null,
          sourceUrl: '',
          retrievedAt,
          evidence: { reason: err instanceof Error ? err.message : 'bridge_handler_error' },
          status: 'error',
          retriable: true,
          expiresAt
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  };
}
