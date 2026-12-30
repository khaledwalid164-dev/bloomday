// BloomDay Wave 37 Cloudflare Free-Tier Quota & Credit Shield.
// Zero circular imports: leaf helper imported by worker/src/index.mjs and push-scheduler.mjs.
// Cuts cold-start D1 DDL (15 -> 1 query), adds isolate-bounded rate limits, Cloudflare Edge Cache
// (caches.default), OTA manifest isolate memoization, anonymous+global AI quota ceiling,
// and obvious bot-probe fast rejection.

const EXTENDED_SCHEMA_DBS = new WeakSet();
const EXPECTED_EXTENDED_TABLES = [
  'sync_vaults',
  'developer_telemetry',
  'applied_ops',
  'sync_changes',
  'sync_payload_hashes',
  'sync_revocations',
  'delete_receipts',
  'sync_ownership',
  'ai_global_usage_daily',
  'push_dispatch_slots',
  'push_scheduler_cursor',
  'push_reminders_queue',
];

const V7_SCHEMA_DDL = [
  `CREATE TABLE IF NOT EXISTS sync_vaults (
  sync_id_hash TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 1,
  schema_version INTEGER NOT NULL DEFAULT 7,
  envelope_json TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  updated_at INTEGER NOT NULL
)`,
  `CREATE TABLE IF NOT EXISTS developer_telemetry (
  sync_id_hash TEXT PRIMARY KEY,
  short_id TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT '',
  section_seconds_json TEXT NOT NULL DEFAULT '{}',
  last_active_at INTEGER NOT NULL,
  is_online INTEGER NOT NULL DEFAULT 0,
  platform TEXT NOT NULL DEFAULT 'web',
  app_version TEXT NOT NULL DEFAULT '10.0.1',
  lang TEXT NOT NULL DEFAULT 'ar',
  updated_at INTEGER NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_dev_telemetry_active ON developer_telemetry(last_active_at DESC)`,
];

const EXTENDED_SCHEMA_DDL = [
  `CREATE TABLE IF NOT EXISTS applied_ops (sync_id_hash TEXT NOT NULL, op_id TEXT NOT NULL, batch_id TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL, receipt_json TEXT NOT NULL, applied_at INTEGER NOT NULL, PRIMARY KEY (sync_id_hash, op_id))`,
  `CREATE TABLE IF NOT EXISTS sync_changes (sync_id_hash TEXT NOT NULL, revision INTEGER NOT NULL, op_id TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'state', body_json TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (sync_id_hash, revision, op_id))`,
  `CREATE INDEX IF NOT EXISTS idx_sync_changes_rev ON sync_changes(sync_id_hash, revision)`,
  `CREATE TABLE IF NOT EXISTS sync_payload_hashes (sync_id_hash TEXT NOT NULL, payload_sha256 TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, response_json TEXT NOT NULL, PRIMARY KEY (sync_id_hash, payload_sha256))`,
  `CREATE TABLE IF NOT EXISTS sync_revocations (sync_id_hash TEXT PRIMARY KEY, revocation_epoch INTEGER NOT NULL DEFAULT 1, proof_hash TEXT NOT NULL DEFAULT '', deleted_at INTEGER NOT NULL, receipt_id TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS delete_receipts (receipt_id TEXT PRIMARY KEY, sync_id_hash TEXT NOT NULL, revocation_epoch INTEGER NOT NULL, status TEXT NOT NULL, tables_purged_json TEXT NOT NULL, deleted_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sync_ownership (sync_id_hash TEXT PRIMARY KEY, ownership_proof_hash TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_global_usage_daily (day_key TEXT PRIMARY KEY, req_count INTEGER NOT NULL DEFAULT 0, max_cost_usd REAL NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS push_dispatch_slots (due_slot_key TEXT PRIMARY KEY, subscription_id TEXT NOT NULL, sync_id_hash TEXT NOT NULL, nudge_key TEXT NOT NULL, scheduled_day TEXT NOT NULL, scheduled_min INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'reserved', reserved_at INTEGER NOT NULL, completed_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS push_scheduler_cursor (cursor_id TEXT PRIMARY KEY, last_updated_at INTEGER NOT NULL DEFAULT 0, last_sub_id TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_reminders_queue (sub_id TEXT NOT NULL, sync_id_hash TEXT NOT NULL, reminder_id TEXT NOT NULL, reminder_json TEXT NOT NULL, time_hhmm TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, PRIMARY KEY (sub_id, reminder_id))`,
  `CREATE INDEX IF NOT EXISTS idx_push_updated_id ON push_subscriptions(updated_at, id)`,
  `CREATE INDEX IF NOT EXISTS idx_push_reminders_sync ON push_reminders_queue(sync_id_hash)`,
  `CREATE INDEX IF NOT EXISTS idx_push_slots_day ON push_dispatch_slots(scheduled_day)`,
];

