// BloomDay v7 Cloudflare Worker + D1 + Cron backend ($0 free-tier friendly).
// Public routes: /api/health, /api/weather, /api/geocode,
//   /api/sync/push, /api/sync/pull, /api/sync/ops, /api/sync/delete, /api/sync/delete-receipt/:id,
//   /api/research/public,
//   /api/ai, /api/transcribe, /api/tts, /api/study/analyze, /api/study/ask, /api/feedback,
//   /api/profile/understanding, /api/profile/understanding/forget,
//   /api/checkins/emotion, /api/push/vapid-public-key, /api/push/subscribe,
//   /api/push/unsubscribe, /api/push/test
// Owner-only fail-closed route: /api/admin/feedback-summary
// Cron trigger (*/15 * * * *): fair cursor-paginated, atomically reserved nudge dispatch.

import { shouldRunLiveWebSearch, sanitizeSearchQuery, runLiveWebSearch } from './live-web-search.mjs';
import {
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
  buildEligibilityReport, normalizeDataClass, parseStrictNumber, resolvePolicyFlags
} from './provider-registry.mjs';
import { createBridgeClient } from './bridge-contract.mjs';
import { analyzeOutfitVisionCascade, OUTFIT_VISION_MAX_BYTES } from './outfit-vision.mjs';
import { analyzeReceiptOcrCascade, RECEIPT_OCR_MAX_BYTES } from './receipt-ocr.mjs';
import {
  ensureExtendedSchema, checkIsolateRateLimit, rateLimitExceededResponse, withEdgeCache,
  hashCacheKey, getMemoizedOtaManifest, getMemoizedEligibilitySummary,
  consumeDailyAiQuota as consumeDailyAiQuotaCore, isObviousBotProbe,
} from './cf-quota-shield.mjs';
import { handleWeather, handleGeocode, handleResearchPublic, handleFx } from './public-proxy-routes.mjs';
import { localTimeParts, runDueNudges } from './push-scheduler.mjs';
import { mergeArrayById, mergeStatesNonDestructive, stripUnsafeKeys } from './sync-merge-core.mjs';
import {
  corsHeaders, adminCorsHeaders, json, parseJsonSafe, understandingDiffers, buildUpsertUnderstandingStmt,
  upsertUnderstanding, handleGetUnderstanding, handleForgetUnderstanding, handleEmotionCheckin,
  handlePushSubscribe, handlePushUnsubscribe, handlePushTest, handleFeedback,
  handleAdminFeedbackSummary, developerOverview,
} from './push-admin-routes.mjs';
import {
  readBoundedText, handleSyncPush, handleSyncOps, handleSyncPull, handleSyncDelete,
  handleGetDeleteReceipt, handleVaultRoute,
} from './sync-routes.mjs';
export { ensureExtendedSchema, runDueNudges, mergeArrayById, mergeStatesNonDestructive, stripUnsafeKeys };

const MAX_PROMPT_CHARS = 8 * 1024;
const MAX_TTS_BYTES = 16 * 1024;
const MAX_TTS_TEXT_CHARS = 1200;
const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
const MAX_STUDY_JSON_CHARS = 12 * 1024 * 1024;
const MAX_STUDY_TEXT_INPUT_CHARS = 200_000;
const DAILY_AI_LIMIT = 120;
const DEFAULT_GLOBAL_DAILY_AI_LIMIT = 2000;
const CHAT_CIRCUIT_BREAKER = createCircuitBreaker();
const TRANSCRIBE_CIRCUIT_BREAKER = createCircuitBreaker();
const TTS_CIRCUIT_BREAKER = createCircuitBreaker();
const STUDY_CIRCUIT_BREAKER = createCircuitBreaker();
const OUTFIT_VISION_CIRCUIT_BREAKER = createCircuitBreaker();
const RECEIPT_OCR_CIRCUIT_BREAKER = createCircuitBreaker();

