// @ts-check
/** @type {Readonly<Record<string, number>>} */
export const CURRENCY_DECIMALS = Object.freeze({
  JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, UGX: 0, RWF: 0,
  KWD: 3, BHD: 3, OMR: 3, JOD: 3, TND: 3, LYD: 3, IQD: 3,
  USD: 2, EUR: 2, GBP: 2, EGP: 2, SAR: 2, AED: 2, QAR: 2,
  MAD: 2, DZD: 2, SDG: 2, LBP: 2, CAD: 2, AUD: 2, NZD: 2,
  INR: 2, NGN: 2, SGD: 2, CHF: 2, TRY: 2, ZAR: 2, BRL: 2, BDT: 2
});

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const BIDI_MARKS_RE = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;

/**
 * Normalize Arabic-Indic (٠-٩), Eastern Arabic/Persian (۰-۹),
 * Arabic decimal separator (٫ U+066B -> '.'), Arabic thousands (٬ U+066C -> ','),
 * and Unicode minus signs to ASCII equivalents.
 * @param {string|number|null|undefined} input
 * @returns {string}
 */
export function normalizeDigits(input) {
  return String(input ?? '')
    .replace(BIDI_MARKS_RE, '')
    .replace(/[٠-٩]/g, ch => String(ARABIC_INDIC_DIGITS.indexOf(ch)))
    .replace(/[۰-۹]/g, ch => String(EASTERN_ARABIC_DIGITS.indexOf(ch)))
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',')
    .replace(/[\u2212\u2013\u2014]/g, '-');
}

/**
 * Disambiguate localized comma/dot separators into a canonical ASCII decimal string.
 * Handles 1,234.50, ١٬٢٣٤٫٥٠, 1.234,50, ١٢٫٥٠, ١٠٫٢٥, 1,234, 1.234.567, 0,125.
 * @param {string|number|null|undefined} input
 * @returns {string|null}
 */
