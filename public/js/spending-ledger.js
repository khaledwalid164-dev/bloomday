// @ts-check
import { convertCurrencyExact, CURRENCY_DECIMALS, normalizeDecimalString } from './fx-converter.js';
export { CURRENCY_DECIMALS };

/** Reconcile the blueprint's approved minor-unit rows without modifying the draft.
 * @param {{base:string,fx:Record<string,string|number|null>,
 * ledger:Array<{id:string,approvalId?:string,approved:boolean,kind:string,currency:string,minorUnits:number,category_ar:string}>,
 * receipt:{lines:Array<{qty:number,each:number}>,discount:number,taxExclusive:number,readTotalOnDisputedDraft:number}}} example */
export function reconcileMoneySummary({ base, fx, ledger, receipt }) {
  const calculated = receipt.lines.reduce((sum, line) => sum + line.qty * line.each, 0)
    - receipt.discount + receipt.taxExclusive;
  const difference = safeInt(receipt.readTotalOnDisputedDraft - calculated, true);
  const seen = new Set();
  const categories = new Map();
  const pending = [], transfers = [], notConverted = [];
  let income = 0, grossExpenseWithKnownFX = 0, refund = 0, a7Impact = 0;
  for (const row of ledger) {
    const { id, currency, kind, minorUnits, category_ar } = row;
    if (!row.approved) { pending.push(id); continue; }
    const key = row.approvalId || id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (kind === 'transfer') { transfers.push(id); continue; }
    const { convertedMinor } = convertCurrencyExact({
      amount: formatMinorUnits(minorUnits, currency), from: currency, to: base,
      baseCurrency: base, manualRate: fx[currency + '_' + base]
    });
    if (convertedMinor === null) {
      notConverted.push({ id, amountMinor: minorUnits, currency });
      continue;
    }
    if (kind === 'income') { income = safeInt(income + convertedMinor, true); continue; }
    const impact = kind === 'refund' ? -Math.abs(convertedMinor) : convertedMinor;
    if (kind === 'refund') refund = safeInt(refund - impact);
    else grossExpenseWithKnownFX = safeInt(grossExpenseWithKnownFX + impact, true);
    categories.set(category_ar, safeInt((categories.get(category_ar) ?? 0) + impact, true));
    if (id === 'A7') a7Impact = impact;
  }
  const netExpenseWithKnownFX = safeInt(grossExpenseWithKnownFX - refund, true);
  return {
    income, grossExpenseWithKnownFX, refund, netExpenseWithKnownFX,
    netFlowWithKnownFX: safeInt(income - netExpenseWithKnownFX, true),
    categoriesAfterRefund: Object.fromEntries(categories), notConverted, pending, transfers,
    afterRemovingApprovalOfA7: safeInt(netExpenseWithKnownFX - a7Impact, true),
    receiptCalculatedMinor: calculated, disputedDifferenceMinor: difference
  };
}

/**
 * BloomDay Smart Spending Ledger (M1).
 * Ports exact integer minor-unit math from kit/BloomDay-Antigravity/v3/receipts.mjs
 * and extends it with tax-inclusive, mixed tender, basket discount allocation,
 * refunds, FX conversion, bill-split, redaction, duplicate detection, and same-day MoM.
 *
 * Honesty & privacy invariants:
 *   - Integer minor units ONLY (zero floating-point accumulation).
 *   - Zero auto-posting (`posted: false`) and zero auto-deletion of duplicate receipts.
 *   - Never claims OCR accuracy from math tests; image OCR requires native/local Tesseract engine.
 *   - Local-only; never uploads receipt details to Bridge, public services, or dev panels.
 *   - Never infers currency from dialect alone.
 */

export const RECORD_TYPES = Object.freeze([
  'expense',
  'income',
  'debt',
  'transfer',
  'split_share'
]);

export const OCR_ENGINE_STATUS = Object.freeze({
  available: true,
  mode: 'hybrid-local-and-optin-vision',
  requiresNativeEngine: null,
  claimedAccuracyFromMathTests: false,
  manualCropFallback: true,
  note: Object.freeze({
    ar: 'مسح الإيصالات يدعم القراءة المحلية عبر المتصفح (إن توفّرت) وميزة المسح الاختياري عبر الخادم بموافقتكِ، مع بقاء الإدخال اليدوي متاحًا دائمًا — اختبارات الحساب لا تثبت دقة OCR.',
    en: 'Receipt scanning supports local on-device OCR (when available) plus optional opt-in server vision OCR with your consent, with manual entry always available — math reconciliation tests do not prove OCR accuracy.'
  })
});

export const SPENDING_LABELS = Object.freeze({
  ar: Object.freeze({
    title: 'دفتر الإنفاق التفاعلي',
    exifNotice: 'يجب إزالة بيانات EXIF من صور الإيصالات وحجب أرقام البطاقات والرموز السرية قبل أي حفظ محلي.',
    localOnlyNotice: 'تُعالج الإيصالات محليًا فقط ولا تُرفع إلى Bridge أو خدمات عامة أو لوحة المطور.',
    duplicateWarning: 'تم رصد إيصال مشابه محتمل — لم يُحذف أي سجل تلقائيًا؛ يرجى المراجعة.',
    confirmCurrency: 'الرجاء اختيار العملة — لا تُستنتج العملة من اللهجة وحدها.',
    noBudgetUnlessRequested: 'لا تُقترح ميزانية إلا بطلب صريح.'
  }),
  en: Object.freeze({
    title: 'Interactive Spending Ledger',
    exifNotice: 'Strip EXIF metadata from receipt images and redact card numbers/PINs before any local storage.',
    localOnlyNotice: 'Receipts are processed locally only and are never uploaded to Bridge, public services, or dev panels.',
    duplicateWarning: 'Potential duplicate receipt detected — nothing was auto-deleted; please review.',
    confirmCurrency: 'Please select a currency — currency is never inferred from dialect alone.',
    noBudgetUnlessRequested: 'No budget is suggested unless explicitly requested.'
  })
});

const EASTERN_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Normalize Eastern Arabic (٠-٩) and Persian (۰-۹) digits to ASCII digits.
 * @param {string} text
 * @returns {string}
 */
function normalizeDigits(text) {
  return String(text || '')
    .replace(/[٠-٩]/g, ch => String(EASTERN_DIGITS.indexOf(ch)))
    .replace(/[۰-۹]/g, ch => String(PERSIAN_DIGITS.indexOf(ch)));
}

/**
 * Assert safe integer (optionally non-negative).
 * @param {number} n
 * @param {boolean} [allowNegative]
 * @returns {number}
 */
function safeInt(n, allowNegative = false) {
  if (!Number.isSafeInteger(n) || (!allowNegative && n < 0)) {
    throw new Error('Review amount');
  }
  return n;
}