async function readBoundedJson(request, maxBytes) {
  const tooLarge = () => ({ errorResponse: json({ ok: false, error: 'Payload too large' }, 413) });
  if (Number(request.headers.get('content-length')) > maxBytes) return tooLarge();
  const result = await readBoundedText(request, maxBytes);
  if (result.tooLarge) return tooLarge();
  if (result.badBody) return { errorResponse: json({ ok: false, error: 'Bad body' }, 400) };
  try { return { body: JSON.parse(result.text) }; }
  catch { return { errorResponse: json({ ok: false, error: 'Invalid JSON' }, 400) }; }
}

function hasValidImageMagicBytes(b64, mime) {
  let bytes;
  try {
    const headB64 = b64.slice(0, 24);
    const bin = atob(headB64);
    bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
  } catch { return false; }
  if (mime === 'image/png') {
    return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47
      && bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A;
  }
  if (mime === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
  }
  if (mime === 'image/webp') {
    return bytes.length >= 12
      && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  }
  return false;
}

async function parseVisionImageRequest(request, env, maxImageBytes) {
  const { body, errorResponse } = await readBoundedJson(request, 360 * 1024);
  if (errorResponse) return { errorResponse };
  if (String(env.BLOOM_LOCAL_ONLY || '').toLowerCase() === 'true' || String(env.BLOOM_AI_CLOUD || '').toLowerCase() === 'false') {
    return { errorResponse: json({ ok: false, fallbackLocal: true, reason: 'local_only' }, 200) };
  }
  const b64 = String(body?.imageBase64 || '').replace(/^data:image\/[a-z+]+;base64,/i, '').trim();
  const mime = String(body?.mimeType || 'image/jpeg').trim().toLowerCase();
  if (!b64 || !/^image\/(jpeg|png|webp)$/.test(mime)) {
    return { errorResponse: json({ ok: false, error: 'Valid imageBase64 and mimeType required' }, 400) };
  }
  if (estimateBase64DecodedBytes(b64) > maxImageBytes) {
    return { errorResponse: json({ ok: false, error: 'Image too large (max 260 KB)' }, 413) };
  }
  if (!hasValidImageMagicBytes(b64, mime)) {
    return { errorResponse: json({ ok: false, error: 'Invalid image signature for declared mimeType' }, 400) };
  }
  const syncId = String(body?.syncId || '').trim();
  if (env.DB) {
    const quota = await consumeDailyAiQuota(env, syncId);
    if (!quota.allowed) return { errorResponse: json({ ok: false, fallbackLocal: true, reason: quota.reason || 'quota-fallback' }, 200) };
  }
  return {
    body,
    b64,
    mime,
    policyOpts: { dataClass: body?.dataClass ?? env?.BLOOM_DATA_CLASS, audienceAge: body?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE, distributionMode: env?.BLOOM_DISTRIBUTION_MODE },
  };
}

async function handleOutfitVision(request, env) {
  const parsed = await parseVisionImageRequest(request, env, OUTFIT_VISION_MAX_BYTES);
  if (parsed.errorResponse) return parsed.errorResponse;
  const result = await analyzeOutfitVisionCascade({
    imageBase64: parsed.b64, mimeType: parsed.mime, occasion: parsed.body?.occasion, tempC: parsed.body?.tempC, isRainy: parsed.body?.isRainy,
    localSwatches: Array.isArray(parsed.body?.localSwatches) ? parsed.body.localSwatches : [], env,
    policyOpts: parsed.policyOpts, circuitBreaker: OUTFIT_VISION_CIRCUIT_BREAKER
  });
  return json(result, 200);
}

async function handleReceiptOcr(request, env) {
  const parsed = await parseVisionImageRequest(request, env, RECEIPT_OCR_MAX_BYTES);
  if (parsed.errorResponse) return parsed.errorResponse;
  const lang = parsed.body?.lang === 'en' ? 'en' : 'ar';
  const result = await analyzeReceiptOcrCascade({
    imageBase64: parsed.b64, mimeType: parsed.mime, lang, env,
    policyOpts: parsed.policyOpts, circuitBreaker: RECEIPT_OCR_CIRCUIT_BREAKER
  });
  return json(result, 200);
}

