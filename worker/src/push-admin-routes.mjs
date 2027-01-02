// BloomDay Wave 38 — Understanding, Push, Feedback & Admin routes extracted from worker/src/index.mjs.
// Zero circular imports: imported by sync-routes.mjs and index.mjs.

import {
  classifyFeedback,
  classifySentiment,
  summarizeFeedbackRows,
  hashSyncId,
  isValidSyncIdFormat,
} from './classifier.mjs';
import {
  composeProactiveNudge,
  mergeUnderstandingProfile,
  normalizeTopic,
} from './ai-engine.mjs';
import {
  sendWebPushNotification,
  sendTelegramNotification,
  validateWebPushEndpoint,
} from './webpush.mjs';
import { sha256Hex } from './sync-merge-core.mjs';
import { ensureExtendedSchema } from './cf-quota-shield.mjs';
import { syncRemindersQueueForUser } from './push-scheduler.mjs';

export const MAX_REMINDERS = 500;
const MAX_FEEDBACK_CHARS = 2 * 1024;
const ALLOWED_FEEDBACK_SURFACES = new Set(['general', 'chat', 'study', 'print', 'weather', 'cycle', 'voice', 'timeline']);

export const ALLOWED_TELEMETRY_SECTIONS = new Set([
  'today', 'habits', 'weekly', 'space', 'study', 'companion', 'kitchen', 'money', 'travel', 'style',
  'play', 'printable', 'ach', 'fx', 'outfit', 'palettes', 'ideas', 'roadmap', 'customize',
]);
export const ALLOWED_HEARTBEAT_FIELDS = new Set([
  'syncId', 'displayName', 'countryCode', 'sectionSeconds', 'sectionDeltaSeconds', 'sessionId',
  'isOnline', 'platform', 'appVersion', 'lang',
]);

const DEFAULT_ADMIN_ORIGINS = new Set([
  'https://bloomday-api.khaledwalid164.workers.dev',
  'https://bloomday.app',
]);
const LOCAL_ADMIN_ORIGIN_RE = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;

export function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Admin-Token,X-Bloom-Sync-Id,X-Bloom-Ownership-Proof,X-Ownership-Proof,If-None-Match',
  };
}

export function adminCorsHeaders(request, env = {}) {
  const origin = String(request?.headers?.get?.('origin') || '').trim();
  const extra = String(env?.BLOOMDAY_ADMIN_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const allowed = origin && (DEFAULT_ADMIN_ORIGINS.has(origin) || extra.includes(origin) || LOCAL_ADMIN_ORIGIN_RE.test(origin));
  return {
    ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Admin-Token',
  };
}

export function apiSecurityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), geolocation=()',
  };
}

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(),
      ...apiSecurityHeaders(),
      ...extraHeaders,
    },
  });
}

export function jsonAdmin(request, env, data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...adminCorsHeaders(request, env),
      ...apiSecurityHeaders(),
      'Cache-Control': 'private, no-store',
      ...extraHeaders,
    },
  });
}

export function readSyncIdFromRequest(request, fallbackValue = '') {
  const hdr = request?.headers?.get?.('x-bloom-sync-id');
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  return String(fallbackValue ?? '').trim();
}

export function readOwnershipProofFromRequest(request, fallbackValue = '') {
  const hdr = request?.headers?.get?.('x-bloom-ownership-proof')
    || request?.headers?.get?.('x-ownership-proof');
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  return typeof fallbackValue === 'string' ? fallbackValue.trim() : '';
}

export async function verifyOrBindOwnership(env, hash, proof, { allowBind = true, rawSyncId = '', isSha256Id = false } = {}) {
  const db = env?.DB || env;
  if (!db || typeof db.prepare !== 'function') return { ok: true, owned: false, bound: false };
  const cleanProof = typeof proof === 'string' ? proof.trim() : '';
  const storedOwner = await db.prepare(
    'SELECT ownership_proof_hash FROM sync_ownership WHERE sync_id_hash = ?',
  ).bind(hash).first();
  if (storedOwner?.ownership_proof_hash) {
    if (!cleanProof) {
      return { ok: false, status: 403, error: 'ownershipProof required for owned profile' };
    }
    const proofHash = await sha256Hex(`proof:${cleanProof}`);
    if (!safeEqual(storedOwner.ownership_proof_hash, proofHash)) {
      return { ok: false, status: 403, error: 'Invalid ownershipProof' };
    }
    return { ok: true, owned: true, bound: false };
  }
  if (!allowBind || !cleanProof) {
    return { ok: true, owned: false, bound: false };
  }
  if (cleanProof.length < 8
    || (rawSyncId && !isSha256Id && cleanProof.toUpperCase() === String(rawSyncId).trim().toUpperCase())
    || (isSha256Id && cleanProof.toLowerCase() === `sha256:${hash}`)) {
    return { ok: false, status: 400, error: 'ownershipProof must be >= 8 chars and distinct from syncId' };
  }
  const proofHash = await sha256Hex(`proof:${cleanProof}`);
  const nowTs = Date.now();
  await db.prepare(
    `INSERT OR IGNORE INTO sync_ownership (sync_id_hash, ownership_proof_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?)`,
  ).bind(hash, proofHash, nowTs, nowTs).run();
  const after = await db.prepare(
    'SELECT ownership_proof_hash FROM sync_ownership WHERE sync_id_hash = ?',
  ).bind(hash).first();
  if (after?.ownership_proof_hash && !safeEqual(after.ownership_proof_hash, proofHash)) {
    return { ok: false, status: 403, error: 'Invalid ownershipProof' };
  }
  return { ok: true, owned: true, bound: true };
}