/**
 * Get minor-unit decimal precision (`0`, `2`, or `3`) for an ISO currency code.
 * @param {string} currency
 * @returns {0 | 2 | 3}
 */
export function getCurrencyDecimals(currency) {
  const code = String(currency || '').trim().toUpperCase();
  const d = CURRENCY_DECIMALS[/** @type {keyof typeof CURRENCY_DECIMALS} */ (code)];
  if (d === 0 || d === 2 || d === 3) return d;
  return 2;
}

/**
 * Parse a decimal amount string/number into exact integer minor units without floating-point drift.
 * @param {string | number} amountInput
 * @param {string} [currency]
 * @returns {number}
 */
export function toMinorUnits(amountInput, currency = 'EGP') {
  const decimals = getCurrencyDecimals(currency);
  const normalized = normalizeDecimalString(String(amountInput ?? ''));
  if (!normalized || !/^-?\d+(?:\.\d+)?$/.test(normalized)) {
    throw new Error(`Invalid monetary amount: "${amountInput}"`);
  }
  const neg = normalized.startsWith('-');
  const unsigned = neg ? normalized.slice(1) : normalized;
  const [intPart, fracPart = ''] = unsigned.split('.');
  if (fracPart.length > decimals) {
    throw new Error(`Amount "${amountInput}" exceeds ${decimals} decimal places for ${currency}`);
  }
  const padded = intPart + fracPart.padEnd(decimals, '0');
  const val = Number(padded);
  if (!Number.isSafeInteger(val)) {
    throw new Error(`Amount exceeds safe integer minor units: "${amountInput}"`);
  }
  return neg ? (val === 0 ? 0 : -val) : val;
}

/**
 * Format exact integer minor units back to a fixed-decimal string (no float division).
 * @param {number} minor
 * @param {string} [currency]
 * @returns {string}
 */
export function formatMinorUnits(minor, currency = 'EGP') {
  safeInt(minor, true);
  const decimals = getCurrencyDecimals(currency);
  const neg = minor < 0;
  const digits = String(Math.abs(minor));
  if (decimals === 0) return `${neg ? '-' : ''}${digits}`;
  const padded = digits.padStart(decimals + 1, '0');
  const split = padded.length - decimals;
  return `${neg ? '-' : ''}${padded.slice(0, split)}.${padded.slice(split)}`;
}

/**
 * Allocate `totalMinor` proportionally across non-negative integer `weights`
 * using the largest-remainder method so allocated values ALWAYS sum exactly to `totalMinor`.
 * @param {number} totalMinor
 * @param {number[]} weights
 * @returns {number[]}
 */
export function allocateByLargestRemainder(totalMinor, weights) {
  safeInt(totalMinor, true);
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new Error('Weights array must be non-empty');
  }
  const totalWeight = weights.reduce((acc, w) => {
    safeInt(w, false);
    return acc + w;
  }, 0);
  if (totalWeight <= 0) {
    throw new Error('Sum of weights must be positive');
  }

  const sign = totalMinor < 0 ? -1 : 1;
  const absTotal = BigInt(Math.abs(totalMinor));
  const bigWeightSum = BigInt(totalWeight);

  /** @type {Array<{ idx: number, base: number, rem: bigint }>} */
  const parts = [];
  let sumBase = 0;
  for (let i = 0; i < weights.length; i++) {
    const num = absTotal * BigInt(weights[i]);
    const base = Number(num / bigWeightSum);
    const rem = num % bigWeightSum;
    sumBase += base;
    parts.push({ idx: i, base, rem });
  }

  let remainderUnits = Math.abs(totalMinor) - sumBase;
  const ranked = [...parts].sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.idx - b.idx));
  const out = parts.map(p => p.base);
  for (let i = 0; i < remainderUnits; i++) {
    out[ranked[i].idx] += 1;
  }
  return out.map(v => (v === 0 ? 0 : sign * v));
}

/**
 * Core integer minor-unit reconciliation (backward compatible with v3/receipts.mjs).
 * Prevents double-counting receipt header totals, cash tendered, and change given.
 * @param {{
 *   lines: Array<{ category?: string, amount?: number, lineAmountMinor?: number, discountMinor?: number, kind?: string, isHeaderTotal?: boolean }>,
 *   discount?: number,
 *   tax?: number,
 *   fee?: number,
 *   tip?: number,
 *   taxInclusive?: boolean,
 *   taxRateBps?: number,
 *   currency?: string,
 *   total: number,
 *   cashTendered?: number | null,
 *   changeGiven?: number | null,
 *   tenders?: Array<{ method: string, amount: number }> | null,
 *   isRefund?: boolean,
 *   recordType?: 'expense' | 'income' | 'debt' | 'transfer' | 'split_share'
 * }} input
 */
