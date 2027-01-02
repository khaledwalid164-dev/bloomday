// @ts-check
// BloomDay Money Studio — Lightweight delta-undo (<=100 deltas, <1KB each),
// Arabic/EN NLP amount extraction, exact FX swap inversion, multi-currency normalized donuts,
// RFC-4180 CSV import, and smooth Show More pagination (+15/click).
import {
  createLedgerState, createReceiptDraft, detectDuplicateReceipts,
  formatMinorUnits, toMinorUnits, getCurrencyDecimals
} from './spending-ledger.js';
import {
  CURRENCY_DECIMALS, OFFLINE_REFERENCE_FX_BASE, OFFLINE_REFERENCE_FX_DATE, OFFLINE_REFERENCE_FX_RATES,
  convertCurrencyExact, fetchReferenceRates, getOfflineReferenceRates,
  normalizeDigits, normalizeDecimalString, invertRate, swapFxPair
} from './fx-converter.js';

export { normalizeDigits, OFFLINE_REFERENCE_FX_RATES, getOfflineReferenceRates };

const common = ['EGP', 'DZD', 'INR', 'BDT', 'SAR', 'AED', 'USD', 'EUR'];
const other = Object.keys(CURRENCY_DECIMALS).filter(c => !common.includes(c)).sort();
const MAX_UNDO_DELTAS = 100;
const PAGE_SIZE = 15;
const MAX_DELTA_BYTES = 1024;

const EXP_CATS = [
  { id: 'food', icon: '🍲', color: '#D99AA8', ar: 'أكل', en: 'Food', kw: /أكل|اكل|طعام|غداء|عشاء|فطور|قهوة|قهوه|كافيه|مطعم|شاي|عصير|سوبرماركت|بقالة|بقاله|خبز|فواكه|خضار|food|lunch|dinner|breakfast|coffee|cafe|tea|grocery|groceries|snack|meal|restaurant/i },
  { id: 'transport', icon: '🚗', color: '#E6B77A', ar: 'مواصلات', en: 'Transport', kw: /مواصلات|أوبر|اوبر|كريم|تاكسي|مترو|باص|اتوبيس|أتوبيس|قطار|بنزين|وقود|سولار|باركينج|تذكرة|uber|careem|taxi|bus|metro|train|fuel|gas|petrol|parking|transport|ride/i },
  { id: 'shopping', icon: '🛍️', color: '#B48CD9', ar: 'تسوق', en: 'Shopping', kw: /تسوق|شوبينج|ملابس|هدوم|حذاء|جزمة|شنطة|ساعة|إلكترونيات|موبايل|هاتف|أمازون|امازون|طلب|shopping|clothes|shoes|bag|amazon|order|store|mall|buy/i },
  { id: 'bills', icon: '🧾', color: '#7B3F52', ar: 'فواتير', en: 'Bills', kw: /فاتورة|فواتير|كهرباء|مياه|ميه|غاز|إنترنت|انترنت|نت|إيجار|ايجار|شحن|رصيد|تليفون|bill|bills|electricity|water|internet|wifi|rent|phone|utility|utilities|subscription|اشتراك/i },
  { id: 'study', icon: '📚', color: '#6FA1B8', ar: 'دراسة', en: 'Study', kw: /دراسة|دراسه|كتاب|كتب|كورس|دورة|جامعة|جامعه|مدرسة|مدرسه|مصاريف\s*دراس|قلم|أدوات|مذكرة|مطبعة|study|book|books|course|tuition|school|university|exam|stationery/i },
  { id: 'health', icon: '💚', color: '#8FA67A', ar: 'صحة', en: 'Health', kw: /صحة|صحه|دواء|دوا|صيدلية|صيدليه|دكتور|طبيب|عيادة|مستشفى|تحليل|أشعة|علاج|جيم|رياضة|health|pharmacy|medicine|doctor|clinic|hospital|lab|gym|fitness|dental/i },
  { id: 'selfcare', icon: '🧴', color: '#F1B6A8', ar: 'عناية', en: 'Care', kw: /عناية|عنايه|بشرة|بشره|شعر|كريم|عطر|مكياج|ميكب|صالون|حلاقة|حلاقه|سبا|صابون|skincare|beauty|makeup|hair|salon|spa|perfume|care|cream/i },
  { id: 'other', icon: '✨', color: '#A595A0', ar: 'أخرى', en: 'Other', kw: /(?!)/ }
];
const INC_CATS = [
  { id: 'salary', icon: '💼', color: '#6D9F71', ar: 'راتب', en: 'Salary', kw: /راتب|مرتب|معاش|salary|payroll|wage|paycheck/i },
  { id: 'freelance', icon: '💻', color: '#5D8AA8', ar: 'عمل حر', en: 'Freelance', kw: /عمل\s*حر|فريلانس|مشروع|عميل|تصميم|برمجة|freelance|project|client|gig|contract/i },
  { id: 'gift', icon: '🎁', color: '#E6B77A', ar: 'مصروف / هدية', en: 'Gift / Allowance', kw: /هدية|هديه|مصروف|عيدية|مكافأة|مكافاه|بونص|gift|allowance|bonus|tip|reward/i },
  { id: 'invest', icon: '📈', color: '#8FBC8F', ar: 'استثمار', en: 'Investment', kw: /استثمار|أرباح|ارباح|عائد|فائدة|أسهم|اسهم|بورصة|invest|dividend|interest|profit|stock/i },
  { id: 'other_inc', icon: '✨', color: '#B8C49A', ar: 'أخرى', en: 'Other', kw: /(?!)/ }
];

/** @type {ReadonlyArray<[string, RegExp]>} */
const CUR_TOKENS = [
  ['GBP', /(?:جنيه\s*[إا]سترلين[يى]|[إا]سترلين[يى]|gbp|£)/i],
  ['SAR', /(?:ريال\s*سعود[يى]|ر\.?س\.?|ريال|sar)/i],
  ['QAR', /(?:ريال\s*قطر[يى]|ر\.?ق\.?|qar)/i],
  ['OMR', /(?:ريال\s*عمان[يى]|ر\.?ع\.?|omr)/i],
  ['AED', /(?:درهم\s*[إا]مارات[يى]|د\.?[إا]\.?|درهم|aed)/i],
  ['MAD', /(?:درهم\s*مغرب[يى]|د\.?م\.?|mad)/i],
  ['DZD', /(?:دينار\s*جزائر[يى]|د\.?ج\.?|dzd)/i],
  ['KWD', /(?:دينار\s*كويت[يى]|د\.?ك\.?|kwd)/i],
  ['JOD', /(?:دينار\s*[أا]ردن[يى]|د\.?[أا]\.?|jod)/i],
  ['BHD', /(?:دينار\s*بحرين[يى]|د\.?ب\.?|bhd)/i],
  ['TND', /(?:دينار\s*تونس[يى]|tnd)/i],
  ['EGP', /(?:جنيه(?:ا|اً|ات)?|ج\.?م\.?|egp|l\.?e\.?|pounds?)/i],
  ['USD', /(?:دولار(?:ات)?|usd|\$)/i],
  ['EUR', /(?:يورو|eur|€)/i],
  ['INR', /(?:روبي[ةه]|inr|₹)/i],
  ['BDT', /(?:تاكا|bdt|৳)/i],
  ['TRY', /(?:لير[ةه]|try|₺)/i]
];
const CUR_WORD_SRC = 'جنيه(?:ا|اً|ات)?|ج\\.?م\\.?|ج(?=\\s|$|[،,.;:!?])|دولار(?:ات)?|يورو|ريال(?:\\s*(?:سعود|قطر|عمان)[يى])?|ر\\.?[سقع]\\.?|درهم(?:\\s*(?:[إا]مارات|مغرب)[يى])?|د\\.?[إاجمكب]\\.?|دينار(?:\\s*(?:جزائر|كويت|[أا]ردن|بحرين|تونس)[يى])?|روبي[ةه]|تاكا|لير[ةه]|egp|usd|eur|gbp|sar|aed|dzd|kwd|jod|qar|bhd|omr|mad|inr|bdt|tnd|try|l\\.e\\.?|le(?=\\s|$)|pounds?|\\$|€|£|₹|৳|₺';
const CUR_AFTER_RE = new RegExp(`^\\s*(?:${CUR_WORD_SRC})`, 'iu');
const CUR_BEFORE_RE = new RegExp(`(?:^|[\\s،,.;:!?(\\-])(?:${CUR_WORD_SRC})\\s*$`, 'iu');
const TOTAL_KW_RE = /(?:^|[\s،,.;:!?(\-])(?:(?:ب|و|ف|ل)?(?:ال)?[إا]جمال[يى]|(?:ب|ال)?مجموع|(?:ال)?صاف[يى]|grand\s*total|sub\s*-?\s*total|total|sum|net|altogether)(?:\s*[:=]\s*|\s+(?:هو|كان|قدره|مبلغ|بقيمة|is|was|of|amount)?\s*|\s*)$/iu;
const PAY_KW_RE = /(?:^|[\s،,.;:!?(\-])(?:دفعت|دفع|سددت|صرفت|مصروف|[أا]نفقت|بثمن|ثمن|تمن|بسعر|سعر|تكلفة|بتكلفة|تكلف|حساب|الحساب|مبلغ|بمبلغ|بقيمة|قيمة|قدره|مقابل|قبضت|استلمت|راتب[يى]?|مرتب[يى]?|مكاف[أا]ة|هدية|دخل|paid|pay|spent|spend|cost|costs|price|priced|bill|amount|worth|charged|received|earned|salary|income|bonus|بـ\s*|ب(?=\s*\d)|=)\s*[:=]?\s*$/iu;
const WEAK_FOR_RE = /(?:^|[\s،,.;:!?(\-])(?:for|at)\s*[:=]?\s*$/iu;
const DATE_CTX_RE = /(?:^|[\s،,.;:!?(\-])(?:يوم|ليوم|في\s+يوم|بتاريخ|تاريخ|شهر|عام|سنة|الساعة|ساعة|دقيقة|رقم|فاتورة\s*رقم|طلب\s*رقم|كود|مرجع|دور|شقة|طابق|day|on|date|month|year|at|hour|time|no\.?|num(?:ber)?|ref|order|invoice\s*#|id|#)\s*[:=#-]?\s*$/iu;
const BUY_VERB_RE = /(?:^|[\s،,.;:!?(\-])(?:اشتريت|[أا]شتريت|شريت|جبت|طلبت|bought|ordered|got|purchased)\s*$/iu;
const UNIT_AFTER_RE = /^\s*(?:حب[ةه]|حبات|قطع[ةه]|قطع|علب[ةه]|علب|كيس|[أا]كياس|زجاج[ةه]|زجاجات|كوب|[أا]كواب|فنجان|كوباية|كوبايات|وجب[ةه]|وجبات|مر[ةه]|مرات|[أا]شخاص|[أا]فراد|[أا]يام|ساعات|دقائق|[أا]شهر|شهور|[أا]سابيع|سنوات|كيلو|جرام|لتر|متر|مقاس|items?|pcs?|pieces?|cups?|coffees?|teas?|bottles?|packs?|boxes?|meals?|times?|days?|hours?|mins?|minutes?|months?|weeks?|years?|kg|g|ml|l|x(?:\s|$))/iu;
const INCOME_KW_RE = /راتب|مرتب|معاش|دخل|[إا]يراد|قبضت|استلمت|مكاف[أا]ة|بونص|هدية|فريلانس|عمل\s*حر|salary|income|payroll|wage|bonus|allowance|received|earned|freelance/i;
const HEADER_SKIP_RE = /^(?:total|grand\s*total|subtotal|cash|tendered|change|الإجمالي|الاجمالي|المجموع|المدفوع|النقد\s*المسلم|الباقي)$/i;
const SAFE_CAT = (/** @type {string} */ c) => (Object.hasOwn(Object.prototype, c) ? 'other' : c);

/** Detect currency code from text. @param {string} text @returns {string|null} */
function detectCurrency(text) {
  for (const [code, re] of CUR_TOKENS) if (re.test(text)) return code;
  if (/(?:^|[\d\s])ج(?:\s|$|[،,.;:!?])/u.test(text)) return 'EGP';
  return null;
}

/** Match category id from text for income or expense. @param {string} text @param {'expense'|'income'} kind */
function detectCategory(text, kind) {
  const list = kind === 'income' ? INC_CATS : EXP_CATS;
  for (const c of list) if (c.kw.test(text)) return c.id;
  return kind === 'income' ? 'other_inc' : 'other';
}

/** Extract ISO date YYYY-MM-DD from normalized text if present. @param {string} norm */
function extractDate(norm) {
  const iso = /\b(20\d{2}|19\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/.exec(norm);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const dmy = /\b(0?[1-9]|[12]\d|3[01])[-/](0?[1-9]|1[0-2])[-/](20\d{2}|19\d{2})\b/.exec(norm);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return null;
}

/** Mask dates, times, and card-like spans with equal-length spaces to preserve offsets. @param {string} s */
function maskNonAmounts(s) {
  return s
    .replace(/\b(?:20\d{2}|19\d{2})[-/]\d{1,2}[-/]\d{1,2}\b/g, m => ' '.repeat(m.length))
    .replace(/\b\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?\b/g, m => ' '.repeat(m.length))
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, m => ' '.repeat(m.length));
}

/**
 * Convert a decimal string safely to minor units without throwing on excess precision.
 * @param {string} decimalStr @param {string} currency
 */
function safeToMinor(decimalStr, currency) {
  try {
    return toMinorUnits(decimalStr, currency);
  } catch {
    const dec = getCurrencyDecimals(currency);
    const num = Number(decimalStr);
    if (!Number.isFinite(num)) return null;
    const rounded = Math.round(num * (10 ** dec));
    return Number.isSafeInteger(rounded) ? rounded : null;
  }
}

/**
 * Format exact integer minor units with Western ASCII digits (0-9) and thousands grouping.
 * Never emits Arabic-Indic digits regardless of OS/browser locale.
 * @param {number} minor
 * @param {string} [currency]
 * @returns {string}
 */
export function formatMoneyDisplay(minor, currency = 'EGP') {
  const raw = normalizeDigits(formatMinorUnits(minor, currency));
  const neg = raw.startsWith('-');
  const unsigned = neg ? raw.slice(1) : raw;
  const [intPart, fracPart] = unsigned.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '−' : ''}${grouped}${fracPart !== undefined ? '.' + fracPart : ''}`;
}

/**
 * Default ISO date for the active YYYY-MM month: today if current month, else last day of that month.
 * @param {string} yearMonth
 * @param {string} todayIso
 * @returns {string}
 */
export function defaultDateForMonth(yearMonth, todayIso) {
  if (/^\d{4}-\d{2}$/.test(yearMonth) && todayIso.startsWith(yearMonth + '-')) return todayIso;
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return todayIso;
  const [y, m] = yearMonth.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${yearMonth}-${String(lastDay).padStart(2, '0')}`;
}

/** @param {bigint} a @param {bigint} b */
function bigGcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) { const t = x % y; x = y; y = t; }
  return x === 0n ? 1n : x;
}

/** @param {bigint} n @param {bigint} d */
function makeRat(n, d) {
  if (d === 0n) throw new Error('division_by_zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = bigGcd(n, d);
  const rn = n / g;
  const rd = d / g;
  if (rn.toString().length > 250 || rd.toString().length > 250) throw new Error('overflow');
  return { n: rn, d: rd };
}

/** @param {string} decimalStr */
function decimalToRat(decimalStr) {
  const norm = normalizeDecimalString(decimalStr);
  if (!norm || /e/i.test(norm)) return null;
  const match = /^([+-]?)(\d*)\.?(\d*)$/.exec(norm);
  if (!match || !(match[2] || match[3])) return null;
  const scale = match[3].length;
  return makeRat(BigInt(match[1] + match[2] + match[3]), 10n ** BigInt(scale));
}

/** @param {{n:bigint,d:bigint}} r @param {string} currency */
function ratToMinor(r, currency) {
  const dec = getCurrencyDecimals(currency);
  const unit = 10n ** BigInt(dec);
  const num = r.n * unit;
  const half = r.d / 2n;
  const rounded = num >= 0n ? (num + half) / r.d : -((-num + half) / r.d);
  const out = Number(rounded);
  if (!Number.isSafeInteger(out)) return null;
  return out === 0 ? 0 : out;
}

/**
 * Multiply two decimal strings exactly via BigInt rationals and round half away from zero to minor units.
 * @param {string} aStr @param {string} bStr @param {string} currency
 */
function multiplyDecimalsToMinor(aStr, bStr, currency) {
  try {
    const a = decimalToRat(aStr);
    const b = decimalToRat(bStr);
    if (!a || !b) return null;
    return ratToMinor(makeRat(a.n * b.n, a.d * b.d), currency);
  } catch { return null; }
}

/**
 * Safe non-eval recursive-descent arithmetic expression evaluator using exact BigInt rationals.
 * Supports +, -, *, / (and ×, ÷, Unicode minus, Arabic digits/decimals, parentheses, thousands commas).
 * @param {string|number} expr
 * @param {string} [currency]
 */
export function evalAmountExpression(expr, currency = 'EGP') {
  const cur = String(currency || 'EGP').trim().toUpperCase();
  const fail = (/** @type {string} */ error) => ({ ok: false, error, amountMinor: null, amount: null, formatted: null, currency: cur });
  if (expr == null) return fail('empty');
  let raw = normalizeDigits(expr)
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/([\d)\s])[xX](?=[\d(\s])/g, '$1*')
    .trim();
  if (!raw) return fail('empty');
  if (raw.length > 200) return fail('too_long');
  if (/[^0-9.,+\-*/()\s]/.test(raw)) return fail('invalid_chars');

  /** @type {Array<{t:'num',v:string}|{t:'op',v:string}|{t:'lp'}|{t:'rp'}>} */
  const tokens = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '(') { tokens.push({ t: 'lp' }); i++; continue; }
    if (ch === ')') { tokens.push({ t: 'rp' }); i++; continue; }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') { tokens.push({ t: 'op', v: ch }); i++; continue; }
    let j = i;
    while (j < raw.length && /[0-9.,]/.test(raw[j])) j++;
    const numTok = raw.slice(i, j);
    if (!normalizeDecimalString(numTok)) return fail('invalid_number');
    tokens.push({ t: 'num', v: numTok });
    i = j;
    if (tokens.length > 80) return fail('too_complex');
  }
  if (!tokens.length) return fail('empty');

  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];

  /** @typedef {{n:bigint,d:bigint}} Rat */

  /** @returns {Rat} */
  function parseExpr() {
    let left = parseTerm();
    for (;;) {
      const tok = peek();
      if (tok?.t !== 'op' || (tok.v !== '+' && tok.v !== '-')) break;
      eat();
      const right = parseTerm();
      left = tok.v === '+'
        ? makeRat(left.n * right.d + right.n * left.d, left.d * right.d)
        : makeRat(left.n * right.d - right.n * left.d, left.d * right.d);
    }
    return left;
  }

  /** @returns {Rat} */
  function parseTerm() {
    let left = parseUnary();
    for (;;) {
      const tok = peek();
      if (tok?.t !== 'op' || (tok.v !== '*' && tok.v !== '/')) break;
      eat();
      const right = parseUnary();
      if (tok.v === '*') left = makeRat(left.n * right.n, left.d * right.d);
      else {
        if (right.n === 0n) throw new Error('division_by_zero');
        left = makeRat(left.n * right.d, left.d * right.n);
      }
    }
    return left;
  }

  /** @returns {Rat} */
  function parseUnary() {
    const tok = peek();
    if (tok?.t === 'op' && (tok.v === '+' || tok.v === '-')) {
      eat();
      const v = parseUnary();
      return tok.v === '-' ? { n: -v.n, d: v.d } : v;
    }
    return parsePrimary();
  }

  /** @returns {Rat} */
  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('syntax_error');
    if (tok.t === 'num') {
      eat();
      const rat = decimalToRat(tok.v);
      if (!rat) throw new Error('invalid_number');
      return rat;
    }
    if (tok.t === 'lp') {
      if (++depth > 16) throw new Error('too_deep');
      eat();
      const val = parseExpr();
      if (peek()?.t !== 'rp') throw new Error('unbalanced_parens');
      eat();
      depth--;
      return val;
    }
    throw new Error('syntax_error');
  }

  try {
    const rat = parseExpr();
    if (pos !== tokens.length) return fail('syntax_error');
    const minor = ratToMinor(rat, cur);
    if (minor == null) return fail('overflow');
    const dec = getCurrencyDecimals(cur);
    return {
      ok: true,
      amountMinor: minor,
      amount: minor / (10 ** dec),
      formatted: formatMinorUnits(minor, cur),
      currency: cur
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'syntax_error');
  }
}