async function handleAi(request, env) {
  const { body, errorResponse } = await readBoundedJson(request, 64 * 1024);
  if (errorResponse) return errorResponse;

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
  // Live SSRF-guarded zero-cost web search for current events/facts (strictly PII-stripped!)
  let webSearch = { ok: false, sources: [], promptContext: '' };
  if (typeof shouldRunLiveWebSearch === 'function' && shouldRunLiveWebSearch(rawPrompt)) {
    const cleanQ = sanitizeSearchQuery(rawPrompt, { userName: String(context?.name || '').trim() });
    if (cleanQ && cleanQ.length >= 3) {
      webSearch = await runLiveWebSearch(cleanQ, { lang, env, caches: globalThis.caches }).catch(() => webSearch);
    }
  }
  const enrichedContext = webSearch.ok && webSearch.promptContext
    ? { ...context, liveWebContext: webSearch.promptContext }
    : context;
  const live = await callFreeAiCascade({
    prompt,
    context: enrichedContext,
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
    circuitBreaker: CHAT_CIRCUIT_BREAKER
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

      // Hard-gate emotional_checkins D1 writes strictly on explicit moodSharing consent!
      const allowMoodWrite = body?.consent?.moodSharing === true || context?.consent?.moodSharing === true;
      const emoStmt = (allowMoodWrite && meta.emotion && meta.emotion !== 'steady')
        ? (() => {
          const tz = context?.location?.tz || understanding?.tz || 'UTC';
          const { dayKey } = localTimeParts(tz);
          return env.DB.prepare(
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
          );
        })()
        : null;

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
      const shouldUpsertU = understandingDiffers(understanding, updated);
      if (emoStmt && shouldUpsertU) {
        const uStmt = buildUpsertUnderstandingStmt(env.DB, hash, updated);
        if (typeof env.DB.batch === 'function') {
          await env.DB.batch([emoStmt, uStmt]);
        } else {
          await emoStmt.run();
          await uStmt.run();
        }
      } else if (emoStmt) {
        await emoStmt.run();
      } else if (shouldUpsertU) {
        await upsertUnderstanding(env.DB, hash, updated);
      }
    } catch { /* non-fatal learning error */ }
  }

  return json({
    ok: true,
    text: replyText,
    source,
    emotion: meta.emotion || 'steady',
    learnedMemory: acceptedMemory,
    suggestedReminder: meta.suggestedReminder || null,
    actions: filterUnauthorizedCycleActions(meta.actions, rawPrompt),
    ...(webSearch.ok && Array.isArray(webSearch.sources) && webSearch.sources.length ? { webSources: webSearch.sources } : {})
  });
}

function estimateBase64DecodedBytes(b64Raw) {
  let clean = String(b64Raw || '').trim();
  const du = clean.match(/^data:([^;,]+);base64,(.*)$/is);
  if (du) clean = du[2].trim();
  let nonWs = 0, last1 = '', last2 = '';
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    if (c <= 32) continue;
    nonWs++; last2 = last1; last1 = clean[i];
  }
  if (!nonWs) return 0;
  const pad = last1 === '=' ? (last2 === '=' ? 2 : 1) : 0;
  return Math.max(0, Math.floor((nonWs * 3) / 4) - pad);
}

function decodeBase64ToBytes(b64Raw) {
  let clean = String(b64Raw || '').trim();
  let detectedMime = '';
  const dataUrl = clean.match(/^data:([^;,]+);base64,(.*)$/is);
  if (dataUrl) { detectedMime = dataUrl[1].trim().toLowerCase(); clean = dataUrl[2].trim(); }
  clean = clean.replace(/\s+/g, '');
  if (!clean) return { bytes: new Uint8Array(0), detectedMime };
  const out = new Uint8Array(estimateBase64DecodedBytes(clean));
  const CHUNK = 32768;
  let off = 0;
  for (let i = 0; i < clean.length; i += CHUNK) {
    const bin = atob(clean.slice(i, i + CHUNK));
    for (let j = 0; j < bin.length; j++) out[off++] = bin.charCodeAt(j);
  }
  return { bytes: off === out.length ? out : out.subarray(0, off), detectedMime };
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
  let syncId = '';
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
    syncId = String(form.get('syncId') || '').trim();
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
    const bounded = await readBoundedText(request, maxHeaderBytes);
    if (bounded.badBody) return json({ ok: false, error: 'Bad body' }, 400);
    if (bounded.tooLarge) return json({ ok: false, error: 'Audio too large (max 6 MB)' }, 413);
    const raw = bounded.text;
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
    syncId = String(body.syncId || '').trim();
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
    const quota = await consumeDailyAiQuota(env, syncId);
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
    circuitBreaker: TRANSCRIBE_CIRCUIT_BREAKER
  });
  if (!result.ok) {
    return json({ ok: false, error: safeProviderError(result.error) }, 502);
  }
  return json({ ok: true, text: result.text, source: result.source });
}

