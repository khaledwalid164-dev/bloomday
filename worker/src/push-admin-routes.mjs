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
} from './webpush.mjs';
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
  'syncId', 'displayName', 'countryCode', 'sectionSeconds', 'isOnline', 'platform', 'appVersion', 'lang',
]);

export function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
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

export async function handleGetUnderstanding(url, env) {
  const syncId = String(url.searchParams.get('id') || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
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
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);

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
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);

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

export async function handlePushTest(request, env) {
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

export async function handleAdminFeedbackSummary(request, env) {
  const configured = String(env.BLOOMDAY_ADMIN_TOKEN || '').trim();
  const provided = extractAdminToken(request);
  if (!configured || !safeEqual(configured, provided)) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  const res = await env.DB.prepare(
    'SELECT id, lang, category, themes_json, message, created_at FROM feedback_items ORDER BY created_at DESC LIMIT 500',
  ).all();
  const rows = res?.results || [];
  const summary = summarizeFeedbackRows(rows);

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
    const uRes = await env.DB.prepare(
      'SELECT lang, country_code, city, payload_json FROM user_states LIMIT 250',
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
      const rawPayload = typeof u.payload_json === 'string' ? u.payload_json : '';
      const needsParse = rawPayload.includes('voiceGender')
        || rawPayload.includes('companionGender')
        || rawPayload.includes('studyNotebooks')
        || rawPayload.includes('study')
        || rawPayload.includes('printable');
      const state = needsParse ? parseJsonSafe(rawPayload, null) : null;
      if (state && typeof state === 'object') {
        const vg = String(
          state.settings?.voiceGender
          || state.settings?.companionGender
          || state.voiceGender
          || state.companionGender
          || state.profile?.voiceGender
          || state.profile?.companionGender
          || '',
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
      'SELECT emotion FROM emotional_checkins ORDER BY created_at DESC LIMIT 500',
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
      'SELECT COALESCE(SUM(req_count), 0) AS total FROM ai_usage_daily WHERE day_key = ?',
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
  const text = (value, limit) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');
  const version = text(input.appVersion, 32);
  return {
    displayName: text(input.displayName, 64),
    countryCode: text(input.countryCode, 8).toUpperCase().replace(/[^A-Z0-9-]/g, ''),
    sectionSeconds,
    isOnline: input.isOnline === true,
    platform: ['web', 'android', 'ios', 'windows'].includes(input.platform) ? input.platform : 'web',
    appVersion: /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(version) ? version : 'unknown',
    lang: input.lang === 'en' ? 'en' : 'ar',
  };
}

export async function developerOverview(request, env) {
  const token = String(env.BLOOMDAY_ADMIN_TOKEN || '').trim();
  if (!token || !safeEqual(token, extractAdminToken(request))) return json({ ok: false, error: 'Unauthorized' }, 401);
  await ensureExtendedSchema(env.DB);
  const { results } = await env.DB.prepare(
    `SELECT short_id, display_name, country_code, section_seconds_json,
     last_active_at, platform, app_version, lang FROM developer_telemetry ORDER BY last_active_at DESC LIMIT 250`,
  ).all();
  const cutoff = Date.now() - 180000;
  const byCountry = Object.create(null);
  const aggregateSectionSeconds = {};
  const users = results.map(row => {
    const fields = telemetryFields({
      displayName: row.display_name,
      countryCode: row.country_code,
      sectionSeconds: parseJsonSafe(row.section_seconds_json, {}),
      platform: row.platform,
      appVersion: row.app_version,
      lang: row.lang,
    });
    const country = fields.countryCode || 'unknown';
    byCountry[country] = (byCountry[country] || 0) + 1;
    for (const [key, seconds] of Object.entries(fields.sectionSeconds)) {
      aggregateSectionSeconds[key] = (aggregateSectionSeconds[key] || 0) + seconds;
    }
    return {
      shortId: row.short_id,
      displayName: fields.displayName,
      countryCode: fields.countryCode,
      sectionSeconds: fields.sectionSeconds,
      onlineNow: row.last_active_at >= cutoff,
      lastActiveAt: row.last_active_at,
      platform: fields.platform,
      appVersion: fields.appVersion,
      lang: fields.lang,
    };
  });
  return json(
    {
      ok: true,
      totalUsers: users.length,
      onlineNow: users.filter(u => u.onlineNow).length,
      byCountry,
      aggregateSectionSeconds,
      users,
    },
    200,
    { 'Cache-Control': 'private, no-store' },
  );
}