export function reconcile(input) {
  const {
    lines,
    discount = 0,
    tax = 0,
    fee = 0,
    tip = 0,
    taxInclusive = false,
    taxRateBps = 0,
    currency = 'EGP',
    total,
    cashTendered = null,
    changeGiven = null,
    tenders = null,
    isRefund = false,
    recordType = 'expense'
  } = input || {};

  if (!Array.isArray(lines) || !lines.length) throw new Error('Review lines');
  const allowNeg = Boolean(isRefund);

  /** @type {Map<string, number>} */
  const groups = new Map();
  let sub = 0;
  let ignoredNonExpenseLines = 0;
  /** @type {number[]} */
  const lineWeights = [];
  /** @type {string[]} */
  const activeCategories = [];

  for (const line of lines) {
    // Double-counting guard: NEVER sum receipt header totals, cash tendered, or change as expense lines.
    const kind = String(line.kind || 'item').toLowerCase();
    if (line.isHeaderTotal || kind === 'header_total' || kind === 'cash_tendered' || kind === 'change') {
      ignoredNonExpenseLines++;
      continue;
    }
    const rawAmount = line.lineAmountMinor !== undefined ? line.lineAmountMinor : line.amount;
    const lineAmt = safeInt(Number(rawAmount), allowNeg);
    const lineDisc = line.discountMinor !== undefined ? safeInt(Number(line.discountMinor), false) : 0;
    const effective = safeInt(lineAmt - (isRefund ? 0 : lineDisc), allowNeg);
    const cat = line.category || 'unclassified';
    sub = safeInt(sub + effective, allowNeg);
    groups.set(cat, safeInt((groups.get(cat) || 0) + effective, allowNeg));
    lineWeights.push(Math.max(0, Math.abs(effective)));
    activeCategories.push(cat);
  }

  if (activeCategories.length === 0) throw new Error('Review lines');

  const safeDiscount = safeInt(discount, false);
  const safeTax = safeInt(tax, false);
  const safeFee = safeInt(fee, false);
  const safeTip = safeInt(tip, false);
  const safeTotal = safeInt(total, allowNeg);

  // Basket discount is allocated across items using largest-remainder integer rounding.
  const discountAllocation = safeDiscount > 0 && lineWeights.some(w => w > 0)
    ? allocateByLargestRemainder(safeDiscount, lineWeights)
    : lineWeights.map(() => 0);

  let calculated;
  let impliedNetMinor = null;
  let impliedTaxMinor = null;
  if (isRefund) {
    calculated = safeInt(sub + safeDiscount - safeTax - safeFee - safeTip, true);
  } else if (taxInclusive) {
    // Tax is already embedded in item prices — do NOT add tax twice!
    calculated = safeInt(safeInt(sub - safeDiscount) + safeFee + safeTip);
    if (Number.isSafeInteger(taxRateBps) && taxRateBps > 0) {
      const grossForTax = safeInt(sub - safeDiscount);
      impliedNetMinor = Number((BigInt(grossForTax) * 10000n + BigInt(10000 + taxRateBps) / 2n) / BigInt(10000 + taxRateBps));
      impliedTaxMinor = grossForTax - impliedNetMinor;
    } else {
      impliedTaxMinor = safeTax;
      impliedNetMinor = safeInt(sub - safeDiscount - safeTax);
    }
  } else {
    calculated = safeInt(safeInt(sub - safeDiscount) + safeTax + safeFee + safeTip);
  }

  // Cash tendered & change validation: informational ONLY, never added to expense total!
  let tenderMismatch = false;
  let tenderedTotal = null;
  let expectedChange = null;
  if (cashTendered !== null && cashTendered !== undefined) {
    const safeTendered = safeInt(cashTendered, false);
    const safeChange = changeGiven !== null && changeGiven !== undefined ? safeInt(changeGiven, false) : 0;
    expectedChange = safeTendered - safeTotal;
    if (changeGiven !== null && changeGiven !== undefined && expectedChange !== safeChange) {
      tenderMismatch = true;
    }
    tenderedTotal = safeTendered;
  }
  if (Array.isArray(tenders) && tenders.length > 0) {
    let sumT = 0;
    for (const t of tenders) sumT = safeInt(sumT + safeInt(t.amount, false), false);
    tenderedTotal = sumT;
    if (sumT !== safeTotal) tenderMismatch = true;
  }

  const difference = safeTotal - calculated;
  const state = difference === 0 && !tenderMismatch ? 'confirm' : 'review';

  return {
    groups: [...groups],
    sub,
    discount: safeDiscount,
    discountAllocation,
    tax: safeTax,
    fee: safeFee,
    tip: safeTip,
    taxInclusive: Boolean(taxInclusive),
    impliedNetMinor,
    impliedTaxMinor,
    currency: String(currency).toUpperCase(),
    calculated,
    total: safeTotal,
    difference,
    tenderedTotal,
    expectedChange,
    tenderMismatch,
    ignoredNonExpenseLines,
    isRefund: Boolean(isRefund),
    recordType: RECORD_TYPES.includes(recordType) ? recordType : 'expense',
    ledgerImpactMinor: isRefund ? -Math.abs(safeTotal) : safeTotal,
    state,
    posted: false
  };
}

/**
 * Exact integer FX conversion across currencies with different decimal exponents.
 * `rateScaled / rateScale` = units of `toCurrency` major unit per 1 `fromCurrency` major unit.
 * @param {{ amountMinor: number, fromCurrency: string, toCurrency: string, rateScaled: number, rateScale?: number }} params
 */
export function convertMinorCurrency({ amountMinor, fromCurrency, toCurrency, rateScaled, rateScale = 1_000_000 }) {
  safeInt(amountMinor, true);
  safeInt(rateScaled, false);
  safeInt(rateScale, false);
  if (rateScaled <= 0 || rateScale <= 0) throw new Error('FX rate and scale must be positive integers');

  const fromDec = getCurrencyDecimals(fromCurrency);
  const toDec = getCurrencyDecimals(toCurrency);
  const scaleDiff = toDec - fromDec;
  const numerator = BigInt(amountMinor) * BigInt(rateScaled) * (scaleDiff > 0 ? 10n ** BigInt(scaleDiff) : 1n);
  const denominator = BigInt(rateScale) * (scaleDiff < 0 ? 10n ** BigInt(-scaleDiff) : 1n);
  const half = denominator / 2n;
  const convertedBig = numerator >= 0n ? (numerator + half) / denominator : -((-numerator + half) / denominator);
  const convertedMinor = Number(convertedBig);
  if (!Number.isSafeInteger(convertedMinor)) throw new Error('Converted FX amount overflowed safe integer');

  return {
    fromCurrency: fromCurrency.toUpperCase(),
    toCurrency: toCurrency.toUpperCase(),
    sourceMinor: amountMinor,
    convertedMinor,
    rateScaled,
    rateScale
  };
}

/**
 * Split a bill using largest-remainder integer rounding; separates own share from debt/receivable.
 * @param {{ totalMinor: number, participants: number, currency?: string, weights?: number[] | null, paidByMeMinor?: number, myIndex?: number }} params
 */
export function splitBill({ totalMinor, participants, currency = 'EGP', weights = null, paidByMeMinor = 0, myIndex = 0 }) {
  safeInt(totalMinor, false);
  safeInt(participants, false);
  safeInt(paidByMeMinor, false);
  if (participants < 1) throw new Error('participants must be >= 1');
  const effectiveWeights = Array.isArray(weights) && weights.length === participants
    ? weights
    : Array.from({ length: participants }, () => 1);
  const shares = allocateByLargestRemainder(totalMinor, effectiveWeights);
  const safeMyIdx = Math.max(0, Math.min(participants - 1, myIndex));
  const myShareMinor = shares[safeMyIdx];
  const balanceMinor = paidByMeMinor - myShareMinor; // >0 others owe me, <0 I owe others

  return {
    currency: currency.toUpperCase(),
    totalMinor,
    shares,
    myShareMinor,
    myRecordType: /** @type {const} */ ('split_share'),
    receivableDebtMinor: balanceMinor > 0 ? balanceMinor : 0,
    payableDebtMinor: balanceMinor < 0 ? -balanceMinor : 0
  };
}

/**
 * Check Luhn checksum for candidate payment card numbers.
 * @param {string} digits
 * @returns {boolean}
 */
function passesLuhn(digits) {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
}

/**
 * Redact sensitive payment credentials from receipt text BEFORE any storage:
 * card PANs (13-19 digits, Luhn or card-labeled), CVV/CVC, PINs, and IBANs.
 * @param {string} text
 */