const EXPLICIT_TOTAL_OVERRIDE_RE = /(?:^|[\s،,.;:!?(\-])(?:(?:ب|و|ف|ل)?(?:ال)?[إا]جمال[يى]|(?:ب|ال)?مجموع|(?:ال)?صاف[يى]|grand\s*total|sub\s*-?\s*total|total|sum|net|altogether)(?:[\s:=]|$)/iu;
const PAID_REFUND_AR_EN_RE = /(?:رجعولي|رجعلي|رجعوا\s*لي|رجع\s*لي|ردولي|ردلي|استرديت|استرداد|refunded?|refund\s+of|refund|returned|كاش\s*باك|cashback|مرتجع)\s*(?:لي|مبلغ|منهم|منها)?\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:[.,]\d{1,4})?)/iu;
const GOT_BACK_RE = /(?:got|received|had|took|came)\s+(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:[.,]\d{1,4})?)\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed|جنيه(?:ا|اً|ات)?|دولار(?:ات)?|ريال|درهم|دينار)?\s*(?:back|refunded|return(?:ed)?|رجعولي|رجعلي)/iu;
const QTY_OP_RE = /(?<![\p{L}\d.,])(\d+(?:[.,]\d{1,3})?)\s*(?:[×*]|(?<=[\d\s])[xX](?=[\d\s]))\s*(\d+(?:[.,]\d{1,4})?)(?![\d.,\p{L}])/u;
const QTY_AR_UNIT_RE = /(?<![\p{L}\d.,])(\d+(?:[.,]\d{1,3})?)(?:\s+[^\n،,.;:!?]{0,28}?)?\s+(?:سعر\s+الواحد[ةه]?|تمن\s+الواحد[ةه]?|ثمن\s+الواحد[ةه]?|كل\s+واحد[ةه]?|للواحد[ةه]?|للوحد[ةه]|الواحد[ةه]?|القطع[ةه]|للفرد)\s*(?:بـ?|ب|هو|يساوي|[:=])?\s*(?:[\$€£₹৳₺]\s*)?(\d+(?:[.,]\d{1,4})?)(?![\d.,])/iu;
const QTY_EN_UNIT_RE = /(?<![\p{L}\d.,])(\d+(?:[.,]\d{1,3})?)(?:\s+(?!for\b|at\b|paid\b|spent\b|total\b)[^\n،,.;:!?]{0,28}?)?\s+(?:at|@)\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:[.,]\d{1,4})?)(?:\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed|pounds?|dollars?))?\s*(?:each|apiece|per\s+(?:unit|item|piece|cup|one)|\/\s*(?:ea|each|unit|pc|pcs|item|cup))?(?![\d.,])/iu;
const QTY_EACH_AFTER_RE = /(?<![\p{L}\d.,])(\d+(?:[.,]\d{1,3})?)(?:\s+[^\n،,.;:!?]{0,28}?)?\s+(?:each|for)\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:[.,]\d{1,4})?)(?:\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed|pounds?|dollars?))?\s*(?:each|apiece|per\s+(?:unit|item|piece|cup|one))(?![\d.,])/iu;
const QTY_BARE_EACH_RE = /(?<![\p{L}\d.,])(\d+(?:[.,]\d{1,3})?)(?:\s+[^\n،,.;:!?]{0,28}?)?\s+each\s*(?:[\$€£₹৳₺]|egp|usd|eur|gbp|sar|aed)?\s*(\d+(?:[.,]\d{1,4})?)(?![\d.,])/iu;

/**
 * Parse Arabic/English free-text finance entry with Arabic-Indic numeral normalization,
 * explicit total override, paid-minus-refund, quantity x unit price, and date/quantity exclusion.
 * @param {string} rawText
 * @param {{ defaultCurrency?: string|null, defaultDate?: string|null }} [options]
 */
export function parseFinanceText(rawText, options = {}) {
  const norm = normalizeDigits(rawText).trim();
  const masked = maskNonAmounts(norm);
  const currencyDetected = detectCurrency(norm);
  const currency = currencyDetected || (options.defaultCurrency ? String(options.defaultCurrency).toUpperCase() : null);
  const curCode = currency || 'EGP';
  const date = extractDate(norm) || options.defaultDate || null;
  const numRe = /(?<![\d.,])(?:\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3}){2,}|\d+)(?:[.,]\d{1,4})?(?![\d.,])/g;

  /** @type {Array<{raw:string,normalized:string,amount:number,score:number,start:number,end:number,dateOnly:boolean}>} */
  const candidates = [];
  let match;
  while ((match = numRe.exec(masked)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    const normalized = normalizeDecimalString(raw);
    if (!normalized) continue;
    const amount = Number(normalized);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const before = norm.slice(Math.max(0, start - 32), start);
    const after = norm.slice(end, Math.min(norm.length, end + 28));
    let score = 0;
    let dateOnly = false;
    const hasCurAfter = CUR_AFTER_RE.test(after);
    const hasCurBefore = CUR_BEFORE_RE.test(before);
    const hasTotal = TOTAL_KW_RE.test(before);
    const hasPay = PAY_KW_RE.test(before);
    const hasUnitAfter = UNIT_AFTER_RE.test(after);

    if (hasTotal) score += 110;
    else if (hasPay) score += 90;
    else if (WEAK_FOR_RE.test(before) && !hasUnitAfter) score += 60;

    if (hasCurAfter || hasCurBefore) score += 70;
    if (DATE_CTX_RE.test(before) && !hasCurAfter && !hasTotal) { score -= 140; dateOnly = true; }
    if (BUY_VERB_RE.test(before) && !hasCurAfter && !hasTotal) score -= 50;
    if (hasUnitAfter && !hasCurAfter && !hasTotal) score -= 90;
    if (/^\s*[×*xX](?:\s|\d|$)/.test(after) || /[×*xX]\s*$/.test(before)) score -= 55;
    if (!hasTotal && !hasPay && !hasCurAfter && !hasCurBefore && !dateOnly && /^[^\S\r\n]+[\p{L}]/u.test(after)) score -= 25;
    if (normalized.includes('.') && !dateOnly) score += 8;

    candidates.push({ raw, normalized, amount, score, start, end, dateOnly });
  }

  const hasExplicitTotal = EXPLICIT_TOTAL_OVERRIDE_RE.test(masked);
  const refundMatch = PAID_REFUND_AR_EN_RE.exec(masked) || GOT_BACK_RE.exec(masked);
  const dec = getCurrencyDecimals(curCode);

  // 1) Paid − Refund exact net math (e.g. "دفعت 120 وبعدين رجعولي 20" / "paid 120 got 20 back")
  if (refundMatch && !hasExplicitTotal) {
    const rStart = refundMatch.index;
    const rEnd = rStart + refundMatch[0].length;
    const rNorm = normalizeDecimalString(refundMatch[1]);
    const refundMinor = rNorm ? safeToMinor(rNorm, curCode) : null;
    const paidCand = candidates.find(c => !c.dateOnly && (c.end <= rStart || c.start >= rEnd));
    if (paidCand && refundMinor != null && refundMinor > 0) {
      const grossMinor = safeToMinor(paidCand.normalized, curCode);
      if (grossMinor != null) {
        const netMinor = grossMinor - refundMinor;
        const kind = 'expense';
        return {
          text: norm,
          amount: netMinor / (10 ** dec),
          amountStr: formatMinorUnits(netMinor, curCode),
          amountMinor: netMinor,
          grossMinor,
          refundMinor,
          isRefund: netMinor < 0,
          ledgerImpactMinor: netMinor,
          breakdown: 'paid_minus_refund',
          currency,
          needsCurrencyConfirmation: !currencyDetected,
          kind,
          category: detectCategory(norm, kind),
          date,
          note: norm.slice(0, 100),
          candidates: candidates.map(({ raw, normalized, amount, score }) => ({ raw, normalized, amount, score }))
        };
      }
    } else if (refundMinor != null && refundMinor > 0 && !paidCand) {
      const kind = 'expense';
      return {
        text: norm,
        amount: refundMinor / (10 ** dec),
        amountStr: formatMinorUnits(refundMinor, curCode),
        amountMinor: refundMinor,
        grossMinor: 0,
        refundMinor,
        isRefund: true,
        ledgerImpactMinor: -refundMinor,
        breakdown: 'refund_only',
        currency,
        needsCurrencyConfirmation: !currencyDetected,
        kind,
        category: detectCategory(norm, kind),
        date,
        note: norm.slice(0, 100),
        candidates: candidates.map(({ raw, normalized, amount, score }) => ({ raw, normalized, amount, score }))
      };
    }
  }

  // 2) Quantity × Unit Price (ONLY when no explicit إجمالي / total override is present!)
  if (!hasExplicitTotal) {
    const mOp = QTY_OP_RE.exec(masked);
    const mAr = !mOp ? QTY_AR_UNIT_RE.exec(masked) : null;
    const qtyMatch = mOp
      || mAr
      || QTY_EACH_AFTER_RE.exec(masked)
      || QTY_BARE_EACH_RE.exec(masked)
      || (/\beach\b|@|\bper\s+(?:unit|item|piece|cup|one)\b/i.test(masked) ? QTY_EN_UNIT_RE.exec(masked) : null);
    if (qtyMatch) {
      const beforeQty = masked.slice(Math.max(0, qtyMatch.index - 20), qtyMatch.index);
      const qRaw = qtyMatch[1];
      const uRaw = qtyMatch[2];
      const afterQty = masked.slice(qtyMatch.index + qRaw.length, qtyMatch.index + qRaw.length + 18);
      const qIsCurrencyAmount = Boolean(mAr) && CUR_AFTER_RE.test(afterQty);
      if (!DATE_CTX_RE.test(beforeQty) && !qIsCurrencyAmount) {
        const prodMinor = multiplyDecimalsToMinor(qRaw, uRaw, curCode);
        if (prodMinor != null && prodMinor > 0) {
          const kind = INCOME_KW_RE.test(norm) ? 'income' : 'expense';
          return {
            text: norm,
            amount: prodMinor / (10 ** dec),
            amountStr: formatMinorUnits(prodMinor, curCode),
            amountMinor: prodMinor,
            qty: Number(normalizeDecimalString(qRaw)),
            unitPrice: Number(normalizeDecimalString(uRaw)),
            breakdown: 'qty_x_unit',
            currency,
            needsCurrencyConfirmation: !currencyDetected,
            kind,
            category: detectCategory(norm, kind),
            date,
            note: norm.slice(0, 100),
            candidates: candidates.map(({ raw, normalized, amount, score }) => ({ raw, normalized, amount, score }))
          };
        }
      }
    }
  }

  const kind = INCOME_KW_RE.test(norm) ? 'income' : 'expense';
  let best = null;
  for (const c of candidates) {
    if (!best || c.score > best.score || (c.score === best.score && c.end > best.end)) best = c;
  }
  const valid = best && !(best.dateOnly && best.score <= -100) ? best : null;
  const amountMinor = valid ? safeToMinor(valid.normalized, curCode) : null;

  return {
    text: norm,
    amount: valid ? valid.amount : null,
    amountStr: valid ? valid.normalized : null,
    amountMinor,
    currency,
    needsCurrencyConfirmation: !currencyDetected,
    kind,
    category: detectCategory(norm, kind),
    date,
    note: norm.slice(0, 100),
    candidates: candidates.map(({ raw, normalized, amount, score }) => ({ raw, normalized, amount, score }))
  };
}

/**
 * Trim oversized string fields so every delta-undo entry stays strictly < 1 KB.
 * @param {unknown} obj
 * @returns {Record<string, unknown>|null}
 */
function slimRecord(obj) {
  if (!obj || typeof obj !== 'object') return null;
  /** @type {Record<string, unknown>} */
  const copy = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'lines' || k === 'reconciliation' || k === 'privacy' || k === 'ocrStatus') continue;
    copy[k] = typeof v === 'string' && v.length > 140 ? v.slice(0, 140) : v;
  }
  if (JSON.stringify(copy).length > 420) {
    for (const key of ['note', 'merchant', 'label', 'idempotencyKey']) {
      if (typeof copy[key] === 'string' && copy[key].length > 48) copy[key] = copy[key].slice(0, 48);
    }
  }
  return copy;
}

/**
 * Push a lightweight delta-undo entry onto `state.moneyDeltaUndo`, capped at 100 deltas (<1KB each).
 * Clears legacy full-snapshot `state.ledgerState.undoStack` and `state.moneyRedoStack`.
 * @param {any} state
 * @param {{op:'add'|'delete'|'edit', kind:'expense'|'income', id:string, prev?:any, next?:any, ts?:number}} delta
 * @param {{keepRedo?:boolean}} [opts]
 */
export function pushDeltaUndo(state, delta, opts = {}) {
  if (!state || !delta || !delta.id) return null;
  const op = delta.op;
  const kind = delta.kind;
  if (!['add', 'delete', 'edit'].includes(op) || !['expense', 'income'].includes(kind)) return null;
  if (state.ledgerState && Array.isArray(state.ledgerState.undoStack) && state.ledgerState.undoStack.length) {
    state.ledgerState.undoStack = [];
  }
  const entry = {
    op,
    kind,
    id: String(delta.id),
    prev: delta.prev ? slimRecord(delta.prev) : null,
    next: delta.next ? slimRecord(delta.next) : null,
    ts: Number.isFinite(delta.ts) ? Number(delta.ts) : Date.now()
  };
  if (JSON.stringify(entry).length >= MAX_DELTA_BYTES) {
    if (entry.prev && typeof entry.prev.note === 'string') entry.prev.note = entry.prev.note.slice(0, 24);
    if (entry.next && typeof entry.next.note === 'string') entry.next.note = entry.next.note.slice(0, 24);
    if (entry.prev && typeof entry.prev.merchant === 'string') entry.prev.merchant = entry.prev.merchant.slice(0, 24);
    if (entry.next && typeof entry.next.merchant === 'string') entry.next.merchant = entry.next.merchant.slice(0, 24);
  }
  const stack = state.moneyDeltaUndo ??= [];
  stack.push(entry);
  if (stack.length > MAX_UNDO_DELTAS) stack.splice(0, stack.length - MAX_UNDO_DELTAS);
  if (!opts.keepRedo) state.moneyRedoStack = [];
  return entry;
}