const SCHEMA_CHECK_SQL =
  `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (${EXPECTED_EXTENDED_TABLES.map(() => '?').join(',')})`;

/**
 * Lazily ensure extended tables exist without running 15 sequential DDL statements on every cold start.
 * Fast path executes 1 single sqlite_master COUNT(*) read on already-migrated databases.
 */
export async function ensureExtendedSchema(db) {
  if (!db || typeof db.prepare !== 'function' || EXTENDED_SCHEMA_DBS.has(db)) return;
  try {
    const check = await db.prepare(SCHEMA_CHECK_SQL).bind(...EXPECTED_EXTENDED_TABLES).first();
    if (Number(check?.n || 0) >= EXPECTED_EXTENDED_TABLES.length) {
      EXTENDED_SCHEMA_DBS.add(db);
      return;
    }
  } catch {
    // Proceed to DDL bootstrap if mocked DB does not support sqlite_master COUNT(*)
  }
  for (const sql of [...EXTENDED_SCHEMA_DDL, ...V7_SCHEMA_DDL]) {
    try {
      await db.prepare(sql).bind().run();
    } catch {
      // Ignore if a mocked single-table DB intentionally omits push_subscriptions (e.g. partial index)
    }
  }
  EXTENDED_SCHEMA_DBS.add(db);
}

// ---- Bounded per-isolate IP rate limiter (zero D1/KV cost) ----
const RATE_LIMIT_MAX_ENTRIES = 2048;
const rateLimitBuckets = new Map();

export function resetIsolateQuotaCachesForTest() {
  rateLimitBuckets.clear();
  otaManifestMemo.clear();
  eligibilitySummaryMemo.clear();
  globalCeilingState = { dayKey: '', limit: 0, exhausted: false };
}

// ---- Bounded isolate memoization for /api/health eligibilitySummary (zero secret values in key!) ----
const ELIGIBILITY_MEMO_MAX = 32;
const eligibilitySummaryMemo = new Map();
const ELIGIBILITY_POLICY_FLAGS = [
  'BLOOM_LOCAL_ONLY',
  'BLOOM_AI_CLOUD',
  'BLOOM_BRIDGE_DISPATCH',
  'BLOOM_SYNC_REMOTE',
  'BLOOM_EXTERNAL_MEDIA',
  'BLOOM_PUSH_REMOTE',
  'BLOOM_ALLOW_BILLING',
  'BLOOM_MAX_USD',
  'BLOOM_PROFILE_MEMORY',
  'BLOOM_SENSITIVE_SYNC',
  'BLOOM_DATA_CLASS',
  'BLOOM_AUDIENCE_AGE',
  'BLOOM_DISTRIBUTION_MODE',
  'BLOOM_ALLOW_UNVERIFIED_ZAI',
];
const ELIGIBILITY_KEY_PRESENCE_FLAGS = [
  'GEMINI_API_KEY',
  'GROQ_API_KEY',
  'OPENROUTER_API_KEY',
  'COHERE_API_KEY',
  'MISTRAL_API_KEY',
  'HF_TOKEN',
  'FDC_API_KEY',
  'ZAI_API_KEY',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'TELEGRAM_BOT_TOKEN',
  'FREELLMAPI_URL',
];

function buildEligibilityMemoKey(env = {}) {
  const flagsPart = ELIGIBILITY_POLICY_FLAGS
    .map(k => `${k}=${String(env?.[k] ?? '').trim().toLowerCase()}`)
    .join('|');
  const keysPart = ELIGIBILITY_KEY_PRESENCE_FLAGS
    .map(k => `${k}:${env?.[k] ? '1' : '0'}`)
    .join('|');
  return `${flagsPart}||${keysPart}`;
}

export function getMemoizedEligibilitySummary(env, buildEligibilityReportFn) {
  const key = buildEligibilityMemoKey(env);
  const cached = eligibilitySummaryMemo.get(key);
  if (cached) return cached;
  const rep = buildEligibilityReportFn({ env });
  const summary = Object.freeze({
    providerCount: rep.providerCount,
    capabilityCount: rep.capabilityCount,
    allowedCount: rep.allowed.length,
    blockedCount: rep.blocked.length,
  });
  if (eligibilitySummaryMemo.size >= ELIGIBILITY_MEMO_MAX) {
    eligibilitySummaryMemo.delete(eligibilitySummaryMemo.keys().next().value);
  }
  eligibilitySummaryMemo.set(key, summary);
  return summary;
}

export function getRateLimitMapSizeForTest() {
  return rateLimitBuckets.size;
}

