import {
  checkProviderEligibility,
  classifyHttpError,
  createCircuitBreaker,
  RETRY_POLICY
} from './provider-registry.mjs';

export const VOICE_CATALOG = {
  female: ['Kore', 'Aoede', 'Leda', 'Zephyr', 'Autonoe'],
  male: ['Charon', 'Puck', 'Fenrir', 'Orus', 'Algenib']
};

export const GROQ_VOICE_CATALOG = {
  female: {
    ar: {
      orpheus: ['noura', 'lulwa', 'aisha'],
      playai: ['Amira-PlayAI']
    },
    en: {
      orpheus: ['autumn', 'diana', 'hannah'],
      playai: ['Celeste-PlayAI']
    }
  },
  male: {
    ar: {
      orpheus: ['fahad', 'sultan'],
      playai: ['Ahmad-PlayAI']
    },
    en: {
      orpheus: ['troy', 'austin', 'daniel'],
      playai: ['Fritz-PlayAI']
    }
  }
};

const GEMINI_TO_GROQ_ORPHEUS = {
  female: {
    ar: { Kore: 'noura', Aoede: 'lulwa', Leda: 'aisha', Zephyr: 'lulwa', Autonoe: 'noura' },
    en: { Kore: 'autumn', Aoede: 'diana', Leda: 'hannah', Zephyr: 'diana', Autonoe: 'autumn' }
  },
  male: {
    ar: { Charon: 'fahad', Puck: 'sultan', Fenrir: 'sultan', Orus: 'fahad', Algenib: 'fahad' },
    en: { Charon: 'daniel', Puck: 'austin', Fenrir: 'troy', Orus: 'daniel', Algenib: 'troy' }
  }
};

export function isVoiceAllowedForGender(gender, voiceName) {
  const g = normalizeCompanionGender(gender);
  const target = String(voiceName || '').trim().toLowerCase();
  if (!target) return false;
  const geminiList = VOICE_CATALOG[g];
  const groq = GROQ_VOICE_CATALOG[g];
  const allAllowed = [
    ...geminiList,
    ...groq.ar.orpheus,
    ...groq.ar.playai,
    ...groq.en.orpheus,
    ...groq.en.playai
  ];
  return allAllowed.some(v => v.toLowerCase() === target);
}

const GEMINI_TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts'];

export function canUseProviderInCascade(providerId, env = {}, opts = {}) {
  const normId = String(providerId || '').trim().toLowerCase();
  // ZAI is permanently suspended unless explicitly opted in AND verified eligible (04-Providers.md).
  if (normId === 'zai' && String(env?.BLOOM_ALLOW_UNVERIFIED_ZAI || '').trim().toLowerCase() !== 'true') {
    return { allowed: false, reasons: ['zai_suspended_unverified_terms'] };
  }
  // BD-06 fail-closed by default: only bypass eligibility when caller explicitly opts into unit-test mock mode
  // and strictEligibility is not forced.
  const unsafeUnitTestCompat = (opts?.unsafeUnitTestCompat === true || env?.__UNSAFE_UNIT_TEST_COMPAT === true)
    && opts?.strictEligibility !== true;
  if (unsafeUnitTestCompat) {
    return { allowed: true, reasons: [], policyMode: 'unsafe_unit_test_compat' };
  }
  const decision = checkProviderEligibility({
    provider: normId,
    dataClass: opts?.dataClass ?? env?.BLOOM_DATA_CLASS,
    audienceAge: opts?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE,
    flags: opts?.flags,
    env,
    distributionMode: opts?.distributionMode ?? env?.BLOOM_DISTRIBUTION_MODE ?? 'public_store'
  });
  return { allowed: decision.allowed, reasons: decision.reasons, policyMode: 'strict_bd06' };
}

export function getCascadeBreaker(opts = {}) {
  return opts?.circuitBreaker && typeof opts.circuitBreaker.canAttempt === 'function'
    ? opts.circuitBreaker
    : createCircuitBreaker();
}