const MAX_TOMBSTONES = 500;

/**
 * Append a deduplicated tombstone ID to a bounded array (<= 500).
 * @param {string[]|undefined} arr
 * @param {string} id
 * @returns {string[]}
 */
function appendTombstone(arr, id) {
  const s = String(id);
  const next = Array.isArray(arr) ? arr.filter(x => String(x) !== s) : [];
  next.push(s);
  return next.length > MAX_TOMBSTONES ? next.slice(-MAX_TOMBSTONES) : next;
}

/** @param {any} state @param {'expense'|'income'} kind @param {string} id @param {any} rec */
function applyUpsert(state, kind, id, rec) {
  if (!rec) return;
  if (kind === 'income') {
    const list = state.incomeEntries ??= [];
    const idx = list.findIndex((/** @type {Record<string, unknown>} */ x) => String(x.id) === id);
    if (idx >= 0) list[idx] = { ...rec };
    else list.push({ ...rec });
    if (Array.isArray(state.moneyState?.deletedIncomeIds)) {
      state.moneyState.deletedIncomeIds = state.moneyState.deletedIncomeIds.filter((/** @type {unknown} */ d) => String(d) !== id);
    }
  } else {
    const l = state.ledgerState ??= createLedgerState();
    const list = l.entries ??= [];
    const idx = list.findIndex((/** @type {Record<string, unknown>} */ e) => String(e.entryId || e.receiptId) === id);
    if (idx >= 0) list[idx] = { ...rec };
    else list.push({ ...rec });
    if (rec.idempotencyKey) {
      l.postedKeys ??= [];
      if (!l.postedKeys.includes(rec.idempotencyKey)) l.postedKeys.push(rec.idempotencyKey);
    }
    if (Array.isArray(l.deletedIds)) {
      l.deletedIds = l.deletedIds.filter((/** @type {unknown} */ d) => String(d) !== id && (!rec.receiptId || String(d) !== String(rec.receiptId)));
    }
  }
}

/** @param {any} state @param {'expense'|'income'} kind @param {string} id @param {any} rec @param {boolean} markDeleted */
function applyRemove(state, kind, id, rec, markDeleted) {
  if (kind === 'income') {
    const list = state.incomeEntries ??= [];
    const idx = list.findIndex((/** @type {Record<string, unknown>} */ x) => String(x.id) === id);
    if (idx >= 0) list.splice(idx, 1);
    const ms = state.moneyState ??= {};
    ms.deletedIncomeIds = appendTombstone(ms.deletedIncomeIds, id);
  } else {
    const l = state.ledgerState ??= createLedgerState();
    const list = l.entries ??= [];
    const idx = list.findIndex((/** @type {Record<string, unknown>} */ e) => String(e.entryId || e.receiptId) === id);
    const removed = idx >= 0 ? list.splice(idx, 1)[0] : rec;
    const key = removed?.idempotencyKey || rec?.idempotencyKey;
    if (key && Array.isArray(l.postedKeys)) l.postedKeys = l.postedKeys.filter((/** @type {unknown} */ k) => k !== key);
    if (markDeleted) {
      l.deletedIds = appendTombstone(l.deletedIds, id);
    }
  }
}

/**
 * Pop and apply the latest delta-undo (or redo when `opts.redo === true`).
 * @param {any} state
 * @param {{redo?:boolean}} [opts]
 */
export function popDeltaUndo(state, opts = {}) {
  const redo = Boolean(opts.redo);
  const srcKey = redo ? 'moneyRedoStack' : 'moneyDeltaUndo';
  const dstKey = redo ? 'moneyDeltaUndo' : 'moneyRedoStack';
  const src = state?.[srcKey];
  if (!Array.isArray(src) || !src.length) return { ok: false, undone: false, redone: false, delta: null };
  const delta = src.pop();
  const { op, kind, id, prev, next } = delta;
  const target = redo ? op : (op === 'add' ? 'delete' : op === 'delete' ? 'add' : 'edit');
  if (target === 'add') {
    const baseRec = redo ? next : prev;
    const upsertRec = baseRec ? { ...baseRec, updatedAt: Date.now() } : baseRec;
    applyUpsert(state, kind, id, upsertRec);
  } else if (target === 'delete') {
    applyRemove(state, kind, id, redo ? prev : next, (redo && op === 'delete') || (!redo && op === 'add'));
  } else {
    applyUpsert(state, kind, id, redo ? next : prev);
  }

  const dst = state[dstKey] ??= [];
  dst.push(delta);
  if (dst.length > MAX_UNDO_DELTAS) dst.splice(0, dst.length - MAX_UNDO_DELTAS);
  return { ok: true, undone: !redo, redone: redo, delta };
}

/**
 * Append an approved expense entry directly into ledger without O(n^2) snapshot cloning.
 * @param {any} state
 * @param {ReturnType<typeof createReceiptDraft> & {importKey?:string|null}} draft
 * @param {{importKey?:string|null, isRefund?:boolean}} [extra]
 */
function commitExpenseNoSnapshot(state, draft, extra = {}) {
  const l = state.ledgerState ??= createLedgerState();
  l.entries ??= [];
  l.postedKeys ??= [];
  l.undoStack = [];
  if (l.postedKeys.includes(draft.idempotencyKey)) return { saved: false, entry: null };
  const importKey = extra.importKey || draft.importKey || null;
  const isRefund = extra.isRefund ?? Boolean(draft.reconciliation.isRefund);
  const ledgerImpactMinor = isRefund ? -Math.abs(draft.reconciliation.total) : draft.reconciliation.ledgerImpactMinor;
  const entry = {
    approvalId: draft.approvalId,
    entryId: `entry-${draft.receiptId}`,
    receiptId: draft.receiptId,
    idempotencyKey: draft.idempotencyKey,
    ...(importKey ? { importKey } : {}),
    merchant: draft.merchant,
    date: draft.date,
    currency: draft.currency,
    total: draft.reconciliation.total,
    ledgerImpactMinor,
    isRefund,
    recordType: draft.reconciliation.recordType,
    category: draft.lines.length === 1 ? draft.lines[0].category : (draft.reconciliation.groups[0]?.[0] || 'unclassified'),
    posted: true,
    updatedAt: Date.now()
  };
  l.entries.push(entry);
  l.postedKeys.push(draft.idempotencyKey);
  pushDeltaUndo(state, { op: 'add', kind: 'expense', id: entry.entryId, prev: null, next: entry });
  return { saved: true, entry };
}

/**
 * Convert a single minor-unit amount into `baseCurrency` using manual pair overrides, live FX rates,
 * or optional offline reference FX rates. Tracks which rate tier was used.
 * @param {number} minor
 * @param {string} fromCur
 * @param {string} baseCurrency
 * @param {Record<string,number|string|null>} rates
 * @param {string} ratesBaseCurrency
 * @param {Record<string,number|string|null>} manualRates
 * @param {Record<string,number|string|null>|null} fallbackRates
 * @param {string} fallbackRatesBaseCurrency
 * @returns {{minor:number, source:'same'|'manual'|'live'|'reference'}|null}
 */
function convertMinorToBase(minor, fromCur, baseCurrency, rates, ratesBaseCurrency, manualRates, fallbackRates, fallbackRatesBaseCurrency) {
  if (fromCur === baseCurrency) return { minor, source: 'same' };
  const amtStr = formatMinorUnits(minor, fromCur);
  const directKey = manualRates[`${fromCur}_${baseCurrency}`] ?? manualRates[`${fromCur}/${baseCurrency}`] ?? manualRates[`${fromCur}->${baseCurrency}`];
  if (directKey != null && directKey !== '') {
    const res = convertCurrencyExact({ amount: amtStr, from: fromCur, to: baseCurrency, baseCurrency: fromCur, manualRate: directKey });
    if (res.ok && res.convertedMinor != null) return { minor: res.convertedMinor, source: 'manual' };
  }
  const revKey = manualRates[`${baseCurrency}_${fromCur}`] ?? manualRates[`${baseCurrency}/${fromCur}`] ?? manualRates[`${baseCurrency}->${fromCur}`];
  if (revKey != null && revKey !== '') {
    const res = convertCurrencyExact({ amount: amtStr, from: fromCur, to: baseCurrency, rates: { [fromCur]: 1, [baseCurrency]: revKey }, baseCurrency: fromCur });
    if (res.ok && res.convertedMinor != null) return { minor: res.convertedMinor, source: 'manual' };
  }
  if (rates && Object.keys(rates).length > 0) {
    const res = convertCurrencyExact({ amount: amtStr, from: fromCur, to: baseCurrency, rates, baseCurrency: ratesBaseCurrency });
    if (res.ok && res.convertedMinor != null) return { minor: res.convertedMinor, source: 'live' };
  }
  if (fallbackRates && Object.keys(fallbackRates).length > 0) {
    const res = convertCurrencyExact({ amount: amtStr, from: fromCur, to: baseCurrency, rates: fallbackRates, baseCurrency: fallbackRatesBaseCurrency });
    if (res.ok && res.convertedMinor != null) return { minor: res.convertedMinor, source: 'reference' };
  }
  return null;
}

/**
 * Normalize multi-currency entries into `baseCurrency` using exact signed minor-unit math.
 * `totalMinor` is the exact signed sum (expenses minus refunds) so `Income - NetExpenses === Net`.
 * Negative category totals are clamped to >= 0 ONLY for donut arc percentages.
 * Always returns `byCurrency` preserving EVERY currency's exact original-unit total.
 * @param {Array<any>} items
 * @param {{
 *   baseCurrency?:string,
 *   rates?:Record<string,number|string|null>,
 *   ratesBaseCurrency?:string,
 *   manualRates?:Record<string,number|string|null>,
 *   fallbackRates?:Record<string,number|string|null>|null,
 *   fallbackRatesBaseCurrency?:string,
 *   useReferenceFallback?:boolean
 * }} [options]
 */
export function computeNormalizedCategoryTotals(items, options = {}) {
  const baseCurrency = String(options.baseCurrency || 'EGP').trim().toUpperCase();
  const rates = options.rates || {};
  const ratesBaseCurrency = String(options.ratesBaseCurrency || 'USD').trim().toUpperCase();
  const manualRates = options.manualRates || {};
  const fallbackRates = options.fallbackRates !== undefined
    ? options.fallbackRates
    : (options.useReferenceFallback ? OFFLINE_REFERENCE_FX_RATES : null);
  const fallbackRatesBaseCurrency = String(options.fallbackRatesBaseCurrency || OFFLINE_REFERENCE_FX_BASE).trim().toUpperCase();

  /** @type {Map<string, number>} */
  const catMap = new Map();
  /** @type {Record<string, number>} */
  const byCurrency = {};
  /** @type {Set<string>} */
  const convertedCurrencies = new Set();
  /** @type {Set<string>} */
  const referenceConvertedCurrencies = new Set();
  /** @type {Array<{id:string,currency:string,amountMinor:number,category:string}>} */
  const unconverted = [];
  let convertedCount = 0;

  for (const item of Array.isArray(items) ? items : []) {
    const cur = String(item?.currency || baseCurrency).trim().toUpperCase();
    const rawMinor = Number(item?.ledgerImpactMinor ?? (item?.isRefund ? -Math.abs(Number(item?.total ?? item?.amountMinor ?? 0)) : (item?.total ?? item?.amountMinor ?? 0)));
    if (!Number.isSafeInteger(rawMinor)) continue;
    byCurrency[cur] = (byCurrency[cur] || 0) + rawMinor;
    const cat = String(item?.category || item?.lines?.[0]?.category || 'other');
    const converted = convertMinorToBase(rawMinor, cur, baseCurrency, rates, ratesBaseCurrency, manualRates, fallbackRates, fallbackRatesBaseCurrency);
    if (!converted) {
      unconverted.push({ id: String(item?.entryId || item?.receiptId || item?.id || ''), currency: cur, amountMinor: rawMinor, category: cat });
      continue;
    }
    if (cur !== baseCurrency) {
      convertedCurrencies.add(cur);
      convertedCount++;
      if (converted.source === 'reference') referenceConvertedCurrencies.add(cur);
    }
    catMap.set(cat, (catMap.get(cat) || 0) + converted.minor);
  }

  // Exact signed integer sum (expenses minus refunds) — NEVER clamp before summing!
  const signedEntries = [...catMap.entries()];
  const totalMinor = signedEntries.reduce((s, [, v]) => s + v, 0);
  const positiveTotalMinor = signedEntries.reduce((s, [, v]) => s + Math.max(0, v), 0);
  /** @type {Record<string, number>} */
  const totalsByCategory = {};
  /** @type {Record<string, number>} */
  const percentages = {};
  /** @type {Record<string, number>} */
  const roundedPercentages = {};
  for (const [k, v] of signedEntries) {
    totalsByCategory[k] = v;
    const slice = Math.max(0, v);
    percentages[k] = positiveTotalMinor > 0 ? (slice / positiveTotalMinor) * 100 : 0;
    roundedPercentages[k] = positiveTotalMinor > 0 ? Math.round((slice / positiveTotalMinor) * 100) : 0;
  }

  return {
    baseCurrency,
    totalMinor,
    positiveTotalMinor,
    totalsByCategory,
    byCurrency,
    percentages,
    roundedPercentages,
    convertedCount,
    convertedCurrencies: [...convertedCurrencies],
    referenceConvertedCurrencies: [...referenceConvertedCurrencies],
    usedReferenceFallback: referenceConvertedCurrencies.size > 0,
    unconvertedCount: unconverted.length,
    unconverted,
    usedFx: convertedCurrencies.size > 0
  };
}

/** Detect CSV delimiter outside double quotes on the first non-empty record. @param {string} text */
function detectCsvDelimiter(text) {
  let inQuotes = false;
  let commas = 0, semis = 0, tabs = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') { i++; continue; }
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
      else if (ch === '\t') tabs++;
      else if (ch === '\n' || ch === '\r') break;
    }
  }
  if (semis > commas && semis >= tabs) return ';';
  if (tabs > commas && tabs > semis) return '\t';
  return ',';
}

/** RFC-4180 tokenizer supporting quoted commas, embedded newlines, escaped "" quotes. @param {string} text @param {string} delim */
function tokenizeRfc4180(text, delim) {
  /** @type {string[][]} */
  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let unclosedQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some(c => c.trim() !== '')) records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) unclosedQuote = true;
  row.push(field);
  if (row.some(c => c.trim() !== '')) records.push(row);
  return { records, unclosedQuote };
}

const CSV_HEADERS = {
  date: /^(?:date|dt|day|التاريخ|تاريخ|اليوم|يوم)$/i,
  amount: /^(?:amount|amt|total|price|cost|value|sum|المبلغ|مبلغ|القيمة|قيمة|السعر|سعر|الإجمالي|الاجمالي|اجمالي)$/i,
  category: /^(?:category|cat|group|الفئة|فئة|التصنيف|تصنيف|القسم|قسم)$/i,
  currency: /^(?:currency|cur|ccy|العملة|عملة)$/i,
  type: /^(?:type|kind|record\s*type|النوع|نوع|الحركة|حركة)$/i,
  note: /^(?:note|notes|description|desc|merchant|item|title|label|memo|الوصف|وصف|ملاحظة|ملاحظات|المتجر|متجر|الصنف|صنف|البند|بند|البيان|بيان|الاسم|اسم)$/i
};

/** @param {string[]} cols */
function mapCsvHeader(cols) {
  /** @type {Record<string, number>} */
  const map = {};
  for (let i = 0; i < cols.length; i++) {
    const h = cols[i].replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, ' ');
    for (const [key, re] of Object.entries(CSV_HEADERS)) {
      if (map[key] === undefined && re.test(h)) { map[key] = i; break; }
    }
  }
  return map;
}

/**
 * Strict Gregorian calendar date validation (1900-2200).
 * Rejects impossible dates such as 2026-02-29, 2026-02-30, 2026-02-31, 2026-13-01, 31/02/2026.
 * @param {number} y @param {number} m @param {number} d
 * @returns {boolean}
 */
export function isValidStrictIsoDate(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1900 || y > 2200 || m < 1 || m > 12) return false;
  const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d >= 1 && d <= maxDay;
}

/**
 * Normalize a CSV date cell into YYYY-MM-DD.
 * Empty string returns fallbackDate; non-empty invalid or calendar-impossible dates return null.
 * @param {string} raw
 * @param {string} fallbackDate
 * @returns {string|null}
 */