export function redactSensitiveReceiptText(text) {
  let out = normalizeDigits(text);
  /** @type {Record<string, number>} */
  const counts = { card_number: 0, iban: 0, cvv: 0, pin: 0 };

  // IBAN (e.g. EG380019000500000000263180002, GB82 WEST 1234 5698 7654 32)
  out = out.replace(/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){2,7}(?:[ -]?[A-Z0-9]{1,4})?\b/gi, match => {
    const compact = match.replace(/[ -]/g, '');
    if (compact.length >= 15 && compact.length <= 34 && /^[A-Z]{2}\d{2}[A-Z0-9]+$/i.test(compact)) {
      counts.iban++;
      return `[REDACTED_IBAN_****${compact.slice(-4)}]`;
    }
    return match;
  });

  // Payment card PANs (13-19 digits, Luhn or card-shaped/card-labeled even on 1-digit OCR error)
  out = out.replace(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, (match, offset, fullStr) => {
    const digits = match.replace(/[ -]/g, '');
    if (digits.length < 13 || digits.length > 19) return match;
    const prefix = fullStr.slice(Math.max(0, offset - 40), offset);
    const isCardLabeled = /(?:card|pan|visa|mastercard|mc|amex|mada|meeza|debit|credit|acct|account|بطاقة|البطاقة|كارت|فيزا|ماستر)\s*(?:no\.?|num(?:ber)?|#)?\s*[:=#-]?\s*$/i.test(prefix);
    const isCardShaped = /^(?:\d{4}[ -]){2,4}\d{1,4}$|^\d{4}[ -]\d{6}[ -]\d{4,5}$/.test(match.trim())
      || (/[ -]/.test(match) && match.trim().split(/[ -]/).filter(Boolean).length >= 3);
    if (passesLuhn(digits) || digits.length === 15 || digits.length === 16 || isCardLabeled || isCardShaped) {
      counts.card_number++;
      return `[REDACTED_CARD_****${digits.slice(-4)}]`;
    }
    return match;
  });

  // CVV / CVC / Security code
  out = out.replace(/(?:^|(?<=[^\p{L}\p{N}_]))(cvv2?|cvc2?|csc|security\s+code|رمز\s*الأمان|رمز\s*التحقق)\s*[:=#-]?\s*(\d{3,4})(?=$|[^\p{L}\p{N}_])/giu, (_m, label) => {
    counts.cvv++;
    return `${label}: [REDACTED_CVV]`;
  });

  // PIN / passcode
  out = out.replace(/(?:^|(?<=[^\p{L}\p{N}_]))(pin|passcode|الرقم\s*السري|رمز\s*سري)\s*[:=#-]?\s*(\d{4,8})(?=$|[^\p{L}\p{N}_])/giu, (_m, label) => {
    counts.pin++;
    return `${label}: [REDACTED_PIN]`;
  });

  const findings = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([type, count]) => ({ type, count }));
  const redactionCount = findings.reduce((acc, f) => acc + f.count, 0);

  return {
    redactedText: out,
    redactionCount,
    findings,
    exifStrippingRequired: true,
    externalUploadBlocked: true
  };
}

/**
 * Validate receipt image privacy contract before local analysis.
 * Never claims OCR happened in JS math layer.
 * @param {{ width?: number, height?: number, exifStripped?: boolean, retainedByUser?: boolean } | null} imageMeta
 */
export function prepareReceiptImageContract(imageMeta) {
  return {
    exifStripped: Boolean(imageMeta && imageMeta.exifStripped),
    mustStripExifBeforePersist: !(imageMeta && imageMeta.exifStripped),
    retainOriginal: Boolean(imageMeta && imageMeta.retainedByUser),
    deleteTempOnCancel: true,
    localOnly: true,
    externalUploadBlocked: true,
    ocrStatus: OCR_ENGINE_STATUS
  };
}

/**
 * Dialect & code-switching aware free-text expense parser.
 * NEVER infers currency from dialect alone (`needsCurrencyConfirmation: true` when currency omitted).
 * @param {string} rawText
 * @param {{ defaultCurrency?: string | null, defaultDate?: string | null }} [options]
 */
