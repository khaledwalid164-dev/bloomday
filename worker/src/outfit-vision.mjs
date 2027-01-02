// BloomDay v12.3.0 — Privacy-gated multimodal outfit & color recognition cascade.
// Zero circular imports: imports only from ai-tts-cascade, ai-load-balancer & provider-registry.
import { createCircuitBreaker, RETRY_POLICY } from './provider-registry.mjs';
import { canUseProviderInCascade, getCascadeBreaker } from './ai-tts-cascade.mjs';
import { selectBloomAiProviderOrder, recordBloomProviderUse } from './ai-load-balancer.mjs';

export const OUTFIT_VISION_MAX_BYTES = 260 * 1024;
const ALLOWED_CATEGORIES = new Set([
  'hijab', 'top', 'bottom', 'dress', 'outerwear', 'shoes', 'bag', 'accessory', 'knitwear', 'activewear'
]);
const ALLOWED_PATTERNS = new Set([
  'solid', 'striped', 'plaid', 'floral', 'geometric', 'polka_dot', 'textured', 'printed'
]);
const FORBIDDEN_TEXT_RE = /\b(weight|bmi|fat|slim|skinny|overweight|chubby|attractive|ugly|pretty|sexy|age|skin\s*tone|complexion|race|ethnicity|body\s*shape|curves|waist|hips|bust)\b|(وزن|نحيف|سمين|بدين|لون\s*البشرة|بشرتك|عمرك|جذاب|جميلة\s*الوجه|مقاس\s*الجسم|خصر)/gi;

