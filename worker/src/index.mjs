// BloomDay v7 Cloudflare Worker + D1 + Cron backend ($0 free-tier friendly).
import { verifyBackupEnvelope } from '../../public/js/vault-crypto.js';
// Public routes: /api/health, /api/weather, /api/geocode,
//   /api/sync/push, /api/sync/pull, /api/sync/ops, /api/sync/delete, /api/sync/delete-receipt/:id,
//   /api/research/public,
//   /api/ai, /api/transcribe, /api/tts, /api/study/analyze, /api/study/ask, /api/feedback,
//   /api/profile/understanding, /api/profile/understanding/forget,
//   /api/checkins/emotion, /api/push/vapid-public-key, /api/push/subscribe,
//   /api/push/unsubscribe, /api/push/test
// Owner-only fail-closed route: /api/admin/feedback-summary
// Cron trigger (*/15 * * * *): fair cursor-paginated, atomically reserved nudge dispatch.

import {
  classifyFeedback,
  classifySentiment,
  summarizeFeedbackRows,
  hashSyncId,
  isValidSyncIdFormat,
  isCrisisText,
  buildLocalAiFallback
} from './classifier.mjs';
import {
  callFreeAiCascade,
  transcribeAudioCascade,
  synthesizeSpeechCascade,
  analyzeStudyMaterialsCascade,
  askStudyGroundedCascade,
  STUDY_ALLOWED_MIMES,
  STUDY_MAX_SOURCES,
  STUDY_MAX_BINARY_BYTES,
  detectEmotionAndInsights,
  listConfiguredAiProviders,
  mergeUnderstandingProfile,
  normalizeTopic,
  sanitizeUntrustedPromptText,
  filterUnauthorizedCycleActions,
  createCircuitBreaker
} from './ai-engine.mjs';
import {
  sendWebPushNotification,
  sendTelegramNotification
} from './webpush.mjs';
import {
  buildEligibilityReport,
  normalizeDataClass,
  parseStrictNumber,
  resolvePolicyFlags
} from './provider-registry.mjs';
import { researchPublicPlanAZ } from './deep-research.mjs';
import { createBridgeClient } from './bridge-contract.mjs';
import {
  ensureExtendedSchema,
  checkIsolateRateLimit,
  rateLimitExceededResponse,
  withEdgeCache,
  hashCacheKey,
  getMemoizedOtaManifest,
  consumeDailyAiQuota as consumeDailyAiQuotaCore,
  isObviousBotProbe,
} from './cf-quota-shield.mjs';
import {
  localTimeParts,
  syncRemindersQueueForUser,
  runDueNudges,
} from './push-scheduler.mjs';
import { canonicalizeValue, sha256Hex, mergeArrayById, mergeStatesNonDestructive, stripUnsafeKeys } from './sync-merge-core.mjs';
export { ensureExtendedSchema, runDueNudges, mergeArrayById, mergeStatesNonDestructive, stripUnsafeKeys };

const MAX_SYNC_BYTES = 512 * 1024;
const MAX_VAULT_BYTES = 1_572_864;
const MAX_OPS_BATCH_BYTES = 64 * 1024;
const MAX_OPS_PER_BATCH = 50;
const MAX_REMINDERS = 500;
const MAX_PROMPT_CHARS = 8 * 1024;
const MAX_FEEDBACK_CHARS = 2 * 1024;
const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const MAX_STUDY_JSON_CHARS = 9 * 1024 * 1024;
const MAX_STUDY_TEXT_INPUT_CHARS = 200_000;
const DAILY_AI_LIMIT = 120;
const DEFAULT_GLOBAL_DAILY_AI_LIMIT = 2000;
const DEFAULT_PUSH_GRACE_WINDOW_MIN = 20;
const DEFAULT_PUSH_PAGE_SIZE = 200;
const DEFAULT_PUSH_MAX_SUBS_PER_TICK = 5000;
const ALLOWED_FEEDBACK_SURFACES = new Set(['general', 'chat', 'study', 'print', 'weather', 'cycle', 'voice', 'timeline']);
const SHARED_AI_CIRCUIT_BREAKER = createCircuitBreaker();

function getAffectedRows(runResult) {
  if (!runResult || typeof runResult !== 'object') return 0;
  if (typeof runResult?.meta?.changes === 'number') return runResult.meta.changes;
  if (typeof runResult?.changes === 'number') return runResult.changes;
  return 0;
}

async function getRevocationRecord(db, hash) {
  try {
    return await db.prepare('SELECT revocation_epoch, deleted_at, receipt_id FROM sync_revocations WHERE sync_id_hash = ?').bind(hash).first();
  } catch {
    return null;
  }
}

async function getChangesSince(db, hash, sinceRev) {
  try {
    const res = await db.prepare(
      'SELECT revision, op_id, kind, body_json, created_at FROM sync_changes WHERE sync_id_hash = ? AND revision > ? ORDER BY revision ASC LIMIT 100'
    ).bind(hash, Math.max(0, Number(sinceRev) || 0)).all();
    return (res?.results || []).map(r => ({
      revision: Number(r.revision || 0),
      opId: r.op_id || '',
      kind: r.kind || 'state',
      body: parseJsonSafe(r.body_json, null),
      createdAt: Number(r.created_at || 0)
    }));
  } catch {
    return [];
  }
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Admin-Token'
  };
}

function apiSecurityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), geolocation=()'
  };
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(),
      ...apiSecurityHeaders(),
      ...extraHeaders
    }
  });
}

async function fetchJsonWithTimeout(url, timeoutMs = 9000) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function roundCoord1(n) {
  const r = Number(Number(n).toFixed(1));
  return Object.is(r, -0) ? 0 : r;
}

function checkExternalMediaPolicy(env = {}) {
  const policyFlags = resolvePolicyFlags(env);
  if (policyFlags.BLOOM_LOCAL_ONLY || !policyFlags.BLOOM_EXTERNAL_MEDIA) {
    return json({
      ok: false,
      blocked: true,
      error: policyFlags.BLOOM_LOCAL_ONLY
        ? 'External weather/geocoding blocked in local-only mode'
        : 'External media/weather disabled by policy',
      localOnly: policyFlags.BLOOM_LOCAL_ONLY,
      externalMedia: policyFlags.BLOOM_EXTERNAL_MEDIA
    }, 403);
  }
  return null;
}