export function normalizeCsvDate(raw, fallbackDate) {
  const s = normalizeDigits(raw).trim();
  if (!s) return fallbackDate;
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
  if (iso) {
    const y = Number(iso[1]), m = Number(iso[2]), d = Number(iso[3]);
    if (!isValidStrictIsoDate(y, m, d)) return null;
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
  if (dmy) {
    const d = Number(dmy[1]), m = Number(dmy[2]), y = Number(dmy[3]);
    if (!isValidStrictIsoDate(y, m, d)) return null;
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return null;
}

const MAX_IMPORTED_CSV_KEYS = 2000;

/**
 * Deterministic pure-JS 64-bit FNV-1a hex hash of normalized CSV text.
 * @param {string} text
 * @returns {string}
 */
function hashCsvText64(text) {
  const norm = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < norm.length; i++) {
    const code = norm.charCodeAt(i);
    h ^= BigInt(code & 0xff);
    h = (h * prime) & mask;
    if (code > 0xff) {
      h ^= BigInt((code >> 8) & 0xff);
      h = (h * prime) & mask;
    }
  }
  return h.toString(16).padStart(16, '0');
}

/** @param {string} raw @param {'expense'|'income'} type @param {string} note */
function normalizeCsvCategory(raw, type, note) {
  const s = String(raw || '').trim();
  if (!s) return detectCategory(note, type);
  const low = s.toLowerCase();
  const list = type === 'income' ? INC_CATS : EXP_CATS;
  const exact = list.find(c => c.id === low || c.ar === s || c.en.toLowerCase() === low);
  return exact ? exact.id : detectCategory(s + ' ' + note, type);
}

/**
 * Full RFC-4180 CSV parser supporting UTF-8 BOM, quoted fields with embedded commas/newlines,
 * comma/semicolon/tab delimiters, Arabic & English headers, and Arabic-Indic numerals/decimals.
 * @param {string} rawCsv
 * @param {{ defaultCurrency?: string, defaultDate?: string }} [options]
 */
export function parseFinanceCsv(rawCsv, options = {}) {
  const defaultCurrency = String(options.defaultCurrency || 'EGP').toUpperCase();
  const defaultDate = options.defaultDate || new Date().toISOString().slice(0, 10);
  const cleaned = String(rawCsv || '').replace(/^\uFEFF/, '');
  if (!cleaned.trim()) return { rows: [], delimiter: ',', headers: [], skipped: 0, warnings: [] };

  const delimiter = detectCsvDelimiter(cleaned);
  const { records, unclosedQuote } = tokenizeRfc4180(cleaned, delimiter);
  const warnings = unclosedQuote ? ['unclosed_quote'] : [];
  if (!records.length) return { rows: [], delimiter, headers: [], skipped: 0, warnings };

  const first = records[0].map(c => c.trim());
  const headerMap = mapCsvHeader(first);
  const hasHeader = Object.keys(headerMap).length >= 1 && (headerMap.amount === undefined || normalizeDecimalString(first[headerMap.amount]) === null);
  const startIdx = hasHeader ? 1 : 0;

  /** @type {Array<{date:string,amount:number,amountMinor:number,currency:string,category:string,type:'expense'|'income',note:string,raw:string[]}>} */
  const rows = [];
  let skipped = 0;

  for (let i = startIdx; i < records.length; i++) {
    const cols = records[i].map(c => c.trim());
    let rawDate = '', rawAmt = '', rawCat = '', rawCur = '', rawType = '', rawNote = '';
    if (hasHeader) {
      if (headerMap.date !== undefined) rawDate = cols[headerMap.date] || '';
      if (headerMap.amount !== undefined) rawAmt = cols[headerMap.amount] || '';
      if (headerMap.category !== undefined) rawCat = cols[headerMap.category] || '';
      if (headerMap.currency !== undefined) rawCur = cols[headerMap.currency] || '';
      if (headerMap.type !== undefined) rawType = cols[headerMap.type] || '';
      if (headerMap.note !== undefined) rawNote = cols[headerMap.note] || '';
    } else if (cols.length >= 2) {
      const c0Amt = normalizeDecimalString(cols[0].replace(/[$€£₹৳₺]/g, ''));
      const c1Amt = normalizeDecimalString(cols[1].replace(/[$€£₹৳₺]/g, ''));
      if (cols.length === 2) {
        if (c1Amt !== null) { rawNote = cols[0]; rawAmt = cols[1]; }
        else if (c0Amt !== null) { rawAmt = cols[0]; rawNote = cols[1]; }
      } else {
        const c0IsDate = /^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(normalizeDigits(cols[0]));
        if (c0IsDate) { [rawDate, rawNote, rawAmt, rawCat = '', rawCur = '', rawType = ''] = cols; }
        else { [rawNote, rawAmt, rawCat = '', rawCur = '', rawType = ''] = cols; }
      }
    }

    if (HEADER_SKIP_RE.test(rawNote)) { skipped++; continue; }
    const parsedDate = normalizeCsvDate(rawDate, defaultDate);
    if (parsedDate === null) {
      skipped++;
      warnings.push(`invalid_date_row_${i + 1}`);
      continue;
    }
    const amtStripped = rawAmt.replace(/[$€£₹৳₺]/g, '').replace(/(?:egp|usd|eur|gbp|sar|aed|dzd|kwd|jod|qar|bhd|omr|mad|inr|bdt|tnd|try|جنيه|دولار|يورو|ريال|درهم|دينار|ج\.?م\.?)/gi, '').trim();
    const normAmt = normalizeDecimalString(amtStripped);
    const numAmt = normAmt !== null ? Number(normAmt) : NaN;
    if (normAmt === null || !Number.isFinite(numAmt) || numAmt === 0) { skipped++; continue; }

    const explicitIncome = /income|دخل|[إا]يراد|راتب|مرتب|وارد|credit|refund|مسترد|استرداد/i.test(rawType);
    const explicitExpense = /expense|مصروف|صرف|خصم|debit/i.test(rawType);
    const type = explicitIncome ? 'income' : (numAmt < 0 && (!rawType || explicitExpense) ? 'income' : 'expense');
    const curClean = /^[A-Za-z]{3}$/.test(rawCur) ? rawCur.toUpperCase() : (detectCurrency(rawCur + ' ' + rawAmt) || defaultCurrency);
    const absStr = normAmt.replace(/^[+-]/, '');
    const minor = safeToMinor(absStr, curClean);
    if (minor == null || minor <= 0) { skipped++; continue; }
    const note = rawNote || (type === 'income' ? 'Income' : 'Expense');

    rows.push({
      date: parsedDate,
      amount: Math.abs(numAmt),
      amountMinor: minor,
      currency: curClean,
      category: normalizeCsvCategory(rawCat, type, note),
      type,
      note,
      raw: cols
    });
  }

  return { rows, delimiter, headers: hasHeader ? first : [], skipped, warnings };
}

/**
 * Renders a crisp colored SVG donut chart from category totals.
 * @param {{label:string, color:string, amount:number}[]} slices
 * @param {string} centerLabel
 * @param {string} emptyText
 * @param {(s:string)=>string} esc
 */
function donutHtml(slices, centerLabel, emptyText, esc) {
  const positive = slices.filter(s => s.amount > 0);
  const total = positive.reduce((a, b) => a + b.amount, 0);
  if (!total) return `<div style="text-align:center;padding:18px 8px" class="tiny muted">${esc(emptyText)}</div>`;
  const C = 2 * Math.PI * 38;
  let offset = 0;
  const arcs = positive.map(s => {
    const pct = s.amount / total;
    const len = pct * C;
    const out = `<circle cx="50" cy="50" r="38" fill="none" stroke="${s.color}" stroke-width="14" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 50 50)"/>`;
    offset += len;
    return out;
  }).join('');
  const legend = positive.sort((a, b) => b.amount - a.amount).map(s =>
    `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:.76rem"><span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${s.color};margin-inline-end:5px"></span>${esc(s.label)}</span><b>${Math.round(s.amount / total * 100)}%</b></div>`
  ).join('');
  return `<div style="display:grid;gap:8px;justify-items:center">
    <svg width="118" height="118" viewBox="0 0 100 100" role="img" aria-label="${esc(centerLabel)}">
      <circle cx="50" cy="50" r="38" fill="none" stroke="var(--blush)" stroke-width="14"/>${arcs}
      <text x="50" y="53" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${esc(centerLabel)}</text>
    </svg>
    <div style="width:100%;display:grid;gap:4px">${legend}</div>
  </div>`;
}

const styles = `<style>
.bd-money-v10{display:grid;gap:14px;color:var(--ink);min-width:0;max-width:100%;box-sizing:border-box;overflow-x:clip}
.bd-money-v10 .card,.bd-money-v10 .money-fx-box,.bd-money-v10 .m-fx-pair{min-width:0;max-width:100%;box-sizing:border-box}
.bd-money-v10 .m-hero{display:grid;gap:10px;padding:16px;border-radius:20px;background:linear-gradient(135deg,var(--cream),var(--blush));border:1px solid var(--line)}
.bd-money-v10 .m-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;text-align:center}
.bd-money-v10 .m-stat-box{background:var(--surface-2);border:1px solid var(--line);border-radius:14px;padding:8px 4px}
.bd-money-v10 .m-stat-box b{display:block;font-size:.98rem;font-variant-numeric:tabular-nums}
.bd-money-v10 .m-donuts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}
.bd-money-v10 .m-cats{display:flex;flex-wrap:wrap;gap:6px}
.bd-money-v10 .m-cat{border:1px solid var(--line);background:var(--surface-2);color:var(--ink);border-radius:999px;padding:6px 11px;font-size:.84rem;cursor:pointer;min-height:38px}
.bd-money-v10 .m-cat[aria-pressed="true"]{background:var(--primary-strong);color:#fff;border-color:var(--primary-strong)}
.bd-money-v10 .m-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bd-money-v10 .m-inp{border:1px solid var(--line);border-radius:14px;background:var(--surface-2);color:var(--ink);padding:9px 11px;font:inherit;min-height:42px;min-width:0}
.bd-money-v10 .m-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.bd-money-v10 .m-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 12px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line)}
.bd-money-v10 .m-item-enter{animation:bdMoneyReveal .22s ease-out both}
.bd-money-v10 .m-del,.bd-money-v10 .m-edit{border:0;background:transparent;color:var(--muted);cursor:pointer;min-width:32px;min-height:32px;border-radius:8px;padding:0;flex-shrink:0}
.bd-money-v10 .m-base-pill{display:inline-flex;align-items:center;gap:5px;background:var(--surface-2);border:1px solid var(--line);border-radius:999px;padding:3px 9px;font-size:.78rem;color:var(--muted)}
.bd-money-v10 .m-base-pill select{border:0;background:transparent;color:var(--ink);font:inherit;font-weight:700;padding:2px 0;min-height:28px;cursor:pointer}
.bd-money-v10 .m-per-cur{font-size:.8rem;text-align:center;background:var(--surface-2);border:1px dashed var(--line);border-radius:12px;padding:6px 10px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.bd-money-v10 .m-ref-banner{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;font-size:.76rem;color:#8A5A1A;background:rgba(230,183,122,.22);border:1px solid rgba(210,145,60,.4);border-radius:12px;padding:6px 10px}
.bd-money-v10 .m-item-editing{display:grid;gap:8px;align-items:stretch}
.bd-money-v10 .m-refund-tag{display:inline-block;font-size:.68rem;padding:1px 6px;border-radius:999px;background:rgba(79,127,82,.14);color:#4F7F52;margin-inline-start:4px;font-weight:600}
.bd-money-v10 .m-chk{display:inline-flex;align-items:center;gap:6px;font-size:.82rem;color:var(--muted);cursor:pointer;min-height:36px}
.bd-money-v10 .m-amt-preview{font-size:.78rem;color:var(--primary-strong);font-variant-numeric:tabular-nums;min-height:1em}
.bd-money-v10 .m-fx-pair{display:grid;grid-template-columns:minmax(0,1fr) 44px minmax(0,1fr);gap:8px;align-items:center;width:100%}
.bd-money-v10 .m-fx-pair select{width:100%;min-width:0}
.bd-money-v10 .m-fx-swap{min-width:44px;min-height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;position:relative;z-index:2;touch-action:manipulation}
.bd-money-v10 .money-fx-box{border:1px solid var(--line);border-radius:18px;background:var(--surface-2);padding:12px 14px}
.bd-money-v10 .money-fx-box summary{cursor:pointer;font-weight:700;color:var(--primary-strong);list-style:none;display:flex;justify-content:space-between;align-items:center}
.bd-money-v10 .money-fx-box[open] summary{margin-bottom:10px}
.bd-money-v10 .m-fx-out{display:block;padding:10px 12px;border-radius:12px;background:var(--blush);font-weight:700;font-variant-numeric:tabular-nums;margin-top:8px}
@keyframes bdMoneyReveal{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.bd-money-v10 .m-item-enter{animation:none}}
</style>`;

const MAX_RECEIPT_OCR_BYTES = 260 * 1024;

/** @param {string} dataUrl */
function base64ByteLen(dataUrl) {
  const b64 = String(dataUrl.split(',')[1] || '');
  const pad = b64.endsWith('==') ? 2 : (b64.endsWith('=') ? 1 : 0);
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/** Draw EXIF-stripped JPEG canvas preview and compress payload strictly <= 260 KB. @param {File} file */
async function receiptCanvas(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 1600;
    const sc = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bitmap.width * sc));
    c.height = Math.max(1, Math.round(bitmap.height * sc));
    c.style.maxWidth = '100%';
    const pen = c.getContext('2d');
    if (pen) pen.drawImage(bitmap, 0, 0, c.width, c.height);

    let dataUrl = '';
    for (const q of [0.8, 0.68, 0.56, 0.44, 0.32]) {
      const candidate = c.toDataURL('image/jpeg', q);
      dataUrl = candidate;
      if (base64ByteLen(candidate) <= MAX_RECEIPT_OCR_BYTES) break;
    }
    if (base64ByteLen(dataUrl) > MAX_RECEIPT_OCR_BYTES) {
      let cur = c;
      for (const dim of [1100, 820, 640]) {
        const s = Math.min(1, dim / Math.max(cur.width, cur.height));
        const nc = document.createElement('canvas');
        nc.width = Math.max(1, Math.round(cur.width * s));
        nc.height = Math.max(1, Math.round(cur.height * s));
        nc.getContext('2d')?.drawImage(cur, 0, 0, nc.width, nc.height);
        const candidate = nc.toDataURL('image/jpeg', 0.58);
        dataUrl = candidate;
        cur = nc;
        if (base64ByteLen(candidate) <= MAX_RECEIPT_OCR_BYTES) break;
      }
    }
    return { canvas: c, dataUrl };
  } finally { bitmap.close(); }
}