export function safeEqual(a, b) {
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

export function extractAdminToken(request) {
  const xTok = request.headers.get('x-admin-token');
  if (xTok) return xTok.trim();
  const auth = request.headers.get('Authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

export function parseJsonSafe(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

const UNDERSTANDING_TEXT_FIELDS = [
  'display_name',
  'lang',
  'tz',
  'country_code',
  'city',
  'preferred_tone',
  'emotional_baseline',
  'peak_hours_json',
  'traits_json',
  'blocked_topics_json',
];

export function understandingDiffers(cur, next) {
  if (!cur) return true;
  for (const field of UNDERSTANDING_TEXT_FIELDS) {
    if (String(cur[field] ?? '') !== String(next?.[field] ?? '')) return true;
  }
  return Number(cur.last_checkin_at || 0) !== Number(next?.last_checkin_at || 0);
}

export function formatUnderstanding(row, emotions = []) {
  const recentEmotions = emotions.map(e => ({
    dayKey: e.day_key,
    emotion: e.emotion,
    intensity: Number(e.intensity || 3),
    energy: e.energy ?? null,
    createdAt: Number(e.created_at || 0),
  }));
  if (!row) {
    return {
      displayName: '',
      preferredTone: 'warm',
      emotionalBaseline: 'steady',
      peakHours: [],
      traits: [],
      recentEmotions,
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
    recentEmotions,
  };
}

export function buildUpsertUnderstandingStmt(db, hash, u) {
  return db.prepare(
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
       updated_at = excluded.updated_at`,
  ).bind(
    hash, u.display_name, u.lang, u.tz, u.country_code, u.city,
    u.preferred_tone, u.emotional_baseline, u.peak_hours_json,
    u.traits_json, u.blocked_topics_json, u.last_checkin_at, u.updated_at,
  );
}

export async function upsertUnderstanding(db, hash, u) {
  await buildUpsertUnderstandingStmt(db, hash, u).run();
}

export async function handleGetUnderstanding(url, env, request = null) {
  await ensureExtendedSchema(env.DB);
  const syncId = readSyncIdFromRequest(request, url.searchParams.get('id'));
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const proof = readOwnershipProofFromRequest(request, url.searchParams.get('ownershipProof'));
  const own = await verifyOrBindOwnership(env, hash, proof, { allowBind: false, rawSyncId: syncId });
  if (!own.ok) return json({ ok: false, error: own.error }, own.status);
  let row = null;
  let emotions = [];
  if (typeof env.DB.batch === 'function') {
    const [uRes, emoRes] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM user_understanding WHERE sync_id_hash = ?').bind(hash),
      env.DB.prepare('SELECT day_key, emotion, intensity, energy, created_at FROM emotional_checkins WHERE sync_id_hash = ? ORDER BY created_at DESC LIMIT 10').bind(hash),
    ]);
    row = uRes?.results?.[0] ?? null;
    emotions = emoRes?.results || [];
  } else {
    row = await env.DB.prepare('SELECT * FROM user_understanding WHERE sync_id_hash = ?').bind(hash).first();
    const emoRes = await env.DB.prepare(
      'SELECT day_key, emotion, intensity, energy, created_at FROM emotional_checkins WHERE sync_id_hash = ? ORDER BY created_at DESC LIMIT 10',
    ).bind(hash).all();
    emotions = emoRes?.results || [];
  }
  return json(
    { ok: true, understanding: formatUnderstanding(row, emotions) },
    200,
    { 'Cache-Control': 'private, max-age=120' },
  );
}

export async function handleForgetUnderstanding(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = readSyncIdFromRequest(request, body?.syncId);
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const proof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  const own = await verifyOrBindOwnership(env, hash, proof, { allowBind: false, rawSyncId: syncId });
  if (!own.ok) return json({ ok: false, error: own.error }, own.status);

  const cur = await env.DB.prepare('SELECT * FROM user_understanding WHERE sync_id_hash = ?').bind(hash).first();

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

export async function handleEmotionCheckin(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = readSyncIdFromRequest(request, body?.syncId);
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  // Hard privacy gate: zero D1 writes when explicit consent.moodSharing !== true
  if (body?.consent?.moodSharing !== true) {
    return json({
      ok: false,
      blocked: true,
      stored: false,
      error: 'Explicit consent.moodSharing === true is required',
      reason: 'consent_required',
    }, 403);
  }
  const hash = await hashSyncId(syncId);
  const proof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  const own = await verifyOrBindOwnership(env, hash, proof, { allowBind: true, rawSyncId: syncId });
  if (!own.ok) return json({ ok: false, error: own.error }, own.status);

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
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, hash, dayKey, emotion, intensity, energy, weatherTemp, weatherCode, note, Date.now()).run();

  const cur = await env.DB.prepare('SELECT * FROM user_understanding WHERE sync_id_hash = ?').bind(hash).first();
  const updated = mergeUnderstandingProfile(cur, { state: {}, emotion, intensity });
  await upsertUnderstanding(env.DB, hash, updated);

  return json({ ok: true, id, emotionalBaseline: updated.emotional_baseline }, 201);
}

export async function handlePushSubscribe(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = readSyncIdFromRequest(request, body?.syncId);
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const proof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  const ownCheck = await verifyOrBindOwnership(env, hash, proof, { allowBind: false, rawSyncId: syncId });
  if (!ownCheck.ok) return json({ ok: false, error: ownCheck.error }, ownCheck.status);

  const tz = String(body?.tz || 'UTC').slice(0, 60);
  const lang = body?.lang === 'en' ? 'en' : 'ar';
  const city = String(body?.city || '').slice(0, 80);
  const incomingReminders = Array.isArray(body?.reminders) ? body.reminders : [];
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
       WHERE sync_id_hash = ?`,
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
  if (endpoint) {
    const epCheck = validateWebPushEndpoint(endpoint);
    if (!epCheck.ok) {
      return json({ ok: false, error: epCheck.error }, 400);
    }
  }
  if (!ownCheck.owned && proof) {
    const bindRes = await verifyOrBindOwnership(env, hash, proof, { allowBind: true, rawSyncId: syncId });
    if (!bindRes.ok) return json({ ok: false, error: bindRes.error }, bindRes.status);
  }

  const now = Date.now();
  if (endpoint) {
    const channel = telegramChatId ? 'both' : 'webpush';
    const existing = await env.DB.prepare(
      'SELECT id, telegram_chat_id FROM push_subscriptions WHERE sync_id_hash = ? AND endpoint = ?',
    ).bind(hash, endpoint).first();
    const id = existing?.id || crypto.randomUUID();
    const mergedTg = telegramChatId || String(existing?.telegram_chat_id || '');
    const mergedChannel = mergedTg ? 'both' : channel;
    if (existing) {
      await env.DB.prepare(
        `UPDATE push_subscriptions
         SET channel = ?, p256dh = ?, auth = ?, telegram_chat_id = ?, tz = ?, lang = ?, city = ?,
             reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
         WHERE id = ?`,
      ).bind(mergedChannel, p256dh, auth, mergedTg, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now, id).run();
    } else {
      await env.DB.prepare(
        `INSERT INTO push_subscriptions
          (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(id, hash, mergedChannel, endpoint, p256dh, auth, mergedTg, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now).run();
    }
    await syncRemindersQueueForUser(env.DB, hash, incomingReminders, now);
    return json({ ok: true, id, channel: mergedChannel, reminderCount: incomingReminders.length });
  }

  const existingAny = await env.DB.prepare(
    'SELECT id, endpoint FROM push_subscriptions WHERE sync_id_hash = ? ORDER BY updated_at DESC LIMIT 1',
  ).bind(hash).first();
  if (existingAny) {
    const mergedChannel = existingAny.endpoint ? 'both' : 'telegram';
    await env.DB.prepare(
      `UPDATE push_subscriptions
       SET channel = ?, telegram_chat_id = ?, tz = ?, lang = ?, city = ?,
           reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
       WHERE id = ?`,
    ).bind(mergedChannel, telegramChatId, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now, existingAny.id).run();
    await syncRemindersQueueForUser(env.DB, hash, incomingReminders, now);
    return json({ ok: true, id: existingAny.id, channel: mergedChannel, reminderCount: incomingReminders.length });
  }

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO push_subscriptions
      (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
     VALUES (?, ?, 'telegram', '', '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, hash, telegramChatId, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now).run();
  await syncRemindersQueueForUser(env.DB, hash, incomingReminders, now);
  return json({ ok: true, id, channel: 'telegram', reminderCount: incomingReminders.length });
}

export async function handlePushUnsubscribe(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = readSyncIdFromRequest(request, body?.syncId);
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const proof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  const own = await verifyOrBindOwnership(env, hash, proof, { allowBind: false, rawSyncId: syncId });
  if (!own.ok) return json({ ok: false, error: own.error }, own.status);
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

export async function handlePushTest(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = readSyncIdFromRequest(request, body?.syncId);
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  const proof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  const own = await verifyOrBindOwnership(env, hash, proof, { allowBind: false, rawSyncId: syncId });
  if (!own.ok) return json({ ok: false, error: own.error }, own.status);

  const u = await env.DB.prepare('SELECT display_name, lang, emotional_baseline FROM user_understanding WHERE sync_id_hash = ?').bind(hash).first();
  const subsRes = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE sync_id_hash = ? LIMIT 10').bind(hash).all();
  const subs = subsRes?.results || [];
  if (!subs.length) return json({ ok: false, error: 'No push subscription registered yet' }, 404);

  const lang = body?.lang === 'en' ? 'en' : (u?.lang || 'ar');
  const msg = composeProactiveNudge({
    name: u?.display_name || '',
    lang,
    kind: 'test',
    emotionalBaseline: u?.emotional_baseline || 'steady',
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
          vapidSubject: env.VAPID_SUBJECT || 'mailto:khaledwalid164@gmail.com',
        },
      );
      if (r.ok) webpushOk++;
      if (r.gone) await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id).run();
    }
    if (s.telegram_chat_id && env.TELEGRAM_BOT_TOKEN) {
      const r = await sendTelegramNotification({
        botToken: env.TELEGRAM_BOT_TOKEN,
        chatId: s.telegram_chat_id,
        title: msg.title,
        body: msg.body,
      });
      if (r.ok) telegramOk++;
    }
  }
  return json({ ok: webpushOk > 0 || telegramOk > 0, webpushSent: webpushOk, telegramSent: telegramOk });
}

export async function handleFeedback(request, env) {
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
    `sentiment:${sentiment}`,
  ])];
  const id = crypto.randomUUID();
  const createdAt = Date.now();

  await env.DB.prepare(
    `INSERT INTO feedback_items (id, sync_id_hash, lang, category, themes_json, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, syncIdHash, lang, category, JSON.stringify(encodedThemes), message, createdAt).run();

  return json({ ok: true, id, category, themes: encodedThemes, rating, surface, sentiment }, 201);
}

async function queryFeedbackAggregates(db) {
  let total = 0;
  let ratedCount = 0;
  let avgRating = null;
  const byCategory = {};
  const sentimentBreakdown = { positive: 0, neutral: 0, negative: 0 };
  const topThemes = [];

  try {
    const catRes = await db.prepare(
      'SELECT category, COUNT(*) AS cnt FROM feedback_items GROUP BY category ORDER BY cnt DESC, category ASC',
    ).all();
    for (const r of (catRes?.results || [])) {
      const cat = String(r.category || 'other').trim().toLowerCase() || 'other';
      const cnt = Number(r.cnt || 0);
      byCategory[cat] = (byCategory[cat] || 0) + cnt;
      total += cnt;
    }
  } catch { /* non-fatal */ }

  try {
    const rateRow = await db.prepare(
      `SELECT COUNT(*) AS rated_count, AVG(CAST(SUBSTR(j.value, 8) AS REAL)) AS avg_rating
       FROM feedback_items,
            json_each(CASE WHEN json_valid(themes_json) THEN themes_json ELSE '[]' END) AS j
       WHERE typeof(j.value) = 'text'
         AND j.value LIKE 'rating:%'
         AND CAST(SUBSTR(j.value, 8) AS INTEGER) BETWEEN 1 AND 5`,
    ).first();
    ratedCount = Number(rateRow?.rated_count || 0);
    avgRating = ratedCount > 0 && Number.isFinite(Number(rateRow?.avg_rating))
      ? Math.round(Number(rateRow.avg_rating) * 100) / 100
      : null;
  } catch {
    try {
      const allThemes = await db.prepare('SELECT themes_json FROM feedback_items').all();
      let sum = 0;
      for (const row of (allThemes?.results || [])) {
        const tags = parseJsonSafe(row.themes_json, []);
        if (!Array.isArray(tags)) continue;
        for (const tag of tags) {
          const s = String(tag || '');
          if (s.startsWith('rating:')) {
            const n = Number(s.slice(7));
            if (Number.isInteger(n) && n >= 1 && n <= 5) { sum += n; ratedCount++; }
          }
        }
      }
      avgRating = ratedCount > 0 ? Math.round((sum / ratedCount) * 100) / 100 : null;
    } catch { /* non-fatal */ }
  }

  try {
    const sentRes = await db.prepare(
      `SELECT LOWER(SUBSTR(j.value, 11)) AS sent, COUNT(*) AS cnt
       FROM feedback_items,
            json_each(CASE WHEN json_valid(themes_json) THEN themes_json ELSE '[]' END) AS j
       WHERE typeof(j.value) = 'text'
         AND LOWER(j.value) IN ('sentiment:positive', 'sentiment:neutral', 'sentiment:negative')
       GROUP BY LOWER(SUBSTR(j.value, 11))`,
    ).all();
    for (const r of (sentRes?.results || [])) {
      const sent = String(r.sent || '');
      if (sent === 'positive' || sent === 'neutral' || sent === 'negative') {
        sentimentBreakdown[sent] = Number(r.cnt || 0);
      }
    }
  } catch { /* non-fatal */ }

  try {
    const themeRes = await db.prepare(
      `SELECT j.value AS theme, COUNT(*) AS cnt
       FROM feedback_items,
            json_each(CASE WHEN json_valid(themes_json) THEN themes_json ELSE '[]' END) AS j
       WHERE typeof(j.value) = 'text'
         AND j.value != ''
         AND j.value NOT LIKE 'rating:%'
         AND j.value NOT LIKE 'surface:%'
         AND j.value NOT LIKE 'sentiment:%'
       GROUP BY j.value
       ORDER BY cnt DESC, j.value ASC
       LIMIT 10`,
    ).all();
    for (const r of (themeRes?.results || [])) {
      if (r.theme) topThemes.push({ theme: String(r.theme), count: Number(r.cnt || 0) });
    }
  } catch { /* non-fatal */ }

  return { total, ratedCount, avgRating, byCategory, sentimentBreakdown, topThemes };
}

export async function handleAdminFeedbackSummary(request, env) {
  const configured = String(env.BLOOMDAY_ADMIN_TOKEN || '').trim();
  const provided = extractAdminToken(request);
  if (!configured || !safeEqual(configured, provided)) {
    return jsonAdmin(request, env, { ok: false, error: 'Unauthorized' }, 401);
  }
  const agg = await queryFeedbackAggregates(env.DB);
  const res = await env.DB.prepare(
    'SELECT id, lang, category, themes_json, message, created_at FROM feedback_items ORDER BY created_at DESC LIMIT 50',
  ).all();
  const recentRows = res?.results || [];
  const recentSummary = summarizeFeedbackRows(recentRows);
  const total = agg.total > 0 ? agg.total : recentSummary.total;
  const categories = Object.entries(agg.byCategory).length > 0
    ? Object.entries(agg.byCategory)
      .map(([category, count]) => ({
        category,
        count,
        pct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
    : recentSummary.categories;
  const topThemes = agg.topThemes.length > 0 ? agg.topThemes : recentSummary.topThemes;
  const taggedSentTotal = agg.sentimentBreakdown.positive + agg.sentimentBreakdown.neutral + agg.sentimentBreakdown.negative;
  let sentimentBreakdown = agg.sentimentBreakdown;
  if (taggedSentTotal === 0 && recentRows.length > 0) {
    sentimentBreakdown = { positive: 0, neutral: 0, negative: 0 };
    for (const row of recentRows) {
      const sent = classifySentiment(row.message || '', null);
      sentimentBreakdown[sent] = (sentimentBreakdown[sent] || 0) + 1;
    }
  }

  const users = {
    totalSynced: 0,
    byLang: {},
    topCountries: [],
    topCities: [],
    voiceGenderPref: { female: 0, male: 0, unset: 0 },
    studyUsers: 0,
    printableUsers: 0,
  };
  try {
    const totalsRow = await env.DB.prepare(
      `SELECT
        COUNT(*) AS total_synced,
        COALESCE(SUM(CASE WHEN json_valid(payload_json) AND LOWER(TRIM(COALESCE(
          NULLIF(json_extract(payload_json, '$.settings.voiceGender'), ''),
          NULLIF(json_extract(payload_json, '$.settings.companionGender'), ''),
          NULLIF(json_extract(payload_json, '$.voiceGender'), ''),
          NULLIF(json_extract(payload_json, '$.companionGender'), ''),
          NULLIF(json_extract(payload_json, '$.profile.voiceGender'), ''),
          NULLIF(json_extract(payload_json, '$.profile.companionGender'), ''),
          ''
        ))) = 'male' THEN 1 ELSE 0 END), 0) AS voice_male,
        COALESCE(SUM(CASE WHEN json_valid(payload_json) AND LOWER(TRIM(COALESCE(
          NULLIF(json_extract(payload_json, '$.settings.voiceGender'), ''),
          NULLIF(json_extract(payload_json, '$.settings.companionGender'), ''),
          NULLIF(json_extract(payload_json, '$.voiceGender'), ''),
          NULLIF(json_extract(payload_json, '$.companionGender'), ''),
          NULLIF(json_extract(payload_json, '$.profile.voiceGender'), ''),
          NULLIF(json_extract(payload_json, '$.profile.companionGender'), ''),
          ''
        ))) = 'female' THEN 1 ELSE 0 END), 0) AS voice_female,
        COALESCE(SUM(CASE WHEN json_valid(payload_json) AND (
          (json_type(payload_json, '$.studyNotebooks') = 'array' AND json_array_length(payload_json, '$.studyNotebooks') > 0)
          OR (json_type(payload_json, '$.study.notebooks') = 'array' AND json_array_length(payload_json, '$.study.notebooks') > 0)
        ) THEN 1 ELSE 0 END), 0) AS study_users,
        COALESCE(SUM(CASE WHEN json_valid(payload_json) THEN
          CASE WHEN json_type(payload_json, '$.printable') = 'object'
            AND EXISTS (SELECT 1 FROM json_each(payload_json, '$.printable'))
          THEN 1 ELSE 0 END
        ELSE 0 END), 0) AS printable_users
       FROM user_states`,
    ).first();
    const totalSynced = Number(totalsRow?.total_synced || 0);
    const voiceMale = Number(totalsRow?.voice_male || 0);
    const voiceFemale = Number(totalsRow?.voice_female || 0);
    users.totalSynced = totalSynced;
    users.voiceGenderPref = {
      female: voiceFemale,
      male: voiceMale,
      unset: Math.max(0, totalSynced - voiceMale - voiceFemale),
    };
    users.studyUsers = Number(totalsRow?.study_users || 0);
    users.printableUsers = Number(totalsRow?.printable_users || 0);

    const [langRes, countryRes, cityRes] = typeof env.DB.batch === 'function'
      ? await env.DB.batch([
        env.DB.prepare("SELECT COALESCE(NULLIF(LOWER(TRIM(lang)), ''), 'ar') AS lang, COUNT(*) AS cnt FROM user_states GROUP BY COALESCE(NULLIF(LOWER(TRIM(lang)), ''), 'ar')"),
        env.DB.prepare("SELECT UPPER(TRIM(country_code)) AS country_code, COUNT(*) AS cnt FROM user_states WHERE TRIM(COALESCE(country_code, '')) != '' GROUP BY UPPER(TRIM(country_code)) ORDER BY cnt DESC, country_code ASC LIMIT 10"),
        env.DB.prepare("SELECT TRIM(city) AS city, COUNT(*) AS cnt FROM user_states WHERE TRIM(COALESCE(city, '')) != '' GROUP BY TRIM(city) ORDER BY cnt DESC, city ASC LIMIT 10"),
      ])
      : [
        await env.DB.prepare("SELECT COALESCE(NULLIF(LOWER(TRIM(lang)), ''), 'ar') AS lang, COUNT(*) AS cnt FROM user_states GROUP BY COALESCE(NULLIF(LOWER(TRIM(lang)), ''), 'ar')").all(),
        await env.DB.prepare("SELECT UPPER(TRIM(country_code)) AS country_code, COUNT(*) AS cnt FROM user_states WHERE TRIM(COALESCE(country_code, '')) != '' GROUP BY UPPER(TRIM(country_code)) ORDER BY cnt DESC, country_code ASC LIMIT 10").all(),
        await env.DB.prepare("SELECT TRIM(city) AS city, COUNT(*) AS cnt FROM user_states WHERE TRIM(COALESCE(city, '')) != '' GROUP BY TRIM(city) ORDER BY cnt DESC, city ASC LIMIT 10").all(),
      ];
    for (const r of (langRes?.results || [])) {
      const l = String(r.lang || 'ar').slice(0, 8);
      users.byLang[l] = (users.byLang[l] || 0) + Number(r.cnt || 0);
    }
    users.topCountries = (countryRes?.results || []).map(r => ({
      countryCode: String(r.country_code || '').slice(0, 4),
      count: Number(r.cnt || 0),
    }));
    users.topCities = (cityRes?.results || []).map(r => ({
      city: String(r.city || '').slice(0, 60),
      count: Number(r.cnt || 0),
    }));
  } catch { /* non-fatal aggregation fallback */ }

  const emotionPulse = {};
  try {
    const eRes = await env.DB.prepare(
      "SELECT LOWER(TRIM(COALESCE(NULLIF(emotion, ''), 'steady'))) AS emotion, COUNT(*) AS cnt FROM emotional_checkins GROUP BY LOWER(TRIM(COALESCE(NULLIF(emotion, ''), 'steady')))",
    ).all();
    for (const row of (eRes?.results || [])) {
      const em = String(row.emotion || 'steady').slice(0, 24);
      if (em) emotionPulse[em] = Number(row.cnt || 0);
    }
  } catch { /* non-fatal */ }

  let aiRequestsToday = 0;
  try {
    const todayUtc = new Date().toISOString().slice(0, 10);
    const aiRow = await env.DB.prepare(
      'SELECT COALESCE(SUM(req_count), 0) AS total FROM ai_usage_daily WHERE day_key = ?',
    ).bind(todayUtc).first();
    aiRequestsToday = Number(aiRow?.total || 0);
  } catch { /* non-fatal */ }

  return jsonAdmin(request, env, {
    ok: true,
    total,
    categories,
    topThemes,
    recent: recentSummary.recent,
    overview: {
      avgRating: agg.avgRating,
      ratedCount: agg.ratedCount,
      sentimentBreakdown,
      users,
      emotionPulse,
      aiRequestsToday,
    },
  });
}

export function telemetryFields(input) {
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
  const text = (value, limit) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');
  const version = text(input.appVersion, 32);
  const sessionId = text(input.sessionId, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    displayName: text(input.displayName, 64),
    countryCode: text(input.countryCode, 8).toUpperCase().replace(/[^A-Z0-9-]/g, ''),
    sectionSeconds,
    ...(Object.keys(sectionDeltaSeconds).length ? { sectionDeltaSeconds } : {}),
    ...(sessionId ? { sessionId } : {}),
    isOnline: input.isOnline === true,
    platform: ['web', 'android', 'ios', 'windows'].includes(input.platform) ? input.platform : 'web',
    appVersion: /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(version) ? version : 'unknown',
    lang: input.lang === 'en' ? 'en' : 'ar',
  };
}

export async function developerOverview(request, env) {
  const token = String(env.BLOOMDAY_ADMIN_TOKEN || '').trim();
  if (!token || !safeEqual(token, extractAdminToken(request))) return jsonAdmin(request, env, { ok: false, error: 'Unauthorized' }, 401);
  await ensureExtendedSchema(env.DB);
  const reqUrl = new URL(request.url, 'https://localhost');
  const rawOffset = Number(reqUrl.searchParams.get('offset'));
  const rawLimit = Number(reqUrl.searchParams.get('limit'));
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.trunc(rawOffset) : 0;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(250, Math.trunc(rawLimit)) : 250;
  const cutoff = Date.now() - 360000;

  // Full-table SQL aggregates (zero 250-user / 500-complaint truncation).
  const totalsSql = `SELECT COUNT(*) AS total_users,
    COALESCE(SUM(CASE WHEN last_active_at >= ? AND COALESCE(is_online, 1) = 1 THEN 1 ELSE 0 END), 0) AS online_now,
    COALESCE(SUM(CASE WHEN json_valid(section_seconds_json)
      THEN COALESCE(CAST(json_extract(section_seconds_json, '$.study') AS INTEGER), 0)
      ELSE 0 END), 0) AS study_seconds
    FROM developer_telemetry`;
  const countrySql = `SELECT COALESCE(NULLIF(UPPER(TRIM(country_code)), ''), 'unknown') AS country_code,
    COUNT(*) AS cnt FROM developer_telemetry
    GROUP BY COALESCE(NULLIF(UPPER(TRIM(country_code)), ''), 'unknown')
    ORDER BY cnt DESC, country_code ASC`;
  const sectionsSql = `SELECT j.key AS section,
    COALESCE(SUM(CASE WHEN CAST(j.value AS INTEGER) > 0 THEN CAST(j.value AS INTEGER) ELSE 0 END), 0) AS total_seconds
    FROM developer_telemetry,
         json_each(CASE WHEN json_valid(section_seconds_json) THEN section_seconds_json ELSE '{}' END) AS j
    WHERE typeof(j.value) IN ('integer', 'real')
    GROUP BY j.key`;
  const usersSql = `SELECT short_id, display_name, country_code, section_seconds_json,
    last_active_at, is_online, platform, app_version, lang FROM developer_telemetry ORDER BY last_active_at DESC LIMIT ? OFFSET ?`;

  let totalsRow = null;
  let countryRows = [];
  let sectionRows = null;
  let recentRows = [];

  if (typeof env.DB.batch === 'function') {
    try {
      const [totRes, cRes, sRes, uRes] = await env.DB.batch([
        env.DB.prepare(totalsSql).bind(cutoff),
        env.DB.prepare(countrySql),
        env.DB.prepare(sectionsSql),
        env.DB.prepare(usersSql).bind(limit, offset),
      ]);
      totalsRow = totRes?.results?.[0] ?? null;
      countryRows = cRes?.results || [];
      sectionRows = sRes?.results || [];
      recentRows = uRes?.results || [];
    } catch {
      totalsRow = await env.DB.prepare(totalsSql).bind(cutoff).first().catch(() => null);
      countryRows = (await env.DB.prepare(countrySql).all().catch(() => ({ results: [] })))?.results || [];
      sectionRows = (await env.DB.prepare(sectionsSql).all().catch(() => null))?.results ?? null;
      recentRows = (await env.DB.prepare(usersSql).bind(limit, offset).all().catch(() => ({ results: [] })))?.results || [];
    }
  } else {
    totalsRow = await env.DB.prepare(totalsSql).bind(cutoff).first().catch(() => null);
    countryRows = (await env.DB.prepare(countrySql).all().catch(() => ({ results: [] })))?.results || [];
    sectionRows = (await env.DB.prepare(sectionsSql).all().catch(() => null))?.results ?? null;
    recentRows = (await env.DB.prepare(usersSql).bind(limit, offset).all().catch(() => ({ results: [] })))?.results || [];
  }

  const byCountry = Object.create(null);
  for (const r of countryRows) {
    const country = String(r.country_code || 'unknown');
    byCountry[country] = Number(r.cnt || 0);
  }

  const aggregateSectionSeconds = {};
  if (Array.isArray(sectionRows)) {
    for (const r of sectionRows) {
      const key = String(r.section || '');
      if (!ALLOWED_TELEMETRY_SECTIONS.has(key)) continue;
      aggregateSectionSeconds[key] = Math.max(0, Math.trunc(Number(r.total_seconds || 0)));
    }
  } else {
    // Fallback for SQLite mocks without json_each: scan section JSON only (no LIMIT 250).
    const allSecs = await env.DB.prepare('SELECT section_seconds_json FROM developer_telemetry').all().catch(() => ({ results: [] }));
    for (const row of (allSecs?.results || [])) {
      const parsed = parseJsonSafe(row.section_seconds_json, {});
      for (const key of ALLOWED_TELEMETRY_SECTIONS) {
        const val = parsed?.[key];
        if (Number.isFinite(val) && val > 0) {
          aggregateSectionSeconds[key] = (aggregateSectionSeconds[key] || 0) + Math.min(2147483647, Math.trunc(val));
        }
      }
    }
  }

  // Strictly scoped user rows: Name, Sync ID, Country, Language, Active status, per-section durations.
  // Never returns chat messages, cycle data, private notes, or raw sync_id_hash.
  const users = recentRows.map(row => {
    const fields = telemetryFields({
      displayName: row.display_name,
      countryCode: row.country_code,
      sectionSeconds: parseJsonSafe(row.section_seconds_json, {}),
      platform: row.platform,
      appVersion: row.app_version,
      lang: row.lang,
    });
    return {
      shortId: row.short_id,
      displayName: fields.displayName,
      countryCode: fields.countryCode,
      sectionSeconds: fields.sectionSeconds,
      onlineNow: Number(row.last_active_at || 0) >= cutoff && Number(row.is_online ?? 1) === 1,
      lastActiveAt: Number(row.last_active_at || 0),
      platform: fields.platform,
      appVersion: fields.appVersion,
      lang: fields.lang,
    };
  });

  const fbAgg = await queryFeedbackAggregates(env.DB);
  const totalUsers = totalsRow ? Number(totalsRow.total_users || 0) : users.length;
  const onlineNow = totalsRow ? Number(totalsRow.online_now || 0) : users.filter(u => u.onlineNow).length;
  const totalStudySeconds = Number(aggregateSectionSeconds.study ?? totalsRow?.study_seconds ?? 0);

  return jsonAdmin(
    request,
    env,
    {
      ok: true,
      totalUsers,
      onlineNow,
      offset,
      limit,
      hasMore: offset + users.length < totalUsers,
      usersTruncated: totalUsers > users.length,
      byCountry,
      totalStudySeconds,
      aggregateSectionSeconds,
      feedbackSummary: {
        total: fbAgg.total,
        ratedCount: fbAgg.ratedCount,
        avgRating: fbAgg.avgRating,
        byCategory: fbAgg.byCategory,
      },
      users,
    },
    200,
    { 'Cache-Control': 'private, no-store' },
  );
}