function sanitizeNote(s, maxLen = 180) {
  return String(s || '')
    .replace(FORBIDDEN_TEXT_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function extractJsonObject(raw) {
  const txt = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const s = txt.indexOf('{'), e = txt.lastIndexOf('}');
  if (s < 0 || e <= s) return null;
  try { return JSON.parse(txt.slice(s, e + 1)); } catch { return null; }
}

function sanitizeVisionResult(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  const rawGarments = Array.isArray(parsed.garments) ? parsed.garments.slice(0, 6) : [];
  const garments = [];
  for (const g of rawGarments) {
    if (!g || typeof g !== 'object') continue;
    const category = String(g.category || '').trim().toLowerCase();
    const hex = String(g.hex || '').trim().toUpperCase();
    if (!ALLOWED_CATEGORIES.has(category) || !/^#[0-9A-F]{6}$/.test(hex)) continue;
    const rawPat = String(g.pattern || 'solid').trim().toLowerCase();
    garments.push({
      category,
      hex,
      colorAr: sanitizeNote(g.colorAr, 40) || hex,
      colorEn: sanitizeNote(g.colorEn, 40) || hex,
      pattern: ALLOWED_PATTERNS.has(rawPat) ? rawPat : 'solid'
    });
  }
  if (!garments.length) return null;
  return {
    garments,
    summaryAr: sanitizeNote(parsed.summaryAr, 220),
    summaryEn: sanitizeNote(parsed.summaryEn, 220),
    tweakAr: sanitizeNote(parsed.tweakAr, 220),
    tweakEn: sanitizeNote(parsed.tweakEn, 220),
  };
}

function buildVisionPrompt({ occasion, tempC, isRainy, localSwatches }) {
  const swTxt = Array.isArray(localSwatches) && localSwatches.length
    ? localSwatches.slice(0, 6).map(s => `${s.cat || s.part}: ${s.hex} (${s.colorEn || ''})`).join(', ')
    : 'none';
  return [
    'Analyze ONLY the visible clothing items in this privacy-blurred outfit image.',
    'Ignore the blurred top band except visible outer headscarf/hijab fabric edges.',
    'STRICT RULE: NEVER comment on body, weight, size, attractiveness, age, face, skin tone, or identity.',
    `Context: occasion=${String(occasion || 'casual').slice(0, 24)}, tempC=${Number.isFinite(Number(tempC)) ? Number(tempC) : 22}, rainy=${Boolean(isRainy)}.`,
    `Local calibrated pixel swatches (reference hints): ${swTxt}.`,
    'Identify every visible garment (combine a continuous dress/abaya as "dress" instead of separate top+bottom; include outerwear/hijab/bag/shoes when clearly visible).',
    'Give accurate true fashion color names in BOTH Arabic (colorAr) and English (colorEn), accurate #RRGGBB hex matching the actual garment fabric under neutral light, and exact pattern.',
    'Respond with STRICT JSON ONLY (no markdown):',
    '{"garments":[{"category":"hijab|top|bottom|dress|outerwear|shoes|bag|accessory|knitwear|activewear","colorAr":"...","colorEn":"...","hex":"#RRGGBB","pattern":"solid|striped|plaid|floral|geometric|polka_dot|textured|printed"}],"summaryAr":"1 short warm Arabic sentence","summaryEn":"1 short warm English sentence","tweakAr":"1 gentle Arabic styling tweak","tweakEn":"1 gentle English styling tweak"}'
  ].join('\n');
}

export async function analyzeOutfitVisionCascade({
  imageBase64,
  mimeType = 'image/jpeg',
  occasion = 'casual',
  tempC = 22,
  isRainy = false,
  localSwatches = [],
  env = {},
  fetchImpl = fetch,
  policyOpts = {},
  circuitBreaker = null,
} = {}) {
  const safeMime = /^image\/(jpeg|png|webp)$/i.test(String(mimeType || '')) ? String(mimeType).toLowerCase() : 'image/jpeg';
  const promptText = buildVisionPrompt({ occasion, tempC, isRainy, localSwatches });
  const breaker = getCascadeBreaker({ circuitBreaker });
  const audienceAge = policyOpts?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE;
  const candidateOrder = ['gemini', 'openrouter', 'groq'];
  const ageSafeOrder = audienceAge === 'adult_18_plus' ? candidateOrder : candidateOrder.filter(id => id !== 'gemini');
  const now = Date.now();
  const eligible = ageSafeOrder.filter(id => {
    if (id === 'gemini' && !env.GEMINI_API_KEY) return false;
    if (id === 'openrouter' && !env.OPENROUTER_API_KEY) return false;
    if (id === 'groq' && !env.GROQ_API_KEY) return false;
    return canUseProviderInCascade(id, env, policyOpts).allowed && breaker.canAttempt(id, now).ok;
  });
  const ordered = policyOpts?.unsafeUnitTestCompat === true
    ? eligible
    : selectBloomAiProviderOrder(eligible, { mode: 'chat', deterministicFirst: true });

  for (const pid of ordered) {
    const t0 = Date.now();
    try {
      if (pid === 'gemini') {
        const model = env.GEMINI_VISION_MODEL || 'gemini-3.1-flash-lite';
        const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: promptText }, { inlineData: { mimeType: safeMime, data: imageBase64 } }] }],
            generationConfig: { maxOutputTokens: 600, temperature: 0.1, responseMimeType: 'application/json' }
          }),
          signal: AbortSignal.timeout ? AbortSignal.timeout(RETRY_POLICY.firstTokenTimeoutMs) : undefined
        });
        recordBloomProviderUse('gemini', { now: Date.now(), ok: res.ok, status: res.status, latencyMs: Math.max(0, Date.now() - t0) });
        if (res.ok) {
          breaker.recordSuccess('gemini');
          const d = await res.json();
          const raw = d?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
          const clean = sanitizeVisionResult(extractJsonObject(raw));
          if (clean) return { ok: true, ...clean, source: 'gemini-vision' };
        }
      } else if (pid === 'openrouter') {
        const model = env.OPENROUTER_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct:free';
        const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            max_tokens: 600,
            messages: [{ role: 'user', content: [{ type: 'text', text: promptText }, { type: 'image_url', image_url: { url: `data:${safeMime};base64,${imageBase64}` } }] }]
          }),
          signal: AbortSignal.timeout ? AbortSignal.timeout(RETRY_POLICY.firstTokenTimeoutMs) : undefined
        });
        recordBloomProviderUse('openrouter', { now: Date.now(), ok: res.ok, status: res.status, latencyMs: Math.max(0, Date.now() - t0) });
        if (res.ok) {
          breaker.recordSuccess('openrouter');
          const d = await res.json();
          const raw = d?.choices?.[0]?.message?.content || '';
          const clean = sanitizeVisionResult(extractJsonObject(raw));
          if (clean) return { ok: true, ...clean, source: 'openrouter-vision' };
        }
      } else if (pid === 'groq') {
        const model = env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct';
        const res = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY}` },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            max_tokens: 600,
            messages: [{ role: 'user', content: [{ type: 'text', text: promptText }, { type: 'image_url', image_url: { url: `data:${safeMime};base64,${imageBase64}` } }] }]
          }),
          signal: AbortSignal.timeout ? AbortSignal.timeout(RETRY_POLICY.firstTokenTimeoutMs) : undefined
        });
        recordBloomProviderUse('groq', { now: Date.now(), ok: res.ok, status: res.status, latencyMs: Math.max(0, Date.now() - t0) });
        if (res.ok) {
          breaker.recordSuccess('groq');
          const d = await res.json();
          const raw = d?.choices?.[0]?.message?.content || '';
          const clean = sanitizeVisionResult(extractJsonObject(raw));
          if (clean) return { ok: true, ...clean, source: 'groq-vision' };
        }
      }
    } catch {
      breaker.recordFailure?.(pid, Date.now());
    }
  }
  return { ok: false, fallbackLocal: true, reason: ordered.length ? 'vision_providers_unavailable' : 'vision_ineligible_or_unconfigured' };
}