/** Format FX exchange rate with Western ASCII digits and no scientific notation. @param {number} rate */
function formatRateDisplay(rate) {
  if (!Number.isFinite(rate) || rate <= 0) return '';
  if (rate >= 1000) return normalizeDigits(rate.toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (rate >= 1) return normalizeDigits(Number(rate.toPrecision(6)).toString());
  return normalizeDigits(rate.toFixed(6).replace(/0+$/, '').replace(/\.$/, '') || '0');
}

/** @typedef {{ok?:boolean,available?:boolean,unavailable?:boolean,source?:string,date?:string,base?:string,rates?:Record<string,number|string|null>,fetchedAt?:number,cached?:boolean}} FxLiveData */
/** @typedef {{kind:'income'|'expense', id:string, date:string, ts:number, data:Record<string,any>}} CombinedMoneyEntry */
/** @typedef {{hasLedger:boolean, entries?:Array<Record<string,any>>, postedKeys?:string[], deletedIds?:string[], undoStack?:Array<any>, hasMoneyState:boolean, hadDeletedIncomeIds:boolean, deletedIncomeIds?:string[], hasIncome:boolean, incomeEntries?:Array<Record<string,any>>, hadDeltaUndo:boolean, moneyDeltaUndo?:Array<any>, hadRedoStack:boolean, moneyRedoStack?:Array<any>, editingEntry:{id:string,kind:'expense'|'income'}|null, month:string, entryDate:string, draftAmount:string, draftNote:string, entryIsRefund:boolean}} MoneySnapshot */

/** @param {HTMLElement} container @param {any} ctx */
export function renderMoneyStudio(container, ctx) {
  const { state, esc, toast } = ctx;
  const ar = ctx.lang === 'ar';
  const settings = state.settings ??= {};
  const ledger = () => state.ledgerState ??= createLedgerState();
  const incomeList = () => state.incomeEntries ??= [];
  const t = (/** @type {string} */ a, /** @type {string} */ e) => (ar ? a : e);
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const cc = String(state.profile?.countryCode || '').toUpperCase();
  const defaultCur = {
    EG: 'EGP', DZ: 'DZD', IN: 'INR', BD: 'BDT', SA: 'SAR', AE: 'AED',
    KW: 'KWD', JO: 'JOD', QA: 'QAR', BH: 'BHD', OM: 'OMR', TN: 'TND',
    MA: 'MAD', TR: 'TRY', US: 'USD', GB: 'GBP'
  }[cc] || 'EGP';
  const validCur = (/** @type {unknown} */ c) => typeof c === 'string' && Object.hasOwn(CURRENCY_DECIMALS, c.toUpperCase());

  if (!validCur(state.moneyBaseCurrency)) state.moneyBaseCurrency = defaultCur;
  let baseCurrency = String(state.moneyBaseCurrency).toUpperCase();
  let entryCurrency = baseCurrency;
  let month = today.slice(0, 7);
  let entryDate = defaultDateForMonth(month, today);
  let mode = 'expense';
  let selectedCat = 'food';
  let entryIsRefund = false;
  let draftAmount = '';
  let draftNote = '';
  /** @type {{id:string,kind:'expense'|'income'}|null} */
  let editingEntry = null;
  let visibleLimit = PAGE_SIZE;
  let fxOpen = Boolean(ctx.openFx || ctx.initialTab === 'fx');
  /** @type {FxLiveData|null} */
  let fxLive = null;
  let fxFailed = false, fxFrom = 'USD', fxTo = baseCurrency, fxAmount = '100', fxManual = '';
  /** @type {{from:string,to:string,rate:string}|null} */
  let fxExactManualPair = null;
  let receiptDataUrl = '';
  /** @type {HTMLCanvasElement|null} */
  let receiptPreviewCanvas = null;
  let ocrBusy = false;
  let ocrStatusMsg = '';
  let dupWarnMsg = '';

  const refLabel = () => t(
    'سعر مرجعي تقريبي — اضغطي تحديث السعر للسعر الحي',
    'Reference rate — tap Live rate to update'
  );

  // Migrate away from bloated legacy snapshot undo stacks immediately on load.
  if (state.ledgerState?.undoStack?.length) state.ledgerState.undoStack = [];
  state.moneyDeltaUndo ??= [];
  state.moneyRedoStack ??= [];

  const root = document.createElement('section');
  root.className = 'bd-money-v10';
  root.dir = t('rtl', 'ltr');
  container.replaceChildren(root);

  const curOptions = (/** @type {string} */ code) => {
    const opt = (/** @type {string} */ c) => `<option${c === code ? ' selected' : ''}>${c}</option>`;
    return `<optgroup label="★">${common.map(opt).join('')}</optgroup><optgroup label="ISO">${other.map(opt).join('')}</optgroup>`;
  };
  const curSelect = (/** @type {string} */ name, /** @type {string} */ code, extraAttrs = '') =>
    `<select class="m-inp"${name === 'mCur' ? ' id="mCurIn"' : ''} name="${name}" aria-label="${esc(t('العملة', 'Currency'))}"${extraAttrs}>${curOptions(code)}</select>`;
  const manualPairMap = () => {
    /** @type {Record<string,string>} */
    const out = {};
    if (fxExactManualPair) out[`${fxExactManualPair.from}_${fxExactManualPair.to}`] = fxExactManualPair.rate;
    else if (fxManual && Number(normalizeDecimalString(fxManual)) > 0) out[`${fxFrom}_${fxTo}`] = normalizeDecimalString(fxManual) || fxManual;
    return out;
  };
  const formatPerCurLine = (/** @type {Record<string,number>|null|undefined} */ byCur, /** @type {boolean} */ hidden) => {
    const entries = Object.entries(byCur || {}).filter(([, v]) => v !== 0);
    if (!entries.length) return '';
    return entries.map(([c, v]) => {
      if (hidden) return `•••• ${esc(c)}`;
      const sign = v < 0 ? '−' : '';
      return `<bdi dir="ltr">${sign}${esc(formatMoneyDisplay(Math.abs(v), c))} ${esc(c)}</bdi>`;
    }).join(' + ');
  };
  const rowHtml = (/** @type {CombinedMoneyEntry} */ item, /** @type {boolean} */ hidden, /** @type {boolean} */ anim) => {
    const isInc = item.kind === 'income';
    const isEditing = !hidden && editingEntry && editingEntry.id === item.id && editingEntry.kind === item.kind;
    if (isEditing) {
      const d = item.data;
      const cur = String(d.currency || baseCurrency).toUpperCase();
      const rawMinor = isInc ? Number(d.amountMinor || 0) : Math.abs(Number(d.ledgerImpactMinor ?? d.total ?? d.amountMinor ?? 0));
      const isRef = !isInc && Boolean(d.isRefund || Number(d.ledgerImpactMinor ?? 0) < 0);
      const cats = isInc ? INC_CATS : EXP_CATS;
      const curCat = String(d.category || cats[0].id);
      const noteVal = isInc ? (d.note || d.label || '') : (d.merchant || '');
      return `<li class="m-item m-item-editing" data-entry-id="${esc(item.id)}" data-entry-kind="${item.kind}">
        <div class="m-row">
          <input id="mEditAmt" class="m-inp" type="text" inputmode="decimal" value="${esc(formatMinorUnits(rawMinor, cur))}" placeholder="${esc(t('المبلغ (مثال: 10.25)', 'Amount (e.g. 10.25)'))}" style="flex:1 1 110px">
          <select id="mEditCur" class="m-inp" aria-label="${esc(t('العملة', 'Currency'))}">${curOptions(cur)}</select>
        </div>
        <div class="m-row">
          <select id="mEditCat" class="m-inp" style="flex:1 1 120px" aria-label="${esc(t('الفئة', 'Category'))}">${cats.map(c => `<option value="${c.id}"${c.id === curCat ? ' selected' : ''}>${c.icon} ${esc(ar ? c.ar : c.en)}</option>`).join('')}</select>
          <input id="mEditDate" class="m-inp" type="date" value="${esc(String(d.date || entryDate))}" style="flex:1 1 130px" aria-label="${esc(t('التاريخ', 'Date'))}">
        </div>
        <input id="mEditNote" class="m-inp" maxlength="100" value="${esc(String(noteVal))}" placeholder="${esc(t('ملاحظة', 'Note'))}" style="width:100%">
        ${!isInc ? `<label class="m-chk"><input id="mEditRefund" type="checkbox"${isRef ? ' checked' : ''}> ↩️ ${esc(t('مرتجع (يُخصم من المصاريف)', 'Refund (reduces expenses)'))}</label>` : ''}
        <div class="m-row" style="justify-content:flex-end">
          <button type="button" class="btn ghost sm" id="mEditCancelBtn">${esc(t('إلغاء', 'Cancel'))}</button>
          <button type="button" class="btn sm" id="mEditSaveBtn" data-m-save="${esc(item.id)}" data-m-kind="${item.kind}">${esc(t('حفظ التعديل', 'Save'))}</button>
        </div>
      </li>`;
    }
    const amt = isInc ? Number(item.data.amountMinor || 0) : Number(item.data.ledgerImpactMinor ?? (item.data.isRefund ? -Math.abs(Number(item.data.total ?? 0)) : (item.data.total ?? item.data.amountMinor ?? 0)));
    const isRef = !isInc && (Boolean(item.data.isRefund) || amt < 0);
    const label = hidden ? t(isInc ? 'دخل' : isRef ? 'مرتجع' : 'مصروف', isInc ? 'Income' : isRef ? 'Refund' : 'Expense') : (isInc ? (item.data.note || item.data.label) : (item.data.merchant || item.data.category || t('مصروف', 'Expense')));
    const cur = String(item.data.currency || baseCurrency).toUpperCase();
    const valText = hidden
      ? '••••'
      : `<bdi dir="ltr">${(isInc || isRef) ? '+' : '−'}${esc(formatMoneyDisplay(Math.abs(amt), cur) + ' ' + cur)}</bdi>`;
    const icon = isInc ? '➕' : isRef ? '↩️' : '➖';
    const refTag = isRef && !hidden ? `<span class="m-refund-tag">${esc(t('مرتجع', 'Refund'))}</span>` : '';
    const editBtnHtml = hidden
      ? `<button type="button" class="m-edit" data-m-edit="${esc(item.id)}" data-m-kind="${item.kind}" disabled hidden aria-hidden="true" aria-label="${esc(t('تعديل', 'Edit'))}">✏️</button>`
      : `<button type="button" class="m-edit" data-m-edit="${esc(item.id)}" data-m-kind="${item.kind}" aria-label="${esc(t('تعديل', 'Edit'))}">✏️</button>`;
    return `<li class="m-item${anim ? ' m-item-enter' : ''}" data-entry-id="${esc(item.id)}" data-entry-kind="${item.kind}">
      <span style="min-width:0;overflow-wrap:anywhere">${icon} ${esc(label)}${refTag}<br><small class="tiny muted">${esc(item.data.date)}</small></span>
      <span style="display:flex;align-items:center;gap:2px;flex-shrink:0"><b${(isInc || isRef) ? ' style="color:#4F7F52"' : ''}>${valText}</b>${editBtnHtml}<button type="button" class="m-del" data-m-del="${esc(item.id)}" data-m-kind="${item.kind}" aria-label="${esc(t('حذف', 'Delete'))}">🗑️</button></span>
    </li>`;
  };

  /** @param {Array<Record<string, any>>} monthExpenses @param {Array<Record<string, any>>} monthIncomes */
  function collectMonthCurrencies(monthExpenses, monthIncomes) {
    const syms = new Set([fxFrom, fxTo, baseCurrency]);
    for (const e of monthExpenses) if (validCur(e.currency)) syms.add(String(e.currency).toUpperCase());
    for (const x of monthIncomes) if (validCur(x.currency)) syms.add(String(x.currency).toUpperCase());
    syms.delete('USD');
    return [...syms];
  }

  /** @param {HTMLButtonElement|null} btn @param {Array<Record<string, any>>} monthExpenses @param {Array<Record<string, any>>} monthIncomes */
  async function runLiveFxFetch(btn, monthExpenses, monthIncomes) {
    if (btn) btn.disabled = true;
    try {
      const apiBase = ctx.getApiBase();
      const symbols = collectMonthCurrencies(monthExpenses, monthIncomes);
      if (!symbols.length) symbols.push('EGP');
      const r = await fetchReferenceRates({ optedIn: true, apiBase, symbols });
      if (r.unavailable || !Object.keys(r.rates || {}).length) throw Error();
      fxLive = r; fxFailed = false; fxManual = ''; fxExactManualPair = null;
      toast(t('تم تحديث أسعار الصرف ✓', 'Live FX rates updated ✓'));
    } catch {
      fxFailed = true;
      toast(t('تعذّر التحديث — يتم عرض السعر المرجعي التقريبي', 'Live fetch failed — showing reference rate'));
    }
    if (btn) btn.disabled = false;
    render();
  }

  function renderAmtPreview() {
    const el = /** @type {HTMLElement|null} */ (root.querySelector('#mAmtPreview'));
    if (!el) return;
    if (settings.hideAmounts) { el.textContent = ''; el.hidden = true; return; }
    el.hidden = false;
    const raw = draftAmount.trim();
    if (!raw || !/[+\-*/×÷()xX]/.test(raw)) { el.textContent = ''; return; }
    const res = evalAmountExpression(raw, entryCurrency);
    el.textContent = res.ok && res.amountMinor != null
      ? `= ${formatMoneyDisplay(res.amountMinor, entryCurrency)} ${entryCurrency}`
      : t('تعبير حسابي غير مكتمل', 'Invalid arithmetic expression');
  }

  function render() {
    const hidden = Boolean(settings.hideAmounts);
    const entries = ledger().entries || [];
    const activeCur = baseCurrency;
    const monthExpenses = entries.filter((/** @type {Record<string, any>} */ e) => String(e.date).startsWith(month + '-'));
    const monthIncomes = incomeList().filter((/** @type {Record<string, any>} */ x) => String(x.date).startsWith(month + '-'));
    const fxOpts = {
      baseCurrency: activeCur,
      rates: fxLive?.rates || {},
      ratesBaseCurrency: fxLive?.base || 'USD',
      manualRates: manualPairMap(),
      fallbackRates: OFFLINE_REFERENCE_FX_RATES,
      fallbackRatesBaseCurrency: OFFLINE_REFERENCE_FX_BASE
    };
    const normExp = computeNormalizedCategoryTotals(monthExpenses, fxOpts);
    const normInc = computeNormalizedCategoryTotals(monthIncomes, fxOpts);
    const expMinor = normExp.totalMinor;
    const incMinor = normInc.totalMinor;
    const netMinor = incMinor - expMinor;
    const goalMinor = Number(state.savingsGoal?.[activeCur] || 0);
    const usedRef = normExp.usedReferenceFallback || normInc.usedReferenceFallback;
    const approx = usedRef && !hidden ? '≈ ' : '';
    const money = (/** @type {number} */ amt, c = activeCur) => hidden ? '••••' : esc(formatMoneyDisplay(amt, c) + ' ' + c);
    const moneySigned = (/** @type {number} */ amt, c = activeCur) => hidden ? '••••' : `<bdi dir="ltr">${amt < 0 ? '−' : ''}${esc(formatMoneyDisplay(Math.abs(amt), c) + ' ' + c)}</bdi>`;

    const expCurKeys = Object.keys(normExp.byCurrency);
    const incCurKeys = Object.keys(normInc.byCurrency);
    const allCurKeys = [...new Set([...expCurKeys, ...incCurKeys])];
    const hasMultiOrForeign = allCurKeys.length > 1 || allCurKeys.some(c => c !== activeCur) || (normExp.unconvertedCount + normInc.unconvertedCount) > 0;
    const expCurLine = formatPerCurLine(normExp.byCurrency, hidden);
    const incCurLine = formatPerCurLine(normInc.byCurrency, hidden);

    const convertedList = [...new Set([...normExp.convertedCurrencies, ...normInc.convertedCurrencies])];
    const refCurList = [...new Set([...normExp.referenceConvertedCurrencies, ...normInc.referenceConvertedCurrencies])];
    const skippedCount = normExp.unconvertedCount + normInc.unconvertedCount;
    const fxNote = t(
      `العملة الأساسية: ${activeCur}${convertedList.length ? ` · تم تحويل: ${convertedList.join('، ')}` : ''}${refCurList.length ? ` (سعر مرجعي تقريبي لـ ${refCurList.join('، ')})` : ''}${skippedCount ? ` · (${skippedCount} حركة بدون سعر صرف)` : ''}`,
      `Base currency: ${activeCur}${convertedList.length ? ` · converted: ${convertedList.join(', ')}` : ''}${refCurList.length ? ` (reference rate for ${refCurList.join(', ')})` : ''}${skippedCount ? ` · (${skippedCount} missing FX rate)` : ''}`
    );

    const expSlices = EXP_CATS.map(c => ({ label: ar ? c.ar : c.en, color: c.color, amount: Math.max(0, normExp.totalsByCategory[c.id] || 0) }));
    const incSlices = INC_CATS.map(c => ({ label: ar ? c.ar : c.en, color: c.color, amount: Math.max(0, normInc.totalsByCategory[c.id] || 0) }));

    /** @type {CombinedMoneyEntry[]} */
    const combined = [
      ...monthIncomes.map((/** @type {Record<string, any>} */ x, /** @type {number} */ idx) => ({ kind: /** @type {'income'} */ ('income'), id: String(x.id), date: String(x.date || ''), ts: Number(x.updatedAt || idx), data: x })),
      ...monthExpenses.map((/** @type {Record<string, any>} */ e, /** @type {number} */ idx) => ({ kind: /** @type {'expense'} */ ('expense'), id: String(e.entryId || e.receiptId), date: String(e.date || ''), ts: Number(e.updatedAt || idx), data: e }))
    ].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
    const shown = combined.slice(0, visibleLimit);
    const remaining = Math.max(0, combined.length - shown.length);

    const balanceComment = incMinor === 0 && expMinor === 0 && !hasMultiOrForeign
      ? t('أضيفي دخلكِ ومصروفاتكِ ليظهر لكِ صافي رصيدكِ وتوزيع نسبتكِ تلقائيًا ♡', 'Add income and expenses to see your balance and charts ♡')
      : expMinor < 0
        ? t(`صافي مرتجعات يفوق المصاريف هذا الشهر بمقدار ${money(Math.abs(expMinor))} ♡`, `Net refunds exceed expenses by ${money(Math.abs(expMinor))} this month ♡`)
        : netMinor > 0
          ? t(`رائع! معكِ فائض ${money(netMinor)} هذا الشهر${goalMinor > 0 ? (netMinor >= goalMinor ? ' — حققتِ هدف الادخار! 🎉' : ` (تبقّى ${money(goalMinor - netMinor)} لهدف الادخار)`) : ' — فرصة جميلة لادخار جزء منه.'}`, `Great! You have a surplus of ${money(netMinor)}${goalMinor > 0 ? (netMinor >= goalMinor ? ' — Savings goal reached! 🎉' : ` (${money(goalMinor - netMinor)} left to goal)`) : ' — nice space to save.'}`)
          : netMinor === 0
            ? t('مصروفاتكِ تساوي دخلكِ تمامًا هذا الشهر — توازن دقيق.', 'Your expenses match your income exactly this month.')
            : t(`تنبيه لطيف: أنتِ سالب بمقدار ${money(Math.abs(netMinor))} — راجعي أكبر بند مصروف في الرسم الدائري لتوازني ميزانيتكِ.`, `Heads up: net balance is −${money(Math.abs(netMinor))} — check your biggest expense slice above.`);

    const cats = mode === 'income' ? INC_CATS : EXP_CATS;
    if (!cats.some(c => c.id === selectedCat)) selectedCat = cats[0].id;
    const goalPct = goalMinor > 0 && netMinor > 0 ? Math.min(100, Math.round(netMinor / goalMinor * 100)) : 0;
    const canUndo = Boolean(state.moneyDeltaUndo?.length);
    const canRedo = Boolean(state.moneyRedoStack?.length);

    root.innerHTML = `${styles}
      <div class="m-hero">
        <div class="m-row" style="justify-content:space-between;gap:6px">
          <input class="m-inp" type="month" id="mMonthIn" aria-label="${esc(t('اختر الشهر', 'Select month'))}" value="${esc(month)}" style="min-height:36px;padding:4px 8px;font-size:.86rem">
          <label class="m-base-pill" title="${esc(t('العملة الأساسية / Base Currency', 'Base Currency'))}">
            <span>${esc(t('العملة الأساسية', 'Base'))}</span>
            <select id="mBaseCurSel" name="mBaseCur" aria-label="${esc(t('العملة الأساسية / Base Currency', 'Base Currency'))}">${curOptions(activeCur)}</select>
          </label>
          <button type="button" class="btn soft sm" id="mHideBtn">${hidden ? '👁️ ' + t('إظهار', 'Show') : '🙈 ' + t('إخفاء', 'Hide')}</button>
        </div>
        <div class="m-stats">
          <div class="m-stat-box"><small class="tiny muted">${esc(t('الدخل', 'Income'))}</small><b style="color:#3D6E41" id="mIncTotal">${approx}${moneySigned(incMinor)}</b></div>
          <div class="m-stat-box"><small class="tiny muted">${esc(t('المصاريف', 'Expenses'))}</small><b style="color:var(--primary-strong)" class="m-total">${approx}${moneySigned(expMinor)}</b></div>
          <div class="m-stat-box"><small class="tiny muted">${esc(t('الصافي', 'Net'))}</small><b style="color:${netMinor >= 0 ? '#3D6E41' : '#B33B4B'}" id="mNetTotal">${approx}${moneySigned(netMinor)}</b></div>
        </div>
        ${hasMultiOrForeign ? `<div class="m-per-cur" id="mPerCurBreakdown">
          ${expCurLine ? `<div><b>${esc(t('المصاريف حسب العملة:', 'Expenses by currency:'))}</b> ${expCurLine}</div>` : ''}
          ${incCurLine ? `<div><b>${esc(t('الدخل حسب العملة:', 'Income by currency:'))}</b> ${incCurLine}</div>` : ''}
        </div>` : ''}
        ${usedRef ? `<div class="m-ref-banner" id="mRefRateBanner">
          <span>${esc(refLabel())}</span>
          <button type="button" class="btn ghost sm" id="mFetchFxInlineBtn">${esc(t('تحديث السعر', 'Live rate'))}</button>
        </div>` : ''}
        <p class="tiny" style="text-align:center">${balanceComment}</p>
        ${goalMinor > 0 ? `<div><div class="tiny muted" style="display:flex;justify-content:space-between"><span>${esc(t('هدف الادخار', 'Savings Goal'))}: ${money(goalMinor)}</span><b>${goalPct}%</b></div><progress style="width:100%" value="${goalPct}" max="100"></progress></div>` : ''}
      </div>

      <section class="card" style="display:grid;gap:10px">
        <div class="seg" role="tablist">
          <button type="button" role="tab" data-m-mode="expense" aria-selected="${mode === 'expense'}">➖ ${esc(t('إضافة مصروف', 'Add Expense'))}</button>
          <button type="button" role="tab" data-m-mode="income" aria-selected="${mode === 'income'}">➕ ${esc(t('إضافة دخل', 'Add Income'))}</button>
        </div>
        <div class="m-row">
          <input id="mAmountIn" class="m-inp" type="text" inputmode="decimal" value="${hidden ? '' : esc(draftAmount)}" placeholder="${hidden ? '••••' : esc(t('المبلغ (مثال: 10.25 أو 50+30)', 'Amount (e.g. 10.25 or 50+30)'))}" ${hidden ? 'disabled aria-label="' + esc(t('المبلغ مخفي', 'Amount hidden')) + '"' : ''} style="flex:1 1 130px">
          ${curSelect('mCur', entryCurrency)}
        </div>
        <small id="mAmtPreview" class="m-amt-preview" aria-live="polite"${hidden ? ' hidden' : ''}></small>
        <div class="m-row" style="justify-content:space-between">
          <label class="m-chk" style="gap:8px;flex:1 1 150px">
            <span>${esc(t('التاريخ', 'Date'))}</span>
            <input id="mDateIn" class="m-inp" type="date" value="${esc(entryDate)}" style="min-height:36px;padding:4px 8px;font-size:.86rem">
          </label>
          ${mode === 'expense' ? `<label class="m-chk"><input id="mRefundChk" type="checkbox" style="width:24px;height:24px;min-width:24px;min-height:24px"${entryIsRefund ? ' checked' : ''}> ↩️ ${esc(t('مرتجع', 'Refund'))}</label>` : ''}
        </div>
        <div class="m-cats" role="group">${cats.map(c => `<button type="button" class="m-cat" data-m-cat="${c.id}" aria-pressed="${selectedCat === c.id}">${c.icon} ${esc(ar ? c.ar : c.en)}</button>`).join('')}</div>
        <select id="mCatIn" class="m-inp" aria-label="${esc(t('الفئة', 'Category'))}" style="width:100%">${cats.map(c => `<option value="${c.id}"${selectedCat === c.id ? ' selected' : ''}>${c.icon} ${esc(ar ? c.ar : c.en)}</option>`).join('')}</select>
        <div class="m-row">
          <input id="mNoteIn" class="m-inp" maxlength="100" value="${hidden ? '' : esc(draftNote)}" placeholder="${hidden ? '••••' : esc(mode === 'income' ? t('ملاحظة (مثال: راتب مايو، مشروع)', 'Note (e.g. salary, freelance)') : t('ملاحظة أو نص (مثال: 3 قهوة الواحدة ب 20)', 'Note or text (e.g. 2 cups at 15 each)'))}" ${hidden ? 'disabled aria-label="' + esc(t('الملاحظة مخفية', 'Note hidden')) + '"' : ''} style="flex:1 1 160px">
          <button type="button" class="btn sm" id="mAddBtn">${esc(t('حفظ', 'Add'))}</button>
        </div>
        <small id="mDupWarn" class="m-ref-banner" role="status" aria-live="polite"${dupWarnMsg ? '' : ' hidden'}>${esc(dupWarnMsg)}</small>
      </section>

      <section class="card" style="display:grid;gap:10px">
        <h3>${esc(t('التوزيع النسبي (مصاريف ودخل)', 'Breakdown Charts'))}</h3>
        <small class="tiny muted" id="mFxChartNote">${esc(fxNote)}</small>
        <div class="m-donuts">
          <div class="module-card">${donutHtml(expSlices, t('المصاريف', 'Expenses'), t('لا توجد مصاريف بعد', 'No expenses yet'), esc)}</div>
          <div class="module-card">${donutHtml(incSlices, t('الدخل', 'Income'), t('لا يوجد دخل مسجّل بعد', 'No income logged yet'), esc)}</div>
        </div>
      </section>

      <section class="card" style="display:grid;gap:8px">
        <h3>🎯 ${esc(t('مبلغ أرغب في ادخاره شهريًا', 'Monthly Savings Target'))}</h3>
        <div class="m-row">
          <input id="mGoalIn" class="m-inp" type="text" inputmode="decimal" value="${hidden ? '' : (goalMinor ? esc(formatMinorUnits(goalMinor, activeCur)) : '')}" placeholder="${hidden ? '••••' : esc(t('مثال: 2000', 'e.g. 2000'))}" ${hidden ? 'disabled aria-label="' + esc(t('هدف الادخار مخفي', 'Savings target hidden')) + '"' : ''} style="flex:1 1 120px">
          <button type="button" class="btn soft sm" id="mGoalSave" ${hidden ? 'disabled' : ''}>${esc(t('حفظ الهدف', 'Save goal'))}</button>
        </div>
      </section>

      <section class="card" style="display:grid;gap:8px">
        <div class="card-h" style="gap:6px;flex-wrap:wrap">
          <h3>${esc(t('آخر الحركات', 'Recent Entries'))} (${combined.length})</h3>
          <div style="display:flex;gap:4px">
            <button type="button" class="btn ghost sm" id="mUndoBtn" ${canUndo ? '' : 'disabled'}>${esc(t('تراجع', 'Undo'))}</button>
            <button type="button" class="btn ghost sm" id="mRedoBtn" ${canRedo ? '' : 'disabled'}>${esc(t('إعادة', 'Redo'))}</button>
          </div>
        </div>
        ${combined.length
          ? `<ul class="m-list" id="mEntryList">${shown.map(item => rowHtml(item, hidden, false)).join('')}</ul>
             <div class="m-row" style="justify-content:space-between;margin-top:4px">
               <small class="tiny muted" id="mPageCounter">${esc(t(`معروض ${shown.length} من ${combined.length}`, `Showing ${shown.length} of ${combined.length}`))}</small>
               <div style="display:flex;gap:6px">
                 ${visibleLimit > PAGE_SIZE ? `<button type="button" class="btn ghost sm" id="mShowLessBtn">${esc(t('أقل', 'Show less'))}</button>` : ''}
                 ${remaining > 0 ? `<button type="button" class="btn soft sm" id="mShowMoreBtn">${esc(t(`عرض المزيد (+${Math.min(PAGE_SIZE, remaining)})`, `Show more (+${Math.min(PAGE_SIZE, remaining)})`))}</button>` : ''}
               </div>
             </div>`
          : `<p class="tiny muted">${esc(t('لا توجد حركات مسجّلة في هذا الشهر بعد.', 'No entries recorded this month yet.'))}</p>`}
      </section>

      <details class="money-fx-box" id="moneyFxBox" ${fxOpen ? 'open' : ''}>
        <summary><span>💱 ${esc(t('محول العملات (منفصل)', 'Currency Converter (FX)'))}</span><span class="tiny muted">${esc(t('اختياري', 'Optional'))}</span></summary>
        <div style="display:grid;gap:8px">
          <input id="fxAmountIn" class="m-inp" type="text" inputmode="decimal" value="${esc(fxAmount)}" style="width:100%" aria-label="${esc(t('المبلغ', 'Amount'))}">
          <div class="m-fx-pair">
            ${curSelect('fxFrom', fxFrom)}
            <button type="button" class="btn soft sm m-fx-swap" id="fxSwapBtn" data-fx-swap aria-label="${esc(t('تبديل العملتين', 'Swap currencies'))}">⇄</button>
            ${curSelect('fxTo', fxTo)}
          </div>
          <div class="m-row">
            <input id="fxManualIn" class="m-inp" type="text" inputmode="decimal" value="${esc(fxManual)}" placeholder="${esc(t('سعر يدوي (اختياري)', 'Manual rate'))}" style="flex:1 1 130px">
            <button type="button" class="btn soft sm" id="fxLiveBtn">${esc(t('تحديث السعر', 'Live rate'))}</button>
          </div>
        </div>
        <output class="m-fx-out" id="fxOutput" aria-live="polite"></output>
        <small class="tiny muted" id="fxMeta"></small>
      </details>

      <details class="money-fx-box" id="moneyMoreBox">
        <summary><span>📎 ${esc(t('خيارات متقدمة (CSV / صورة إيصال)', 'Advanced (CSV / Receipt photo)'))}</span></summary>
        <div style="display:grid;gap:10px">
          <textarea id="mCsvIn" class="m-inp" style="width:100%;min-height:84px" placeholder="${esc(t('التاريخ,الوصف,المبلغ,الفئة,العملة,النوع', 'date,note,amount,category,currency,type'))}"></textarea>
          <button type="button" class="btn soft sm" id="mCsvBtn">${esc(t('استيراد', 'Import'))}</button>
          <input id="mPhotoIn" type="file" accept="image/*" capture="environment">
          <div class="m-row">
            <button type="button" class="btn soft sm" id="mOcrBtn" ${receiptDataUrl && !ocrBusy && !hidden ? '' : 'disabled'}>${esc(ocrBusy ? t('جارٍ المسح…', 'Scanning…') : t('مسح الإيصال تلقائيًا / Scan Receipt', 'Scan Receipt / مسح الإيصال تلقائيًا'))}</button>
          </div>
          <small class="tiny muted">${esc(t('معاينة محلية فقط — اضغطي مسح الإيصال لـ OCR اختياري أو أدخلي المبلغ يدويًا.', 'Local preview only — tap Scan Receipt for optional OCR or enter the amount manually.'))}</small>
          <small class="tiny muted" id="mOcrPrivacyNote">${esc(t('الخصوصية: تُزال بيانات EXIF ويُضغط الإيصال (<= 260 KB)؛ لا يُرسل للخادم إلا عند الضغط على «مسح الإيصال» ومع تفعيل الموافقة على الذكاء الاصطناعي.', 'Privacy: EXIF metadata is stripped and the image is compressed (<= 260 KB); it is sent only when you tap Scan Receipt with AI consent enabled.'))}</small>
          <small class="tiny" id="mOcrStatus" role="status" aria-live="polite">${esc(ocrStatusMsg)}</small>
          <div id="mPhotoPreview"></div>
        </div>
      </details>`;

    renderAmtPreview();
    if (receiptPreviewCanvas) {
      const box = root.querySelector('#mPhotoPreview');
      if (box) box.replaceChildren(receiptPreviewCanvas);
    }
    bindEvents(combined, hidden, monthExpenses, monthIncomes);
  }

  function refreshFxText() {
    const out = root.querySelector('#fxOutput'), meta = root.querySelector('#fxMeta');
    if (!out || !meta) return;
    const amtNorm = normalizeDecimalString(fxAmount);
    const swapPair = fxExactManualPair && fxExactManualPair.from === fxTo && fxExactManualPair.to === fxFrom ? fxExactManualPair : null;
    const useExactSwap = Boolean(swapPair);
    const hasManual = useExactSwap || Boolean(fxManual);
    let r = convertCurrencyExact({
      amount: amtNorm ?? fxAmount,
      from: fxFrom,
      to: fxTo,
      manualRate: useExactSwap ? null : (fxManual ? (normalizeDecimalString(fxManual) ?? fxManual) : null),
      rates: swapPair ? { [fxFrom]: swapPair.rate, [fxTo]: 1 } : fxLive?.rates,
      baseCurrency: swapPair ? fxTo : (fxLive?.base || 'USD'),
      fetchedAt: fxLive?.date
    });
    let usedRefPreview = false;
    if (!hasManual && fxFrom !== fxTo && r.convertedMinor == null) {
      r = convertCurrencyExact({
        amount: amtNorm ?? fxAmount,
        from: fxFrom,
        to: fxTo,
        rates: OFFLINE_REFERENCE_FX_RATES,
        baseCurrency: OFFLINE_REFERENCE_FX_BASE
      });
      if (r.ok) usedRefPreview = true;
    }
    out.textContent = r.convertedMinor == null
      ? t('أدخلي مبلغًا وسعرًا صالحين', 'Enter valid amount and rate')
      : `${usedRefPreview ? '≈ ' : ''}${formatMoneyDisplay(r.convertedMinor, fxTo)} ${fxTo} · 1 ${fxFrom} = ${formatRateDisplay(r.rate)} ${fxTo}`;
    meta.textContent = fxFrom === fxTo
      ? t('نفس العملة', 'Same currency')
      : hasManual
        ? t('سعر يدوي', 'Manual rate')
        : usedRefPreview
          ? `${fxFailed ? t('تعذّر التحديث · ', 'Refresh failed · ') : ''}${refLabel()} (${OFFLINE_REFERENCE_FX_DATE})`
          : (fxFailed ? t('تعذّر التحديث · ', 'Refresh failed · ') : '') + (fxLive ? `${fxLive.source || 'Frankfurter'} · ${fxLive.date || ''}` : '');
  }

  /** @param {string} id @param {'expense'|'income'} kind */
  async function handleSaveEdit(id, kind) {
    const rawAmt = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mEditAmt'))?.value || '').trim();
    const editCur = (/** @type {HTMLSelectElement|null} */ (root.querySelector('#mEditCur'))?.value || baseCurrency).toUpperCase();
    const editCat = /** @type {HTMLSelectElement|null} */ (root.querySelector('#mEditCat'))?.value || (kind === 'income' ? 'other_inc' : 'other');
    const editDate = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mEditDate'))?.value || entryDate).trim();
    const editNote = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mEditNote'))?.value || '').trim().slice(0, 100);
    const editRefund = Boolean(/** @type {HTMLInputElement|null} */ (root.querySelector('#mEditRefund'))?.checked);

    const parsedAmt = evalAmountExpression(rawAmt, editCur);
    const amountMinor = parsedAmt.amountMinor;
    if (!parsedAmt.ok || amountMinor == null || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      toast(t('أدخلي مبلغًا صحيحًا أكبر من صفر.', 'Enter a valid amount greater than zero.'));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDate)) {
      toast(t('أدخلي تاريخًا صحيحًا.', 'Enter a valid date.'));
      return;
    }

    if (kind === 'income') {
      const list = incomeList();
      const idx = list.findIndex((/** @type {Record<string, any>} */ x) => String(x.id) === id);
      if (idx < 0) return;
      const prev = { ...list[idx] };
      const catObj = INC_CATS.find(c => c.id === editCat) || INC_CATS[0];
      const next = {
        ...prev,
        category: catObj.id,
        label: ar ? catObj.ar : catObj.en,
        note: editNote || (ar ? catObj.ar : catObj.en),
        amountMinor,
        currency: editCur,
        date: editDate,
        updatedAt: Date.now()
      };
      list[idx] = next;
      pushDeltaUndo(state, { op: 'edit', kind: 'income', id, prev, next });
    } else {
      const l = ledger();
      const idx = l.entries.findIndex((/** @type {Record<string, any>} */ e) => String(e.entryId || e.receiptId) === id);
      if (idx < 0) return;
      const prev = { ...l.entries[idx] };
      const catObj = EXP_CATS.find(c => c.id === editCat) || EXP_CATS[EXP_CATS.length - 1];
      const next = {
        ...prev,
        merchant: editNote || (ar ? catObj.ar : catObj.en),
        category: SAFE_CAT(editCat),
        currency: editCur,
        date: editDate,
        total: amountMinor,
        ledgerImpactMinor: editRefund ? -amountMinor : amountMinor,
        isRefund: editRefund,
        updatedAt: Date.now()
      };
      l.entries[idx] = next;
      pushDeltaUndo(state, { op: 'edit', kind: 'expense', id, prev, next });
    }
    editingEntry = null;
    const saved = await ctx.saveNow();
    if (saved === false) {
      toast(t('تعذّر الحفظ — تحقّقي من مساحة التخزين.', 'Save failed — check device storage.'));
    } else {
      toast(t('تم تعديل الحركة ✓', 'Entry updated ✓'));
    }
    render();
  }

  /** @returns {MoneySnapshot} */
  function captureMoneySnapshot() {
    const hasLedger = Boolean(state.ledgerState);
    const hasMoneyState = Boolean(state.moneyState);
    const hasIncome = Array.isArray(state.incomeEntries);
    return {
      hasLedger,
      entries: hasLedger && Array.isArray(state.ledgerState.entries) ? state.ledgerState.entries.map((/** @type {Record<string, any>} */ e) => ({ ...e })) : undefined,
      postedKeys: hasLedger && Array.isArray(state.ledgerState.postedKeys) ? [...state.ledgerState.postedKeys] : undefined,
      deletedIds: hasLedger && Array.isArray(state.ledgerState.deletedIds) ? [...state.ledgerState.deletedIds] : undefined,
      undoStack: hasLedger && Array.isArray(state.ledgerState.undoStack) ? [...state.ledgerState.undoStack] : undefined,
      hasMoneyState,
      hadDeletedIncomeIds: hasMoneyState && Object.hasOwn(state.moneyState, 'deletedIncomeIds'),
      deletedIncomeIds: hasMoneyState && Array.isArray(state.moneyState.deletedIncomeIds) ? [...state.moneyState.deletedIncomeIds] : undefined,
      hasIncome,
      incomeEntries: hasIncome ? state.incomeEntries.map((/** @type {Record<string, any>} */ x) => ({ ...x })) : undefined,
      hadDeltaUndo: Object.hasOwn(state, 'moneyDeltaUndo'),
      moneyDeltaUndo: Array.isArray(state.moneyDeltaUndo) ? [...state.moneyDeltaUndo] : undefined,
      hadRedoStack: Object.hasOwn(state, 'moneyRedoStack'),
      moneyRedoStack: Array.isArray(state.moneyRedoStack) ? [...state.moneyRedoStack] : undefined,
      editingEntry: editingEntry ? { ...editingEntry } : null,
      month,
      entryDate,
      draftAmount,
      draftNote,
      entryIsRefund
    };
  }

  /** @param {MoneySnapshot} snap */
  function restoreMoneySnapshot(snap, { restoreDraft = false } = {}) {
    if (snap.hasLedger) {
      if (state.ledgerState) {
        if (snap.entries !== undefined) state.ledgerState.entries = snap.entries;
        if (snap.postedKeys !== undefined) state.ledgerState.postedKeys = snap.postedKeys;
        if (snap.deletedIds !== undefined) state.ledgerState.deletedIds = snap.deletedIds;
        if (snap.undoStack !== undefined) state.ledgerState.undoStack = snap.undoStack;
      }
    } else {
      delete state.ledgerState;
    }
    if (snap.hasMoneyState) {
      if (state.moneyState) {
        if (snap.hadDeletedIncomeIds) state.moneyState.deletedIncomeIds = snap.deletedIncomeIds;
        else delete state.moneyState.deletedIncomeIds;
      }
    } else {
      delete state.moneyState;
    }
    if (snap.hasIncome) state.incomeEntries = snap.incomeEntries;
    else delete state.incomeEntries;
    if (snap.hadDeltaUndo) state.moneyDeltaUndo = snap.moneyDeltaUndo;
    else delete state.moneyDeltaUndo;
    if (snap.hadRedoStack) state.moneyRedoStack = snap.moneyRedoStack;
    else delete state.moneyRedoStack;
    editingEntry = snap.editingEntry;
    if (restoreDraft) {
      month = snap.month;
      entryDate = snap.entryDate;
      draftAmount = snap.draftAmount;
      draftNote = snap.draftNote;
      entryIsRefund = snap.entryIsRefund;
    }
  }

  /** @param {string} id @param {'expense'|'income'} kind */
  async function handleDeleteEntry(id, kind) {
    const snap = captureMoneySnapshot();
    if (kind === 'income') {
      const list = incomeList();
      const idx = list.findIndex((/** @type {Record<string, any>} */ x) => String(x.id) === id);
      if (idx < 0) return;
      const [removed] = list.splice(idx, 1);
      const ms = state.moneyState ??= {};
      ms.deletedIncomeIds = appendTombstone(ms.deletedIncomeIds, id);
      pushDeltaUndo(state, { op: 'delete', kind: 'income', id, prev: removed, next: null });
    } else {
      const l = ledger();
      const idx = l.entries.findIndex((/** @type {Record<string, any>} */ e) => String(e.entryId || e.receiptId) === id);
      if (idx < 0) return;
      const [removed] = l.entries.splice(idx, 1);
      if (removed?.idempotencyKey) l.postedKeys = (l.postedKeys || []).filter((/** @type {unknown} */ k) => k !== removed.idempotencyKey);
      l.deletedIds = appendTombstone(l.deletedIds, id);
      pushDeltaUndo(state, { op: 'delete', kind: 'expense', id, prev: removed, next: null });
    }
    if (editingEntry && editingEntry.id === id && editingEntry.kind === kind) editingEntry = null;
    const saved = await ctx.saveNow();
    if (saved === false) {
      restoreMoneySnapshot(snap);
      toast(t('تعذّر الحفظ — تحقّقي من مساحة التخزين.', 'Save failed — check device storage.'));
    }
    render();
  }

  /** @param {CombinedMoneyEntry[]} combined @param {boolean} hidden @param {Array<Record<string, any>>} monthExpenses @param {Array<Record<string, any>>} monthIncomes */
  function bindEvents(combined, hidden, monthExpenses, monthIncomes) {
    root.querySelector('#mMonthIn')?.addEventListener('change', e => {
      const v = /** @type {HTMLInputElement} */ (e.target).value;
      if (/^\d{4}-\d\d$/.test(v)) {
        month = v;
        entryDate = defaultDateForMonth(month, today);
        visibleLimit = PAGE_SIZE;
        editingEntry = null;
        render();
      }
    });
    root.querySelector('#mBaseCurSel')?.addEventListener('change', e => {
      const v = /** @type {HTMLSelectElement} */ (e.target).value.toUpperCase();
      if (!validCur(v)) return;
      baseCurrency = v;
      state.moneyBaseCurrency = v;
      ctx.saveNow();
      render();
    });
    root.querySelector('[name="mCur"]')?.addEventListener('change', e => {
      entryCurrency = /** @type {HTMLSelectElement} */ (e.target).value.toUpperCase();
      renderAmtPreview();
    });
    root.querySelector('#mDateIn')?.addEventListener('change', e => {
      const v = /** @type {HTMLInputElement} */ (e.target).value;
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) entryDate = v;
    });
    root.querySelector('#mRefundChk')?.addEventListener('change', e => {
      entryIsRefund = Boolean(/** @type {HTMLInputElement} */ (e.target).checked);
    });
    root.querySelector('#mAmountIn')?.addEventListener('input', e => {
      if (settings.hideAmounts) return;
      draftAmount = /** @type {HTMLInputElement} */ (e.target).value;
      renderAmtPreview();
    });
    root.querySelector('#mNoteIn')?.addEventListener('input', e => {
      if (settings.hideAmounts) return;
      draftNote = /** @type {HTMLInputElement} */ (e.target).value;
    });
    root.querySelector('#mHideBtn')?.addEventListener('click', () => { settings.hideAmounts = !hidden; settings.hideAmountsUpdatedAt = Date.now(); if (settings.hideAmounts) editingEntry = null; render(); ctx.saveNow(); });
    root.querySelector('#mFetchFxInlineBtn')?.addEventListener('click', e => {
      fxOpen = true;
      runLiveFxFetch(/** @type {HTMLButtonElement} */ (e.currentTarget), monthExpenses, monthIncomes);
    });
    root.querySelectorAll('[data-m-mode]').forEach(b => b.addEventListener('click', () => {
      mode = /** @type {HTMLElement} */ (b).dataset.mMode || 'expense';
      selectedCat = (mode === 'income' ? INC_CATS : EXP_CATS)[0].id;
      if (mode === 'income') entryIsRefund = false;
      render();
    }));
    root.querySelectorAll('[data-m-cat]').forEach(b => b.addEventListener('click', () => {
      selectedCat = /** @type {HTMLElement} */ (b).dataset.mCat || 'other';
      root.querySelectorAll('[data-m-cat]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      const catSel = /** @type {HTMLSelectElement|null} */ (root.querySelector('#mCatIn'));
      if (catSel) catSel.value = selectedCat;
    }));
    root.querySelector('#mCatIn')?.addEventListener('change', e => {
      selectedCat = /** @type {HTMLSelectElement} */ (e.target).value || 'other';
      root.querySelectorAll('[data-m-cat]').forEach(x => x.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (x).dataset.mCat === selectedCat)));
    });
    root.querySelector('#mAddBtn')?.addEventListener('click', handleAdd);
    root.querySelector('#mGoalSave')?.addEventListener('click', async () => {
      if (hidden) return;
      const raw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mGoalIn'))?.value || '').trim();
      let minor = 0;
      if (raw) {
        const res = evalAmountExpression(raw, baseCurrency);
        if (!res.ok || res.amountMinor == null) {
          toast(t('أدخلي مبلغًا صحيحًا لهدف الادخار.', 'Enter a valid savings target.'));
          return;
        }
        minor = Math.max(0, res.amountMinor);
      }
      state.savingsGoal ??= {};
      const prevGoal = state.savingsGoal[baseCurrency];
      state.savingsGoal[baseCurrency] = minor;
      const saved = await ctx.saveNow();
      if (saved === false) {
        state.savingsGoal[baseCurrency] = prevGoal;
        toast(t('تعذّر حفظ هدف الادخار.', 'Could not save savings target.'));
        return;
      }
      toast(t('تم حفظ هدف الادخار ✓', 'Savings goal saved ✓')); render();
    });
    root.querySelector('#mUndoBtn')?.addEventListener('click', async () => {
      const snap = captureMoneySnapshot();
      if (popDeltaUndo(state).ok) {
        editingEntry = null;
        const saved = await ctx.saveNow();
        if (saved === false) {
          restoreMoneySnapshot(snap);
          toast(t('تعذّر حفظ التراجع.', 'Could not persist undo.'));
        }
        render();
      }
    });
    root.querySelector('#mRedoBtn')?.addEventListener('click', async () => {
      if (popDeltaUndo(state, { redo: true }).ok) {
        editingEntry = null;
        const saved = await ctx.saveNow();
        if (saved === false) toast(t('تعذّر حفظ الإعادة.', 'Could not persist redo.'));
        render();
      }
    });
    root.querySelector('#mEntryList')?.addEventListener('click', e => {
      const target = /** @type {HTMLElement|null} */ (e.target instanceof Element ? e.target : null);
      if (!target) return;
      const delBtn = /** @type {HTMLElement|null} */ (target.closest('[data-m-del]'));
      if (delBtn) {
        handleDeleteEntry(delBtn.dataset.mDel || '', /** @type {'expense'|'income'} */ (delBtn.dataset.mKind || 'expense'));
        return;
      }
      const editBtn = /** @type {HTMLElement|null} */ (target.closest('[data-m-edit]'));
      if (editBtn) {
        if (settings.hideAmounts) {
          toast(t('أظهري المبالغ أولًا لتعديل الحركة.', 'Reveal amounts first to edit this entry.'));
          return;
        }
        editingEntry = { id: editBtn.dataset.mEdit || '', kind: /** @type {'expense'|'income'} */ (editBtn.dataset.mKind || 'expense') };
        render();
        return;
      }
      if (target.closest('#mEditCancelBtn')) {
        editingEntry = null;
        render();
        return;
      }
      const saveBtn = /** @type {HTMLElement|null} */ (target.closest('#mEditSaveBtn'));
      if (saveBtn) {
        handleSaveEdit(saveBtn.dataset.mSave || '', /** @type {'expense'|'income'} */ (saveBtn.dataset.mKind || 'expense'));
      }
    });
    root.querySelector('#mShowMoreBtn')?.addEventListener('click', () => {
      const list = root.querySelector('#mEntryList');
      const prevLimit = visibleLimit;
      visibleLimit += PAGE_SIZE;
      if (!list) { render(); return; }
      const extra = combined.slice(prevLimit, visibleLimit);
      if (extra.length) list.insertAdjacentHTML('beforeend', extra.map((/** @type {CombinedMoneyEntry} */ it) => rowHtml(it, hidden, true)).join(''));
      const shownNow = Math.min(combined.length, visibleLimit);
      const rem = combined.length - shownNow;
      const counter = root.querySelector('#mPageCounter');
      if (counter) counter.textContent = t(`معروض ${shownNow} من ${combined.length}`, `Showing ${shownNow} of ${combined.length}`);
      const btn = /** @type {HTMLButtonElement|null} */ (root.querySelector('#mShowMoreBtn'));
      if (btn) {
        if (rem > 0) btn.textContent = t(`عرض المزيد (+${Math.min(PAGE_SIZE, rem)})`, `Show more (+${Math.min(PAGE_SIZE, rem)})`);
        else btn.remove();
      }
      if (!root.querySelector('#mShowLessBtn') && visibleLimit > PAGE_SIZE) render();
    });
    root.querySelector('#mShowLessBtn')?.addEventListener('click', () => { visibleLimit = PAGE_SIZE; render(); });
    bindFxAndAdvanced(monthExpenses, monthIncomes);
  }

  async function handleAdd() {
    if (settings.hideAmounts) return;
    try {
      const amtRaw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mAmountIn'))?.value || '').trim();
      const noteRaw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mNoteIn'))?.value || '').trim();
      const pickedDate = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mDateIn'))?.value || entryDate).trim();
      const activeDate = /^\d{4}-\d{2}-\d{2}$/.test(pickedDate) ? pickedDate : entryDate;
      let minor = null, entryCur = entryCurrency, saveDate = activeDate, entryCat = selectedCat, entryMode = mode, entryNote = noteRaw, isRef = entryMode === 'expense' && entryIsRefund;
      let explicitDateJump = false;

      if (amtRaw) {
        const res = evalAmountExpression(amtRaw, entryCur);
        if (!res.ok || res.amountMinor == null) throw Error();
        minor = res.amountMinor;
      } else if (noteRaw) {
        const parsed = parseFinanceText(noteRaw, { defaultCurrency: entryCurrency, defaultDate: activeDate });
        if (parsed.amountMinor == null || parsed.amountMinor === 0) throw Error();
        if (parsed.amountMinor < 0) {
          minor = Math.abs(parsed.amountMinor);
          isRef = true;
        } else {
          minor = parsed.amountMinor;
          if (parsed.isRefund) isRef = true;
        }
        entryCur = parsed.currency || entryCurrency;
        if (parsed.date && parsed.date !== activeDate) {
          saveDate = parsed.date;
          explicitDateJump = true;
        }
        entryCat = parsed.category || selectedCat;
        entryMode = parsed.kind || mode;
      }
      if (minor == null || !Number.isSafeInteger(minor) || minor <= 0) throw Error();

      if (entryMode === 'income') {
        const snap = captureMoneySnapshot();
        const catObj = INC_CATS.find(c => c.id === entryCat) || INC_CATS[0];
        const rec = { id: `inc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, category: catObj.id, label: ar ? catObj.ar : catObj.en, note: entryNote || (ar ? catObj.ar : catObj.en), amountMinor: minor, currency: entryCur, date: saveDate, updatedAt: Date.now() };
        incomeList().push(rec);
        pushDeltaUndo(state, { op: 'add', kind: 'income', id: rec.id, prev: null, next: rec });
        if (explicitDateJump) { month = saveDate.slice(0, 7); entryDate = saveDate; }
        draftAmount = ''; draftNote = ''; entryIsRefund = false;
        const saved = await ctx.saveNow();
        if (saved === false) {
          restoreMoneySnapshot(snap, { restoreDraft: true });
          toast(t('تعذّر حفظ الدخل — تحقّقي من التخزين.', 'Could not save income — storage error.'));
        } else {
          toast(t('تم تسجيل الدخل ♡', 'Income added ♡'));
        }
        render();
      } else {
        const snap = captureMoneySnapshot();
        const catObj = EXP_CATS.find(c => c.id === entryCat) || EXP_CATS[EXP_CATS.length - 1];
        const merchantName = entryNote || (ar ? catObj.ar : catObj.en);
        const dupCheck = detectDuplicateReceipts(
          { merchant: merchantName, date: saveDate, currency: entryCur, total: minor },
          (ledger().entries || []).map((/** @type {Record<string, any>} */ e) => ({ receiptId: e.receiptId || e.entryId || '', merchant: e.merchant || '', date: e.date || '', currency: e.currency || '', total: Number(e.total ?? e.ledgerImpactMinor ?? 0), idempotencyKey: e.idempotencyKey }))
        );
        const draft = createReceiptDraft({
          merchant: merchantName,
          date: saveDate,
          currency: entryCur,
          total: minor,
          lines: [{ amount: minor, category: SAFE_CAT(entryCat) }]
        });
        if (commitExpenseNoSnapshot(state, draft, { isRefund: isRef }).saved) {
          if (explicitDateJump) { month = saveDate.slice(0, 7); entryDate = saveDate; }
          draftAmount = ''; draftNote = ''; entryIsRefund = false; dupWarnMsg = '';
          const saved = await ctx.saveNow();
          if (saved === false) {
            restoreMoneySnapshot(snap, { restoreDraft: true });
            toast(t('تعذّر حفظ المصروف — تحقّقي من التخزين.', 'Could not save expense — storage error.'));
          } else if (dupCheck.hasDuplicates) {
            toast(t('تم تسجيل المصروف — تنبيه: وُجد إيصال مشابه سابقًا للمراجعة.', 'Expense saved — heads up: a similar receipt already exists.'));
          } else {
            toast(isRef ? t('تم تسجيل المرتجع ♡', 'Refund added ♡') : t('تم تسجيل المصروف ♡', 'Expense added ♡'));
          }
          render();
        }
      }
    } catch { toast(t('أدخلي مبلغًا صحيحًا أكبر من صفر.', 'Enter a valid amount greater than zero.')); }
  }

  /** @param {Array<Record<string, any>>} monthExpenses @param {Array<Record<string, any>>} monthIncomes */
  function bindFxAndAdvanced(monthExpenses, monthIncomes) {
    const fxBox = /** @type {HTMLDetailsElement|null} */ (root.querySelector('#moneyFxBox'));
    if (fxBox) fxBox.ontoggle = () => { fxOpen = fxBox.open; };
    refreshFxText();
    root.querySelector('#fxAmountIn')?.addEventListener('input', e => { fxAmount = /** @type {HTMLInputElement} */ (e.target).value; refreshFxText(); });
    root.querySelector('#fxManualIn')?.addEventListener('input', e => { fxManual = /** @type {HTMLInputElement} */ (e.target).value.trim(); fxExactManualPair = null; refreshFxText(); });
    root.querySelector('[name="fxFrom"]')?.addEventListener('change', e => { fxFrom = /** @type {HTMLSelectElement} */ (e.target).value; fxManual = ''; fxExactManualPair = null; refreshFxText(); });
    root.querySelector('[name="fxTo"]')?.addEventListener('change', e => { fxTo = /** @type {HTMLSelectElement} */ (e.target).value; fxManual = ''; fxExactManualPair = null; refreshFxText(); });
    root.querySelector('#fxSwapBtn')?.addEventListener('click', () => {
      const swapped = swapFxPair({ from: fxFrom, to: fxTo, manualRate: fxManual || null, rates: fxLive?.rates || {}, baseCurrency: fxLive?.base || 'USD', amount: fxAmount, exactManualPair: fxExactManualPair });
      fxFrom = swapped.from;
      fxTo = swapped.to;
      fxManual = swapped.manualRate;
      fxExactManualPair = swapped.exactManualPair;
      render();
    });
    root.querySelector('#fxLiveBtn')?.addEventListener('click', e => {
      runLiveFxFetch(/** @type {HTMLButtonElement} */ (e.currentTarget), monthExpenses, monthIncomes);
    });
    root.querySelector('#mCsvBtn')?.addEventListener('click', async () => {
      const raw = (/** @type {HTMLTextAreaElement|null} */ (root.querySelector('#mCsvIn'))?.value || '').trim();
      if (!raw) return;
      try {
        const parsed = parseFinanceCsv(raw, { defaultCurrency: entryCurrency, defaultDate: entryDate });
        if (!parsed.rows.length) {
          if (parsed.warnings.some(w => w.startsWith('invalid_date_row_'))) {
            toast(t(`تم تخطي ${parsed.skipped} صف (تاريخ غير صالح).`, `Skipped ${parsed.skipped} row(s) (invalid date).`));
            return;
          }
          throw Error();
        }
        const csvFileHash = hashCsvText64(raw);
        const moneyState = state.moneyState ??= {};
        const importedKeys = Array.isArray(moneyState.importedCsvKeys)
          ? moneyState.importedCsvKeys
          : (moneyState.importedCsvKeys = (moneyState.importedCsvKeys && typeof moneyState.importedCsvKeys === 'object' ? Object.keys(moneyState.importedCsvKeys) : []));
        const existingKeys = new Set(importedKeys.map(String));
        for (const x of incomeList()) if (x?.importKey) existingKeys.add(String(x.importKey));
        for (const e of ledger().entries || []) if (e?.importKey) existingKeys.add(String(e.importKey));

        let added = 0;
        let duplicates = 0;
        for (let rowIdx = 0; rowIdx < parsed.rows.length; rowIdx++) {
          const row = parsed.rows[rowIdx];
          const importKey = `csv:${csvFileHash}:${rowIdx}`;
          if (existingKeys.has(importKey)) {
            duplicates++;
            continue;
          }
          if (row.type === 'income') {
            const rec = {
              id: `inc_${Date.now()}_${added}_${Math.random().toString(36).slice(2, 5)}`,
              importKey,
              category: row.category,
              label: row.note,
              note: row.note,
              amountMinor: row.amountMinor,
              currency: row.currency,
              date: row.date,
              updatedAt: Date.now()
            };
            incomeList().push(rec);
            pushDeltaUndo(state, { op: 'add', kind: 'income', id: rec.id, prev: null, next: rec });
            existingKeys.add(importKey);
            importedKeys.push(importKey);
            added++;
          } else {
            const draft = createReceiptDraft({
              merchant: row.note,
              date: row.date,
              currency: row.currency,
              total: row.amountMinor,
              nonce: importKey,
              lines: [{ amount: row.amountMinor, category: SAFE_CAT(row.category) }]
            });
            if (commitExpenseNoSnapshot(state, draft, { importKey }).saved) {
              existingKeys.add(importKey);
              importedKeys.push(importKey);
              added++;
            } else {
              duplicates++;
            }
          }
        }
        if (importedKeys.length > MAX_IMPORTED_CSV_KEYS) {
          importedKeys.splice(0, importedKeys.length - MAX_IMPORTED_CSV_KEYS);
        }
        const saved = await ctx.saveNow();
        if (saved === false) {
          toast(t('تعذّر حفظ بيانات CSV.', 'Could not save imported CSV.'));
        } else {
          const skippedInvalid = parsed.skipped || 0;
          const arMsg = `تم استيراد ${added} بند${duplicates ? ` · مكرّر: ${duplicates}` : ''}${skippedInvalid ? ` · متخطّى: ${skippedInvalid}` : ''}${added > 0 ? ' ✓' : ''}`;
          const enMsg = `Imported ${added} entries${duplicates ? ` · ${duplicates} duplicate(s) skipped` : ''}${skippedInvalid ? ` · ${skippedInvalid} skipped` : ''}${added > 0 ? ' ✓' : ''}`;
          toast(t(arMsg, enMsg));
        }
        render();
      } catch { toast(t('تعذّر قراءة ملف CSV.', 'Could not parse CSV.')); }
    });
    const checkDupBanner = (/** @type {string} */ merchant, /** @type {string} */ date, /** @type {string} */ cur, /** @type {number|null} */ minorVal) => {
      if (!merchant || !date || minorVal == null || !Number.isSafeInteger(minorVal) || minorVal <= 0) {
        dupWarnMsg = '';
      } else {
        const res = detectDuplicateReceipts(
          { merchant, date, currency: cur, total: minorVal },
          (ledger().entries || []).map((/** @type {Record<string, any>} */ e) => ({
            receiptId: e.receiptId || e.entryId || '', merchant: e.merchant || '', date: e.date || '', currency: e.currency || '', total: Number(e.total ?? e.ledgerImpactMinor ?? 0), idempotencyKey: e.idempotencyKey
          }))
        );
        dupWarnMsg = res.hasDuplicates
          ? t('تنبيه لطيف: يوجد إيصال مشابه محفوظ مسبقًا — لم يُحذف شيء، راجعيه قبل الحفظ.', 'Heads up: a similar receipt already exists — nothing was deleted; please review before saving.')
          : '';
      }
      const el = /** @type {HTMLElement|null} */ (root.querySelector('#mDupWarn'));
      if (el) { el.textContent = dupWarnMsg; el.hidden = !dupWarnMsg; }
    };

    /** @param {Record<string, any>} extracted */
    const applyOcrFields = (extracted) => {
      if (settings.hideAmounts) return;
      const curRaw = typeof extracted.currency === 'string' && validCur(extracted.currency) ? extracted.currency.toUpperCase() : entryCurrency;
      entryCurrency = curRaw;
      const curSel = /** @type {HTMLSelectElement|null} */ (root.querySelector('#mCurIn'));
      if (curSel) curSel.value = curRaw;

      let amtMinor = Number.isSafeInteger(extracted.amountMinor) && extracted.amountMinor > 0 ? extracted.amountMinor : null;
      if (amtMinor == null && extracted.amount != null) {
        const ev = evalAmountExpression(String(extracted.amount), curRaw);
        if (ev.ok && ev.amountMinor != null && ev.amountMinor > 0) amtMinor = ev.amountMinor;
      }
      if (amtMinor != null) {
        draftAmount = formatMinorUnits(amtMinor, curRaw);
        const amtIn = /** @type {HTMLInputElement|null} */ (root.querySelector('#mAmountIn'));
        if (amtIn) amtIn.value = draftAmount;
        renderAmtPreview();
      }
      if (typeof extracted.note === 'string' && extracted.note.trim()) {
        draftNote = extracted.note.trim().slice(0, 100);
        const noteIn = /** @type {HTMLInputElement|null} */ (root.querySelector('#mNoteIn'));
        if (noteIn) noteIn.value = draftNote;
      }
      if (typeof extracted.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(extracted.date)) {
        entryDate = extracted.date;
        const dateIn = /** @type {HTMLInputElement|null} */ (root.querySelector('#mDateIn'));
        if (dateIn) dateIn.value = entryDate;
      }
      const ocrCatMap = /** @type {Record<string, string>} */ ({
        groceries: 'food', dining: 'food', education: 'study', entertainment: 'other'
      });
      const mappedCat = typeof extracted.category === 'string'
        ? (ocrCatMap[extracted.category.toLowerCase()] || extracted.category.toLowerCase())
        : '';
      if (mappedCat && EXP_CATS.some(c => c.id === mappedCat)) {
        selectedCat = mappedCat;
        const catSel = /** @type {HTMLSelectElement|null} */ (root.querySelector('#mCatIn'));
        if (catSel) catSel.value = selectedCat;
        root.querySelectorAll('[data-m-cat]').forEach(x => x.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (x).dataset.mCat === selectedCat)));
      }
      if (typeof extracted.isRefund === 'boolean') {
        entryIsRefund = extracted.isRefund;
        const refChk = /** @type {HTMLInputElement|null} */ (root.querySelector('#mRefundChk'));
        if (refChk) refChk.checked = entryIsRefund;
      }
      checkDupBanner(draftNote, entryDate, entryCurrency, amtMinor);
    };

    const setOcrUi = (/** @type {string} */ msg, /** @type {boolean} */ busy = false) => {
      ocrBusy = busy;
      ocrStatusMsg = msg;
      const stEl = root.querySelector('#mOcrStatus');
      if (stEl) stEl.textContent = msg;
      const btn = /** @type {HTMLButtonElement|null} */ (root.querySelector('#mOcrBtn'));
      if (btn) {
        btn.disabled = busy || !receiptDataUrl || Boolean(settings.hideAmounts);
        btn.textContent = busy ? t('جارٍ المسح…', 'Scanning…') : t('مسح الإيصال تلقائيًا / Scan Receipt', 'Scan Receipt / مسح الإيصال تلقائيًا');
      }
    };

    root.querySelector('#mPhotoIn')?.addEventListener('change', async e => {
      const f = /** @type {HTMLInputElement} */ (e.target).files?.[0];
      const box = root.querySelector('#mPhotoPreview');
      if (!f || !box) return;
      try {
        const { canvas, dataUrl } = await receiptCanvas(f);
        receiptPreviewCanvas = canvas;
        receiptDataUrl = dataUrl;
        box.replaceChildren(canvas);
        const kb = Math.max(1, Math.round(base64ByteLen(dataUrl) / 1024));
        setOcrUi(t(`تم تجهيز الصورة محليًا (${kb} KB، بدون EXIF).`, `Preview ready locally (${kb} KB, EXIF stripped).`), false);

        // Attempt 100%-local TextDetector OCR automatically when supported by browser
        const Detector = /** @type {any} */ (globalThis).TextDetector;
        if (typeof Detector === 'function' && !settings.hideAmounts) {
          try {
            const det = new Detector();
            const hits = await det.detect(canvas);
            const rawText = Array.isArray(hits) ? hits.map((/** @type {any} */ h) => String(h?.rawValue || '')).filter(Boolean).join(' ') : '';
            if (rawText.trim()) {
              const parsed = parseFinanceText(rawText, { defaultCurrency: entryCurrency, defaultDate: entryDate });
              applyOcrFields({ amountMinor: parsed.amountMinor, note: parsed.note, date: parsed.date, category: parsed.category, currency: parsed.currency });
              setOcrUi(t('تمت قراءة الإيصال محليًا على الجهاز — راجعي الحقول ثم اضغطي حفظ.', 'Scanned locally on device — review fields then tap Add.'), false);
            }
          } catch { /* local TextDetector optional fallback */ }
        }
      } catch {
        receiptDataUrl = '';
        receiptPreviewCanvas = null;
        box.textContent = t('صورة غير صالحة.', 'Invalid image.');
        setOcrUi(t('تعذّرت قراءة ملف الصورة.', 'Could not read image file.'), false);
      }
    });

    root.querySelector('#mOcrBtn')?.addEventListener('click', async () => {
      if (ocrBusy || !receiptDataUrl || settings.hideAmounts) return;
      if (state.localOnly === true || state.consent?.ai === false || state.consent?.aiCloud === false) {
        setOcrUi(t('الوضع المحلي أو عدم الموافقة على الذكاء الاصطناعي مفعّل — أدخلي المبلغ يدويًا أو عدّلي إعدادات الخصوصية.', 'Local-Only mode or AI consent is disabled — enter manually or update Privacy settings.'), false);
        return;
      }
      const apiBase = String(ctx.getApiBase?.() || '').replace(/\/+$/, '');
      const b64 = String(receiptDataUrl.split(',')[1] || '');
      if (!b64) {
        setOcrUi(t('اختاري صورة إيصال أولًا.', 'Select a receipt photo first.'), false);
        return;
      }
      setOcrUi(t('جارٍ مسح الإيصال…', 'Scanning receipt…'), true);
      try {
        const res = await fetch(`${apiBase}/api/money/receipt-ocr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: b64,
            mimeType: 'image/jpeg',
            lang: ar ? 'ar' : 'en',
            defaultCurrency: entryCurrency,
            syncId: state.syncId || '',
            audienceAge: state?.profile?.isAdult18Plus === true ? 'adult_18_plus' : 'unknown'
          })
        });
        if (res.status === 400) {
          setOcrUi(t('صورة الإيصال غير صالحة — جرّبي صورة أوضح أو أدخلي المبلغ يدويًا.', 'Invalid receipt image — try a clearer photo or enter manually.'), false);
          return;
        }
        if (res.status === 413) {
          setOcrUi(t('حجم الصورة أكبر من الحد المسموح (260 KB) — أدخلي المبلغ يدويًا.', 'Image exceeds the 260 KB limit — please enter manually.'), false);
          return;
        }
        if (res.status === 502 || res.status >= 500) {
          setOcrUi(t('خدمة المسح غير متاحة مؤقتًا — أدخلي المبلغ يدويًا أو أعيدي المحاولة.', 'OCR service temporarily unavailable — enter manually or retry.'), false);
          return;
        }
        if (!res.ok) {
          setOcrUi(t('تعذّر إتمام المسح الآن — أدخلي المبلغ يدويًا.', 'Could not scan receipt right now — enter manually.'), false);
          return;
        }
        const data = await res.json().catch(() => null);
        if (!data || data.ok === false) {
          const reason = String(data?.reason || '');
          if (reason === 'local_only' || reason === 'consent_required') {
            setOcrUi(t('المسح السحابي متوقف في الوضع المحلي — أدخلي المبلغ يدويًا.', 'Cloud OCR is paused in local-only mode — enter manually.'), false);
          } else {
            setOcrUi(t('لم يتم استخراج بيانات من الإيصال — يمكنكِ الإدخال اليدوي.', 'Could not extract receipt fields — you can enter manually.'), false);
          }
          return;
        }
        const rawFallback = typeof data.rawText === 'string' ? data.rawText : (typeof data.text === 'string' ? data.text : '');
        const parsedFb = rawFallback ? parseFinanceText(rawFallback, { defaultCurrency: entryCurrency, defaultDate: entryDate }) : null;
        applyOcrFields({
          amountMinor: data.amountMinor ?? data.totalMinor ?? parsedFb?.amountMinor ?? null,
          amount: data.amount ?? data.total ?? null,
          note: data.merchant || data.note || parsedFb?.note || '',
          date: data.date || parsedFb?.date || null,
          category: data.category || parsedFb?.category || null,
          currency: data.currency || parsedFb?.currency || entryCurrency,
          isRefund: typeof data.isRefund === 'boolean' ? data.isRefund : undefined
        });
        setOcrUi(t('تمت تعبئة الحقول من الإيصال — راجعيها ثم اضغطي حفظ.', 'Fields populated from receipt — review and tap Add.'), false);
      } catch {
        setOcrUi(t('أنتِ غير متصلة أو تعذّر الاتصال — يمكنكِ الإدخال اليدوي بأمان.', 'Offline or unreachable — you can safely enter manually.'), false);
      }
    });
  }

  render();
}

export { invertRate, swapFxPair };
