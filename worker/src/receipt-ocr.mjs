// BloomDay v12.7.0 — Privacy-gated receipt OCR cascade (zero D1 image storage, zero raw logging).
// Zero circular imports: imports only from provider-registry, ai-tts-cascade & ai-load-balancer.
import { RETRY_POLICY } from './provider-registry.mjs';
import { canUseProviderInCascade, getCascadeBreaker } from './ai-tts-cascade.mjs';
import { selectBloomAiProviderOrder, recordBloomProviderUse } from './ai-load-balancer.mjs';

export const RECEIPT_OCR_MAX_BYTES = 260 * 1024;
const ALLOWED_CATEGORIES = new Set([
  'groceries', 'dining', 'transport', 'shopping', 'bills', 'health', 'education', 'entertainment', 'other'
]);
const CARD_NUMBER_RE = /\b(?:\d[ -]?){13,19}\b/g;
const IBAN_RE = /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_RE = /(?:\+|00)?\d(?:[\s().-]*\d){6,14}/g;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

export function scrubReceiptPii(text, maxLen = 80) {
  return String(text || '')
    .replace(IBAN_RE, '')
    .replace(EMAIL_RE, '')
    .replace(CARD_NUMBER_RE, '')
    .replace(PHONE_RE, '')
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

function sanitizeReceiptResult(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const rawAmt = Number(parsed.amount);
  const amount = Number.isFinite(rawAmt) ? Math.round(Math.abs(rawAmt) * 100) / 100 : null;
  if (amount === null) return null;
  const rawCurr = String(parsed.currency || 'EGP').trim().toUpperCase();
  const rawDate = String(parsed.date || '').trim();
  const rawCat = String(parsed.category || 'other').trim().toLowerCase();
  const items = (Array.isArray(parsed.items) ? parsed.items.slice(0, 20) : []).reduce((acc, it) => {
    if (!it || typeof it !== 'object') return acc;
    const name = scrubReceiptPii(it.name ?? it.description ?? '', 80);
    if (!name) return acc;
    const q = Number(it.qty ?? it.quantity ?? 1), p = Number(it.price ?? it.amount ?? 0);
    acc.push({ name, qty: Number.isFinite(q) && q > 0 ? Math.min(9999, Math.round(q * 100) / 100) : 1, price: Number.isFinite(p) ? Math.round(Math.abs(p) * 100) / 100 : 0 });
    return acc;
  }, []);
  const rawConf = Number(parsed.confidence);
  return {
    merchant: scrubReceiptPii(parsed.merchant, 80), amount,
    currency: CURRENCY_RE.test(rawCurr) ? rawCurr : 'EGP',
    date: ISO_DATE_RE.test(rawDate) ? rawDate : '',
    category: ALLOWED_CATEGORIES.has(rawCat) ? rawCat : 'other',
    isRefund: parsed.isRefund === true || rawAmt < 0, items,
    confidence: Number.isFinite(rawConf) ? Math.max(0, Math.min(1, Math.round(rawConf * 100) / 100)) : 0.5,
  };
}

function buildReceiptPrompt(lang) {
  const hint = lang === 'en' ? 'English' : 'Arabic/English';
  return [
    `Extract structured purchase fields from this receipt image (${hint}).`,
    'STRICT PRIVACY: NEVER copy card numbers, IBANs, phone numbers, emails, cashier IDs, or personal addresses.',
    'Respond with STRICT JSON ONLY (no markdown):',
    '{"merchant":"store name","amount":0.00,"currency":"EGP","date":"YYYY-MM-DD","category":"groceries|dining|transport|shopping|bills|health|education|entertainment|other","isRefund":false,"items":[{"name":"item","qty":1,"price":0.00}],"confidence":0.85}'
  ].join('\n');
}

export async function analyzeReceiptOcrCascade({
  imageBase64,
  mimeType = 'image/jpeg',
  lang = 'ar',
  env = {},
  policyOpts = {},
  circuitBreaker = null,
  fetchImpl = fetch,
} = {}) {
  const safeMime = /^image\/(jpeg|png|webp)$/i.test(String(mimeType || '')) ? String(mimeType).toLowerCase() : 'image/jpeg';
  const promptText = buildReceiptPrompt(lang === 'en' ? 'en' : 'ar');
  const breaker = getCascadeBreaker({ circuitBreaker });
  const audienceAge = policyOpts?.audienceAge ?? env?.BLOOM_AUDIENCE_AGE;
  const candidateOrder = ['gemini', 'openrouter'];
  const ageSafeOrder = audienceAge === 'adult_18_plus' ? candidateOrder : candidateOrder.filter(id => id !== 'gemini');
  const now = Date.now();
  const eligible = ageSafeOrder.filter(id => {
    if (id === 'gemini' && !env.GEMINI_API_KEY) return false;
    if (id === 'openrouter' && !env.OPENROUTER_API_KEY) return false;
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
            generationConfig: { maxOutputTokens: 700, temperature: 0, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout ? AbortSignal.timeout(RETRY_POLICY.firstTokenTimeoutMs) : undefined,
        });
        recordBloomProviderUse('gemini', { now: Date.now(), ok: res.ok, status: res.status, latencyMs: Math.max(0, Date.now() - t0) });
        if (res.ok) {
          breaker.recordSuccess('gemini');
          const d = await res.json();
          const raw = d?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
          const clean = sanitizeReceiptResult(extractJsonObject(raw));
          if (clean) return { ok: true, ...clean, source: 'gemini-ocr' };
        }
      } else if (pid === 'openrouter') {
        const model = env.OPENROUTER_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct:free';
        const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: 700,
            messages: [{ role: 'user', content: [{ type: 'text', text: promptText }, { type: 'image_url', image_url: { url: `data:${safeMime};base64,${imageBase64}` } }] }],
          }),
          signal: AbortSignal.timeout ? AbortSignal.timeout(RETRY_POLICY.firstTokenTimeoutMs) : undefined,
        });
        recordBloomProviderUse('openrouter', { now: Date.now(), ok: res.ok, status: res.status, latencyMs: Math.max(0, Date.now() - t0) });
        if (res.ok) {
          breaker.recordSuccess('openrouter');
          const d = await res.json();
          const raw = d?.choices?.[0]?.message?.content || '';
          const clean = sanitizeReceiptResult(extractJsonObject(raw));
          if (clean) return { ok: true, ...clean, source: 'openrouter-ocr' };
        }
      }
    } catch {
      breaker.recordFailure?.(pid, Date.now());
    }
  }
  return { ok: false, fallbackLocal: true, reason: ordered.length ? 'ocr_providers_unavailable' : 'ocr_ineligible_or_unconfigured' };
}
