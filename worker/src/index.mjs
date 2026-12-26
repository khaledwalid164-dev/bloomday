// BloomDay v5.2 Cloudflare Worker + D1 + Cron backend ($0 free-tier friendly).
// Public routes: /api/health, /api/weather, /api/geocode, /api/sync/push, /api/sync/pull,
//   /api/ai, /api/transcribe, /api/tts, /api/study/analyze, /api/study/ask, /api/feedback,
//   /api/profile/understanding, /api/profile/understanding/forget,
//   /api/checkins/emotion, /api/push/vapid-public-key, /api/push/subscribe,
//   /api/push/unsubscribe, /api/push/test
// Owner-only fail-closed route: /api/admin/feedback-summary
// Cron trigger (*/15 * * * *): dispatches due reminders & proactive check-ins.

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
  composeProactiveNudge,
  sanitizeUntrustedPromptText,
  filterUnauthorizedCycleActions
} from './ai-engine.mjs';
import {
  sendWebPushNotification,
  sendTelegramNotification
} from './webpush.mjs';

const MAX_SYNC_BYTES = 512 * 1024;
const MAX_PROMPT_CHARS = 8 * 1024;
const MAX_FEEDBACK_CHARS = 2 * 1024;
const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const MAX_STUDY_JSON_CHARS = 9 * 1024 * 1024;
const DAILY_AI_LIMIT = 120;
const ALLOWED_FEEDBACK_SURFACES = new Set(['general', 'chat', 'study', 'print', 'weather', 'cycle', 'voice', 'timeline']);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function stripUnsafeKeys(val, depth = 0) {
  if (val === null || typeof val !== 'object') return val;
  if (depth >= 12) return Array.isArray(val) ? [] : {};
  if (Array.isArray(val)) return val.map(item => stripUnsafeKeys(item, depth + 1));
  if (val instanceof Date) return Number.isFinite(val.getTime()) ? val.toISOString() : null;
  const out = {};
  for (const key of Object.keys(val)) {
    if (UNSAFE_KEYS.has(key)) continue;
    out[key] = stripUnsafeKeys(val[key], depth + 1);
  }
  return out;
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
    'X-Frame-Options': 'DENY'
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

async function handleWeather(url) {
  const rawLat = url.searchParams.get('lat');
  const rawLon = url.searchParams.get('lon');
  if (rawLat === null || rawLon === null || rawLat.trim() === '' || rawLon.trim() === '') {
    return json({ ok: false, error: 'Missing lat/lon coordinates' }, 400);
  }
  const safeLat = Number(rawLat);
  const safeLon = Number(rawLon);
  if (!Number.isFinite(safeLat) || !Number.isFinite(safeLon) || safeLat < -90 || safeLat > 90 || safeLon < -180 || safeLon > 180) {
    return json({ ok: false, error: 'Invalid lat/lon coordinates' }, 400);
  }
  const reqTz = String(url.searchParams.get('tz') || 'auto').trim();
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
}

async function handleGeocode(url) {
  const q = String(url.searchParams.get('q') || '').trim();
  if (q.length < 2) {
    return json({ ok: false, error: 'Query must be at least 2 characters' }, 400);
  }
  const cc = String(url.searchParams.get('cc') || '').trim().toUpperCase().slice(0, 2);
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ar';
  const apiUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=15&language=${lang}&format=json`;
  try {
    const data = await fetchJsonWithTimeout(apiUrl, 8000);
    let list = Array.isArray(data?.results) ? data.results : [];
    if (cc) {
      const filtered = list.filter(c => String(c.country_code || '').toUpperCase() === cc);
      if (filtered.length) list = filtered;
    }
    const results = list.slice(0, 10).map(c => ({
      name: c.name || q,
      admin1: c.admin1 || '',
      countryCode: String(c.country_code || cc || '').toUpperCase(),
      lat: Number(c.latitude),
      lon: Number(c.longitude),
      tz: c.timezone || 'UTC'
    }));
    return json({ ok: true, results }, 200, { 'Cache-Control': 'public, max-age=3600' });
  } catch {
    return json({ ok: false, error: 'Geocoding upstream unavailable' }, 502);
  }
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

function localTimeParts(tz, nowDate = new Date()) {
  let safeTz = 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC' }).format(nowDate);
    safeTz = tz || 'UTC';
  } catch { safeTz = 'UTC'; }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(nowDate);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const h = Number(map.hour) === 24 ? 0 : Number(map.hour || 0);
  const mi = Number(map.minute || 0);
  return {
    dayKey: `${map.year}-${map.month}-${map.day}`,
    h,
    mi,
    totalMin: h * 60 + mi
  };
}

function parseHHMM(str, fallbackMin) {
  const m = String(str || '').match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return fallbackMin;
  return Number(m[1]) * 60 + Number(m[2]);
}

function isWithinQuietHours(nowMin, quietStartStr, quietEndStr) {
  const qs = parseHHMM(quietStartStr, 23 * 60);
  const qe = parseHHMM(quietEndStr, 7 * 60 + 30);
  if (qs === qe) return false;
  if (qs < qe) return nowMin >= qs && nowMin < qe;
  return nowMin >= qs || nowMin < qe;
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

async function handleSyncPush(request, env) {
  let raw = '';
  try { raw = await request.text(); } catch { return json({ ok: false, error: 'Bad body' }, 400); }
  if (new TextEncoder().encode(raw).byteLength > MAX_SYNC_BYTES) {
    return json({ ok: false, error: 'Payload too large (max 512 KB)' }, 413);
  }
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const syncId = String(body?.syncId || '').trim();
  const state = body?.state;
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  if (!state || typeof state !== 'object') return json({ ok: false, error: 'State object required' }, 400);

  const hash = await hashSyncId(syncId);
  const incomingUpdatedAt = Number(state.updatedAt || Date.now());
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
  const payloadJson = JSON.stringify(stateForDb);
  const lang = String(state.lang || 'ar').slice(0, 8);
  const countryCode = String(state.profile?.countryCode || '').slice(0, 8);
  const city = String(state.profile?.city || '').slice(0, 80);
  const cityDisplay = String(state.profile?.cityDisplay || state.profile?.city || '').slice(0, 80);
  const tz = String(state.profile?.tz || 'UTC').slice(0, 60);

  const existing = await env.DB.prepare(
    'SELECT revision, updated_at FROM user_states WHERE sync_id_hash = ?'
  ).bind(hash).first();

  if (existing && incomingUpdatedAt < Number(existing.updated_at || 0)) {
    return json({ ok: true, ignored: true, revision: Number(existing.revision || 1), updatedAt: Number(existing.updated_at) });
  }

  const nextRev = existing ? Number(existing.revision || 1) + 1 : 1;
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

  // Keep user_understanding & push_subscriptions synced cleanly
  try {
    const curU = await env.DB.prepare(
      'SELECT * FROM user_understanding WHERE sync_id_hash = ?'
    ).bind(hash).first();
    const mergedU = mergeUnderstandingProfile(curU, { state });
    await upsertUnderstanding(env.DB, hash, mergedU);

    if (Array.isArray(state.reminders) || state.pushSettings) {
      const ps = state.pushSettings && typeof state.pushSettings === 'object' ? state.pushSettings : null;
      if (ps) {
        const proVal = ps.proactiveEnabled === false ? 0 : 1;
        const qs = String(ps.quietStart || '23:00').slice(0, 5);
        const qe = String(ps.quietEnd || '07:30').slice(0, 5);
        if (Array.isArray(state.reminders)) {
          await env.DB.prepare(
            `UPDATE push_subscriptions
             SET tz = ?, lang = ?, city = ?, reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
             WHERE sync_id_hash = ?`
          ).bind(tz, lang, cityDisplay, JSON.stringify(state.reminders.slice(0, 20)), proVal, qs, qe, Date.now(), hash).run();
        } else {
          await env.DB.prepare(
            `UPDATE push_subscriptions
             SET tz = ?, lang = ?, city = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
             WHERE sync_id_hash = ?`
          ).bind(tz, lang, cityDisplay, proVal, qs, qe, Date.now(), hash).run();
        }
      } else if (Array.isArray(state.reminders)) {
        await env.DB.prepare(
          `UPDATE push_subscriptions
           SET tz = ?, lang = ?, city = ?, reminders_json = ?, updated_at = ?
           WHERE sync_id_hash = ?`
        ).bind(tz, lang, cityDisplay, JSON.stringify(state.reminders.slice(0, 20)), Date.now(), hash).run();
      }
    }
  } catch { /* non-fatal secondary sync */ }

  return json({ ok: true, revision: nextRev, updatedAt: incomingUpdatedAt });
}

async function handleSyncPull(url, env) {
  const syncId = String(url.searchParams.get('id') || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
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
    updatedAt: Number(row.updated_at || 0)
  });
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

  if (env.DB && isValidSyncIdFormat(syncId)) {
    hash = await hashSyncId(syncId);
    const dayKey = new Date().toISOString().slice(0, 10);
    const q = await env.DB.prepare(
      'SELECT req_count FROM ai_usage_daily WHERE day_key = ? AND sync_id_hash = ?'
    ).bind(dayKey, hash).first();
    const count = Number(q?.req_count || 0);
    if (count >= DAILY_AI_LIMIT) {
      return json({ ok: true, text: buildLocalAiFallback(context, prompt, lang), source: 'quota-fallback', actions: [] });
    }
    await env.DB.prepare(
      `INSERT INTO ai_usage_daily (day_key, sync_id_hash, req_count) VALUES (?, ?, 1)
       ON CONFLICT(day_key, sync_id_hash) DO UPDATE SET req_count = req_count + 1`
    ).bind(dayKey, hash).run();

    understanding = await env.DB.prepare(
      'SELECT * FROM user_understanding WHERE sync_id_hash = ?'
    ).bind(hash).first();
    const emoRes = await env.DB.prepare(
      'SELECT day_key, emotion, intensity, energy, created_at FROM emotional_checkins WHERE sync_id_hash = ? ORDER BY created_at DESC LIMIT 7'
    ).bind(hash).all();
    recentEmotions = emoRes?.results || [];
  }

  const live = await callFreeAiCascade({
    prompt,
    context,
    understanding,
    recentEmotions,
    lang,
    mode,
    companionGender,
    voiceGender,
    env
  });
  const heuristic = detectEmotionAndInsights(prompt, lang);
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

  const safeLang = lang === 'ar' || lang === 'en' ? lang : 'auto';
  const result = await transcribeAudioCascade({
    audioBytes,
    mimeType,
    filename,
    lang: safeLang,
    dialect,
    env
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error || 'Transcription failed' }, 502);
  }
  return json({ ok: true, text: result.text, source: result.source });
}

async function handleTts(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const text = String(body?.text || '').trim();
  if (!text) return json({ ok: false, error: 'Text required' }, 400);
  if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY) {
    return json({ ok: false, error: 'TTS not configured' }, 503);
  }
  const gender = String(body?.gender || 'female').trim().toLowerCase() === 'male' ? 'male' : 'female';
  const voiceName = String(body?.voiceName || '').trim();
  const lang = body?.lang === 'en' ? 'en' : 'ar';
  const result = await synthesizeSpeechCascade({ text, gender, voiceName, lang, env });
  if (!result.ok) {
    return json({ ok: false, error: result.error || 'TTS synthesis failed' }, 502);
  }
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
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 0 && contentLength > MAX_STUDY_JSON_CHARS) {
    return { errorResponse: json({ ok: false, error: 'Study payload too large (max 9 MB JSON)' }, 413) };
  }
  let raw = '';
  try { raw = await request.text(); } catch { return { errorResponse: json({ ok: false, error: 'Bad body' }, 400) }; }
  if (raw.length > MAX_STUDY_JSON_CHARS) {
    return { errorResponse: json({ ok: false, error: 'Study payload too large (max 9 MB JSON)' }, 413) };
  }
  let body;
  try { body = JSON.parse(raw); } catch { return { errorResponse: json({ ok: false, error: 'Invalid JSON' }, 400) }; }

  if (!Array.isArray(body?.sources) || body.sources.length === 0) {
    return { errorResponse: json({ ok: false, error: 'Non-empty sources array required' }, 400) };
  }
  if (body.sources.length > STUDY_MAX_SOURCES) {
    return { errorResponse: json({ ok: false, error: `Maximum ${STUDY_MAX_SOURCES} study sources allowed` }, 400) };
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
        return { errorResponse: json({ ok: false, error: 'Total study files exceed 6 MB limit' }, 413) };
      }
      let cleanB64 = src.dataBase64.trim();
      const du = cleanB64.match(/^data:[^;,]+;base64,(.*)$/is);
      if (du) cleanB64 = du[1].trim();
      cleanB64 = cleanB64.replace(/\s+/g, '');
      normalized.push({ kind, title, mimeType, dataBase64: cleanB64 });
    } else if (kind === 'text') {
      const text = sanitizeUntrustedPromptText(String(src.text ?? src.content ?? '')).trim().slice(0, 12000);
      if (!text) {
        return { errorResponse: json({ ok: false, error: 'Empty text study source' }, 400) };
      }
      normalized.push({ kind: 'text', title, text });
    } else {
      return { errorResponse: json({ ok: false, error: `Unsupported source kind: ${kind}` }, 400) };
    }
  }

  return { body, sources: normalized };
}

async function consumeDailyAiQuota(env, syncId) {
  if (!env.DB || !isValidSyncIdFormat(syncId)) return { allowed: true };
  const hash = await hashSyncId(syncId);
  const dayKey = new Date().toISOString().slice(0, 10);
  const q = await env.DB.prepare(
    'SELECT req_count FROM ai_usage_daily WHERE day_key = ? AND sync_id_hash = ?'
  ).bind(dayKey, hash).first();
  if (Number(q?.req_count || 0) >= DAILY_AI_LIMIT) return { allowed: false };
  await env.DB.prepare(
    `INSERT INTO ai_usage_daily (day_key, sync_id_hash, req_count) VALUES (?, ?, 1)
     ON CONFLICT(day_key, sync_id_hash) DO UPDATE SET req_count = req_count + 1`
  ).bind(dayKey, hash).run();
  return { allowed: true };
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

  const result = await analyzeStudyMaterialsCascade({
    sources,
    goal,
    userContext,
    lang,
    companionGender,
    env
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error || 'Study analysis failed' }, 502);
  }
  return json({ ok: true, analysis: result.analysis, source: result.source });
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

  const result = await askStudyGroundedCascade({
    sources,
    question,
    history,
    userContext,
    lang,
    companionGender,
    env
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error || 'Study Q&A failed' }, 502);
  }
  return json({
    ok: true,
    answer: result.answer,
    citations: result.citations,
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
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const syncId = String(body?.syncId || '').trim();
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);

  const tz = String(body?.tz || 'UTC').slice(0, 60);
  const lang = body?.lang === 'en' ? 'en' : 'ar';
  const city = String(body?.city || '').slice(0, 80);
  const remindersJson = JSON.stringify(Array.isArray(body?.reminders) ? body.reminders.slice(0, 20) : []);
  const proactiveEnabled = body?.proactiveEnabled === false ? 0 : 1;
  const quietStart = String(body?.quietStart || '23:00').slice(0, 5);
  const quietEnd = String(body?.quietEnd || '07:30').slice(0, 5);

  if (body?.updatePreferencesOnly === true) {
    await env.DB.prepare(
      `UPDATE push_subscriptions
       SET tz = ?, lang = ?, city = ?, reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
       WHERE sync_id_hash = ?`
    ).bind(tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, Date.now(), hash).run();
    return json({ ok: true, updated: true, channel: 'preferences' });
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
    return json({ ok: true, id, channel: mergedChannel });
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
    return json({ ok: true, id: existingAny.id, channel: mergedChannel });
  }

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO push_subscriptions
      (id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
     VALUES (?, ?, 'telegram', '', '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, hash, telegramChatId, tz, lang, city, remindersJson, proactiveEnabled, quietStart, quietEnd, now).run();
  return json({ ok: true, id, channel: 'telegram' });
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
          vapidSubject: env.VAPID_SUBJECT || 'mailto:bloomday@khaled.app'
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

export async function runDueNudges(env, { now = new Date(), fetchImpl = fetch } = {}) {
  if (!env?.DB) return { checked: 0, sent: 0 };
  const subsRes = await env.DB.prepare(
    'SELECT * FROM push_subscriptions ORDER BY updated_at DESC LIMIT 200'
  ).all();
  const subs = subsRes?.results || [];
  let sent = 0;

  for (const s of subs) {
    const { dayKey, h, totalMin } = localTimeParts(s.tz || 'UTC', now);
    if (isWithinQuietHours(totalMin, s.quiet_start || '23:00', s.quiet_end || '07:30')) continue;

    const u = await env.DB.prepare(
      'SELECT display_name, emotional_baseline FROM user_understanding WHERE sync_id_hash = ?'
    ).bind(s.sync_id_hash).first();
    const reminders = parseJsonSafe(s.reminders_json, []);
    const candidates = [];

    for (const rem of (Array.isArray(reminders) ? reminders : [])) {
      if (!rem || !rem.enabled || !rem.time) continue;
      const rMin = parseHHMM(rem.time, -999);
      if (rMin >= 0 && totalMin >= rMin && totalMin - rMin < 15) {
        const title = rem.label?.[s.lang] || rem.title || '';
        const kind = rem.id === 'morning' ? 'morning' : rem.id === 'evening' ? 'evening' : 'reminder';
        candidates.push({ key: `rem:${rem.id}`, kind, reminderTitle: title });
      }
    }

    if (Number(s.proactive_enabled) === 1 && h === 15 && totalMin >= 15 * 60 && totalMin < 15 * 60 + 15) {
      candidates.push({ key: 'proactive:care15', kind: 'care', reminderTitle: '' });
    }

    for (const c of candidates) {
      const exists = await env.DB.prepare(
        'SELECT id FROM proactive_nudges WHERE sync_id_hash = ? AND nudge_key = ? AND scheduled_day = ?'
      ).bind(s.sync_id_hash, c.key, dayKey).first();
      if (exists) continue;

      const msg = composeProactiveNudge({
        name: u?.display_name || '',
        lang: s.lang || 'ar',
        city: s.city || '',
        kind: c.kind,
        reminderTitle: c.reminderTitle,
        emotionalBaseline: u?.emotional_baseline || 'steady'
      });

      const payload = JSON.stringify({
        title: msg.title,
        body: msg.body,
        tag: `bloomday-${c.key}`,
        url: './?open=ai'
      });

      let deliveredChannel = '';
      if (s.endpoint && s.p256dh && s.auth && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
        const r = await sendWebPushNotification(
          { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth },
          payload,
          {
            vapidPublicKey: env.VAPID_PUBLIC_KEY,
            vapidPrivateKeyJwk: env.VAPID_PRIVATE_KEY,
            vapidSubject: env.VAPID_SUBJECT || 'mailto:bloomday@khaled.app',
            fetchImpl
          }
        );
        if (r.ok) deliveredChannel = 'webpush';
        if (r.gone) {
          await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id).run();
        }
      }
      if (s.telegram_chat_id && env.TELEGRAM_BOT_TOKEN) {
        const r = await sendTelegramNotification({
          botToken: env.TELEGRAM_BOT_TOKEN,
          chatId: s.telegram_chat_id,
          title: msg.title,
          body: msg.body,
          fetchImpl
        });
        if (r.ok) deliveredChannel = deliveredChannel ? 'both' : 'telegram';
      }

      if (deliveredChannel) {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO proactive_nudges (id, sync_id_hash, nudge_key, channel, title, body, scheduled_day, sent_at, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sent')`
        ).bind(crypto.randomUUID(), s.sync_id_hash, c.key, deliveredChannel, msg.title, msg.body, dayKey, now.getTime()).run();
        sent++;
      }
    }
  }
  return { checked: subs.length, sent };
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
    version: '5.2.0',
    minNativeVersionCode: 520,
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
  if (env.OTA_MANIFEST_JSON) {
    const parsed = parseJsonSafe(env.OTA_MANIFEST_JSON, null);
    if (parsed && typeof parsed === 'object') return json(parsed, 200, noStore);
  }
  if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
    try {
      const origin = new URL(request.url).origin;
      const assetRes = await env.ASSETS.fetch(new Request(`${origin}/ota/manifest.json`, { method: 'GET' }));
      if (assetRes && assetRes.ok) {
        const parsed = await assetRes.json().catch(() => null);
        if (parsed && typeof parsed === 'object') return json(parsed, 200, noStore);
      }
    } catch { /* fallback below */ }
  }
  return json(fallback, 200, noStore);
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    const url = new URL(request.url);
    const { pathname } = url;

    try {
      if (request.method === 'GET' && pathname === '/api/health') {
        return json({
          ok: true,
          service: 'bloomday',
          version: '5.2',
          db: Boolean(env.DB),
          pushConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
          telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN),
          voiceConfigured: Boolean(env.GROQ_API_KEY || env.GEMINI_API_KEY),
          ttsConfigured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY),
          studyConfigured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY),
          notebookLmBridge: true,
          otaConfigured: true,
          securityHardened: true,
          longContextTurns: 24,
          studyClassification: true,
          aiProviders: listConfiguredAiProviders(env)
        });
      }
      if (request.method === 'GET' && pathname === '/api/ota/manifest') return await handleOtaManifest(request, env);
      if (request.method === 'GET' && pathname === '/api/weather') return await handleWeather(url);
      if (request.method === 'GET' && pathname === '/api/geocode') return await handleGeocode(url);
      if (request.method === 'POST' && pathname === '/api/sync/push') return await handleSyncPush(request, env);
      if (request.method === 'GET' && pathname === '/api/sync/pull') return await handleSyncPull(url, env);
      if (request.method === 'POST' && pathname === '/api/ai') return await handleAi(request, env);
      if (request.method === 'POST' && pathname === '/api/transcribe') return await handleTranscribe(request, env);
      if (request.method === 'POST' && pathname === '/api/tts') return await handleTts(request, env);
      if (request.method === 'POST' && pathname === '/api/study/analyze') return await handleStudyAnalyze(request, env);
      if (request.method === 'POST' && pathname === '/api/study/ask') return await handleStudyAsk(request, env);
      if (request.method === 'GET' && pathname === '/api/profile/understanding') return await handleGetUnderstanding(url, env);
      if (request.method === 'POST' && pathname === '/api/profile/understanding/forget') return await handleForgetUnderstanding(request, env);
      if (request.method === 'POST' && pathname === '/api/checkins/emotion') return await handleEmotionCheckin(request, env);
      if (request.method === 'GET' && pathname === '/api/push/vapid-public-key') {
        return json({
          ok: true,
          publicKey: env.VAPID_PUBLIC_KEY || '',
          configured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
          telegramAvailable: Boolean(env.TELEGRAM_BOT_TOKEN)
        });
      }
      if (request.method === 'POST' && pathname === '/api/push/subscribe') return await handlePushSubscribe(request, env);
      if (request.method === 'POST' && pathname === '/api/push/unsubscribe') return await handlePushUnsubscribe(request, env);
      if (request.method === 'POST' && pathname === '/api/push/test') return await handlePushTest(request, env);
      if (request.method === 'POST' && pathname === '/api/feedback') return await handleFeedback(request, env);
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
    } catch (e) {
      return json({ ok: false, error: e?.message || 'Internal Error' }, 500);
    }
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runDueNudges(env, { now: new Date() }));
  }
};