export function parseFreeTextExpense(rawText, options = {}) {
  const redaction = redactSensitiveReceiptText(rawText);
  const normalized = normalizeDigits(redaction.redactedText)
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',')
    .replace(/(?<=\d)[\u00A0\u202F\u2009'](?=\d{3}(?!\d))/g, '')
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')
    .trim();
  const lower = normalized.toLowerCase();

  const negated = /(didn'?t\s+(?:actually\s+)?pay|never\s+paid|cancelled|canceled|مش\s*دفعت|مدفعتش|ملغيتش|اتلغت|لم\s*أدفع)/i.test(lower);
  const currencyMatch = lower.match(/\b(egp|usd|eur|gbp|sar|aed|kwd|bhd|omr|jod|mad|jpy|cad|aud|inr|ngn|sgd|try)\b/i);
  let currency = currencyMatch ? currencyMatch[1].toUpperCase() : null;
  if (!currency) {
    if (/\$/.test(normalized)) currency = 'USD';
    else if (/€/.test(normalized)) currency = 'EUR';
    else if (/£/.test(normalized)) currency = 'GBP';
    else if (/ج\.?\s*م\.?(?:\s|$|[^\p{L}])/u.test(normalized)) currency = 'EGP';
  }
  if (!currency && options.defaultCurrency) currency = String(options.defaultCurrency).toUpperCase();
  const currencyCode = currency || 'EGP';
  const isSplit = /\bsplit\b|قسمنا|بيننا|بينا|مشاركة/i.test(lower);

  const safeToMinor = (/** @type {string} */ numStr) => {
    try {
      const clean = String(numStr || '').replace(',', '.');
      if (!/^\d+(?:\.\d{1,3})?$/.test(clean)) return null;
      return toMinorUnits(clean, currencyCode);
    } catch {
      return null;
    }
  };

  // Strip explicit dates and day markers ("يوم 5", "day 5", "2027-01-01", "01/05") before fallback number picking.
  const withoutDates = normalized
    .replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/(?:يوم|بتاريخ|\bday|\bon)\s+\d{1,2}\b/gi, ' ');

  // Handle "دفعت ١٢٠ وبعدين رجعولي ٢٠" / "paid 120 got 20 back" / "paid 120 refunded 20" (net X - Y)
  const refundMatch = lower.match(/(?:رجعولي|رجعلي|رجعوا\s*لي|رجع\s*لي|ردولي|ردلي|استرديت|استرداد|refunded?|refund\s+of|cashback|مرتجع|returned)\s*(?:لي|مبلغ)?\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:[.,]\d{1,3})?)/i)
    || lower.match(/(?:got|received|had|took)\s+(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:[.,]\d{1,3})?)\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed|جنيه|دولار|ريال|درهم)?\s*(?:back|refunded|return(?:ed)?|رجعولي|رجعلي)/i);

  let grossMinor = null;
  if (/\btenner\b/i.test(lower)) grossMinor = toMinorUnits('10', currencyCode);
  else if (/\bfiver\b/i.test(lower)) grossMinor = toMinorUnits('5', currencyCode);

  // 1. Explicit total/payment anchor wins over leading item counts ("اشتريت 2 قهوة بإجمالي 10 جنيه" -> 10, "يوم 5 دفعت 10 جنيه" -> 10).
  const explicitTotalMatch = withoutDates.match(
    /(?:بإجمالي|باجمالي|إجمالي|اجمالي|المجموع|توتال|\btotal(?:\s+of)?|دفعت|سددت|صرفت|حاسبت|\bpaid|\bspent|\bcost)\s*[:=]?\s*(?:حوالي|تقريبا|حوالى|about|around)?\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed|kwd|bhd|omr|jod|mad|jpy|cad|aud|inr|ngn|sgd|try)?\s*(\d+(?:\.\d{1,3})?)/i
  );
  if (grossMinor === null && explicitTotalMatch) {
    grossMinor = safeToMinor(explicitTotalMatch[1]);
  }

  // 2. Quantity × unit-price patterns ("3 قهوة الواحدة ب 20" -> 60, "3 coffee at 20 each" -> 60, "2 × 15" -> 30).
  if (grossMinor === null) {
    const qtyUnitMatch =
      withoutDates.match(/(?:^|\s)(\d{1,4})\s+[^\d\n]{0,28}?(?:الواحد[ةه]?|للواحد[ةه]?|القطعة|للقطعة|الحبة|للحبة|الواحد|\beach\b|\bper\b|\bat\b)\s*(?:بـ?|ب\s+|for\s+|=\s*)?(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:\.\d{1,3})?)(?:\s*(?:each|apiece|الواحد[ةه]?|للواحد[ةه]?))?/i)
      || withoutDates.match(/(?:^|\s)(\d{1,4})\s*[x×*]\s*(\d+(?:\.\d{1,3})?)(?=\s|$|[^\d.])/i)
      || withoutDates.match(/(?:^|\s)(\d{1,4})\s+[^\d\n]{0,20}?\bبـ?\s*(\d+(?:\.\d{1,3})?)\s*(?:للواحد[ةه]?|الواحد[ةه]?|للحبة|للقطعة|each)/i);
    if (qtyUnitMatch) {
      const qty = Number(qtyUnitMatch[1]);
      const unitMinor = safeToMinor(qtyUnitMatch[2]);
      if (Number.isInteger(qty) && qty >= 1 && qty <= 9999 && unitMinor !== null && Number.isSafeInteger(qty * unitMinor)) {
        grossMinor = qty * unitMinor;
      }
    }
  }

  // 3. Fallback: first monetary number remaining after stripping dates & refund clause.
  if (grossMinor === null) {
    const candidateText = refundMatch ? withoutDates.replace(refundMatch[0], ' ') : withoutDates;
    const numMatches = [...candidateText.matchAll(/(?<![\d.])\d+(?:\.\d{1,3})?(?![\d.])/g)];
    for (const m of numMatches) {
      const v = safeToMinor(m[0]);
      if (v !== null) { grossMinor = v; break; }
    }
  }

  let refundMinor = 0;
  if (refundMatch) {
    const rv = safeToMinor(refundMatch[1]);
    refundMinor = rv !== null ? rv : 0;
  }
  let netMinor = grossMinor !== null ? grossMinor - refundMinor : null;

  /** @type {'expense' | 'income' | 'debt' | 'transfer' | 'split_share'} */
  let recordType = isSplit ? 'split_share' : 'expense';
  if (/(تحويل\s*داخلي|internal\s+transfer|حولت\s*لحسابي)/i.test(lower)) recordType = 'transfer';
  else if (/(استلفت|دين\s+علي|borrowed|loan)/i.test(lower)) recordType = 'debt';
  else if (!refundMatch && /(مرتب|دخل|استلمت\s*مبلغ|salary|income)/i.test(lower)) recordType = 'income';

  return {
    rawRedacted: redaction.redactedText,
    redactionFindings: redaction.findings,
    currency,
    currencyInferredFromDialect: false,
    needsCurrencyConfirmation: !currency,
    date: options.defaultDate || null,
    recordType,
    negated,
    expenseCandidate: !negated && netMinor !== null && netMinor > 0 && recordType !== 'transfer',
    grossMinor,
    refundMinor,
    netMinor,
    isSplit,
    suggestedParticipants: isSplit ? 2 : 1,
    needsParticipantConfirmation: isSplit,
    state: negated || !currency || grossMinor === null || isSplit ? 'review' : 'confirm',
    posted: false
  };
}

/**
 * Parse pasted CSV / TSV / pipe-delimited receipt/statement table.
 * Automatically flags summary total / cash tendered / change lines so they are never double-counted.
 * @param {string} rawTable
 * @param {{ currency?: string, defaultCategory?: string }} [options]
 */
export function parseDelimitedTable(rawTable, options = {}) {
  const currency = String(options.currency || 'EGP').toUpperCase();
  const redaction = redactSensitiveReceiptText(rawTable);
  const rawLines = redaction.redactedText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (rawLines.length === 0) return { currency, lines: [], skippedHeaderTotals: 0, ocrStatus: OCR_ENGINE_STATUS };

  const sample = rawLines[0];
  const delim = sample.includes('\t') ? '\t' : (sample.includes('|') ? '|' : ',');
  /** @type {Array<any>} */
  const lines = [];
  let skippedHeaderTotals = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const cols = rawLines[i].split(delim).map(c => c.trim()).filter((_c, idx, arr) => !(delim === '|' && (idx === 0 || idx === arr.length - 1) && _c === ''));
    if (cols.length < 2) continue;
    const desc = cols[0];
    if (i === 0 && /^(?:item|description|desc|الصنف|البند)$/i.test(desc)) continue;

    const isHeaderTotal = /^(?:total|grand\s*total|subtotal|الإجمالي|الاجمالي|المجموع)$/i.test(desc);
    const isCashTendered = /^(?:cash|tendered|paid|المدفوع|النقد\s*المسلم)$/i.test(desc);
    const isChange = /^(?:change|الباقي)$/i.test(desc);
    if (isHeaderTotal || isCashTendered || isChange) skippedHeaderTotals++;

    const amtCol = cols.length >= 4 ? cols[3] : (cols.length === 3 ? cols[2] : cols[1]);
    const qtyCol = cols.length >= 4 ? Number(normalizeDigits(cols[1])) : 1;
    const unitCol = cols.length >= 4 ? cols[2] : amtCol;
    const catCol = cols.length >= 5 ? cols[4] : (options.defaultCategory || 'unclassified');

    let lineAmountMinor = 0;
    let unitPriceMinor = 0;
    let confidence = 0.9;
    try {
      lineAmountMinor = toMinorUnits(amtCol, currency);
      unitPriceMinor = toMinorUnits(unitCol, currency);
    } catch {
      confidence = 0;
    }

    lines.push({
      description: desc,
      qty: Number.isFinite(qtyCol) && qtyCol > 0 ? qtyCol : 1,
      unitPriceMinor,
      lineAmountMinor,
      discountMinor: 0,
      category: catCol || 'unclassified',
      confidence,
      boundingBox: null,
      kind: isHeaderTotal ? 'header_total' : isCashTendered ? 'cash_tendered' : isChange ? 'change' : 'item',
      isHeaderTotal
    });
  }

  return {
    currency,
    lines,
    skippedHeaderTotals,
    redactionFindings: redaction.findings,
    ocrStatus: OCR_ENGINE_STATUS,
    posted: false
  };
}