export function normalizeDecimalString(input) {
  if (input == null) return null;
  let raw = normalizeDigits(input).trim().replace(/[\s\u00A0\u202F_]+/g, '');
  if (!raw || raw.length > 400) return null;
  const sign = raw[0] === '-' || raw[0] === '+' ? raw[0] : '';
  if (sign) raw = raw.slice(1);
  if (!raw || !/^[\d.,]+(?:e[+-]?\d+)?$/i.test(raw)) return null;

  const expMatch = /(e[+-]?\d+)$/i.exec(raw);
  const expPart = expMatch ? expMatch[1] : '';
  let mant = expMatch ? raw.slice(0, -expPart.length) : raw;

  const hasComma = mant.includes(',');
  const hasDot = mant.includes('.');
  if (hasComma && hasDot) {
    if (mant.lastIndexOf(',') > mant.lastIndexOf('.')) {
      mant = mant.replace(/\./g, '').replace(',', '.');
    } else {
      mant = mant.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commas = (mant.match(/,/g) || []).length;
    if (commas > 1) {
      if (/^\d{1,3}(?:,\d{3})+$/.test(mant)) mant = mant.replace(/,/g, '');
      else return null;
    } else if (/^[1-9]\d{0,2},\d{3}$/.test(mant)) {
      mant = mant.replace(/,/g, '');
    } else {
      mant = mant.replace(',', '.');
    }
  } else if (hasDot) {
    const dots = (mant.match(/\./g) || []).length;
    if (dots > 1) {
      if (/^\d{1,3}(?:\.\d{3})+$/.test(mant)) mant = mant.replace(/\./g, '');
      else return null;
    }
  }

  const out = sign + mant + expPart;
  return /^([+-]?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.test(out) ? out : null;
}

/** @typedef {number|string} Decimal */
/** Parse decimal and scientific notation without rounding through a float.
 * @param {Decimal|null|undefined} value */
function fraction(value) {
  const raw = normalizeDecimalString(value);
  if (!raw) return null;
  const match = /^([+-]?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(raw);
  if (!match || !(match[2] || match[3]) || raw.length > 400 || !Number.isFinite(Number(raw))) return null;
  const scale = match[3].length - Number(match[4] || 0);
  if (Math.abs(scale) > 800) return null;
  return {
    n: BigInt(match[1] + match[2] + match[3]) * 10n ** BigInt(Math.max(0, -scale)),
    d: 10n ** BigInt(Math.max(0, scale))
  };
}

/**
 * Exact BigInt reciprocal of a positive FX rate, formatted cleanly to `sigDigits` significant digits.
 * Example: invertRate('50') -> '0.02', invertRate('0.02') -> '50'.
 * @param {Decimal|null|undefined} rateInput
 * @param {number} [sigDigits]
 * @returns {string|null}
 */
export function invertRate(rateInput, sigDigits = 12) {
  const f = fraction(rateInput);
  if (!f || f.n <= 0n || f.d <= 0n) return null;
  const num = f.d;
  const den = f.n;
  const intPart = num / den;
  const rem = num % den;
  if (rem === 0n) return intPart.toString();

  let fracPlaces;
  if (intPart > 0n) {
    fracPlaces = Math.max(2, sigDigits - intPart.toString().length);
  } else {
    let leadingZeros = 0;
    let probe = rem * 10n;
    while (probe < den && leadingZeros < 24) {
      leadingZeros++;
      probe *= 10n;
    }
    fracPlaces = leadingZeros + sigDigits;
  }

  const scale = 10n ** BigInt(fracPlaces);
  let scaled = (num * scale + den / 2n) / den;
  const outInt = scaled / scale;
  const outFrac = (scaled % scale).toString().padStart(fracPlaces, '0').replace(/0+$/, '');
  return outFrac ? `${outInt}.${outFrac}` : outInt.toString();
}

/** @param {{amount:Decimal, from:string, to:string, rates?:Record<string,Decimal|null>,
 * baseCurrency?:string, manualRate?:Decimal|null, fetchedAt?:string|number|null,
 * nowMs?:number, staleAfterMs?:number}} input */
export function convertCurrencyExact({ amount, from, to, rates = {}, baseCurrency = 'USD',
  manualRate = null, fetchedAt = null, nowMs = Date.now(), staleAfterMs = 86400000 }) {
  const source = typeof from === 'string' ? from.trim().toUpperCase() : '';
  const target = typeof to === 'string' ? to.trim().toUpperCase() : '';
  const base = typeof baseCurrency === 'string' ? baseCurrency.trim().toUpperCase() : 'USD';
  const timestamp = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : fetchedAt;
  const stale = timestamp !== null && nowMs - timestamp > staleAfterMs;
  const unavailable = { ok: false, unavailable: true, convertedMinor: null, rate: null, stale };
  if (![source, target].every(code => /^[A-Z]{3}$/.test(code))) return unavailable;
  const same = source === target;
  const src = same || manualRate !== null || source === base ? 1 : rates?.[source];
  const dst = same ? 1 : manualRate ?? (target === base ? 1 : rates?.[target]);
  const a = fraction(amount), s = fraction(src), t = fraction(dst);
  const sNum = s ? Number(normalizeDecimalString(src)) : NaN;
  const tNum = t ? Number(normalizeDecimalString(dst)) : NaN;
  const rate = tNum / sNum;
  if (!a || !s || !t || s.n <= 0n || t.n <= 0n || !Number.isFinite(rate) || rate <= 0) return unavailable;

  // Round once, half away from zero, after applying the full cross rate.
  const unit = 10n ** BigInt(CURRENCY_DECIMALS[target] ?? 2);
  const n = a.n * t.n * s.d * unit;
  const d = a.d * t.d * s.n;
  const convertedMinor = Number((n + (n < 0n ? -d : d) / 2n) / d);
  if (!Number.isSafeInteger(convertedMinor)) return unavailable;
  return { ok: true, unavailable: false, convertedMinor, converted: convertedMinor / Number(unit), rate, stale };
}

/**
 * Swap currency conversion direction while properly inverting any manual rate.
 * Preserves exact original pair (`exactManualPair`) to avoid repeating-decimal drift on swap-back.
 * @param {{
 *   from:string, to:string, manualRate?:Decimal|null,
 *   rates?:Record<string,Decimal|null>, baseCurrency?:string,
 *   amount?:Decimal|null,
 *   exactManualPair?:{from:string,to:string,rate:string}|null
 * }} input
 */
export function swapFxPair({ from, to, manualRate = null, rates = {}, baseCurrency = 'USD', amount = null, exactManualPair = null }) {
  const prevFrom = String(from || '').trim().toUpperCase();
  const prevTo = String(to || '').trim().toUpperCase();
  const nextFrom = prevTo;
  const nextTo = prevFrom;
  const normManual = manualRate != null && String(manualRate).trim() !== ''
    ? normalizeDecimalString(manualRate)
    : null;

  /** @type {string} */
  let nextManualRate = '';
  /** @type {{from:string,to:string,rate:string}|null} */
  let nextExactPair = null;
  /** @type {Record<string, Decimal|null>} */
  let convRates = rates || {};
  let convBase = baseCurrency || 'USD';
  /** @type {Decimal|null} */
  let convManual = null;

  if (exactManualPair && exactManualPair.from === nextFrom && exactManualPair.to === nextTo) {
    nextManualRate = exactManualPair.rate;
    nextExactPair = exactManualPair;
    convManual = exactManualPair.rate;
  } else if (exactManualPair && exactManualPair.from === prevFrom && exactManualPair.to === prevTo) {
    nextManualRate = invertRate(exactManualPair.rate) || '';
    nextExactPair = exactManualPair;
    convRates = { [nextFrom]: exactManualPair.rate, [nextTo]: 1 };
    convBase = nextTo;
  } else if (normManual && Number(normManual) > 0) {
    const inverted = invertRate(normManual);
    if (inverted) {
      nextManualRate = inverted;
      nextExactPair = { from: prevFrom, to: prevTo, rate: normManual };
      convRates = { [nextFrom]: normManual, [nextTo]: 1 };
      convBase = nextTo;
    }
  }

  const preview = amount != null && String(amount).trim() !== ''
    ? convertCurrencyExact({ amount, from: nextFrom, to: nextTo, rates: convRates, baseCurrency: convBase, manualRate: convManual })
    : { ok: false, unavailable: true, convertedMinor: null, converted: null, rate: null, stale: false };

  return {
    from: nextFrom,
    to: nextTo,
    manualRate: nextManualRate,
    exactManualPair: nextExactPair,
    ...preview
  };
}

export const OFFLINE_REFERENCE_FX_BASE = 'USD';
export const OFFLINE_REFERENCE_FX_DATE = '2026-Q4 (approx)';
/** @type {Readonly<Record<string, number>>} */
export const OFFLINE_REFERENCE_FX_RATES = Object.freeze({
  USD: 1,
  EGP: 50,
  SAR: 3.75,
  AED: 3.6725,
  EUR: 0.92,
  GBP: 0.79,
  DZD: 134,
  MAD: 10,
  INR: 84,
  BDT: 120,
  KWD: 0.307,
  JOD: 0.709,
  QAR: 3.64,
  BHD: 0.376,
  OMR: 0.3845,
  TND: 3.1,
  TRY: 35,
  CAD: 1.38,
  AUD: 1.52,
  NZD: 1.66,
  CHF: 0.88,
  JPY: 152,
  KRW: 1380,
  VND: 25300,
  CLP: 960,
  SGD: 1.34,
  ZAR: 18,
  BRL: 5.7,
  NGN: 1600,
  LBP: 89500,
  SDG: 601,
  LYD: 4.85,
  IQD: 1310
});

/**
 * Return a copy of the approximate offline USD-based reference FX table.
 * Callers MUST label values produced from this table as approximate reference rates.
 */
export function getOfflineReferenceRates() {
  return {
    ok: true,
    available: true,
    isReferenceFallback: true,
    base: OFFLINE_REFERENCE_FX_BASE,
    date: OFFLINE_REFERENCE_FX_DATE,
    source: 'offline-reference',
    rates: { ...OFFLINE_REFERENCE_FX_RATES }
  };
}

export const FX_CACHE_KEY = 'bloomday.fx.cache.v1';
export const FX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const fxMemCache = new Map();

/** @param {string} key */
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

/** @param {string} key @param {Record<string, any>} data */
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
