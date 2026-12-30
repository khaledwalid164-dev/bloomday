// @ts-check
/** @type {Readonly<Record<string, number>>} */
export const CURRENCY_DECIMALS = Object.freeze({
  JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, UGX: 0, RWF: 0,
  KWD: 3, BHD: 3, OMR: 3, JOD: 3, TND: 3, LYD: 3, IQD: 3,
  USD: 2, EUR: 2, GBP: 2, EGP: 2, SAR: 2, AED: 2, QAR: 2,
  MAD: 2, DZD: 2, SDG: 2, LBP: 2, CAD: 2, AUD: 2, NZD: 2,
  INR: 2, NGN: 2, SGD: 2, CHF: 2, TRY: 2, ZAR: 2, BRL: 2, BDT: 2
});

/** @typedef {number|string} Decimal */
/** Parse decimal and scientific notation without rounding through a float.
 * @param {Decimal|null|undefined} value */
function fraction(value) {
  const raw = String(value).trim();
  const match = /^([+-]?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(raw);
  if (!match || !(match[2] || match[3]) || raw.length > 400 || !Number.isFinite(Number(raw))) return null;
  const scale = match[3].length - Number(match[4] || 0);
  if (Math.abs(scale) > 800) return null;
  return {
    n: BigInt(match[1] + match[2] + match[3]) * 10n ** BigInt(Math.max(0, -scale)),
    d: 10n ** BigInt(Math.max(0, scale))
  };
}

/** @param {{amount:Decimal, from:string, to:string, rates?:Record<string,Decimal|null>,
 * baseCurrency?:string, manualRate?:Decimal|null, fetchedAt?:string|number|null,
 * nowMs?:number, staleAfterMs?:number}} input */
export function convertCurrencyExact({ amount, from, to, rates = {}, baseCurrency = 'USD',
  manualRate = null, fetchedAt = null, nowMs = Date.now(), staleAfterMs = 86400000 }) {
  const source = from.trim().toUpperCase();
  const target = to.trim().toUpperCase();
  const base = baseCurrency.trim().toUpperCase();
  const timestamp = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : fetchedAt;
  const stale = timestamp !== null && nowMs - timestamp > staleAfterMs;
  const unavailable = { ok: false, unavailable: true, convertedMinor: null, rate: null, stale };
  if (![source, target].every(code => /^[A-Z]{3}$/.test(code))) return unavailable;
  const same = source === target;
  const src = same || manualRate !== null || source === base ? 1 : rates?.[source];
  const dst = same ? 1 : manualRate ?? (target === base ? 1 : rates?.[target]);
  const a = fraction(amount), s = fraction(src), t = fraction(dst);
  const rate = Number(dst) / Number(src);
  if (!a || !s || !t || s.n <= 0n || t.n <= 0n || !Number.isFinite(rate) || rate <= 0) return unavailable;

  // Round once, half away from zero, after applying the full cross rate.
  const unit = 10n ** BigInt(CURRENCY_DECIMALS[target] ?? 2);
  const n = a.n * t.n * s.d * unit;
  const d = a.d * t.d * s.n;
  const convertedMinor = Number((n + (n < 0n ? -d : d) / 2n) / d);
  if (!Number.isSafeInteger(convertedMinor)) return unavailable;
  return { ok: true, unavailable: false, convertedMinor, converted: convertedMinor / Number(unit), rate, stale };
}

const FX_CACHE_KEY = 'bloomday.fx.cache.v1';
const FX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const fxMemCache = new Map();

function readFxCache(key) {
  const now = Date.now();
  const mem = fxMemCache.get(key);
  if (mem && now < mem.expiresAt) return mem.data;
  try {
    const raw = globalThis.localStorage?.getItem?.(FX_CACHE_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw);
    const hit = store?.[key];
    if (hit && now < hit.expiresAt && hit.data?.rates) {
      fxMemCache.set(key, hit);
      return hit.data;
    }
  } catch { /* ignore storage errors */ }
  return null;
}

function writeFxCache(key, data) {
  const entry = { data, expiresAt: Date.now() + FX_CACHE_TTL_MS };
  if (fxMemCache.size >= 16) fxMemCache.clear();
  fxMemCache.set(key, entry);
  try {
    const raw = globalThis.localStorage?.getItem?.(FX_CACHE_KEY);
    const store = raw ? JSON.parse(raw) : {};
    store[key] = entry;
    globalThis.localStorage?.setItem?.(FX_CACHE_KEY, JSON.stringify(store));
  } catch { /* ignore storage errors */ }
}

/** @param {{base?:string,symbols?:string[],apiBase?:string,fetchImpl?:typeof fetch,optedIn?:boolean,forceRefresh?:boolean}} options */
export async function fetchReferenceRates({ base = 'USD', symbols = [], apiBase = '',
  fetchImpl = globalThis.fetch, optedIn = false, forceRefresh = false } = {}) {
  const unavailable = { ok: false, available: false, unavailable: true, rates: {} };
  if (optedIn !== true) return unavailable;
  const normBase = base.toUpperCase();
  const sortedSyms = [...new Set(symbols.map(s => s.toUpperCase()))].sort();
  const cacheKey = `${normBase}:${sortedSyms.join(',')}`;
  const useCache = !forceRefresh && fetchImpl === globalThis.fetch;
  if (useCache) {
    const cached = readFxCache(cacheKey);
    if (cached) return { ...cached, cached: true };
  }
  const query = new URLSearchParams({ base: normBase });
  if (sortedSyms.length) query.set('symbols', sortedSyms.join(','));
  try {
    const response = await fetchImpl(apiBase.replace(/\/+$/, '') + '/api/fx?' + query);
    if (!response.ok) return unavailable;
    const data = await response.json();
    if (!data?.rates || data.ok === false || data.available === false) return unavailable;
    const out = { ...data, fetchedAt: data.fetchedAt ?? Date.now() };
    if (useCache) writeFxCache(cacheKey, out);
    return out;
  } catch {
    return unavailable;
  }
}