async function handleWeather(url, env = {}, ctx = null) {
  const blockedRes = checkExternalMediaPolicy(env);
  if (blockedRes) return blockedRes;

  const rawLat = url.searchParams.get('lat');
  const rawLon = url.searchParams.get('lon');
  if (rawLat === null || rawLon === null || rawLat.trim() === '' || rawLon.trim() === '') {
    return json({ ok: false, error: 'Missing lat/lon coordinates' }, 400);
  }
  const latNum = Number(rawLat);
  const lonNum = Number(rawLon);
  if (!Number.isFinite(latNum) || !Number.isFinite(lonNum) || latNum < -90 || latNum > 90 || lonNum < -180 || lonNum > 180) {
    return json({ ok: false, error: 'Invalid lat/lon coordinates' }, 400);
  }
  const safeLat = roundCoord1(latNum);
  const safeLon = roundCoord1(lonNum);
  const reqTz = String(url.searchParams.get('tz') || 'auto').trim();
  const edgeKey = `https://cache.bloomday.internal/weather?lat=${safeLat}&lon=${safeLon}&tz=${encodeURIComponent(reqTz || 'auto')}`;
  return withEdgeCache(edgeKey, 600, async () => {
  const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(safeLat)}&longitude=${encodeURIComponent(safeLon)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`;
  try {
    const data = await fetchJsonWithTimeout(apiUrl, 9000);
    const cur = data?.current || {};
    const hr = data?.hourly || {};
    const dy = data?.daily || {};
    const hourly = Array.isArray(hr.time)
      ? hr.time.slice(0, 18).map((time, i) => ({
        time,
        temp: Math.round(Number(hr.temperature_2m?.[i] ?? 0)),
        code: Number(hr.weather_code?.[i] ?? 0),
        rainProb: Number(hr.precipitation_probability?.[i] ?? 0)
      }))
      : [];
    const daily = Array.isArray(dy.time)
      ? dy.time.slice(0, 5).map((date, i) => ({
        date,
        code: Number(dy.weather_code?.[i] ?? 0),
        max: Math.round(Number(dy.temperature_2m_max?.[i] ?? 0)),
        min: Math.round(Number(dy.temperature_2m_min?.[i] ?? 0)),
        rainProb: Number(dy.precipitation_probability_max?.[i] ?? 0)
      }))
      : [];
    return json({
      ok: true,
      fetchedAt: Date.now(),
      lat: safeLat,
      lon: safeLon,
      tz: data?.timezone || (reqTz && reqTz !== 'auto' ? reqTz : 'UTC'),
      current: {
        temp: Math.round(Number(cur.temperature_2m ?? 0)),
        feelsLike: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
        humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
        wind: Math.round(Number(cur.wind_speed_10m ?? 0)),
        code: Number(cur.weather_code ?? 0),
        isDay: cur.is_day === undefined ? true : Boolean(cur.is_day)
      },
      hourly,
      daily
    }, 200, { 'Cache-Control': 'public, max-age=600' });
  } catch {
    return json({ ok: false, error: 'Weather upstream unavailable' }, 502);
  }
  }, ctx);
}

async function handleGeocode(url, env = {}, ctx = null) {
  const blockedRes = checkExternalMediaPolicy(env);
  if (blockedRes) return blockedRes;

  const q = String(url.searchParams.get('q') || '').trim();
  if (q.length < 2) {
    return json({ ok: false, error: 'Query must be at least 2 characters' }, 400);
  }
  const cc = String(url.searchParams.get('cc') || '').trim().toUpperCase().slice(0, 2);
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ar';
  const edgeKey = `https://cache.bloomday.internal/geocode?q=${encodeURIComponent(q.toLowerCase())}&cc=${encodeURIComponent(cc)}&lang=${lang}`;
  return withEdgeCache(edgeKey, 3600, async () => {
  const apiUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=15&language=${lang}&format=json`;
  try {
    const data = await fetchJsonWithTimeout(apiUrl, 8000);
    let list = Array.isArray(data?.results) ? data.results : [];
    if (cc) {
      const filtered = list.filter(c => String(c.country_code || '').toUpperCase() === cc);
      if (filtered.length) list = filtered;
    }
    const results = list.slice(0, 10).map(c => {
      const latNum = Number(c.latitude);
      const lonNum = Number(c.longitude);
      return {
        name: c.name || q,
        admin1: c.admin1 || '',
        countryCode: String(c.country_code || cc || '').toUpperCase(),
        lat: Number.isFinite(latNum) ? roundCoord1(latNum) : null,
        lon: Number.isFinite(lonNum) ? roundCoord1(lonNum) : null,
        tz: c.timezone || 'UTC'
      };
    });
    return json({ ok: true, results }, 200, { 'Cache-Control': 'public, max-age=3600' });
  } catch {
    return json({ ok: false, error: 'Geocoding upstream unavailable' }, 502);
  }
  }, ctx);
}

function safeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || !sb) return false;
  const max = Math.max(sa.length, sb.length);
  let diff = sa.length ^ sb.length;
  for (let i = 0; i < max; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function extractAdminToken(request) {
  const xTok = request.headers.get('x-admin-token');
  if (xTok) return xTok.trim();
  const auth = request.headers.get('Authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

function parseJsonSafe(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function formatUnderstanding(row, emotions = []) {
  if (!row) {
    return {
      displayName: '',
      preferredTone: 'warm',
      emotionalBaseline: 'steady',
      peakHours: [],
      traits: [],
      recentEmotions: emotions.map(e => ({
        dayKey: e.day_key, emotion: e.emotion, intensity: Number(e.intensity || 3), energy: e.energy ?? null, createdAt: Number(e.created_at || 0)
      }))
    };
  }
  const traits = parseJsonSafe(row.traits_json, []);
  const peakHours = parseJsonSafe(row.peak_hours_json, []);
  return {
    displayName: row.display_name || '',
    preferredTone: row.preferred_tone || 'warm',
    emotionalBaseline: row.emotional_baseline || 'steady',
    peakHours: Array.isArray(peakHours) ? peakHours : [],
    traits: Array.isArray(traits) ? traits : [],
    recentEmotions: emotions.map(e => ({
      dayKey: e.day_key, emotion: e.emotion, intensity: Number(e.intensity || 3), energy: e.energy ?? null, createdAt: Number(e.created_at || 0)
    }))
  };
}

async function upsertUnderstanding(db, hash, u) {
  await db.prepare(
    `INSERT INTO user_understanding
      (sync_id_hash, display_name, lang, tz, country_code, city, preferred_tone, emotional_baseline, peak_hours_json, traits_json, blocked_topics_json, last_checkin_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sync_id_hash) DO UPDATE SET
       display_name = excluded.display_name,
       lang = excluded.lang,
       tz = excluded.tz,
       country_code = excluded.country_code,
       city = excluded.city,
       preferred_tone = excluded.preferred_tone,
       emotional_baseline = excluded.emotional_baseline,
       peak_hours_json = excluded.peak_hours_json,
       traits_json = excluded.traits_json,
       blocked_topics_json = excluded.blocked_topics_json,
       last_checkin_at = excluded.last_checkin_at,
       updated_at = excluded.updated_at`
  ).bind(
    hash, u.display_name, u.lang, u.tz, u.country_code, u.city,
    u.preferred_tone, u.emotional_baseline, u.peak_hours_json,
    u.traits_json, u.blocked_topics_json, u.last_checkin_at, u.updated_at
  ).run();
}

async function readBoundedText(request, maxBytes) {
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch { /* ignore */ }
          return { tooLarge: true, bytes: total, text: '' };
        }
        chunks.push(value);
      }
    } catch {
      return { badBody: true, bytes: total, text: '' };
    }
    const merged = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
    return { tooLarge: false, bytes: total, text: new TextDecoder().decode(merged) };
  }
  try {
    const raw = await request.text();
    const bytes = new TextEncoder().encode(raw).byteLength;
    if (bytes > maxBytes) return { tooLarge: true, bytes, text: '' };
    return { tooLarge: false, bytes, text: raw };
  } catch {
    return { badBody: true, bytes: 0, text: '' };
  }
}

async function handleSyncPush(request, env) {
  await ensureExtendedSchema(env.DB);
  const bodyRead = await readBoundedText(request, MAX_SYNC_BYTES);
  if (bodyRead.badBody) return json({ ok: false, error: 'Bad body' }, 400);
  if (bodyRead.tooLarge) {
    return json({
      ok: false,
      error: 'Payload too large (max 512 KB)',
      maxBatchBytes: MAX_SYNC_BYTES,
      suggestedChunkOps: 25
    }, 413);
  }
  const raw = bodyRead.text;
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const syncId = String(body?.syncId || '').trim();
  const state = body?.state;
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  if (!state || typeof state !== 'object') return json({ ok: false, error: 'State object required' }, 400);
  if (Array.isArray(state.reminders) && state.reminders.length > MAX_REMINDERS) {
    return json({ ok: false, error: `Reminders exceed limit (${MAX_REMINDERS})`, maxReminders: MAX_REMINDERS, received: state.reminders.length }, 400);
  }

  const hash = await hashSyncId(syncId);
  const revoked = await getRevocationRecord(env.DB, hash);
  if (revoked) {
    return json({
      ok: false,
      error: 'Profile permanently deleted',
      revoked: true,
      revocationEpoch: Number(revoked.revocation_epoch || 1)
    }, 410);
  }

  // Register optional decoupled ownership proof (never plaintext, never equal to syncId!)
  const ownershipProof = typeof body?.ownershipProof === 'string' ? body.ownershipProof.trim() : '';
  if (ownershipProof) {
    if (ownershipProof.length < 8 || ownershipProof.toUpperCase() === syncId.toUpperCase()) {
      return json({ ok: false, error: 'ownershipProof must be >= 8 chars and distinct from syncId' }, 400);
    }
    const proofHash = await sha256Hex(`proof:${ownershipProof}`);
    const nowTs = Date.now();
    await env.DB.prepare(
      `INSERT INTO sync_ownership (sync_id_hash, ownership_proof_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(sync_id_hash) DO UPDATE SET ownership_proof_hash = excluded.ownership_proof_hash, updated_at = excluded.updated_at`
    ).bind(hash, proofHash, nowTs, nowTs).run();
  }

  const incomingUpdatedAt = Number(state.updatedAt || Date.now());
  const batchId = String(body?.batchId || crypto.randomUUID()).slice(0, 80);
  const opId = String(body?.opId || `push:${batchId}`).slice(0, 120);
  const hasExpectedRev = body?.expectedRevision !== undefined && body?.expectedRevision !== null;
  const expectedRevision = hasExpectedRev ? Number(body.expectedRevision) : undefined;
  if (hasExpectedRev && (!Number.isInteger(expectedRevision) || expectedRevision < 0)) {
    return json({ ok: false, error: 'expectedRevision must be a non-negative integer' }, 400);
  }

  const { syncId: _omitSyncId, ...rawStateForDb } = state;
  const stateForDb = stripUnsafeKeys(Array.isArray(rawStateForDb.studyNotebooks)
    ? {
      ...rawStateForDb,
      studyNotebooks: rawStateForDb.studyNotebooks.map(nb => {
        if (!nb || typeof nb !== 'object') return nb;
        const nextSources = Array.isArray(nb.sources)
          ? nb.sources.map(src => {
            if (!src || typeof src !== 'object') return src;
            const { dataBase64: _dropB64, ...restSrc } = src;
            return restSrc;
          })
          : nb.sources;
        return { ...nb, ...(nextSources ? { sources: nextSources } : {}) };
      })
    }
    : rawStateForDb);

  const canonicalPayload = JSON.stringify(canonicalizeValue(stateForDb));
  const payloadSha256 = await sha256Hex(canonicalPayload);

  const existing = await env.DB.prepare(
    'SELECT revision, updated_at, payload_json FROM user_states WHERE sync_id_hash = ?'
  ).bind(hash).first();
  const currentRev = existing ? Number(existing.revision || 1) : 0;

  // X06: Identical replay of the current revision MUST NOT increment revision.
  const dupRow = await env.DB.prepare(
    'SELECT revision, updated_at, response_json FROM sync_payload_hashes WHERE sync_id_hash = ? AND payload_sha256 = ?'
  ).bind(hash, payloadSha256).first();
  if (dupRow && Number(dupRow.revision || 0) === currentRev && (!hasExpectedRev || expectedRevision === currentRev)) {
    const rev = Number(dupRow.revision || 1);
    return json({
      ok: true,
      deduplicated: true,
      batchId,
      appliedOpIds: [opId],
      revision: rev,
      serverRevision: rev,
      syncState: 'synced',
      updatedAt: Number(dupRow.updated_at || incomingUpdatedAt)
    });
  }

  // BD-04: Optimistic concurrency check -> 409 Conflict with changesSince.
  if (hasExpectedRev && expectedRevision !== currentRev) {
    const changesSince = await getChangesSince(env.DB, hash, expectedRevision);
    return json({
      ok: false,
      conflict: true,
      error: 'Revision conflict',
      expectedRevision,
      serverRevision: currentRev,
      conflicts: [{ reason: 'expected_revision_mismatch', expectedRevision, serverRevision: currentRev }],
      changesSince
    }, 409);
  }

  if (existing && !hasExpectedRev && incomingUpdatedAt < Number(existing.updated_at || 0)) {
    return json({
      ok: true,
      ignored: true,
      revision: currentRev,
      serverRevision: currentRev,
      syncState: 'stale_ignored',
      updatedAt: Number(existing.updated_at)
    });
  }

  let finalState = stateForDb;
  let merged = false;
  let conflicts = [];
  if (existing && incomingUpdatedAt === Number(existing.updated_at || 0)) {
    // X04 / BD-04: Equal-clock write must merge non-destructively instead of overwriting existing days!
    const existingState = parseJsonSafe(existing.payload_json, {});
    const mergedRes = mergeStatesNonDestructive(existingState, stateForDb);
    finalState = mergedRes.merged;
    conflicts = mergedRes.conflicts;
    merged = true;
  }

  const payloadJson = JSON.stringify(finalState);
  const lang = String(finalState.lang || 'ar').slice(0, 8);
  const countryCode = String(finalState.profile?.countryCode || '').slice(0, 8);
  const city = String(finalState.profile?.city || '').slice(0, 80);
  const cityDisplay = String(finalState.profile?.cityDisplay || finalState.profile?.city || '').slice(0, 80);
  const tz = String(finalState.profile?.tz || 'UTC').slice(0, 60);

  const nextRev = existing ? currentRev + 1 : 1;
  const nowMs = Date.now();
  await env.DB.prepare(
    `INSERT INTO user_states (sync_id_hash, revision, updated_at, payload_json, lang, country_code, city)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sync_id_hash) DO UPDATE SET
       revision = excluded.revision,
       updated_at = excluded.updated_at,
       payload_json = excluded.payload_json,
       lang = excluded.lang,
       country_code = excluded.country_code,
       city = excluded.city`
  ).bind(hash, nextRev, incomingUpdatedAt, payloadJson, lang, countryCode, city).run();

  const ack = {
    ok: true,
    batchId,
    appliedOpIds: [opId],
    revision: nextRev,
    serverRevision: nextRev,
    syncState: 'synced',
    updatedAt: incomingUpdatedAt,
    ...(merged ? { merged: true, conflictsCount: conflicts.length } : {})
  };

  await env.DB.prepare(
    `INSERT OR REPLACE INTO sync_payload_hashes (sync_id_hash, payload_sha256, revision, updated_at, response_json)
     VALUES (?, ?, ?, ?, ?)`
  ).bind(hash, payloadSha256, nextRev, incomingUpdatedAt, JSON.stringify(ack)).run();

  await env.DB.prepare(
    `INSERT OR IGNORE INTO sync_changes (sync_id_hash, revision, op_id, kind, body_json, created_at)
     VALUES (?, ?, ?, 'state', ?, ?)`
  ).bind(hash, nextRev, opId, payloadJson, nowMs).run();

  // Keep user_understanding & push_subscriptions synced cleanly (X20: NO silent slice(0, 20)!)
  try {
    const curU = await env.DB.prepare(
      'SELECT * FROM user_understanding WHERE sync_id_hash = ?'
    ).bind(hash).first();
    const mergedU = mergeUnderstandingProfile(curU, { state: finalState });
    await upsertUnderstanding(env.DB, hash, mergedU);

    if (Array.isArray(finalState.reminders) || finalState.pushSettings) {
      const ps = finalState.pushSettings && typeof finalState.pushSettings === 'object' ? finalState.pushSettings : null;
      if (ps) {
        const proVal = ps.proactiveEnabled === false ? 0 : 1;
        const qs = String(ps.quietStart || '23:00').slice(0, 5);
        const qe = String(ps.quietEnd || '07:30').slice(0, 5);
        if (Array.isArray(finalState.reminders)) {
          await env.DB.prepare(
            `UPDATE push_subscriptions
             SET tz = ?, lang = ?, city = ?, reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
             WHERE sync_id_hash = ?`
          ).bind(tz, lang, cityDisplay, JSON.stringify(finalState.reminders), proVal, qs, qe, nowMs, hash).run();
          await syncRemindersQueueForUser(env.DB, hash, finalState.reminders, nowMs);
        } else {
          await env.DB.prepare(
            `UPDATE push_subscriptions
             SET tz = ?, lang = ?, city = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
             WHERE sync_id_hash = ?`
          ).bind(tz, lang, cityDisplay, proVal, qs, qe, nowMs, hash).run();
        }
      } else if (Array.isArray(finalState.reminders)) {
        await env.DB.prepare(
          `UPDATE push_subscriptions
           SET tz = ?, lang = ?, city = ?, reminders_json = ?, updated_at = ?
           WHERE sync_id_hash = ?`
        ).bind(tz, lang, cityDisplay, JSON.stringify(finalState.reminders), nowMs, hash).run();
        await syncRemindersQueueForUser(env.DB, hash, finalState.reminders, nowMs);
      }
    }
  } catch { /* non-fatal secondary sync */ }

  return json(ack);
}

function applySingleOpToState(state, op) {
  const entity = String(op.entity || '').trim().toLowerCase();
  const entityId = String(op.entityId || '').trim();
  const operation = String(op.operation || '').trim().toLowerCase();
  const val = stripUnsafeKeys(op.value);

  if (entity === 'day_goal' && op.dayKey) {
    state.days = state.days && typeof state.days === 'object' ? state.days : {};
    const day = state.days[op.dayKey] && typeof state.days[op.dayKey] === 'object'
      ? state.days[op.dayKey]
      : { goals: [] };
    const goals = Array.isArray(day.goals) ? [...day.goals] : [];
    const idx = goals.findIndex(g => String(g?.id || '') === entityId);
    if (operation === 'delete') {
      if (idx >= 0) goals.splice(idx, 1);
      state.deletedGoalIds = [...new Set([...(Array.isArray(state.deletedGoalIds) ? state.deletedGoalIds : []), entityId])];
    } else if (operation === 'increment') {
      const delta = Number(op.delta ?? val?.delta ?? 1);
      if (idx >= 0) {
        const cur = Number(goals[idx].progress ?? goals[idx].doneCount ?? 0);
        goals[idx] = { ...goals[idx], progress: Math.max(0, cur + (Number.isFinite(delta) ? delta : 0)) };
      }
    } else {
      const next = { ...(idx >= 0 ? goals[idx] : {}), ...(val && typeof val === 'object' ? val : {}), id: entityId };
      if (idx >= 0) goals[idx] = next;
      else goals.push(next);
    }
    state.days[op.dayKey] = { ...day, goals };
    return;
  }

  if (entity === 'reminder') {
    const list = Array.isArray(state.reminders) ? [...state.reminders] : [];
    const idx = list.findIndex(r => String(r?.id || '') === entityId);
    if (operation === 'delete') {
      if (idx >= 0) list.splice(idx, 1);
    } else {
      const next = { ...(idx >= 0 ? list[idx] : {}), ...(val && typeof val === 'object' ? val : {}), id: entityId };
      if (idx >= 0) list[idx] = next;
      else list.push(next);
    }
    state.reminders = list;
    return;
  }

  if (entity === 'setting') {
    state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
    if (operation === 'delete') delete state.settings[entityId];
    else state.settings[entityId] = val;
    return;
  }

  if (entity === 'day') {
    state.days = state.days && typeof state.days === 'object' ? state.days : {};
    if (operation === 'delete') delete state.days[entityId];
    else state.days[entityId] = val && typeof val === 'object' ? val : {};
    return;
  }

  // Generic safe namespaced bucket for custom ops
  state.opRecords = state.opRecords && typeof state.opRecords === 'object' ? state.opRecords : {};
  state.opRecords[entity] = state.opRecords[entity] && typeof state.opRecords[entity] === 'object' ? state.opRecords[entity] : {};
  if (operation === 'delete') delete state.opRecords[entity][entityId];
  else if (operation === 'increment') {
    const cur = Number(state.opRecords[entity][entityId] || 0);
    const delta = Number(op.delta ?? val ?? 1);
    state.opRecords[entity][entityId] = cur + (Number.isFinite(delta) ? delta : 0);
  } else {
    state.opRecords[entity][entityId] = val;
  }
}

/**
 * BD-03, BD-04, X06: Batch idempotent op-log sync endpoint.
 */
async function handleSyncOps(request, env) {
  await ensureExtendedSchema(env.DB);
  const maxBatchBytes = Math.max(4096, Math.floor(parseStrictNumber(env?.BLOOM_OPS_MAX_BYTES, MAX_OPS_BATCH_BYTES)));
  const bodyRead = await readBoundedText(request, maxBatchBytes);
  if (bodyRead.badBody) return json({ ok: false, error: 'Bad body' }, 400);
  if (bodyRead.tooLarge) {
    return json({
      ok: false,
      error: `Batch too large (max ${maxBatchBytes} bytes)`,
      maxBatchBytes,
      suggestedChunkOps: Math.max(1, Math.min(25, Math.floor(MAX_OPS_PER_BATCH / 2)))
    }, 413);
  }
  const raw = bodyRead.text;
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const ops = Array.isArray(body?.ops) ? body.ops : null;
  if (!ops || ops.length === 0) return json({ ok: false, error: 'Non-empty ops array required' }, 400);
  if (ops.length > MAX_OPS_PER_BATCH) {
    return json({
      ok: false,
      error: `Too many ops in batch (max ${MAX_OPS_PER_BATCH})`,
      maxBatchBytes,
      suggestedChunkOps: 25
    }, 413);
  }

  const hash = await hashSyncId(syncId);
  const revoked = await getRevocationRecord(env.DB, hash);
  if (revoked) {
    return json({
      ok: false,
      error: 'Profile permanently deleted',
      revoked: true,
      revocationEpoch: Number(revoked.revocation_epoch || 1)
    }, 410);
  }

  const batchId = String(body?.batchId || crypto.randomUUID()).slice(0, 80);
  const hasExpectedRev = body?.expectedRevision !== undefined && body?.expectedRevision !== null;
  const expectedRevision = hasExpectedRev ? Number(body.expectedRevision) : undefined;
  if (hasExpectedRev && (!Number.isInteger(expectedRevision) || expectedRevision < 0)) {
    return json({ ok: false, error: 'expectedRevision must be a non-negative integer' }, 400);
  }

  const appliedOpIds = [];
  const deduplicatedOpIds = [];
  const pendingOps = [];
  for (const op of ops) {
    if (!op || typeof op !== 'object') return json({ ok: false, error: 'Invalid op entry' }, 400);
    const opId = String(op.opId || '').trim();
    const entity = String(op.entity || '').trim();
    const entityId = String(op.entityId || '').trim();
    const operation = String(op.operation || '').trim().toLowerCase();
    if (!opId || !entity || !entityId || !['upsert', 'set', 'increment', 'delete'].includes(operation)) {
      return json({ ok: false, error: 'Op requires opId, entity, entityId, and valid operation' }, 400);
    }
    const prior = await env.DB.prepare(
      'SELECT op_id, revision FROM applied_ops WHERE sync_id_hash = ? AND op_id = ?'
    ).bind(hash, opId).first();
    if (prior) {
      deduplicatedOpIds.push(opId);
      appliedOpIds.push(opId);
    } else {
      pendingOps.push({ ...op, opId, entity, entityId, operation });
    }
  }

  const existing = await env.DB.prepare(
    'SELECT revision, updated_at, payload_json FROM user_states WHERE sync_id_hash = ?'
  ).bind(hash).first();
  const currentRev = existing ? Number(existing.revision || 1) : 0;

  // X06: Full replay of already-applied ops returns original ACK without bumping revision or false 409!
  if (pendingOps.length === 0) {
    return json({
      ok: true,
      batchId,
      appliedOpIds,
      deduplicatedOpIds,
      deduplicated: true,
      serverRevision: currentRev,
      revision: currentRev,
      syncState: 'synced',
      updatedAt: Number(existing?.updated_at || Date.now())
    });
  }

  if (hasExpectedRev && expectedRevision !== currentRev) {
    const changesSince = await getChangesSince(env.DB, hash, expectedRevision);
    return json({
      ok: false,
      conflict: true,
      error: 'Revision conflict',
      expectedRevision,
      serverRevision: currentRev,
      conflicts: [{ reason: 'expected_revision_mismatch', expectedRevision, serverRevision: currentRev }],
      changesSince
    }, 409);
  }

  const baseState = existing ? parseJsonSafe(existing.payload_json, {}) : { v: 2, days: {} };
  const nextState = stripUnsafeKeys(baseState && typeof baseState === 'object' ? baseState : {});
  const nowMs = Date.now();
  for (const op of pendingOps) {
    applySingleOpToState(nextState, op);
  }
  nextState.updatedAt = nowMs;

  const nextRev = currentRev + 1;
  const payloadJson = JSON.stringify(nextState);
  const stmts = [
    env.DB.prepare(
      `INSERT INTO user_states (sync_id_hash, revision, updated_at, payload_json, lang, country_code, city)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(sync_id_hash) DO UPDATE SET
         revision = excluded.revision,
         updated_at = excluded.updated_at,
         payload_json = excluded.payload_json`
    ).bind(
      hash, nextRev, nowMs, payloadJson,
      String(nextState.lang || 'ar').slice(0, 8),
      String(nextState.profile?.countryCode || '').slice(0, 8),
      String(nextState.profile?.city || '').slice(0, 80)
    )
  ];

  for (const op of pendingOps) {
    const receiptJson = JSON.stringify({ opId: op.opId, batchId, revision: nextRev, appliedAt: nowMs });
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO applied_ops (sync_id_hash, op_id, batch_id, revision, receipt_json, applied_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(hash, op.opId, batchId, nextRev, receiptJson, nowMs),
      env.DB.prepare(
        `INSERT OR IGNORE INTO sync_changes (sync_id_hash, revision, op_id, kind, body_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(hash, nextRev, op.opId, `${op.entity}:${op.operation}`, JSON.stringify(op), nowMs)
    );
    appliedOpIds.push(op.opId);
  }

  if (typeof env.DB.batch === 'function') {
    await env.DB.batch(stmts);
  } else {
    for (const st of stmts) await st.run();
  }

  return json({
    ok: true,
    batchId,
    appliedOpIds,
    deduplicatedOpIds,
    serverRevision: nextRev,
    revision: nextRev,
    syncState: 'synced',
    updatedAt: nowMs
  });
}

async function handleSyncPull(url, env) {
  await ensureExtendedSchema(env.DB);
  const syncId = String(url.searchParams.get('id') || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const revoked = await getRevocationRecord(env.DB, hash);
  if (revoked) {
    return json({
      ok: true,
      found: false,
      revoked: true,
      revocationEpoch: Number(revoked.revocation_epoch || 1),
      state: null
    });
  }
  const row = await env.DB.prepare(
    'SELECT revision, updated_at, payload_json FROM user_states WHERE sync_id_hash = ?'
  ).bind(hash).first();
  if (!row) return json({ ok: true, found: false });

  const state = parseJsonSafe(row.payload_json, null);
  return json({
    ok: true,
    found: Boolean(state),
    state,
    revision: Number(row.revision || 1),
    serverRevision: Number(row.revision || 1),
    updatedAt: Number(row.updated_at || 0)
  });
}

/**
 * BD-01: Transactional delete-everywhere with ownership proof decoupled from pairing/syncId,
 * revocation epoch bump, and queryable deletion receipt.
 */
async function handleSyncDelete(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const ownershipProof = String(body?.ownershipProof || '').trim();
  if (!ownershipProof || ownershipProof.length < 8) {
    return json({ ok: false, error: 'ownershipProof (>= 8 chars, decoupled from syncId) is required' }, 400);
  }
  if (ownershipProof.toUpperCase() === syncId.toUpperCase()) {
    return json({ ok: false, error: 'ownershipProof must not equal pairing syncId' }, 400);
  }

  const hash = await hashSyncId(syncId);
  const proofHash = await sha256Hex(`proof:${ownershipProof}`);
  const storedOwner = await env.DB.prepare(
    'SELECT ownership_proof_hash FROM sync_ownership WHERE sync_id_hash = ?'
  ).bind(hash).first();
  if (storedOwner?.ownership_proof_hash) {
    if (!safeEqual(storedOwner.ownership_proof_hash, proofHash)) {
      return json({ ok: false, error: 'Invalid ownershipProof' }, 403);
    }
  } else if (body?.confirmDelete !== true) {
    return json({ ok: false, error: 'confirmDelete: true required when no prior ownershipProof is registered' }, 400);
  }

  const prevRevoc = await getRevocationRecord(env.DB, hash);
  const nextEpoch = Number(prevRevoc?.revocation_epoch || 0) + 1;
  const receiptId = `del_${crypto.randomUUID().replace(/-/g, '')}`;
  const deletedAt = Date.now();
  const tablesToPurge = [
    'sync_vaults',
    'developer_telemetry',
    'user_states',
    'user_understanding',
    'emotional_checkins',
    'push_subscriptions',
    'push_reminders_queue',
    'proactive_nudges',
    'applied_ops',
    'sync_changes',
    'sync_payload_hashes',
    'sync_ownership',
    'ai_usage_daily'
  ];

  const statements = tablesToPurge.map(tbl => env.DB.prepare(`DELETE FROM ${tbl} WHERE sync_id_hash = ?`).bind(hash));
  statements.push(
    env.DB.prepare(
      `INSERT INTO sync_revocations (sync_id_hash, revocation_epoch, proof_hash, deleted_at, receipt_id)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(sync_id_hash) DO UPDATE SET
         revocation_epoch = excluded.revocation_epoch,
         proof_hash = excluded.proof_hash,
         deleted_at = excluded.deleted_at,
         receipt_id = excluded.receipt_id`
    ).bind(hash, nextEpoch, proofHash, deletedAt, receiptId),
    env.DB.prepare(
      `INSERT INTO delete_receipts (receipt_id, sync_id_hash, revocation_epoch, status, tables_purged_json, deleted_at)
       VALUES (?, ?, ?, 'completed', ?, ?)`
    ).bind(receiptId, hash, nextEpoch, JSON.stringify(tablesToPurge), deletedAt)
  );

  if (typeof env.DB.batch === 'function') {
    await env.DB.batch(statements);
  } else {
    let txStarted = false;
    try {
      await env.DB.prepare('BEGIN IMMEDIATE').bind().run();
      txStarted = true;
    } catch { /* mock without transaction verb */ }
    try {
      for (const st of statements) await st.run();
      if (txStarted) await env.DB.prepare('COMMIT').bind().run();
    } catch (err) {
      if (txStarted) {
        try { await env.DB.prepare('ROLLBACK').bind().run(); } catch { /* ignore */ }
      }
      throw err;
    }
  }

  return json({
    ok: true,
    receiptId,
    status: 'completed',
    revocationEpoch: nextEpoch,
    tablesPurged: tablesToPurge,
    deletedAt
  });
}

async function handleGetDeleteReceipt(receiptId, env) {
  await ensureExtendedSchema(env.DB);
  const row = await env.DB.prepare(
    'SELECT receipt_id, revocation_epoch, status, tables_purged_json, deleted_at FROM delete_receipts WHERE receipt_id = ?'
  ).bind(receiptId).first();
  if (!row) return json({ ok: false, found: false, error: 'Receipt not found' }, 404);
  return json({
    ok: true,
    found: true,
    receipt: {
      receiptId: row.receipt_id,
      status: row.status,
      revocationEpoch: Number(row.revocation_epoch || 1),
      tablesPurged: parseJsonSafe(row.tables_purged_json, []),
      deletedAt: Number(row.deleted_at || 0)
    }
  });
}

async function handleResearchPublic(request, env, ctx = null) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const hasLocalIndex = Array.isArray(body?.localIndex) && body.localIndex.length > 0;
  const runResearch = async () => {
  const result = await researchPublicPlanAZ({
    topic: body?.topic || 'general',
    query: body?.query || '',
    barcode: body?.barcode || '',
    countryCode: body?.countryCode || '',
    year: body?.year,
    lat: body?.lat,
    lon: body?.lon,
    lang: body?.lang === 'ar' ? 'ar' : 'en',
    kind: body?.kind || 'public',
    context: body?.context || null,
    localIndex: Array.isArray(body?.localIndex) ? body.localIndex : [],
    env,
    fetchFn: fetch
  });
  if (result.rejectedReason) {
    return json({ ok: false, ...result }, 400);
  }
  return json(result, 200, { 'Cache-Control': 'public, max-age=1800' });
  };
  if (hasLocalIndex || body?.context) return runResearch();
  const keyHash = await hashCacheKey(JSON.stringify({
    topic: body?.topic || 'general',
    query: String(body?.query || '').trim().toLowerCase(),
    barcode: body?.barcode || '',
    countryCode: String(body?.countryCode || '').toUpperCase(),
    year: body?.year ?? null,
    lat: body?.lat != null ? roundCoord1(body.lat) : null,
    lon: body?.lon != null ? roundCoord1(body.lon) : null,
    lang: body?.lang === 'ar' ? 'ar' : 'en',
  }));
  return withEdgeCache(`https://cache.bloomday.internal/research/${keyHash}`, 1800, runResearch, ctx);
}

async function handleAi(request, env) {
  let raw = '';
  try { raw = await request.text(); } catch { return json({ ok: false, error: 'Bad body' }, 400); }
  if (new TextEncoder().encode(raw).byteLength > 64 * 1024) {
    return json({ ok: false, error: 'Payload too large' }, 413);
  }
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const rawPrompt = String(body?.prompt || '').trim();
  const context = body?.context && typeof body.context === 'object' ? body.context : {};
  const lang = body?.lang === 'en' || context?.lang === 'en' ? 'en' : 'ar';
  const mode = body?.mode === 'printable' ? 'printable' : 'chat';
  const companionGender = String(body?.companionGender ?? context?.companionGender ?? 'female').trim().toLowerCase() === 'male' ? 'male' : 'female';
  const voiceGender = String(body?.voiceGender ?? context?.voiceGender ?? companionGender).trim().toLowerCase() === 'male' ? 'male' : 'female';
  if (!rawPrompt) return json({ ok: false, error: 'Prompt required' }, 400);
  if (rawPrompt.length > MAX_PROMPT_CHARS) return json({ ok: false, error: 'Prompt too large' }, 413);

  if (isCrisisText(rawPrompt)) {
    return json({ ok: true, text: buildLocalAiFallback(context, rawPrompt, lang), source: 'safety', emotion: 'sad', actions: [] });
  }
  const prompt = sanitizeUntrustedPromptText(rawPrompt).trim();
  if (!prompt) return json({ ok: false, error: 'Prompt required' }, 400);

  const syncId = String(body?.syncId || '').trim();
  let hash = null;
  let understanding = null;
  let recentEmotions = [];

  if (env.DB) {
    const quota = await consumeDailyAiQuota(env, syncId);
    if (!quota.allowed) {
      return json({ ok: true, text: buildLocalAiFallback(context, prompt, lang), source: quota.reason || 'quota-fallback', actions: [] });
    }
    if (isValidSyncIdFormat(syncId)) {
      hash = await hashSyncId(syncId);
      if (typeof env.DB.batch === 'function') {
        const [uRes, emoRes] = await env.DB.batch([
          env.DB.prepare('SELECT * FROM user_understanding WHERE sync_id_hash = ?').bind(hash),
          env.DB.prepare('SELECT day_key, emotion, intensity, energy, created_at FROM emotional_checkins WHERE sync_id_hash = ? ORDER BY created_at DESC LIMIT 7').bind(hash),
        ]);
        understanding = uRes?.results?.[0] ?? null;
        recentEmotions = emoRes?.results || [];
      } else {
        understanding = await env.DB.prepare(
          'SELECT * FROM user_understanding WHERE sync_id_hash = ?'
        ).bind(hash).first();
        const emoRes = await env.DB.prepare(
          'SELECT day_key, emotion, intensity, energy, created_at FROM emotional_checkins WHERE sync_id_hash = ? ORDER BY created_at DESC LIMIT 7'
        ).bind(hash).all();
        recentEmotions = emoRes?.results || [];
      }
    }
  }

  const dataClass = body?.dataClass ?? context?.dataClass ?? env?.BLOOM_DATA_CLASS;
  const audienceAge = body?.audienceAge ?? context?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE;
  const assistantName = body?.assistantName ?? context?.assistantName;
  const live = await callFreeAiCascade({
    prompt,
    context,
    understanding,
    recentEmotions,
    lang,
    mode,
    companionGender,
    voiceGender,
    assistantName,
    env,
    strictEligibility: true,
    dataClass,
    audienceAge,
    circuitBreaker: SHARED_AI_CIRCUIT_BREAKER
  });
  const heuristic = detectEmotionAndInsights(prompt, lang, { assistantName });
  const replyText = live ? live.text : buildLocalAiFallback(context, prompt, lang);
  const source = live ? live.source : 'local-fallback';
  const meta = live?.meta || heuristic;

  // Persist emotional insight & non-sensitive learned trait (respecting blocked topics!)
  let acceptedMemory = null;
  if (env.DB && hash) {
    try {
      const blocked = parseJsonSafe(understanding?.blocked_topics_json, []);
      const blockedSet = new Set((Array.isArray(blocked) ? blocked : []).map(normalizeTopic).filter(Boolean));
      const candidateMem = meta.learnedMemory || null;
      if (candidateMem) {
        const nm = normalizeTopic(candidateMem);
        const isBlocked = !nm || Array.from(blockedSet).some(b => nm === b || nm.includes(b) || b.includes(nm));
        if (!isBlocked) acceptedMemory = candidateMem;
      }

      if (meta.emotion && meta.emotion !== 'steady') {
        const tz = context?.location?.tz || understanding?.tz || 'UTC';
        const { dayKey } = localTimeParts(tz);
        await env.DB.prepare(
          `INSERT INTO emotional_checkins (id, sync_id_hash, day_key, emotion, intensity, energy, weather_temp, weather_code, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          crypto.randomUUID(), hash, dayKey, meta.emotion,
          Number(meta.intensity || 3),
          context?.energy ?? null,
          typeof context?.weather?.temp === 'number' ? context.weather.temp : null,
          typeof context?.weather?.code === 'number' ? context.weather.code : null,
          '',
          Date.now()
        ).run();
      }

      const stateHint = {
        name: context?.name || understanding?.display_name || '',
        lang,
        profile: context?.location || {}
      };
      const updated = mergeUnderstandingProfile(understanding, {
        state: stateHint,
        emotion: meta.emotion,
        intensity: meta.intensity,
        learnedMemory: acceptedMemory
      });
      await upsertUnderstanding(env.DB, hash, updated);
    } catch { /* non-fatal learning error */ }
  }

  return json({
    ok: true,
    text: replyText,
    source,
    emotion: meta.emotion || 'steady',
    learnedMemory: acceptedMemory,
    suggestedReminder: meta.suggestedReminder || null,
    actions: filterUnauthorizedCycleActions(meta.actions, rawPrompt)
  });
}

function decodeBase64ToBytes(b64Raw) {
  let clean = String(b64Raw || '').trim();
  let detectedMime = '';
  const dataUrl = clean.match(/^data:([^;,]+);base64,(.*)$/is);
  if (dataUrl) {
    detectedMime = dataUrl[1].trim().toLowerCase();
    clean = dataUrl[2].trim();
  }
  clean = clean.replace(/\s+/g, '');
  if (!clean) return { bytes: new Uint8Array(0), detectedMime };
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes, detectedMime };
}

function safeProviderError(code) {
  return ['rate_limited', 'timeout', 'invalid_audio', 'auth_failed'].includes(code)
    ? code : 'provider_unavailable';
}

async function handleTranscribe(request, env) {
  const contentType = String(request.headers.get('content-type') || '').toLowerCase();
  const contentLength = Number(request.headers.get('content-length') || 0);
  const isMultipart = contentType.includes('multipart/form-data');

  // Early header-based size rejection before buffering excessive payloads
  const maxHeaderBytes = isMultipart
    ? MAX_AUDIO_BYTES + 256 * 1024
    : Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 64 * 1024;
  if (contentLength > 0 && contentLength > maxHeaderBytes) {
    return json({ ok: false, error: 'Audio too large (max 6 MB)' }, 413);
  }

  let audioBytes = null;
  let mimeType = 'audio/webm';
  let filename = 'voice.webm';
  let lang = 'auto';
  let dialect = 'auto';
  let dataClass = env?.BLOOM_DATA_CLASS;
  let audienceAge = env?.BLOOM_AUDIENCE_AGE;

  if (isMultipart) {
    let form;
    try { form = await request.formData(); } catch { return json({ ok: false, error: 'Invalid multipart form data' }, 400); }
    const file = form.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return json({ ok: false, error: 'Audio file field required' }, 400);
    }
    if (Number(file.size || 0) > MAX_AUDIO_BYTES) {
      return json({ ok: false, error: 'Audio too large (max 6 MB)' }, 413);
    }
    const buf = await file.arrayBuffer();
    audioBytes = new Uint8Array(buf);
    if (file.type) mimeType = String(file.type);
    if (file.name) filename = String(file.name);
    lang = String(form.get('lang') || 'auto').trim().toLowerCase();
    dialect = String(form.get('dialect') || 'auto').trim().slice(0, 40);
    if (form.get('dataClass') != null) dataClass = form.get('dataClass');
    if (form.get('audienceAge') != null) audienceAge = form.get('audienceAge');
  } else {
    let raw = '';
    try { raw = await request.text(); } catch { return json({ ok: false, error: 'Bad body' }, 400); }
    if (new TextEncoder().encode(raw).byteLength > maxHeaderBytes) {
      return json({ ok: false, error: 'Audio too large (max 6 MB)' }, 413);
    }
    let body;
    try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
    if (!body?.audioBase64 || typeof body.audioBase64 !== 'string') {
      return json({ ok: false, error: 'audioBase64 required' }, 400);
    }
    try {
      const decoded = decodeBase64ToBytes(body.audioBase64);
      audioBytes = decoded.bytes;
      mimeType = String(body.mimeType || decoded.detectedMime || 'audio/webm');
    } catch {
      return json({ ok: false, error: 'Invalid base64 audio' }, 400);
    }
    if (body.filename) filename = String(body.filename).slice(0, 80);
    lang = String(body.lang || 'auto').trim().toLowerCase();
    dialect = String(body.dialect || 'auto').trim().slice(0, 40);
    if (body.dataClass !== undefined) dataClass = body.dataClass;
    if (body.audienceAge !== undefined) audienceAge = body.audienceAge;
  }

  if (!audioBytes || audioBytes.byteLength === 0) {
    return json({ ok: false, error: 'Empty audio payload' }, 400);
  }
  if (audioBytes.byteLength > MAX_AUDIO_BYTES) {
    return json({ ok: false, error: 'Audio too large (max 6 MB)' }, 413);
  }
  if (!env.GROQ_API_KEY && !env.GEMINI_API_KEY) {
    return json({ ok: false, error: 'Voice transcription not configured' }, 503);
  }
  if (env.DB) {
    const quota = await consumeDailyAiQuota(env, '');
    if (!quota.allowed) {
      return json({ ok: false, error: 'Daily AI limit reached', reason: quota.reason }, 429);
    }
  }

  const safeLang = lang === 'ar' || lang === 'en' ? lang : 'auto';
  const result = await transcribeAudioCascade({
    audioBytes,
    mimeType,
    filename,
    lang: safeLang,
    dialect,
    env,
    strictEligibility: true,
    dataClass,
    audienceAge,
    circuitBreaker: SHARED_AI_CIRCUIT_BREAKER
  });
  if (!result.ok) {
    return json({ ok: false, error: safeProviderError(result.error) }, 502);
  }
  return json({ ok: true, text: result.text, source: result.source });
}

async function handleTts(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const text = String(body?.text || '').trim();
  if (!text) return json({ ok: false, error: 'Text required' }, 400);
  if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY) {
    return json({ ok: false, error: 'provider_unavailable', fallback: true, useBrowserSpeech: true }, 503);
  }
  if (env.DB) {
    const quota = await consumeDailyAiQuota(env, String(body?.syncId || '').trim());
    if (!quota.allowed) {
      return json({ ok: true, fallback: true, useBrowserSpeech: true, reason: quota.reason });
    }
  }
  const gender = String(body?.gender || 'female').trim().toLowerCase() === 'male' ? 'male' : 'female';
  const voiceName = String(body?.voiceName || '').trim();
  const lang = body?.lang === 'en' ? 'en' : 'ar';
  const dataClass = body?.dataClass ?? env?.BLOOM_DATA_CLASS;
  const audienceAge = body?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE;
  const result = await synthesizeSpeechCascade({
    text,
    gender,
    voiceName,
    lang,
    env,
    strictEligibility: true,
    dataClass,
    audienceAge,
    circuitBreaker: SHARED_AI_CIRCUIT_BREAKER
  });
  if (!result.ok) {
    return json({ ok: false, error: safeProviderError(result.error), fallback: true, useBrowserSpeech: true }, 502);
  }
  if (result.useBrowserSpeech) return json({ ok: true, fallback: true, useBrowserSpeech: true });
  return json({
    ok: true,
    audioBase64: result.audioBase64,
    mimeType: result.mimeType,
    voiceName: result.voiceName,
    gender: result.gender,
    source: result.source
  });
}

async function parseAndValidateStudyRequest(request) {
  const studyFallbackMeta = {
    fallback: 'local_bm25',
    maxSources: STUDY_MAX_SOURCES,
    maxBytes: STUDY_MAX_BINARY_BYTES
  };
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 0 && contentLength > MAX_STUDY_JSON_CHARS) {
    return { errorResponse: json({ ok: false, error: 'Study payload too large (max 9 MB JSON)', ...studyFallbackMeta }, 413) };
  }
  let raw = '';
  try { raw = await request.text(); } catch { return { errorResponse: json({ ok: false, error: 'Bad body' }, 400) }; }
  if (raw.length > MAX_STUDY_JSON_CHARS) {
    return { errorResponse: json({ ok: false, error: 'Study payload too large (max 9 MB JSON)', ...studyFallbackMeta }, 413) };
  }
  let body;
  try { body = JSON.parse(raw); } catch { return { errorResponse: json({ ok: false, error: 'Invalid JSON' }, 400) }; }

  if (!Array.isArray(body?.sources) || body.sources.length === 0) {
    return { errorResponse: json({ ok: false, error: 'Non-empty sources array required' }, 400) };
  }
  if (body.sources.length > STUDY_MAX_SOURCES) {
    return { errorResponse: json({ ok: false, error: `Maximum ${STUDY_MAX_SOURCES} study sources allowed`, ...studyFallbackMeta }, 400) };
  }

  const normalized = [];
  let totalBinaryBytes = 0;
  for (const src of body.sources) {
    if (!src || typeof src !== 'object') {
      return { errorResponse: json({ ok: false, error: 'Invalid source object' }, 400) };
    }
    const kind = String(src.kind || 'text').trim().toLowerCase();
    const title = sanitizeUntrustedPromptText(String(src.title || src.name || `Source ${normalized.length + 1}`)).trim().slice(0, 120);
    if (kind === 'pdf' || kind === 'image') {
      if (typeof src.dataBase64 !== 'string' || !src.dataBase64.trim()) {
        return { errorResponse: json({ ok: false, error: 'Binary source missing dataBase64' }, 400) };
      }
      let decoded;
      try {
        decoded = decodeBase64ToBytes(src.dataBase64);
      } catch {
        return { errorResponse: json({ ok: false, error: 'Invalid base64 in study source' }, 400) };
      }
      const mimeType = String(src.mimeType || decoded.detectedMime || '').split(';')[0].trim().toLowerCase();
      if (!STUDY_ALLOWED_MIMES.has(mimeType)) {
        return { errorResponse: json({ ok: false, error: `Unsupported MIME type: ${mimeType || 'unknown'}` }, 400) };
      }
      if (!decoded.bytes.byteLength) {
        return { errorResponse: json({ ok: false, error: 'Empty binary study source' }, 400) };
      }
      totalBinaryBytes += decoded.bytes.byteLength;
      if (totalBinaryBytes > STUDY_MAX_BINARY_BYTES) {
        return { errorResponse: json({ ok: false, error: 'Total study files exceed 6 MB limit', ...studyFallbackMeta }, 413) };
      }
      let cleanB64 = src.dataBase64.trim();
      const du = cleanB64.match(/^data:[^;,]+;base64,(.*)$/is);
      if (du) cleanB64 = du[1].trim();
      cleanB64 = cleanB64.replace(/\s+/g, '');
      normalized.push({ kind, title, mimeType, dataBase64: cleanB64 });
    } else if (kind === 'text') {
      const fullSanitized = sanitizeUntrustedPromptText(String(src.text ?? src.content ?? '')).trim();
      if (!fullSanitized) {
        return { errorResponse: json({ ok: false, error: 'Empty text study source' }, 400) };
      }
      const text = fullSanitized.slice(0, MAX_STUDY_TEXT_INPUT_CHARS);
      normalized.push({ kind: 'text', title, text });
    } else {
      return { errorResponse: json({ ok: false, error: `Unsupported source kind: ${kind}` }, 400) };
    }
  }

  return { body, sources: normalized };
}

async function consumeDailyAiQuota(env, syncId) {
  return consumeDailyAiQuotaCore(env, syncId, {
    dailyUserLimit: DAILY_AI_LIMIT,
    defaultGlobalLimit: DEFAULT_GLOBAL_DAILY_AI_LIMIT,
    isValidSyncIdFormat,
    hashSyncId,
    parseStrictNumber,
  });
}

async function handleStudyAnalyze(request, env) {
  const parsed = await parseAndValidateStudyRequest(request);
  if (parsed.errorResponse) return parsed.errorResponse;
  if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY && !env.OPENROUTER_API_KEY) {
    return json({ ok: false, error: 'Study AI providers not configured' }, 503);
  }
  const { body, sources } = parsed;
  const syncId = String(body?.syncId || '').trim();
  const quota = await consumeDailyAiQuota(env, syncId);
  if (!quota.allowed) {
    return json({ ok: false, error: 'Daily AI limit reached' }, 429);
  }
  const userContext = body?.userContext && typeof body.userContext === 'object'
    ? body.userContext
    : (body?.context && typeof body.context === 'object' ? body.context : {});
  const lang = body?.lang === 'en' || userContext?.lang === 'en' ? 'en' : 'ar';
  const companionGender = String(body?.companionGender ?? userContext?.companionGender ?? 'female').trim().toLowerCase() === 'male' ? 'male' : 'female';
  const goal = sanitizeUntrustedPromptText(String(body?.goal || '')).trim().slice(0, 300);
  const dataClass = body?.dataClass ?? userContext?.dataClass ?? env?.BLOOM_DATA_CLASS;
  const audienceAge = body?.audienceAge ?? userContext?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE;
  const assistantName = body?.assistantName ?? userContext?.assistantName;

  const result = await analyzeStudyMaterialsCascade({
    sources,
    goal,
    userContext,
    lang,
    companionGender,
    assistantName,
    env,
    strictEligibility: true,
    dataClass,
    audienceAge,
    circuitBreaker: SHARED_AI_CIRCUIT_BREAKER
  });
  if (!result.ok) {
    return json({
      ok: false, error: safeProviderError(result.error),
      ...(normalizeDataClass(dataClass) === 'private' ? { policyBlocked: true, useLocalRag: true } : {})
    }, 502);
  }
  return json({ ok: true, analysis: result.analysis, source: result.source, truncation: result.truncation });
}

async function handleStudyAsk(request, env) {
  const parsed = await parseAndValidateStudyRequest(request);
  if (parsed.errorResponse) return parsed.errorResponse;
  const { body, sources } = parsed;
  const question = sanitizeUntrustedPromptText(String(body?.question || '')).trim();
  if (!question) return json({ ok: false, error: 'Question required' }, 400);
  if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY && !env.OPENROUTER_API_KEY) {
    return json({ ok: false, error: 'Study AI providers not configured' }, 503);
  }
  const syncId = String(body?.syncId || '').trim();
  const quota = await consumeDailyAiQuota(env, syncId);
  if (!quota.allowed) {
    return json({ ok: false, error: 'Daily AI limit reached' }, 429);
  }
  const userContext = body?.userContext && typeof body.userContext === 'object'
    ? body.userContext
    : (body?.context && typeof body.context === 'object' ? body.context : {});
  const lang = body?.lang === 'en' || userContext?.lang === 'en' ? 'en' : 'ar';
  const companionGender = String(body?.companionGender ?? userContext?.companionGender ?? 'female').trim().toLowerCase() === 'male' ? 'male' : 'female';
  const history = Array.isArray(body?.history) ? body.history : [];
  const dataClass = body?.dataClass ?? userContext?.dataClass ?? env?.BLOOM_DATA_CLASS;
  const audienceAge = body?.audienceAge ?? userContext?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE;
  const assistantName = body?.assistantName ?? userContext?.assistantName;

  const result = await askStudyGroundedCascade({
    sources,
    question,
    history,
    userContext,
    lang,
    companionGender,
    assistantName,
    env,
    strictEligibility: true,
    dataClass,
    audienceAge,
    circuitBreaker: SHARED_AI_CIRCUIT_BREAKER
  });
  if (!result.ok) {
    return json({
      ok: false, error: safeProviderError(result.error),
      ...(normalizeDataClass(dataClass) === 'private' ? { policyBlocked: true, useLocalRag: true } : {})
    }, 502);
  }
  return json({
    ok: true,
    answer: result.answer,
    citations: result.citations,
    invalidCitations: result.invalidCitations || [],
    grounded: Boolean(result.grounded),
    truncation: result.truncation,
    actions: result.actions,
    source: result.source
  });
}

async function handleGetUnderstanding(url, env) {
  const syncId = String(url.searchParams.get('id') || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const row = await env.DB.prepare(
    'SELECT * FROM user_understanding WHERE sync_id_hash = ?'
  ).bind(hash).first();
  const emoRes = await env.DB.prepare(
    'SELECT day_key, emotion, intensity, energy, created_at FROM emotional_checkins WHERE sync_id_hash = ? ORDER BY created_at DESC LIMIT 10'
  ).bind(hash).all();
  return json({ ok: true, understanding: formatUnderstanding(row, emoRes?.results || []) });
}

async function handleForgetUnderstanding(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);

  const cur = await env.DB.prepare(
    'SELECT * FROM user_understanding WHERE sync_id_hash = ?'
  ).bind(hash).first();

  if (body?.clearAll === true) {
    const base = mergeUnderstandingProfile(cur, { state: {} });
    base.traits_json = '[]';
    base.emotional_baseline = 'steady';
    base.preferred_tone = 'warm';
    base.updated_at = Date.now();
    await upsertUnderstanding(env.DB, hash, base);
    await env.DB.prepare('DELETE FROM emotional_checkins WHERE sync_id_hash = ?').bind(hash).run();
    return json({ ok: true, cleared: true });
  }

  const traitId = String(body?.traitId || '').trim();
  const rawTopic = String(body?.topic || '').trim();
  const traits = parseJsonSafe(cur?.traits_json, []);
  const blocked = parseJsonSafe(cur?.blocked_topics_json, []);
  const blockedSet = new Set(Array.isArray(blocked) ? blocked : []);
  const removed = [];

  const nextTraits = (Array.isArray(traits) ? traits : []).filter(tr => {
    const idMatch = traitId && tr.id === traitId;
    const topicMatch = rawTopic && normalizeTopic(tr.text).includes(normalizeTopic(rawTopic));
    if (idMatch || topicMatch) {
      if (tr.text) removed.push(tr.text);
      return false;
    }
    return true;
  });

  if (rawTopic) blockedSet.add(normalizeTopic(rawTopic));
  for (const r of removed) {
    const nr = normalizeTopic(r);
    if (nr) blockedSet.add(nr);
  }

  const base = mergeUnderstandingProfile(cur, { state: {}, blockedTopics: Array.from(blockedSet) });
  base.traits_json = JSON.stringify(nextTraits);
  base.blocked_topics_json = JSON.stringify(Array.from(blockedSet).slice(-120));
  base.updated_at = Date.now();
  await upsertUnderstanding(env.DB, hash, base);
  return json({ ok: true, removedCount: removed.length, traits: nextTraits });
}

async function handleEmotionCheckin(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);

  const emotion = String(body?.emotion || 'steady').trim().toLowerCase().slice(0, 24);
  const intensity = Math.max(1, Math.min(5, Math.round(Number(body?.intensity) || 3)));
  const energy = body?.energy == null ? null : Math.max(1, Math.min(5, Math.round(Number(body.energy))));
  const dayKey = String(body?.dayKey || new Date().toISOString().slice(0, 10)).slice(0, 12);
  const weatherTemp = typeof body?.weatherTemp === 'number' ? body.weatherTemp : null;
  const weatherCode = typeof body?.weatherCode === 'number' ? body.weatherCode : null;
  const note = String(body?.note || '').trim().slice(0, 300);
  const id = crypto.randomUUID();

  await env.DB.prepare(
    `INSERT INTO emotional_checkins (id, sync_id_hash, day_key, emotion, intensity, energy, weather_temp, weather_code, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, hash, dayKey, emotion, intensity, energy, weatherTemp, weatherCode, note, Date.now()).run();

  const cur = await env.DB.prepare('SELECT * FROM user_understanding WHERE sync_id_hash = ?').bind(hash).first();
  const updated = mergeUnderstandingProfile(cur, { state: {}, emotion, intensity });
  await upsertUnderstanding(env.DB, hash, updated);

  return json({ ok: true, id, emotionalBaseline: updated.emotional_baseline }, 201);
}

async function handlePushSubscribe(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);

  const tz = String(body?.tz || 'UTC').slice(0, 60);
  const lang = body?.lang === 'en' ? 'en' : 'ar';
  const city = String(body?.city || '').slice(0, 80);
  const incomingReminders = Array.isArray(body?.reminders) ? body.reminders : [];
  // X20: Never silently slice(0, 20) — enforce generous explicit cap with clear 400 error.
  if (incomingReminders.length > MAX_REMINDERS) {
    return json({ ok: false, error: `Reminders exceed limit (${MAX_REMINDERS})`, maxReminders: MAX_REMINDERS, received: incomingReminders.length }, 400);
  }
  const remindersJson = JSON.stringify(incomingReminders);
  const proactiveEnabled = body?.proactiveEnabled === false ? 0 : 1;
  const quietStart = String(body?.quietStart || '23:00').slice(0, 5);
  const quietEnd = String(body?.quietEnd || '07:30').slice(0, 5);

  if (body?.updatePreferencesOnly === true) {
    const nowTs = Date.now();
    await env.DB.prepare(
      `UPDATE push_subscriptions
       SET tz = ?, lang = ?, city = ?, reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
       WHERE sync_id_hash = ?`
    ).bind(tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, nowTs, hash).run();
    await syncRemindersQueueForUser(env.DB, hash, incomingReminders, nowTs);
    return json({ ok: true, updated: true, channel: 'preferences', reminderCount: incomingReminders.length });
  }

  const sub = body?.subscription || null;
  const endpoint = sub?.endpoint ? String(sub.endpoint).trim() : '';
  const p256dh = sub?.keys?.p256dh ? String(sub.keys.p256dh).trim() : '';
  const auth = sub?.keys?.auth ? String(sub.keys.auth).trim() : '';
  const telegramChatId = String(body?.telegramChatId || '').trim();
  if (telegramChatId && !/^-?\d{5,20}$/.test(telegramChatId)) {
    return json({ ok: false, error: 'Invalid Telegram chat ID' }, 400);
  }
  if (!endpoint && !telegramChatId) {
    return json({ ok: false, error: 'Push subscription or Telegram chat ID required' }, 400);
  }

  const now = Date.now();
  if (endpoint) {
    const channel = telegramChatId ? 'both' : 'webpush';
    const existing = await env.DB.prepare(
      'SELECT id, telegram_chat_id FROM push_subscriptions WHERE sync_id_hash = ? AND endpoint = ?'
    ).bind(hash, endpoint).first();
    const id = existing?.id || crypto.randomUUID();
    const mergedTg = telegramChatId || String(existing?.telegram_chat_id || '');
    const mergedChannel = mergedTg ? 'both' : channel;
    if (existing) {
      await env.DB.prepare(
        `UPDATE push_subscriptions
         SET channel = ?, p256dh = ?, auth = ?, telegram_chat_id = ?, tz = ?, lang = ?, city = ?,
             reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
         WHERE id = ?`
      ).bind(mergedChannel, p256dh, auth, mergedTg, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now, id).run();
    } else {
      await env.DB.prepare(
        `INSERT INTO push_subscriptions
          (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, hash, mergedChannel, endpoint, p256dh, auth, mergedTg, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now).run();
    }
    await syncRemindersQueueForUser(env.DB, hash, incomingReminders, now);
    return json({ ok: true, id, channel: mergedChannel, reminderCount: incomingReminders.length });
  }

  // Telegram-only payload: merge onto existing subscription row for this user to prevent duplicates
  const existingAny = await env.DB.prepare(
    'SELECT id, endpoint FROM push_subscriptions WHERE sync_id_hash = ? ORDER BY updated_at DESC LIMIT 1'
  ).bind(hash).first();
  if (existingAny) {
    const mergedChannel = existingAny.endpoint ? 'both' : 'telegram';
    await env.DB.prepare(
      `UPDATE push_subscriptions
       SET channel = ?, telegram_chat_id = ?, tz = ?, lang = ?, city = ?,
           reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
       WHERE id = ?`
    ).bind(mergedChannel, telegramChatId, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now, existingAny.id).run();
    await syncRemindersQueueForUser(env.DB, hash, incomingReminders, now);
    return json({ ok: true, id: existingAny.id, channel: mergedChannel, reminderCount: incomingReminders.length });
  }

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO push_subscriptions
      (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
     VALUES (?, ?, 'telegram', '', '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, hash, telegramChatId, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now).run();
  await syncRemindersQueueForUser(env.DB, hash, incomingReminders, now);
  return json({ ok: true, id, channel: 'telegram', reminderCount: incomingReminders.length });
}

async function handlePushUnsubscribe(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const endpoint = String(body?.endpoint || '').trim();

  if (endpoint) {
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE sync_id_hash = ? AND endpoint = ?').bind(hash, endpoint).run();
  } else if (body?.clearTelegram) {
    await env.DB.prepare("UPDATE push_subscriptions SET telegram_chat_id = '', channel = CASE WHEN endpoint != '' THEN 'webpush' ELSE 'none' END WHERE sync_id_hash = ?").bind(hash).run();
    await env.DB.prepare("DELETE FROM push_subscriptions WHERE sync_id_hash = ? AND endpoint = '' AND telegram_chat_id = ''").bind(hash).run();
  } else {
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE sync_id_hash = ?').bind(hash).run();
  }
  return json({ ok: true });
}

async function handlePushTest(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);

  const u = await env.DB.prepare('SELECT display_name, lang, emotional_baseline FROM user_understanding WHERE sync_id_hash = ?').bind(hash).first();
  const subsRes = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE sync_id_hash = ? LIMIT 10').bind(hash).all();
  const subs = subsRes?.results || [];
  if (!subs.length) return json({ ok: false, error: 'No push subscription registered yet' }, 404);

  const lang = body?.lang === 'en' ? 'en' : (u?.lang || 'ar');
  const msg = composeProactiveNudge({
    name: u?.display_name || '',
    lang,
    kind: 'test',
    emotionalBaseline: u?.emotional_baseline || 'steady'
  });

  const payload = JSON.stringify({ title: msg.title, body: msg.body, tag: 'bloomday-test', url: './?open=ai' });
  let webpushOk = 0;
  let telegramOk = 0;
  for (const s of subs) {
    if (s.endpoint && s.p256dh && s.auth) {
      const r = await sendWebPushNotification(
        { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth },
        payload,
        {
          vapidPublicKey: env.VAPID_PUBLIC_KEY,
          vapidPrivateKeyJwk: env.VAPID_PRIVATE_KEY,
          vapidSubject: env.VAPID_SUBJECT || 'mailto:khaledwalid164@gmail.com'
        }
      );
      if (r.ok) webpushOk++;
      if (r.gone) await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id).run();
    }
    if (s.telegram_chat_id && env.TELEGRAM_BOT_TOKEN) {
      const r = await sendTelegramNotification({
        botToken: env.TELEGRAM_BOT_TOKEN,
        chatId: s.telegram_chat_id,
        title: msg.title,
        body: msg.body
      });
      if (r.ok) telegramOk++;
    }
  }
  return json({ ok: webpushOk > 0 || telegramOk > 0, webpushSent: webpushOk, telegramSent: telegramOk });
}

async function handleFeedback(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const message = String(body?.message || body?.text || '').trim();
  if (!message) return json({ ok: false, error: 'Message required' }, 400);
  if (message.length > MAX_FEEDBACK_CHARS) return json({ ok: false, error: 'Message too long' }, 413);

  const lang = body?.lang === 'en' ? 'en' : 'ar';
  const syncId = String(body?.syncId || '').trim();
  const syncIdHash = isValidSyncIdFormat(syncId) ? await hashSyncId(syncId) : null;
  const rawRating = body?.rating == null || body?.rating === '' ? NaN : Number(body.rating);
  const rating = Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : null;
  const rawSurface = String(body?.surface || 'general').trim().toLowerCase();
  const surface = ALLOWED_FEEDBACK_SURFACES.has(rawSurface) ? rawSurface : 'general';
  const sentiment = classifySentiment(message, rating);
  const { category, themes } = classifyFeedback(message, body?.category);
  const encodedThemes = [...new Set([
    ...themes,
    ...(rating != null ? [`rating:${rating}`] : []),
    `surface:${surface}`,
    `sentiment:${sentiment}`
  ])];
  const id = crypto.randomUUID();
  const createdAt = Date.now();

  await env.DB.prepare(
    `INSERT INTO feedback_items (id, sync_id_hash, lang, category, themes_json, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, syncIdHash, lang, category, JSON.stringify(encodedThemes), message, createdAt).run();

  return json({ ok: true, id, category, themes: encodedThemes, rating, surface, sentiment }, 201);
}

async function handleAdminFeedbackSummary(request, env) {
  const configured = String(env.BLOOMDAY_ADMIN_TOKEN || '').trim();
  const provided = extractAdminToken(request);
  if (!configured || !safeEqual(configured, provided)) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  const res = await env.DB.prepare(
    'SELECT id, lang, category, themes_json, message, created_at FROM feedback_items ORDER BY created_at DESC LIMIT 500'
  ).all();
  const rows = res?.results || [];
  const summary = summarizeFeedbackRows(rows);

  // Structured rating & sentiment breakdown from encoded themes_json tags (zero DDL change)
  let ratingSum = 0;
  let ratedCount = 0;
  const sentimentBreakdown = { positive: 0, neutral: 0, negative: 0 };
  for (const row of rows) {
    const tags = parseJsonSafe(row.themes_json, []);
    const tagList = Array.isArray(tags) ? tags : [];
    let rowRating = null;
    let rowSentiment = '';
    for (const tag of tagList) {
      const s = String(tag || '');
      if (s.startsWith('rating:')) {
        const n = Number(s.slice(7));
        if (Number.isInteger(n) && n >= 1 && n <= 5) rowRating = n;
      } else if (s.startsWith('sentiment:')) {
        const sent = s.slice(10).toLowerCase();
        if (sent === 'positive' || sent === 'neutral' || sent === 'negative') rowSentiment = sent;
      }
    }
    if (rowRating != null) {
      ratingSum += rowRating;
      ratedCount++;
    }
    const finalSentiment = rowSentiment || classifySentiment(row.message || '', rowRating);
    sentimentBreakdown[finalSentiment] = (sentimentBreakdown[finalSentiment] || 0) + 1;
  }
  const avgRating = ratedCount > 0 ? Math.round((ratingSum / ratedCount) * 100) / 100 : null;

  // Read-only aggregated user stats (STRICTLY NO raw syncId, hash, chats, memories, or cycle data)
  const users = {
    totalSynced: 0,
    byLang: {},
    topCountries: [],
    topCities: [],
    voiceGenderPref: { female: 0, male: 0, unset: 0 },
    studyUsers: 0,
    printableUsers: 0
  };
  try {
    const uRes = await env.DB.prepare(
      'SELECT lang, country_code, city, payload_json FROM user_states LIMIT 500'
    ).all();
    const uRows = uRes?.results || [];
    users.totalSynced = uRows.length;
    const countryCounts = {};
    const cityCounts = {};
    for (const u of uRows) {
      const l = String(u.lang || 'ar').slice(0, 8).toLowerCase() || 'ar';
      users.byLang[l] = (users.byLang[l] || 0) + 1;
      const cc = String(u.country_code || '').trim().toUpperCase().slice(0, 4);
      if (cc) countryCounts[cc] = (countryCounts[cc] || 0) + 1;
      const city = String(u.city || '').trim().slice(0, 60);
      if (city) cityCounts[city] = (cityCounts[city] || 0) + 1;
      const state = parseJsonSafe(u.payload_json, null);
      if (state && typeof state === 'object') {
        const vg = String(
          state.settings?.voiceGender
          || state.settings?.companionGender
          || state.voiceGender
          || state.companionGender
          || state.profile?.voiceGender
          || state.profile?.companionGender
          || ''
        ).trim().toLowerCase();
        if (vg === 'male') users.voiceGenderPref.male++;
        else if (vg === 'female') users.voiceGenderPref.female++;
        else users.voiceGenderPref.unset++;
        const hasStudy = (Array.isArray(state.studyNotebooks) && state.studyNotebooks.length > 0)
          || (Array.isArray(state.study?.notebooks) && state.study.notebooks.length > 0);
        if (hasStudy) users.studyUsers++;
        if (state.printable && typeof state.printable === 'object' && Object.keys(state.printable).length > 0) {
          users.printableUsers++;
        }
      } else {
        users.voiceGenderPref.unset++;
      }
    }
    users.topCountries = Object.entries(countryCounts)
      .map(([countryCode, count]) => ({ countryCode, count }))
      .sort((a, b) => b.count - a.count || a.countryCode.localeCompare(b.countryCode))
      .slice(0, 10);
    users.topCities = Object.entries(cityCounts)
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city))
      .slice(0, 10);
  } catch { /* non-fatal aggregation fallback */ }

  const emotionPulse = {};
  try {
    const eRes = await env.DB.prepare(
      'SELECT emotion FROM emotional_checkins ORDER BY created_at DESC LIMIT 500'
    ).all();
    for (const row of (eRes?.results || [])) {
      const em = String(row.emotion || 'steady').trim().toLowerCase().slice(0, 24);
      if (em) emotionPulse[em] = (emotionPulse[em] || 0) + 1;
    }
  } catch { /* non-fatal */ }

  let aiRequestsToday = 0;
  try {
    const todayUtc = new Date().toISOString().slice(0, 10);
    const aiRow = await env.DB.prepare(
      'SELECT COALESCE(SUM(req_count), 0) AS total FROM ai_usage_daily WHERE day_key = ?'
    ).bind(todayUtc).first();
    aiRequestsToday = Number(aiRow?.total || 0);
  } catch { /* non-fatal */ }

  return json({
    ok: true,
    ...summary,
    overview: {
      avgRating,
      ratedCount,
      sentimentBreakdown,
      users,
      emotionPulse,
      aiRequestsToday
    }
  });
}

async function handleOtaManifest(request, env) {
  const noStore = { 'Cache-Control': 'no-store, max-age=0' };
  const fallback = {
    schema: 1,
    version: '10.0.2',
    minNativeVersionCode: 1002,
    bundleUrl: '',
    sha256: '',
    sizeBytes: 0,
    fileCount: 0,
    releaseUrl: 'https://github.com/khaledwalid164-dev/bloomday/releases/latest',
    notes: {
      ar: 'تحديث تلقائي آمن لـ BloomDay مع حفظ كامل لبياناتكِ ومزامنة فورية.',
      en: 'Safe automatic BloomDay update with full data preservation and instant sync.'
    }
  };
  const manifest = await getMemoizedOtaManifest(request, env, fallback, parseJsonSafe);
  return json(manifest, 200, noStore);
}

const ALLOWED_TELEMETRY_SECTIONS = new Set([
  'today', 'habits', 'weekly', 'space', 'study', 'companion', 'kitchen', 'money', 'travel', 'style',
  'play', 'printable', 'ach', 'fx', 'outfit', 'palettes', 'ideas', 'roadmap', 'customize'
]);
const ALLOWED_HEARTBEAT_FIELDS = new Set([
  'syncId', 'displayName', 'countryCode', 'sectionSeconds', 'isOnline', 'platform', 'appVersion', 'lang'
]);
function telemetryFields(input) {
  const sectionSeconds = {};
  for (const key of ALLOWED_TELEMETRY_SECTIONS) {
    const value = input.sectionSeconds?.[key];
    if (Number.isFinite(value)) sectionSeconds[key] = Math.min(2147483647, Math.max(0, Math.trunc(value)));
  }
  const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
  const version = text(input.appVersion, 32);
  return {
    displayName: text(input.displayName, 64),
    countryCode: text(input.countryCode, 8).toUpperCase().replace(/[^A-Z0-9-]/g, ''),
    sectionSeconds, isOnline: input.isOnline === true,
    platform: ['web', 'android', 'ios', 'windows'].includes(input.platform) ? input.platform : 'web',
    appVersion: /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(version) ? version : 'unknown',
    lang: input.lang === 'en' ? 'en' : 'ar'
  };
}

async function developerOverview(request, env) {
  const token = String(env.BLOOMDAY_ADMIN_TOKEN || '').trim();
  if (!token || !safeEqual(token, extractAdminToken(request))) return json({ ok: false, error: 'Unauthorized' }, 401);
  await ensureExtendedSchema(env.DB);
  const { results } = await env.DB.prepare(`SELECT short_id, display_name, country_code, section_seconds_json,
    last_active_at, platform, app_version, lang FROM developer_telemetry ORDER BY last_active_at DESC`).all();
  const cutoff = Date.now() - 180000;
  const byCountry = Object.create(null), aggregateSectionSeconds = {};
  const users = results.map(row => {
    const fields = telemetryFields({ displayName: row.display_name, countryCode: row.country_code,
      sectionSeconds: parseJsonSafe(row.section_seconds_json, {}), platform: row.platform,
      appVersion: row.app_version, lang: row.lang });
    const country = fields.countryCode || 'unknown';
    byCountry[country] = (byCountry[country] || 0) + 1;
    for (const [key, seconds] of Object.entries(fields.sectionSeconds)) {
      aggregateSectionSeconds[key] = (aggregateSectionSeconds[key] || 0) + seconds;
    }
    return { shortId: row.short_id, displayName: fields.displayName, countryCode: fields.countryCode,
      sectionSeconds: fields.sectionSeconds, onlineNow: row.last_active_at >= cutoff,
      lastActiveAt: row.last_active_at, platform: fields.platform, appVersion: fields.appVersion, lang: fields.lang };
  });
  return json({ ok: true, totalUsers: users.length, onlineNow: users.filter(u => u.onlineNow).length,
    byCountry, aggregateSectionSeconds, users }, 200, { 'Cache-Control': 'private, no-store' });
}

async function handleVaultRoute(request, url, env) {
  const pull = request.method === 'GET';
  const heartbeat = url.pathname === '/api/telemetry/heartbeat';
  let body;
  if (!pull) {
    const limit = heartbeat ? 16384 : MAX_VAULT_BYTES;
    const tooLarge = () => json({ ok: false, error: 'Payload too large' }, 413);
    if (Number(request.headers.get('content-length')) > limit) return tooLarge();
    const decoder = new TextDecoder();
    let size = 0, raw = '';
    if (request.body) {
      const reader = request.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) { void reader.cancel().catch(() => {}); return tooLarge(); }
        raw += decoder.decode(value, { stream: true });
      }
    }
    body = parseJsonSafe(raw + decoder.decode(), null);
  }
  const id = pull ? url.searchParams.get('id') : body?.syncId;
  if (typeof id !== 'string' || (!isValidSyncIdFormat(id) && !/^sha256:[0-9a-f]{64}$/.test(id))) {
    return json({ ok: false, error: 'Invalid Sync ID' }, 400);
  }
  const hash = id.startsWith('sha256:') ? id.slice(7) : await hashSyncId(id);
  const db = env.DB;
  await ensureExtendedSchema(db);
  const gone = () => json({ ok: false, revoked: true }, 410);
  const revoked = () => db.prepare('SELECT 1 AS revoked FROM sync_revocations WHERE sync_id_hash = ?').bind(hash).first();
  if (pull) {
    let isRevoked = null;
    let row = null;
    let legacy = null;
    if (typeof db.batch === 'function') {
      const [revRes, vaultRes, legRes] = await db.batch([
        db.prepare('SELECT 1 AS revoked FROM sync_revocations WHERE sync_id_hash = ?').bind(hash),
        db.prepare('SELECT revision, envelope_json FROM sync_vaults WHERE sync_id_hash = ?').bind(hash),
        db.prepare('SELECT 1 AS present FROM user_states WHERE sync_id_hash = ?').bind(hash),
      ]);
      isRevoked = revRes?.results?.[0] ?? null;
      row = vaultRes?.results?.[0] ?? null;
      legacy = legRes?.results?.[0] ?? null;
    } else {
      isRevoked = await revoked();
      if (!isRevoked) {
        row = await db.prepare('SELECT revision, envelope_json FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first();
        legacy = await db.prepare('SELECT 1 AS present FROM user_states WHERE sync_id_hash = ?').bind(hash).first();
      }
    }
    if (isRevoked) return gone();
    const rev = row?.revision ?? 0;
    const etag = `"rev-${rev}"`;
    const inm = (request.headers.get('if-none-match') || '').trim();
    if (row && rev > 0 && (inm === etag || inm === `W/${etag}`)) {
      return new Response(null, { status: 304, headers: { ...corsHeaders(), ...apiSecurityHeaders(), ETag: etag, 'Cache-Control': 'no-store' } });
    }
    return json({ ok: true, vault: row ? JSON.parse(row.envelope_json) : null,
      revision: rev, hasLegacyProfile: Boolean(legacy) }, 200, { 'Cache-Control': 'no-store', ETag: etag });
  }
  const now = Date.now();
  if (heartbeat) {
    const sections = body.sectionSeconds ?? {};
    if (Object.keys(body).some(key => !ALLOWED_HEARTBEAT_FIELDS.has(key)) ||
        typeof sections !== 'object' || Array.isArray(sections) ||
        Object.keys(sections).some(key => !ALLOWED_TELEMETRY_SECTIONS.has(key) || !Number.isFinite(sections[key]))) {
      return json({ ok: false, error: 'Invalid telemetry fields' }, 400);
    }
    const t = telemetryFields(body);
    const shortId = 'USR-' + hash.slice(0, 8).toUpperCase();
    const saved = await db.prepare(`INSERT INTO developer_telemetry
      (sync_id_hash,short_id,display_name,country_code,section_seconds_json,last_active_at,is_online,platform,app_version,lang,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM sync_revocations WHERE sync_id_hash = ?)
      ON CONFLICT(sync_id_hash) DO UPDATE SET display_name=excluded.display_name,country_code=excluded.country_code,
        section_seconds_json=excluded.section_seconds_json,last_active_at=excluded.last_active_at,is_online=excluded.is_online,
        platform=excluded.platform,app_version=excluded.app_version,lang=excluded.lang,updated_at=excluded.updated_at
      RETURNING short_id`).bind(hash, shortId, t.displayName, t.countryCode, JSON.stringify(t.sectionSeconds),
        now, Number(t.isOnline), t.platform, t.appVersion, t.lang, now, hash).first();
    return saved ? json({ ok: true, shortId }) : gone();
  }
  const { envelope, baseRevision } = body;
  const expectedRevision = baseRevision ?? body.expectedRevision ?? null;
  if ((baseRevision !== undefined && (baseRevision === null ||
        (body.expectedRevision !== undefined && body.expectedRevision !== baseRevision))) ||
      (expectedRevision !== null && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)) ||
      !await verifyBackupEnvelope(envelope)) {
    return json({ ok: false, error: 'Invalid vault envelope or revision' }, 400);
  }
  // Check revocation and optional compare-and-swap in the same statement as the write.
  const saved = await db.prepare(`INSERT INTO sync_vaults (sync_id_hash,envelope_json,payload_sha256,updated_at)
    SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM sync_revocations WHERE sync_id_hash = ?)
    AND (? IS NULL OR ? = 0 OR EXISTS (SELECT 1 FROM sync_vaults WHERE sync_id_hash = ?))
    ON CONFLICT(sync_id_hash) DO UPDATE SET revision=revision+1,envelope_json=excluded.envelope_json,
      payload_sha256=excluded.payload_sha256,updated_at=excluded.updated_at
    WHERE payload_sha256 <> excluded.payload_sha256 AND (? IS NULL OR revision = ?)
    RETURNING revision`).bind(hash, JSON.stringify(envelope), envelope.sha256, now, hash,
      expectedRevision, expectedRevision, hash, expectedRevision, expectedRevision).first();
  if (saved) return json({ ok: true, revision: saved.revision, sha256: envelope.sha256 });
  if (await revoked()) return gone();
  const current = await db.prepare('SELECT revision,payload_sha256,updated_at FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first();
  if (current?.payload_sha256 === envelope.sha256 && (baseRevision === undefined || baseRevision === current.revision)) {
    return json({ ok: true, revision: current.revision, sha256: envelope.sha256, duplicate: true });
  }
  return json({ error: 'conflict', serverRevision: current?.revision ?? 0,
    serverUpdatedAt: current?.updated_at ?? null }, 409);
}

async function handleFx(url, env, ctx = null) {
  const blocked = checkExternalMediaPolicy(env);
  if (blocked) return blocked;
  const base = (url.searchParams.get('base') || 'USD').toUpperCase();
  const symbols = [...new Set((url.searchParams.get('symbols') || 'EGP,EUR,SAR,INR').toUpperCase().split(','))];
  const sortedSymbols = [...symbols].sort();
  const unavailable = () => json({ ok: false, available: false, rates: {} });
  if (symbols.length > 32 || ![base, ...symbols].every(code => /^[A-Z]{3}$/.test(code))) return unavailable();
  const edgeKey = `https://cache.bloomday.internal/fx?base=${base}&symbols=${sortedSymbols.join(',')}`;
  return withEdgeCache(edgeKey, 3600, async () => {
  try {
    const data = await fetchJsonWithTimeout('https://api.frankfurter.dev/v2/rates?base=' + base + '&quotes=' + symbols.join(','));
    if (!Array.isArray(data)) return unavailable();
    const map = {};
    let date = '';
    for (const row of data) {
      if (!row || row.base !== base || !symbols.includes(row.quote)) continue;
      if (!Number.isFinite(row.rate) || row.rate <= 0) return unavailable();
      map[row.quote] = row.rate;
      if (!date && typeof row.date === 'string') date = row.date;
    }
    if (symbols.some(code => !Number.isFinite(map[code]) || map[code] <= 0)) return unavailable();
    const rates = Object.fromEntries(symbols.map(code => [code, map[code]]));
    return json({ ok: true, available: true, base, date, rates }, 200, { 'Cache-Control': 'public, max-age=3600' });
  } catch { return unavailable(); }
  }, ctx);
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    const url = new URL(request.url);
    const { pathname } = url;

    const guard = (bucket, limit) => {
      const rl = checkIsolateRateLimit(request, bucket, env, { limit });
      return rl.allowed ? null : rateLimitExceededResponse(rl.retryAfterSec, corsHeaders());
    };
    try {
      if (!pathname.startsWith('/api/') && isObviousBotProbe(pathname)) {
        return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });
      }
      if (request.method === 'GET' && pathname === '/api/fx') {
        const limited = guard('fx', 30); if (limited) return limited;
        return await handleFx(url, env, ctx);
      }
      if (request.method === 'GET' && pathname === '/api/admin/developer-overview') return await developerOverview(request, env);
      if ((request.method === 'GET' && pathname === '/api/vault/pull') ||
          (request.method === 'POST' && ['/api/vault/push', '/api/telemetry/heartbeat'].includes(pathname))) {
        const limited = guard(pathname === '/api/telemetry/heartbeat' ? 'telemetry' : 'sync', pathname === '/api/telemetry/heartbeat' ? 12 : 40);
        if (limited) return limited;
        return await handleVaultRoute(request, url, env);
      }
      if (request.method === 'GET' && pathname === '/api/health') {
        const policyFlags = resolvePolicyFlags(env);
        const bridge = createBridgeClient({ env });
        return json({
          ok: true,
          service: 'bloomday',
          version: '10.0',
          e2eeVault: true, developerTelemetryScoped: true, fxRates: true,
          db: Boolean(env.DB),
          pushConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
          telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN),
          voiceConfigured: Boolean(env.GROQ_API_KEY || env.GEMINI_API_KEY),
          ttsConfigured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY),
          studyConfigured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY),
          notebookLmBridge: true,
          otaConfigured: true,
          securityHardened: true,
          permissionsPolicy: true,
          opLogSync: true,
          transactionalDelete: true,
          deepResearchPublicOnly: true,
          quotaCeiling: true,
          bridgeDispatchEnabled: bridge.isEnabled(),
          eligibilitySummary: (() => {
            const rep = buildEligibilityReport({ env });
            return { providerCount: rep.providerCount, capabilityCount: rep.capabilityCount, allowedCount: rep.allowed.length, blockedCount: rep.blocked.length };
          })(),
          localOnlyDefault: policyFlags.BLOOM_LOCAL_ONLY,
          longContextTurns: 24,
          studyClassification: true,
          quotaShield: true,
          aiProviders: listConfiguredAiProviders(env)
        }, 200, { 'Cache-Control': 'public, max-age=60' });
      }
      if (request.method === 'GET' && pathname === '/api/ota/manifest') return await handleOtaManifest(request, env);
      if (request.method === 'GET' && pathname === '/api/weather') {
        const limited = guard('weather', 30); if (limited) return limited;
        return await handleWeather(url, env, ctx);
      }
      if (request.method === 'GET' && pathname === '/api/geocode') {
        const limited = guard('geocode', 30); if (limited) return limited;
        return await handleGeocode(url, env, ctx);
      }
      if (request.method === 'POST' && pathname === '/api/sync/push') {
        const limited = guard('sync', 40); if (limited) return limited;
        return await handleSyncPush(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/sync/ops') {
        const limited = guard('sync', 40); if (limited) return limited;
        return await handleSyncOps(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/sync/delete') {
        const limited = guard('sync', 15); if (limited) return limited;
        return await handleSyncDelete(request, env);
      }
      if (request.method === 'GET' && /^\/api\/sync\/delete-receipt\/([A-Za-z0-9_-]{8,128})$/.test(pathname)) {
        const receiptId = pathname.slice('/api/sync/delete-receipt/'.length);
        return await handleGetDeleteReceipt(receiptId, env);
      }
      if (request.method === 'GET' && pathname === '/api/sync/pull') {
        const limited = guard('sync', 40); if (limited) return limited;
        return await handleSyncPull(url, env);
      }
      if (request.method === 'POST' && pathname === '/api/research/public') {
        const limited = guard('research', 15); if (limited) return limited;
        return await handleResearchPublic(request, env, ctx);
      }
      if (request.method === 'POST' && pathname === '/api/ai') {
        const limited = guard('ai', 20); if (limited) return limited;
        return await handleAi(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/transcribe') {
        const limited = guard('ai', 20); if (limited) return limited;
        return await handleTranscribe(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/tts') {
        const limited = guard('ai', 20); if (limited) return limited;
        return await handleTts(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/study/analyze') {
        const limited = guard('ai', 20); if (limited) return limited;
        return await handleStudyAnalyze(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/study/ask') {
        const limited = guard('ai', 20); if (limited) return limited;
        return await handleStudyAsk(request, env);
      }
      if (request.method === 'GET' && pathname === '/api/profile/understanding') {
        const limited = guard('sync', 30); if (limited) return limited;
        return await handleGetUnderstanding(url, env);
      }
      if (request.method === 'POST' && pathname === '/api/profile/understanding/forget') {
        const limited = guard('sync', 20); if (limited) return limited;
        return await handleForgetUnderstanding(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/checkins/emotion') {
        const limited = guard('telemetry', 12); if (limited) return limited;
        return await handleEmotionCheckin(request, env);
      }
      if (request.method === 'GET' && pathname === '/api/push/vapid-public-key') {
        return json({
          ok: true,
          publicKey: env.VAPID_PUBLIC_KEY || '',
          configured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
          telegramAvailable: Boolean(env.TELEGRAM_BOT_TOKEN)
        }, 200, { 'Cache-Control': 'public, max-age=3600' });
      }
      if (request.method === 'POST' && pathname === '/api/push/subscribe') {
        const limited = guard('push', 15); if (limited) return limited;
        return await handlePushSubscribe(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/push/unsubscribe') {
        const limited = guard('push', 15); if (limited) return limited;
        return await handlePushUnsubscribe(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/push/test') {
        const limited = guard('push', 10); if (limited) return limited;
        return await handlePushTest(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/feedback') {
        const limited = guard('telemetry', 12); if (limited) return limited;
        return await handleFeedback(request, env);
      }
      if (request.method === 'GET' && pathname === '/api/admin/feedback-summary') return await handleAdminFeedbackSummary(request, env);
      if (env.ASSETS && !pathname.startsWith('/api/')) {
        const assetRes = await env.ASSETS.fetch(request);
        const ct = String(assetRes.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) {
          const headers = new Headers(assetRes.headers);
          headers.set('X-Content-Type-Options', 'nosniff');
          headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
          headers.set('X-Frame-Options', 'SAMEORIGIN');
          headers.set('Permissions-Policy', 'camera=(), geolocation=()');
          return new Response(assetRes.body, {
            status: assetRes.status,
            statusText: assetRes.statusText,
            headers
          });
        }
        return assetRes;
      }
      return json({ ok: false, error: 'Not Found' }, 404);
    } catch {
      return json({ ok: false, error: 'Internal Error' }, 500);
    }
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runDueNudges(env, { now: new Date() }));
  }
};