export function checkIsolateRateLimit(request, bucket, env = {}, { limit = 20, windowMs = 60_000, nowMs = Date.now() } = {}) {
  if (env?.BLOOM_DISABLE_ISOLATE_RATE_LIMIT === 'true') {
    return { allowed: true, remaining: limit, retryAfterSec: 0 };
  }
  const cfIp = request?.headers?.get?.('cf-connecting-ip') || '';
  const clientIp = cfIp.trim()
    || (env?.BLOOM_FORCE_RATE_LIMIT === 'true'
      ? String(request?.headers?.get?.('x-forwarded-for') || 'test-client').split(',')[0].trim()
      : '');
  if (!clientIp) {
    return { allowed: true, remaining: limit, retryAfterSec: 0 };
  }

  const key = `${bucket}:${clientIp}`;
  let entry = rateLimitBuckets.get(key);
  if (!entry || nowMs >= entry.resetAt) {
    // Evict expired entries lazily when nearing cap, then drop oldest key if still full.
    if (rateLimitBuckets.size >= RATE_LIMIT_MAX_ENTRIES) {
      for (const [k, v] of rateLimitBuckets) {
        if (nowMs >= v.resetAt) rateLimitBuckets.delete(k);
        if (rateLimitBuckets.size < RATE_LIMIT_MAX_ENTRIES) break;
      }
      while (rateLimitBuckets.size >= RATE_LIMIT_MAX_ENTRIES) {
        rateLimitBuckets.delete(rateLimitBuckets.keys().next().value);
      }
    }
    entry = { count: 1, resetAt: nowMs + windowMs };
    rateLimitBuckets.set(key, entry);
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSec: 0 };
  }

  entry.count += 1;
  if (entry.count > limit) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  return { allowed: true, remaining: Math.max(0, limit - entry.count), retryAfterSec: 0 };
}

export function rateLimitExceededResponse(retryAfterSec = 60, corsHeaders = {}) {
  return new Response(
    JSON.stringify({ ok: false, error: 'Too many requests', rateLimited: true, retryAfterSec }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Retry-After': String(Math.max(1, retryAfterSec)),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...corsHeaders,
      },
    },
  );
}

// ---- Cloudflare Edge Cache wrapper (caches.default) ----
export async function withEdgeCache(cacheKeyUrl, ttlSec, producerFn, ctx = null) {
  const edgeCache = globalThis.caches?.default;
  if (!edgeCache || typeof edgeCache.match !== 'function' || typeof edgeCache.put !== 'function') {
    return producerFn();
  }
  const keyReq = new Request(cacheKeyUrl, { method: 'GET' });
  try {
    const hit = await edgeCache.match(keyReq);
    if (hit) {
      const headers = new Headers(hit.headers);
      headers.set('X-Bloom-Edge-Cache', 'HIT');
      return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
    }
  } catch {
    // Non-fatal: proceed to producer on cache read failure
  }

  const res = await producerFn();
  if (res && res.status === 200 && Number.isFinite(ttlSec) && ttlSec > 0) {
    try {
      const copyHeaders = new Headers(res.headers);
      if (!copyHeaders.has('Cache-Control')) {
        copyHeaders.set('Cache-Control', `public, max-age=${Math.floor(ttlSec)}`);
      }
      const cacheRes = new Response(res.clone().body, {
        status: res.status,
        statusText: res.statusText,
        headers: copyHeaders,
      });
      const putPromise = Promise.resolve(edgeCache.put(keyReq, cacheRes)).catch(() => {});
      if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(putPromise);
      else await putPromise;
    } catch {
      // Non-fatal: cache write errors must never break responses
    }
  }
  return res;
}