async function handleTts(request, env, ctx = null) {
  const { body, errorResponse } = await readBoundedJson(request, MAX_TTS_BYTES);
  if (errorResponse) return errorResponse;
  const text = String(body?.text || '').trim();
  if (text.length > MAX_TTS_TEXT_CHARS) return json({ ok: false, error: 'Text too large' }, 413);
  if (!text) return json({ ok: false, error: 'Text required' }, 400);
  if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY) {
    return json({ ok: false, error: 'provider_unavailable', fallback: true, useBrowserSpeech: true }, 503);
  }

  const policyFlags = resolvePolicyFlags(env);
  const normDataClass = normalizeDataClass(body?.dataClass ?? env?.BLOOM_DATA_CLASS);
  const normAge = String(body?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE ?? 'unknown').trim().toLowerCase();
  const syncId = String(body?.syncId || '').trim();
  const cacheable = !policyFlags.BLOOM_LOCAL_ONLY && normDataClass === 'public' && !syncId && text.length <= 240;

  const gender = String(body?.gender || 'female').trim().toLowerCase() === 'male' ? 'male' : 'female';
  const voiceName = String(body?.voiceName || '').trim();
  const normVoiceKey = voiceName.toLowerCase() || 'default';
  const lang = body?.lang === 'en' ? 'en' : 'ar';

  const edgeCache = cacheable ? globalThis.caches?.default : null;
  let edgeKeyReq = null;
  if (edgeCache && typeof edgeCache.match === 'function' && typeof edgeCache.put === 'function') {
    const keyHash = await hashCacheKey(JSON.stringify({
      v: 1,
      lang,
      gender,
      voiceName: normVoiceKey,
      audienceAge: normAge,
      text,
    }));
    edgeKeyReq = new Request(`https://cache.bloomday.internal/tts/${keyHash}`, { method: 'GET' });
    try {
      const hit = await edgeCache.match(edgeKeyReq);
      if (hit) {
        const headers = new Headers(hit.headers);
        headers.set('X-Bloom-Edge-Cache', 'HIT');
        return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
      }
    } catch { /* non-fatal cache read error */ }
  }

  if (env.DB) {
    const quota = await consumeDailyAiQuota(env, syncId);
    if (!quota.allowed) {
      return json({ ok: true, fallback: true, useBrowserSpeech: true, reason: quota.reason });
    }
  }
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
    circuitBreaker: TTS_CIRCUIT_BREAKER
  });
  if (!result.ok) {
    return json({ ok: false, error: safeProviderError(result.error), fallback: true, useBrowserSpeech: true }, 502);
  }
  if (result.useBrowserSpeech) return json({ ok: true, fallback: true, useBrowserSpeech: true });
  const payload = {
    ok: true,
    audioBase64: result.audioBase64,
    mimeType: result.mimeType,
    voiceName: result.voiceName,
    gender: result.gender,
    source: result.source
  };
  if (edgeKeyReq && edgeCache) {
    const res = json(payload, 200, { 'Cache-Control': 'public, max-age=86400' });
    try {
      const cacheRes = new Response(res.clone().body, {
        status: res.status,
        statusText: res.statusText,
        headers: new Headers(res.headers),
      });
      const putPromise = Promise.resolve(edgeCache.put(edgeKeyReq, cacheRes)).catch(() => {});
      if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(putPromise);
      else await putPromise;
    } catch { /* non-fatal cache write error */ }
    return res;
  }
  return json(payload);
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
  const bounded = await readBoundedText(request, MAX_STUDY_JSON_CHARS);
  if (bounded.badBody) return { errorResponse: json({ ok: false, error: 'Bad body' }, 400) };
  if (bounded.tooLarge) {
    return { errorResponse: json({ ok: false, error: 'Study payload too large (max 9 MB JSON)', ...studyFallbackMeta }, 413) };
  }
  const raw = bounded.text;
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
      const dataUrlHead = src.dataBase64.match(/^\s*data:([^;,]+);base64,/i);
      const preMime = String(src.mimeType || dataUrlHead?.[1] || '').split(';')[0].trim().toLowerCase();
      if (preMime && !STUDY_ALLOWED_MIMES.has(preMime)) {
        return { errorResponse: json({ ok: false, error: `Unsupported MIME type: ${preMime || 'unknown'}` }, 400) };
      }
      const estBytes = estimateBase64DecodedBytes(src.dataBase64);
      if (estBytes === 0) return { errorResponse: json({ ok: false, error: 'Empty binary study source' }, 400) };
      if (totalBinaryBytes + estBytes > STUDY_MAX_BINARY_BYTES) {
        return { errorResponse: json({ ok: false, error: 'Total study files exceed 6 MB limit', ...studyFallbackMeta }, 413) };
      }
      let decoded;
      try { decoded = decodeBase64ToBytes(src.dataBase64); }
      catch { return { errorResponse: json({ ok: false, error: 'Invalid base64 in study source' }, 400) }; }
      const mimeType = String(src.mimeType || decoded.detectedMime || '').split(';')[0].trim().toLowerCase();
      if (!STUDY_ALLOWED_MIMES.has(mimeType)) {
        return { errorResponse: json({ ok: false, error: `Unsupported MIME type: ${mimeType || 'unknown'}` }, 400) };
      }
      if (!decoded.bytes.byteLength) return { errorResponse: json({ ok: false, error: 'Empty binary study source' }, 400) };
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
    circuitBreaker: STUDY_CIRCUIT_BREAKER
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
    circuitBreaker: STUDY_CIRCUIT_BREAKER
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