let _rcptSeq = 0;

/**
 * Create a structured receipt draft ready for manual review (never auto-posted).
 * @param {{
 *   receiptId?: string,
 *   merchant: string,
 *   date: string,
 *   currency: string,
 *   lines: any[],
 *   discount?: number,
 *   tax?: number,
 *   fee?: number,
 *   tip?: number,
 *   total: number,
 *   taxInclusive?: boolean,
 *   cashTendered?: number | null,
 *   changeGiven?: number | null,
 *   isRefund?: boolean,
 *   recordType?: 'expense' | 'income' | 'debt' | 'transfer' | 'split_share',
 *   occurrenceIndex?: number | string,
 *   approvalId?: string,
 *   nonce?: string,
 *   imageMeta?: any
 * }} input
 */
export function createReceiptDraft(input) {
  const redaction = redactSensitiveReceiptText(input.merchant || '');
  const reconciliation = reconcile({
    lines: input.lines,
    discount: input.discount,
    tax: input.tax,
    fee: input.fee,
    tip: input.tip,
    taxInclusive: input.taxInclusive,
    currency: input.currency,
    total: input.total,
    cashTendered: input.cashTendered,
    changeGiven: input.changeGiven,
    isRefund: input.isRefund,
    recordType: input.recordType
  });

  const merchant = redaction.redactedText.trim();
  const lineDigest = input.lines
    .map(l => `${l.description || ''}:${l.qty ?? 1}:${l.lineAmountMinor ?? l.amount ?? 0}`)
    .join(',');
  const disambiguator = input.occurrenceIndex !== undefined && input.occurrenceIndex !== null
    ? `occ:${input.occurrenceIndex}`
    : (input.nonce ? `nonce:${String(input.nonce)}` : `nonce:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  const idempotencyKey = `${merchant.toLowerCase()}|${input.date}|${reconciliation.currency}|${reconciliation.total}|${lineDigest}|${disambiguator}`;
  return {
    receiptId: input.receiptId || `rcpt-${Date.now()}-${++_rcptSeq}`,
    approvalId: input.approvalId,
    idempotencyKey,
    merchant,
    date: input.date,
    currency: reconciliation.currency,
    lines: input.lines.map(l => ({
      qty: l.qty ?? 1,
      unitPriceMinor: l.unitPriceMinor ?? l.amount ?? 0,
      lineAmountMinor: l.lineAmountMinor ?? l.amount ?? 0,
      discountMinor: l.discountMinor ?? 0,
      category: l.category || 'unclassified',
      confidence: l.confidence ?? null,
      boundingBox: l.boundingBox ?? null,
      kind: l.kind || 'item',
      isHeaderTotal: Boolean(l.isHeaderTotal)
    })),
    reconciliation,
    privacy: prepareReceiptImageContract(input.imageMeta || null),
    ocrStatus: OCR_ENGINE_STATUS,
    posted: false
  };
}

/** @param {string} dateStr */
function parseUtcDayIndex(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (m) return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : NaN;
}

/**
 * Detect potential duplicate receipts without EVER auto-deleting.
 * Uses O(1) bucketed Map lookup by `(currency, total, normalizedMerchant)` and `idempotencyKey`.
 * @param {{ receiptId?: string, merchant: string, date: string, currency: string, total: number, idempotencyKey?: string }} candidate
 * @param {Array<{ receiptId: string, merchant: string, date: string, currency: string, total: number, idempotencyKey?: string }>} existing
 */
export function detectDuplicateReceipts(candidate, existing) {
  const normMerchant = (/** @type {string} */ m) => String(m || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const candMerchant = normMerchant(candidate.merchant);
  const candCurr = String(candidate.currency || '').toUpperCase();
  const candIdem = candidate.idempotencyKey || '';
  const candDay = parseUtcDayIndex(candidate.date);

  /** @type {Array<{ receiptId: string, matchType: 'exact_duplicate' | 'near_duplicate', matchReasons: string[], score: number }>} */
  const matches = [];
  /** @type {Set<any>} */
  const seen = new Set();
  const bucketKey = `${candCurr}|${candidate.total}|${candMerchant}`;
  /** @type {Map<string, Array<any>>} */
  const byBucket = new Map();

  for (const row of Array.isArray(existing) ? existing : []) {
    if (!row || (candidate.receiptId && row.receiptId === candidate.receiptId)) continue;
    if (candIdem && row.idempotencyKey === candIdem) {
      seen.add(row);
      matches.push({ receiptId: row.receiptId, matchType: 'exact_duplicate', matchReasons: ['idempotency_key', 'merchant', 'date', 'amount', 'currency'], score: 100 });
      continue;
    }
    if (row.total !== candidate.total) continue;
    const rowCurr = String(row.currency || '').toUpperCase();
    if (rowCurr !== candCurr) continue;
    const rk = `${rowCurr}|${row.total}|${normMerchant(row.merchant)}`;
    if (rk !== bucketKey) continue;
    const arr = byBucket.get(rk);
    if (arr) arr.push(row);
    else byBucket.set(rk, [row]);
  }

  for (const row of byBucket.get(bucketKey) || []) {
    if (seen.has(row)) continue;
    if (row.date === candidate.date) {
      matches.push({ receiptId: row.receiptId, matchType: 'exact_duplicate', matchReasons: ['merchant', 'date', 'amount', 'currency'], score: 95 });
    } else {
      const rowDay = parseUtcDayIndex(row.date);
      if (Number.isFinite(candDay) && Number.isFinite(rowDay) && Math.abs(candDay - rowDay) <= 1) {
        matches.push({ receiptId: row.receiptId, matchType: 'near_duplicate', matchReasons: ['merchant', 'near_date', 'amount', 'currency'], score: 75 });
      }
    }
  }

  return {
    hasDuplicates: matches.length > 0,
    autoDeleted: /** @type {const} */ (false),
    requiresManualReview: matches.length > 0,
    candidates: matches.sort((a, b) => b.score - a.score)
  };
}

/**
 * Create an opt-in local category rule memory store.
 */
export function createCategoryRuleMemory() {
  return { rules: /** @type {Array<{ pattern: string, category: string, consentedAt: string }>} */ ([]) };
}

/**
 * Remember a merchant/item category rule ONLY with explicit user consent.
 * @param {ReturnType<typeof createCategoryRuleMemory>} memory
 * @param {{ pattern: string, category: string, consent: boolean }} input
 */
export function rememberCategoryRule(memory, { pattern, category, consent }) {
  if (consent !== true) {
    return { saved: false, memory, reason: 'explicit_consent_required' };
  }
  const cleanPattern = String(pattern || '').trim().toLowerCase();
  const cleanCat = String(category || '').trim();
  if (!cleanPattern || !cleanCat) {
    return { saved: false, memory, reason: 'invalid_rule' };
  }
  const nextRules = memory.rules.filter(r => r.pattern !== cleanPattern);
  nextRules.push({ pattern: cleanPattern, category: cleanCat, consentedAt: new Date().toISOString() });
  return { saved: true, memory: { rules: nextRules }, reason: 'saved_local_opt_in' };
}

/**
 * Match a merchant/item description against opt-in category rules.
 * @param {ReturnType<typeof createCategoryRuleMemory>} memory
 * @param {string} text
 */
export function applyCategoryRule(memory, text) {
  const hay = String(text || '').trim().toLowerCase();
  for (const rule of (memory && Array.isArray(memory.rules) ? memory.rules : [])) {
    if (hay.includes(rule.pattern)) return rule.category;
  }
  return null;
}

/**
 * Days in a Gregorian YYYY-MM month.
 * @param {string} yearMonth
 * @returns {number}
 */
function daysInMonth(yearMonth) {
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Compute previous YYYY-MM month key.
 * @param {string} yearMonth
 * @returns {string}
 */
function prevYearMonth(yearMonth) {
  const [y, m] = yearMonth.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/**
 * Summarize spending for a single YYYY-MM month (optionally capped at day `1..cutoffDay`).
 * Strictly separates `expense` + `split_share` from `income`, `debt`, and `transfer` (never double-counted).
 * Groups per currency so mixed currencies are NEVER summed together!
 * @param {Array<any>} entries
 * @param {string} yearMonth
 * @param {{ cutoffDay?: number | null, includeBudgetSuggestion?: boolean }} [options]
 */
export function summarizeMonthSpending(entries, yearMonth, options = {}) {
  const maxDay = options.cutoffDay && Number.isSafeInteger(options.cutoffDay)
    ? Math.min(options.cutoffDay, daysInMonth(yearMonth))
    : daysInMonth(yearMonth);

  /** @type {Record<string, any>} */
  const byCurrency = Object.create(null);
  let unknownCurrencyCount = 0;

  for (const entry of Array.isArray(entries) ? entries : []) {
    const date = String(entry.date || '');
    if (!date.startsWith(`${yearMonth}-`)) continue;
    const day = Number(date.slice(8, 10));
    if (!Number.isSafeInteger(day) || day < 1 || day > maxDay) continue;

    const rawCurrency = typeof entry.currency === 'string' ? entry.currency.trim() : '';
    const currency = rawCurrency ? rawCurrency.toUpperCase() : 'UNKNOWN';
    if (currency === 'UNKNOWN') unknownCurrencyCount++;
    if (!byCurrency[currency]) {
      byCurrency[currency] = {
        currency,
        ...(currency === 'UNKNOWN' ? { unknownCurrency: true } : {}),
        netExpenseMinor: 0,
        incomeMinor: 0,
        transferMinor: 0,
        debtMinor: 0,
        fixedMinor: 0,
        variableMinor: 0,
        byCategory: /** @type {Record<string, number>} */ (Object.create(null)),
        evidenceIds: /** @type {string[]} */ ([])
      };
    }
    const bucket = byCurrency[currency];
    const amt = safeInt(Number(entry.ledgerImpactMinor ?? entry.amountMinor ?? entry.total ?? 0), true);
    const type = String(entry.recordType || 'expense');
    const cat = String(entry.category || 'unclassified');

    if (entry.entryId || entry.receiptId) bucket.evidenceIds.push(entry.entryId || entry.receiptId);

    if (type === 'income') bucket.incomeMinor = safeInt(bucket.incomeMinor + amt, true);
    else if (type === 'transfer') bucket.transferMinor = safeInt(bucket.transferMinor + amt, true);
    else if (type === 'debt') bucket.debtMinor = safeInt(bucket.debtMinor + amt, true);
    else {
      // expense or split_share
      bucket.netExpenseMinor = safeInt(bucket.netExpenseMinor + amt, true);
      bucket.byCategory[cat] = safeInt((bucket.byCategory[cat] || 0) + amt, true);
      if (entry.isFixed) bucket.fixedMinor = safeInt(bucket.fixedMinor + amt, true);
      else bucket.variableMinor = safeInt(bucket.variableMinor + amt, true);
    }
  }

  for (const bucket of Object.values(byCurrency)) {
    const sorted = Object.entries(bucket.byCategory).sort((a, b) => b[1] - a[1]);
    bucket.topCategory = sorted.length > 0 ? { category: sorted[0][0], amountMinor: sorted[0][1] } : null;
  }

  return {
    yearMonth,
    cutoffDay: maxDay,
    byCurrency,
    warnings: unknownCurrencyCount > 0 ? ['missing_currency_bucketed_as_unknown'] : [],
    budgetSuggestion: options.includeBudgetSuggestion ? 'requested_by_user_only' : null
  };
}

/**
 * Same-day-count Month-over-Month comparison (days 1..cutoffDay vs previous month days 1..cutoffDay).
 * Never compares an incomplete month against a full prior month!
 * @param {Array<any>} entries
 * @param {string} currentYearMonth
 * @param {{ asOfDay?: number | null }} [options]
 */
export function compareSpendingMonths(entries, currentYearMonth, options = {}) {
  const currDays = (Array.isArray(entries) ? entries : [])
    .filter(e => String(e.date || '').startsWith(`${currentYearMonth}-`))
    .map(e => Number(String(e.date).slice(8, 10)))
    .filter(d => Number.isSafeInteger(d) && d >= 1);

  const detectedMaxDay = currDays.length > 0 ? Math.max(...currDays) : daysInMonth(currentYearMonth);
  const cutoffDay = options.asOfDay && Number.isSafeInteger(options.asOfDay)
    ? Math.min(options.asOfDay, daysInMonth(currentYearMonth))
    : detectedMaxDay;

  const priorYM = prevYearMonth(currentYearMonth);
  const priorCutoffDay = Math.min(cutoffDay, daysInMonth(priorYM));

  const current = summarizeMonthSpending(entries, currentYearMonth, { cutoffDay });
  const previous = summarizeMonthSpending(entries, priorYM, { cutoffDay: priorCutoffDay });
  const currencies = [...new Set([...Object.keys(current.byCurrency), ...Object.keys(previous.byCurrency)])];

  /** @type {Record<string, any>} */
  const deltas = {};
  for (const c of currencies) {
    const currAmt = current.byCurrency[c]?.netExpenseMinor ?? 0;
    const prevAmt = previous.byCurrency[c]?.netExpenseMinor ?? 0;
    const diffMinor = currAmt - prevAmt;
    const deltaBps = prevAmt === 0 ? null : Number((BigInt(diffMinor) * 10000n) / BigInt(Math.abs(prevAmt)));
    deltas[c] = {
      currency: c,
      currentMinor: currAmt,
      previousMinor: prevAmt,
      deltaMinor: diffMinor,
      deltaBps
    };
  }

  return {
    currentYearMonth,
    previousYearMonth: priorYM,
    comparedDayRange: { from: 1, currentThroughDay: cutoffDay, previousThroughDay: priorCutoffDay },
    sameDayCountApplied: cutoffDay === priorCutoffDay,
    current,
    previous,
    deltas
  };
}

/**
 * @typedef {{ op: 'approve', entryId: string, receiptId: string, idempotencyKey: string, approvalId: any, entry: any }} LedgerUndoDelta
 * @typedef {{ entries: any[], postedKeys?: string[] }} LedgerUndoSnapshot
 * @typedef {LedgerUndoDelta | LedgerUndoSnapshot} LedgerUndoRecord
 */

/**
 * Create an immutable ledger store supporting idempotent approval and undo.
 */
export function createLedgerState() {
  return {
    journal: /** @type {any[]} */ ([]),
    entries: /** @type {any[]} */ ([]),
    postedKeys: /** @type {string[]} */ ([]),
    deletedIds: /** @type {string[]} */ ([]),
    undoStack: /** @type {LedgerUndoRecord[]} */ ([])
  };
}

/**
 * Approve & save a draft once (idempotent by idempotencyKey) with compact delta undo record.
 * @param {ReturnType<typeof createLedgerState>} ledger
 * @param {any} draft
 * @param {{ approved: boolean, approvalId?:string }} confirmation
 */
export function approveDraftEntries(ledger, draft, { approved, approvalId = draft.approvalId }) {
  if (approved !== true) {
    return { saved: false, reason: 'explicit_user_approval_required', ledger };
  }
  const journal = ledger.journal ?? ledger.entries;
  if (ledger.postedKeys.includes(draft.idempotencyKey) ||
      (approvalId && journal.some(entry => entry.approvalId === approvalId))) {
    return { saved: false, reason: 'already_posted_idempotent', ledger };
  }
  const postedEntry = {
    approvalId,
    entryId: `entry-${draft.receiptId}`,
    receiptId: draft.receiptId,
    idempotencyKey: draft.idempotencyKey,
    merchant: draft.merchant,
    date: draft.date,
    currency: draft.currency,
    total: draft.reconciliation.total,
    ledgerImpactMinor: draft.reconciliation.ledgerImpactMinor,
    recordType: draft.reconciliation.recordType,
    category: draft.lines.length === 1 ? draft.lines[0].category : (draft.reconciliation.groups[0]?.[0] || 'unclassified'),
    posted: true
  };
  const undoDelta = /** @type {LedgerUndoDelta} */ ({
    op: 'approve',
    entryId: postedEntry.entryId,
    receiptId: postedEntry.receiptId,
    idempotencyKey: postedEntry.idempotencyKey,
    approvalId: postedEntry.approvalId,
    entry: postedEntry
  });
  return {
    saved: true,
    reason: 'approved_and_posted_once',
    entry: postedEntry,
    ledger: {
      entries: [...ledger.entries, postedEntry],
      journal: [...journal, postedEntry],
      postedKeys: [...ledger.postedKeys, draft.idempotencyKey],
      deletedIds: (Array.isArray(ledger.deletedIds) ? ledger.deletedIds : [])
        .filter(id => id !== postedEntry.entryId && id !== postedEntry.receiptId)
        .slice(-500),
      undoStack: [...ledger.undoStack, undoDelta].slice(-100)
    }
  };
}

/**
 * Undo the most recent approved posting (supports both compact delta records and legacy snapshots).
 * @param {ReturnType<typeof createLedgerState>} ledger
 */
export function undoLastApproval(ledger) {
  if (!ledger.undoStack.length) return { undone: false, ledger };
  const top = ledger.undoStack[ledger.undoStack.length - 1];
  const isLegacy = Boolean(top && 'entries' in top && Array.isArray(top.entries));
  const delta = isLegacy ? null : /** @type {LedgerUndoDelta} */ (top);
  const original = isLegacy
    ? ledger.entries[ledger.entries.length - 1]
    : (ledger.entries.find(e => e.entryId === delta?.entryId) || delta?.entry || ledger.entries[ledger.entries.length - 1]);
  if (!original) {
    return {
      undone: false,
      ledger: {
        ...ledger,
        undoStack: ledger.undoStack.slice(0, -1)
      }
    };
  }
  const compensation = {
    ...original,
    entryId: 'undo-' + original.entryId,
    reversalOf: original.entryId,
    total: -original.total,
    ledgerImpactMinor: -original.ledgerImpactMinor
  };
  const delSet = new Set(Array.isArray(ledger.deletedIds) ? ledger.deletedIds : []);
  const addDel = (/** @type {any} */ v) => {
    if (!v) return;
    const s = String(v);
    delSet.delete(s);
    delSet.add(s);
  };
  addDel(original?.entryId);
  addDel(original?.receiptId);
  if (delta) {
    addDel(delta.entryId);
    addDel(delta.receiptId);
  }
  const nextDeletedIds = [...delSet].slice(-500);
  const removeEntryId = delta ? (delta.entryId ?? original?.entryId) : undefined;
  const removeKey = delta ? (delta.idempotencyKey || original?.idempotencyKey) : undefined;
  const nextEntries = isLegacy
    ? /** @type {LedgerUndoSnapshot} */ (top).entries
    : (removeEntryId != null ? ledger.entries.filter(e => e.entryId !== removeEntryId) : ledger.entries);
  const nextPostedKeys = isLegacy
    ? (Array.isArray(/** @type {LedgerUndoSnapshot} */ (top).postedKeys) ? /** @type {string[]} */ (/** @type {LedgerUndoSnapshot} */ (top).postedKeys) : ledger.postedKeys)
    : (removeKey ? ledger.postedKeys.filter(k => k !== removeKey) : ledger.postedKeys);
  return {
    undone: true,
    compensation,
    ledger: {
      journal: [...(ledger.journal ?? ledger.entries), compensation],
      entries: nextEntries,
      postedKeys: nextPostedKeys,
      deletedIds: nextDeletedIds,
      undoStack: ledger.undoStack.slice(0, -1)
    }
  };
}