export async function hashCacheKey(input) {
  const bytes = new TextEncoder().encode(String(input || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

// ---- Isolate memoization for /api/ota/manifest (preserves Cache-Control: no-store!) ----
const OTA_MEMO_TTL_MS = 60_000;
const otaManifestMemo = new Map();

export async function getMemoizedOtaManifest(request, env, fallbackObj, parseJsonSafe) {
  const hasEnvOverride = Boolean(env?.OTA_MANIFEST_JSON);
  let origin = 'default';
  try { origin = new URL(request.url).origin; } catch { /* ignore */ }
  const key = `${origin}|env:${hasEnvOverride ? '1' : '0'}`;
  const now = Date.now();
  const cached = otaManifestMemo.get(key);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  let value = null;
  if (hasEnvOverride) {
    const parsed = parseJsonSafe(env.OTA_MANIFEST_JSON, null);
    if (parsed && typeof parsed === 'object') value = parsed;
  }
  if (!value && env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
    try {
      const assetRes = await env.ASSETS.fetch(new Request(`${origin}/ota/manifest.json`, { method: 'GET' }));
      if (assetRes && assetRes.ok) {
        const parsed = await assetRes.json().catch(() => null);
        if (parsed && typeof parsed === 'object') value = parsed;
      }
    } catch { /* fallback below */ }
  }
  if (!value) value = fallbackObj;

  if (otaManifestMemo.size >= 16) otaManifestMemo.clear();
  otaManifestMemo.set(key, { value, expiresAt: now + OTA_MEMO_TTL_MS });
  return value;
}

// ---- Hardened daily AI quota (always enforces global ceiling, even without syncId!) ----
let globalCeilingState = { dayKey: '', limit: 0, exhausted: false };

export async function consumeDailyAiQuota(
  env,
  syncId,
  {
    dailyUserLimit = 120,
    defaultGlobalLimit = 2000,
    isValidSyncIdFormat,
    hashSyncId,
    parseStrictNumber,
  } = {},
) {
  if (!env?.DB) return { allowed: true };
  await ensureExtendedSchema(env.DB);
  const dayKey = new Date().toISOString().slice(0, 10);
  const globalLimit = Math.max(1, Math.floor(parseStrictNumber(env?.BLOOM_GLOBAL_DAILY_AI_LIMIT, defaultGlobalLimit)));

  // Isolate short-circuit: once daily global ceiling is reached, fail closed in 0 D1 queries until UTC midnight.
  if (globalCeilingState.dayKey === dayKey && globalCeilingState.limit === globalLimit && globalCeilingState.exhausted) {
    return { allowed: false, reason: 'global-quota-ceiling' };
  }

  try {
    const validSync = Boolean(isValidSyncIdFormat?.(syncId));
    const hash = validSync ? await hashSyncId(syncId) : null;

    let gCount = 0;
    let uCount = 0;
    if (typeof env.DB.batch === 'function' && hash) {
      const [gRes, uRes] = await env.DB.batch([
        env.DB.prepare('SELECT req_count FROM ai_global_usage_daily WHERE day_key = ?').bind(dayKey),
        env.DB.prepare('SELECT req_count FROM ai_usage_daily WHERE day_key = ? AND sync_id_hash = ?').bind(dayKey, hash),
      ]);
      gCount = Number(gRes?.results?.[0]?.req_count || 0);
      uCount = Number(uRes?.results?.[0]?.req_count || 0);
    } else {
      const g = await env.DB.prepare('SELECT req_count FROM ai_global_usage_daily WHERE day_key = ?').bind(dayKey).first();
      gCount = Number(g?.req_count || 0);
      if (gCount >= globalLimit) {
        globalCeilingState = { dayKey, limit: globalLimit, exhausted: true };
        return { allowed: false, reason: 'global-quota-ceiling' };
      }
      if (hash) {
        const q = await env.DB.prepare('SELECT req_count FROM ai_usage_daily WHERE day_key = ? AND sync_id_hash = ?').bind(dayKey, hash).first();
        uCount = Number(q?.req_count || 0);
      }
    }

    if (gCount >= globalLimit) {
      globalCeilingState = { dayKey, limit: globalLimit, exhausted: true };
      return { allowed: false, reason: 'global-quota-ceiling' };
    }
    if (hash && uCount >= dailyUserLimit) {
      return { allowed: false, reason: 'quota-fallback' };
    }

    const writeStmts = [];
    if (hash) {
      writeStmts.push(
        env.DB.prepare(
          `INSERT INTO ai_usage_daily (day_key, sync_id_hash, req_count) VALUES (?, ?, 1)
           ON CONFLICT(day_key, sync_id_hash) DO UPDATE SET req_count = req_count + 1`
        ).bind(dayKey, hash),
      );
    }
    writeStmts.push(
      env.DB.prepare(
        `INSERT INTO ai_global_usage_daily (day_key, req_count, max_cost_usd) VALUES (?, 1, 0)
         ON CONFLICT(day_key) DO UPDATE SET req_count = req_count + 1`
      ).bind(dayKey),
    );
    if (typeof env.DB.batch === 'function' && writeStmts.length > 1) {
      await env.DB.batch(writeStmts);
    } else {
      for (const st of writeStmts) await st.run();
    }
    return { allowed: true };
  } catch {
    return { allowed: false, reason: 'quota-guard-fail-closed' };
  }
}

// ---- Fast rejection for scanner/bot probes before invoking env.ASSETS.fetch ----
const BOT_PROBE_PATH_RE = /(?:^|\/)(?:\.env(?:\..*)?|\.git(?:\/|$)|wp-admin(?:\/|$)|wp-login\.php|wp-content(?:\/|$)|wp-includes(?:\/|$)|xmlrpc\.php|phpmyadmin(?:\/|$)|cgi-bin(?:\/|$)|admin\.php|shell\.php|config\.php)|\.(?:php|asp|aspx|jsp|cgi|bak|sql)$/i;

export function isObviousBotProbe(pathname = '') {
  return BOT_PROBE_PATH_RE.test(String(pathname || ''));
}