async function handleOtaManifest(request, env) {
  const noStore = { 'Cache-Control': 'no-store, max-age=0' };
  const fallback = {
    schema: 1,
    version: '12.7.0',
    minNativeVersionCode: 1270,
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (request.method === 'OPTIONS') {
      const hdrs = pathname.startsWith('/api/admin/') ? adminCorsHeaders(request, env) : corsHeaders();
      return new Response(null, { status: 204, headers: hdrs });
    }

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
      if (request.method === 'GET' && (pathname === '/api/admin/developer-overview' || pathname === '/api/admin/overview')) {
        const limited = guard('admin', 20); if (limited) return limited;
        return await developerOverview(request, env);
      }
      if ((request.method === 'GET' && pathname === '/api/vault/pull') ||
          (request.method === 'POST' && ['/api/vault/push', '/api/vault/push/chunk', '/api/vault/push/commit', '/api/telemetry/heartbeat'].includes(pathname))) {
        const limited = guard(pathname === '/api/telemetry/heartbeat' ? 'telemetry' : 'sync', pathname === '/api/telemetry/heartbeat' ? 12 : pathname === '/api/vault/push/chunk' ? 80 : 40);
        if (limited) return limited;
        return await handleVaultRoute(request, url, env);
      }
      if (request.method === 'GET' && pathname === '/api/health') {
        const policyFlags = resolvePolicyFlags(env), bridgeEnabled = createBridgeClient({ env }).isEnabled();
        const eligibilitySummary = getMemoizedEligibilitySummary(env, buildEligibilityReport);
        const aiProviders = listConfiguredAiProviders(env);
        const buildHealthRes = () => json({
          ok: true, service: 'bloomday', version: '10.0', e2eeVault: true, developerTelemetryScoped: true, fxRates: true,
          db: Boolean(env.DB), pushConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
          telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN), voiceConfigured: Boolean(env.GROQ_API_KEY || env.GEMINI_API_KEY),
          ttsConfigured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY),
          studyConfigured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY),
          notebookLmBridge: true, otaConfigured: true, securityHardened: true, permissionsPolicy: true,
          opLogSync: true, transactionalDelete: true, deepResearchPublicOnly: true, quotaCeiling: true,
          bridgeDispatchEnabled: bridgeEnabled, eligibilitySummary, localOnlyDefault: policyFlags.BLOOM_LOCAL_ONLY,
          longContextTurns: 24, studyClassification: true, quotaShield: true, aiProviders
        }, 200, { 'Cache-Control': 'public, max-age=60' });
        if (!globalThis.caches?.default) return buildHealthRes();
        const envKeyHash = await hashCacheKey(JSON.stringify({
          v: '10.0', db: Boolean(env.DB), push: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
          tg: Boolean(env.TELEGRAM_BOT_TOKEN), voice: Boolean(env.GROQ_API_KEY || env.GEMINI_API_KEY),
          tts: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY),
          study: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY),
          bridge: bridgeEnabled, policy: policyFlags, elig: eligibilitySummary, providers: aiProviders,
        }));
        return await withEdgeCache(`https://cache.bloomday.internal/health/${envKeyHash}`, 60, buildHealthRes, ctx);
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
        const limited = guard('sync', 20); if (limited) return limited;
        const receiptId = pathname.slice('/api/sync/delete-receipt/'.length);
        return await handleGetDeleteReceipt(receiptId, env);
      }
      if (request.method === 'GET' && pathname === '/api/sync/pull') {
        const limited = guard('sync', 40); if (limited) return limited;
        return await handleSyncPull(url, env, request);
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
        return await handleTts(request, env, ctx);
      }
      if (request.method === 'POST' && pathname === '/api/study/analyze') {
        const limited = guard('ai', 20); if (limited) return limited;
        return await handleStudyAnalyze(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/study/ask') {
        const limited = guard('ai', 20); if (limited) return limited;
        return await handleStudyAsk(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/outfit/vision') {
        const limited = guard('ai', 15); if (limited) return limited;
        return await handleOutfitVision(request, env);
      }
      if (request.method === 'POST' && pathname === '/api/money/receipt-ocr') {
        const limited = guard('ai', 15); if (limited) return limited;
        return await handleReceiptOcr(request, env);
      }
      if (request.method === 'GET' && pathname === '/api/profile/understanding') {
        const limited = guard('sync', 30); if (limited) return limited;
        return await handleGetUnderstanding(url, env, request);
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
        const buildVapidRes = () => json({
          ok: true,
          publicKey: env.VAPID_PUBLIC_KEY || '',
          configured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
          telegramAvailable: Boolean(env.TELEGRAM_BOT_TOKEN)
        }, 200, { 'Cache-Control': 'public, max-age=3600' });
        if (!globalThis.caches?.default) return buildVapidRes();
        const keyHash = await hashCacheKey(JSON.stringify({
          pub: env.VAPID_PUBLIC_KEY || '',
          priv: Boolean(env.VAPID_PRIVATE_KEY),
          tg: Boolean(env.TELEGRAM_BOT_TOKEN),
        }));
        return await withEdgeCache(
          `https://cache.bloomday.internal/push/vapid-public-key/${keyHash}`,
          3600,
          buildVapidRes,
          ctx,
        );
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
      if (request.method === 'GET' && pathname === '/api/admin/feedback-summary') {
        const limited = guard('admin', 20); if (limited) return limited;
        return await handleAdminFeedbackSummary(request, env);
      }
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
    } catch (err) {
      if (err?.status === 503) return json({ ok: false, error: 'Service temporarily unavailable' }, 503);
      return json({ ok: false, error: 'Internal Error' }, 500);
    }
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runDueNudges(env, { now: new Date() }));
  }
};