export function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64Raw) {
  let clean = String(b64Raw || '').trim();
  const dataUrl = clean.match(/^data:[^;,]+;base64,(.*)$/is);
  if (dataUrl) clean = dataUrl[1].trim();
  clean = clean.replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function sanitizeTtsText(raw, maxLen = 1200) {
  return String(raw || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#~>]+/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeCompanionGender(raw) {
  return String(raw || '').trim().toLowerCase() === 'male' ? 'male' : 'female';
}

function pickVoiceName(gender, requested = '') {
  const catalog = VOICE_CATALOG[gender] || VOICE_CATALOG.female;
  const req = String(requested || '').trim().toLowerCase();
  if (req) {
    const match = catalog.find(v => v.toLowerCase() === req);
    if (match) return match;
  }
  return catalog[0];
}

export function pcm16ToWavBase64(pcmBytes, sampleRate = 24000, numChannels = 1) {
  let bytes;
  if (pcmBytes instanceof Uint8Array) {
    bytes = pcmBytes;
  } else if (pcmBytes instanceof ArrayBuffer) {
    bytes = new Uint8Array(pcmBytes);
  } else if (ArrayBuffer.isView(pcmBytes)) {
    bytes = new Uint8Array(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
  } else {
    throw new Error('Invalid PCM16 bytes');
  }
  const safeRate = Number.isFinite(Number(sampleRate)) && Number(sampleRate) > 0
    ? Math.round(Number(sampleRate))
    : 24000;
  const safeChannels = Number(numChannels) === 2 ? 2 : 1;
  const bitsPerSample = 16;
  const blockAlign = (safeChannels * bitsPerSample) / 8;
  const byteRate = safeRate * blockAlign;
  const dataSize = bytes.byteLength;
  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);

  // RIFF chunk descriptor
  wav.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  view.setUint32(4, 36 + dataSize, true);
  wav.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"
  // fmt sub-chunk
  wav.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM (1)
  view.setUint16(22, safeChannels, true);
  view.setUint32(24, safeRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  // data sub-chunk
  wav.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
  view.setUint32(40, dataSize, true);
  wav.set(bytes, 44);
  return bytesToBase64(wav);
}

function isWav(bytes) {
  return bytes.length >= 44
    && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.subarray(8, 12)) === 'WAVE';
}

async function readWav(res, provider) {
  if (provider === 'groq') return new Uint8Array(await res.arrayBuffer());
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts;
  const inline = Array.isArray(parts) && parts.find(p => p?.inlineData?.data)?.inlineData;
  const bytes = base64ToBytes(inline?.data);
  const mime = String(inline?.mimeType || '');
  if (!/(?:l16|pcm)/i.test(mime)) return bytes;
  if (!bytes.length || bytes.length % 2) return new Uint8Array();
  const rate = Number(mime.match(/rate=(\d+)/i)?.[1] || 24000);
  return base64ToBytes(pcm16ToWavBase64(bytes, rate));
}

function speechPlans(text, gender, lang, voiceName, gemini, groq) {
  const plans = [];
  // Reserve the next attempt for Orpheus when both providers are eligible.
  if (gemini) {
    for (const model of groq ? GEMINI_TTS_MODELS.slice(0, 1) : GEMINI_TTS_MODELS) {
      plans.push({
        provider: 'gemini', model, voice: voiceName, source: `gemini-tts:${model}`,
        url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        body: {
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
          }
        }
      });
    }
  }
  if (groq) {
    const safeGender = normalizeCompanionGender(gender);
    const bucket = lang === 'ar' ? 'ar' : 'en';
    const orpheusModel = bucket === 'ar' ? 'canopylabs/orpheus-arabic-saudi' : 'canopylabs/orpheus-v1-english';
    const playaiModel = bucket === 'ar' ? 'playai-tts-arabic' : 'playai-tts';
    const allowedOrpheus = GROQ_VOICE_CATALOG[safeGender][bucket].orpheus;
    const allowedPlayai = GROQ_VOICE_CATALOG[safeGender][bucket].playai;
    const mappedOrpheus = GEMINI_TO_GROQ_ORPHEUS[safeGender][bucket][voiceName];
    const orpheusVoice = mappedOrpheus && allowedOrpheus.includes(mappedOrpheus)
      ? mappedOrpheus
      : allowedOrpheus[0];
    const playaiVoice = allowedPlayai[0];
    const voices = [
      [orpheusModel, orpheusVoice],
      [playaiModel, playaiVoice]
    ];
    for (const [model, voice] of voices) {
      if (!isVoiceAllowedForGender(safeGender, voice)) continue;
      plans.push({
        provider: 'groq', model, voice,
        source: model.startsWith('canopylabs/') ? 'groq-orpheus' : 'groq-playai',
        url: 'https://api.groq.com/openai/v1/audio/speech',
        body: { model, voice, input: text, response_format: 'wav' }
      });
    }
  }
  return plans;
}

export async function synthesizeSpeechCascade(options = {}) {
  const {
    env = {}, fetchImpl = fetch, lang = 'ar',
    maxExternalAttempts = RETRY_POLICY.maxExternalAttempts
  } = options;
  const text = sanitizeTtsText(options.text);
  if (!text) return { ok: false, error: 'invalid_audio' };
  const gender = normalizeCompanionGender(options.gender);
  const voiceName = pickVoiceName(gender, options.voiceName);
  const allowGemini = canUseProviderInCascade('gemini', env, options).allowed;
  const allowGroq = canUseProviderInCascade('groq', env, options).allowed;
  const gemini = env.GEMINI_API_KEY && allowGemini;
  const groq = env.GROQ_API_KEY && allowGroq;
  const plans = speechPlans(text, gender, lang, voiceName, gemini, groq);
  const breaker = getCascadeBreaker(options);
  const budget = Number.isFinite(maxExternalAttempts)
    ? Math.max(0, Math.min(RETRY_POLICY.maxExternalAttempts, Math.floor(maxExternalAttempts))) : 0;
  const halted = new Set();
  let attempts = 0;
  let error = 'provider_unavailable';
  for (const { provider, model, voice, source, url, body } of plans) {
    if (attempts >= budget) break;
    if (halted.has(provider) || !breaker.canAttempt(provider, Date.now()).ok) continue;
    const auth = provider === 'gemini'
      ? { 'x-goog-api-key': env.GEMINI_API_KEY }
      : { Authorization: `Bearer ${env.GROQ_API_KEY}` };
    attempts++;
    try {
      const res = await fetchImpl(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12_000),
        headers: { 'Content-Type': 'application/json', ...auth },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const cls = classifyHttpError(res.status, res.headers);
        if (cls.kind === 'auth_halt') {
          error = 'auth_failed';
          halted.add(provider);
          breaker.recordAuthFailure(provider, res.status);
        } else if (cls.kind === 'rate_limit') {
          error = 'rate_limited';
          halted.add(provider);
          breaker.recordRateLimit(provider, cls.retryAfterMs);
        } else {
          error = 'provider_unavailable';
          breaker.recordFailure(provider, Date.now());
        }
        continue;
      }
      const bytes = await readWav(res, provider);
      if (!isWav(bytes)) {
        error = 'invalid_audio';
        breaker.recordFailure(provider, Date.now());
        continue;
      }
      breaker.recordSuccess(provider);
      return {
        ok: true, audioBase64: bytesToBase64(bytes), mimeType: 'audio/wav',
        provider, model, source, attempts, gender, voiceName: voice,
        ...(provider === 'groq' ? { voice } : {})
      };
    } catch (e) {
      error = ['AbortError', 'TimeoutError'].includes(e?.name) ? 'timeout'
        : ['InvalidCharacterError', 'SyntaxError'].includes(e?.name) ? 'invalid_audio' : 'provider_unavailable';
      breaker.recordFailure(provider, Date.now());
    }
  }
  const blocked = !allowGemini && !allowGroq;
  return { ok: !blocked, error, fallback: true, useBrowserSpeech: true, attempts };
}

