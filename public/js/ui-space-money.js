// @ts-check
// BloomDay Money Studio — Lightweight delta-undo (<=100 deltas, <1KB each),
// Arabic/EN NLP amount extraction, exact FX swap inversion, multi-currency normalized donuts,
// RFC-4180 CSV import, and smooth Show More pagination (+15/click).
import {
  createLedgerState, createReceiptDraft, detectDuplicateReceipts,
  formatMinorUnits, toMinorUnits, getCurrencyDecimals
} from './spending-ledger.js';
import {
  CURRENCY_DECIMALS, convertCurrencyExact, fetchReferenceRates,
  normalizeDigits, normalizeDecimalString, invertRate, swapFxPair
} from './fx-converter.js';

export { normalizeDigits };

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
const SAFE_CAT = c => (Object.hasOwn(Object.prototype, c) ? 'other' : c);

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
 * Parse Arabic/English free-text finance entry with Arabic-Indic numeral normalization,
 * total/payment keyword priority, and date/quantity exclusion.
 * @param {string} rawText
 * @param {{ defaultCurrency?: string|null, defaultDate?: string|null }} [options]
 */
export function parseFinanceText(rawText, options = {}) {
  const norm = normalizeDigits(rawText).trim();
  const masked = maskNonAmounts(norm);
  const currencyDetected = detectCurrency(norm);
  const currency = currencyDetected || (options.defaultCurrency ? String(options.defaultCurrency).toUpperCase() : null);
  const curCode = currency || 'EGP';
  const kind = INCOME_KW_RE.test(norm) ? 'income' : 'expense';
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
 * @param {any} obj
 */
function slimRecord(obj) {
  if (!obj || typeof obj !== 'object') return null;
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

/** @param {any} state @param {'expense'|'income'} kind @param {string} id @param {any} rec */
function applyUpsert(state, kind, id, rec) {
  if (!rec) return;
  if (kind === 'income') {
    const list = state.incomeEntries ??= [];
    const idx = list.findIndex(x => x.id === id);
    if (idx >= 0) list[idx] = { ...rec };
    else list.push({ ...rec });
  } else {
    const l = state.ledgerState ??= createLedgerState();
    const list = l.entries ??= [];
    const idx = list.findIndex(e => (e.entryId || e.receiptId) === id);
    if (idx >= 0) list[idx] = { ...rec };
    else list.push({ ...rec });
    if (rec.idempotencyKey) {
      l.postedKeys ??= [];
      if (!l.postedKeys.includes(rec.idempotencyKey)) l.postedKeys.push(rec.idempotencyKey);
    }
    if (Array.isArray(l.deletedIds)) l.deletedIds = l.deletedIds.filter(d => d !== id);
  }
}

/** @param {any} state @param {'expense'|'income'} kind @param {string} id @param {any} rec @param {boolean} markDeleted */
function applyRemove(state, kind, id, rec, markDeleted) {
  if (kind === 'income') {
    const list = state.incomeEntries ??= [];
    const idx = list.findIndex(x => x.id === id);
    if (idx >= 0) list.splice(idx, 1);
  } else {
    const l = state.ledgerState ??= createLedgerState();
    const list = l.entries ??= [];
    const idx = list.findIndex(e => (e.entryId || e.receiptId) === id);
    const removed = idx >= 0 ? list.splice(idx, 1)[0] : rec;
    const key = removed?.idempotencyKey || rec?.idempotencyKey;
    if (key && Array.isArray(l.postedKeys)) l.postedKeys = l.postedKeys.filter(k => k !== key);
    if (markDeleted) {
      l.deletedIds ??= [];
      if (!l.deletedIds.includes(id)) l.deletedIds.push(id);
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
  if (target === 'add') applyUpsert(state, kind, id, redo ? next : prev);
  else if (target === 'delete') applyRemove(state, kind, id, redo ? prev : next, redo && op === 'delete');
  else applyUpsert(state, kind, id, redo ? next : prev);

  const dst = state[dstKey] ??= [];
  dst.push(delta);
  if (dst.length > MAX_UNDO_DELTAS) dst.splice(0, dst.length - MAX_UNDO_DELTAS);
  return { ok: true, undone: !redo, redone: redo, delta };
}

/** Append an approved expense entry directly into ledger without O(n^2) snapshot cloning. */
function commitExpenseNoSnapshot(state, draft) {
  const l = state.ledgerState ??= createLedgerState();
  l.entries ??= [];
  l.postedKeys ??= [];
  l.undoStack = [];
  if (l.postedKeys.includes(draft.idempotencyKey)) return { saved: false, entry: null };
  const entry = {
    approvalId: draft.approvalId,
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
    posted: true,
    updatedAt: Date.now()
  };
  l.entries.push(entry);
  l.postedKeys.push(draft.idempotencyKey);
  pushDeltaUndo(state, { op: 'add', kind: 'expense', id: entry.entryId, prev: null, next: entry });
  return { saved: true, entry };
}

/**
 * Convert a single minor-unit amount into `baseCurrency` using manual pair overrides or FX rates table.
 * @param {number} minor
 * @param {string} fromCur
 * @param {string} baseCurrency
 * @param {Record<string,number|string|null>} rates
 * @param {string} ratesBaseCurrency
 * @param {Record<string,number|string|null>} manualRates
 */
function convertMinorToBase(minor, fromCur, baseCurrency, rates, ratesBaseCurrency, manualRates) {
  if (fromCur === baseCurrency) return minor;
  const amtStr = formatMinorUnits(minor, fromCur);
  const directKey = manualRates[`${fromCur}_${baseCurrency}`] ?? manualRates[`${fromCur}/${baseCurrency}`] ?? manualRates[`${fromCur}->${baseCurrency}`];
  if (directKey != null && directKey !== '') {
    const res = convertCurrencyExact({ amount: amtStr, from: fromCur, to: baseCurrency, baseCurrency: fromCur, manualRate: directKey });
    if (res.ok) return res.convertedMinor;
  }
  const revKey = manualRates[`${baseCurrency}_${fromCur}`] ?? manualRates[`${baseCurrency}/${fromCur}`] ?? manualRates[`${baseCurrency}->${fromCur}`];
  if (revKey != null && revKey !== '') {
    const res = convertCurrencyExact({ amount: amtStr, from: fromCur, to: baseCurrency, rates: { [fromCur]: 1, [baseCurrency]: revKey }, baseCurrency: fromCur });
    if (res.ok) return res.convertedMinor;
  }
  const res = convertCurrencyExact({ amount: amtStr, from: fromCur, to: baseCurrency, rates, baseCurrency: ratesBaseCurrency });
  return res.ok ? res.convertedMinor : null;
}

/**
 * Normalize multi-currency entries into `baseCurrency` BEFORE summing category slices and percentages.
 * Unconvertible entries are tracked separately instead of polluting totals with raw foreign minor units.
 * @param {Array<any>} items
 * @param {{baseCurrency?:string,rates?:Record<string,number|string|null>,ratesBaseCurrency?:string,manualRates?:Record<string,number|string|null>}} [options]
 */
export function computeNormalizedCategoryTotals(items, options = {}) {
  const baseCurrency = String(options.baseCurrency || 'EGP').trim().toUpperCase();
  const rates = options.rates || {};
  const ratesBaseCurrency = String(options.ratesBaseCurrency || 'USD').trim().toUpperCase();
  const manualRates = options.manualRates || {};

  /** @type {Map<string, number>} */
  const catMap = new Map();
  /** @type {Set<string>} */
  const convertedCurrencies = new Set();
  /** @type {Array<{id:string,currency:string,amountMinor:number,category:string}>} */
  const unconverted = [];
  let convertedCount = 0;

  for (const item of Array.isArray(items) ? items : []) {
    const cur = String(item?.currency || baseCurrency).trim().toUpperCase();
    const rawMinor = Number(item?.ledgerImpactMinor ?? item?.total ?? item?.amountMinor ?? 0);
    if (!Number.isSafeInteger(rawMinor)) continue;
    const cat = String(item?.category || item?.lines?.[0]?.category || 'other');
    const converted = convertMinorToBase(rawMinor, cur, baseCurrency, rates, ratesBaseCurrency, manualRates);
    if (converted == null) {
      unconverted.push({ id: String(item?.entryId || item?.receiptId || item?.id || ''), currency: cur, amountMinor: rawMinor, category: cat });
      continue;
    }
    if (cur !== baseCurrency) { convertedCurrencies.add(cur); convertedCount++; }
    catMap.set(cat, (catMap.get(cat) || 0) + converted);
  }

  const positiveEntries = [...catMap.entries()].map(([k, v]) => [k, Math.max(0, v)]);
  const totalMinor = positiveEntries.reduce((s, [, v]) => s + v, 0);
  /** @type {Record<string, number>} */
  const totalsByCategory = {};
  /** @type {Record<string, number>} */
  const percentages = {};
  /** @type {Record<string, number>} */
  const roundedPercentages = {};
  for (const [k, v] of positiveEntries) {
    totalsByCategory[k] = v;
    percentages[k] = totalMinor > 0 ? (v / totalMinor) * 100 : 0;
    roundedPercentages[k] = totalMinor > 0 ? Math.round((v / totalMinor) * 100) : 0;
  }

  return {
    baseCurrency,
    totalMinor,
    totalsByCategory,
    percentages,
    roundedPercentages,
    convertedCount,
    convertedCurrencies: [...convertedCurrencies],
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

function normalizeCsvDate(raw, fallbackDate) {
  const s = normalizeDigits(raw).trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(s);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return fallbackDate;
}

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
    const amtStripped = rawAmt.replace(/[$€£₹৳₺]/g, '').replace(/(?:egp|usd|eur|gbp|sar|aed|dzd|kwd|jod|qar|bhd|omr|mad|inr|bdt|tnd|try|جنيه|دولار|يورو|ريال|درهم|دينار|ج\.?م\.?)/gi, '').trim();
    const normAmt = normalizeDecimalString(amtStripped);
    const numAmt = normAmt !== null ? Number(normAmt) : NaN;
    if (!Number.isFinite(numAmt) || numAmt === 0) { skipped++; continue; }

    const type = /income|دخل|[إا]يراد|راتب|مرتب|وارد|credit/i.test(rawType) ? 'income' : 'expense';
    const curClean = /^[A-Za-z]{3}$/.test(rawCur) ? rawCur.toUpperCase() : (detectCurrency(rawCur + ' ' + rawAmt) || defaultCurrency);
    const absStr = normAmt.replace(/^[+-]/, '');
    const minor = safeToMinor(absStr, curClean);
    if (minor == null || minor <= 0) { skipped++; continue; }
    const note = rawNote || (type === 'income' ? 'Income' : 'Expense');

    rows.push({
      date: normalizeCsvDate(rawDate, defaultDate),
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
.bd-money-v10{display:grid;gap:14px;color:var(--ink)}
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
.bd-money-v10 .m-del{border:0;background:transparent;color:var(--muted);cursor:pointer;min-width:32px;min-height:32px;border-radius:8px;padding:0;flex-shrink:0}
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

/** @param {File} file */
async function receiptCanvas(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const c = document.createElement('canvas');
    const sc = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    c.width = Math.max(1, Math.round(bitmap.width * sc)); c.height = Math.max(1, Math.round(bitmap.height * sc));
    c.style.maxWidth = '100%';
    c.getContext('2d')?.drawImage(bitmap, 0, 0, c.width, c.height);
    return c;
  } finally { bitmap.close(); }
}

/** @param {HTMLElement} container @param {any} ctx */
export function renderMoneyStudio(container, ctx) {
  const { state, esc, toast } = ctx;
  const ar = ctx.lang === 'ar';
  const settings = state.settings ??= {};
  const ledger = () => state.ledgerState ??= createLedgerState();
  const incomeList = () => state.incomeEntries ??= [];
  const t = (a, e) => (ar ? a : e);
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const cc = String(state.profile?.countryCode || '').toUpperCase();
  const defaultCur = { EG: 'EGP', DZ: 'DZD', IN: 'INR', BD: 'BDT', SA: 'SAR', AE: 'AED' }[cc] || 'EGP';

  let month = today.slice(0, 7);
  let currency = defaultCur;
  let mode = 'expense';
  let selectedCat = 'food';
  let visibleLimit = PAGE_SIZE;
  let fxOpen = Boolean(ctx.openFx || ctx.initialTab === 'fx');
  let fxLive = null, fxFailed = false, fxFrom = 'USD', fxTo = defaultCur, fxAmount = '100', fxManual = '';
  /** @type {{from:string,to:string,rate:string}|null} */
  let fxExactManualPair = null;

  // Migrate away from bloated legacy snapshot undo stacks immediately on load.
  if (state.ledgerState?.undoStack?.length) state.ledgerState.undoStack = [];
  state.moneyDeltaUndo ??= [];
  state.moneyRedoStack ??= [];

  const root = document.createElement('section');
  root.className = 'bd-money-v10';
  root.dir = t('rtl', 'ltr');
  container.replaceChildren(root);

  const curSelect = (name, code) => {
    const opt = c => `<option${c === code ? ' selected' : ''}>${c}</option>`;
    return `<select class="m-inp" name="${name}" aria-label="${esc(t('العملة', 'Currency'))}"><optgroup label="★">${common.map(opt).join('')}</optgroup><optgroup label="ISO">${other.map(opt).join('')}</optgroup></select>`;
  };
  const manualPairMap = () => {
    /** @type {Record<string,string>} */
    const out = {};
    if (fxExactManualPair) out[`${fxExactManualPair.from}_${fxExactManualPair.to}`] = fxExactManualPair.rate;
    else if (fxManual && Number(normalizeDecimalString(fxManual)) > 0) out[`${fxFrom}_${fxTo}`] = normalizeDecimalString(fxManual) || fxManual;
    return out;
  };
  const rowHtml = (item, hidden, anim) => {
    const isInc = item.kind === 'income';
    const label = hidden ? t(isInc ? 'دخل' : 'مصروف', isInc ? 'Income' : 'Expense') : (isInc ? (item.data.note || item.data.label) : (item.data.merchant || item.data.category || t('مصروف', 'Expense')));
    const amt = isInc ? item.data.amountMinor : (item.data.ledgerImpactMinor ?? item.data.total ?? item.data.amountMinor);
    const valText = hidden ? '••••' : `${isInc ? '+' : '−'}${esc(formatMinorUnits(amt, item.data.currency) + ' ' + item.data.currency)}`;
    return `<li class="m-item${anim ? ' m-item-enter' : ''}" data-entry-id="${esc(item.id)}" data-entry-kind="${item.kind}">
      <span style="min-width:0;overflow-wrap:anywhere">${isInc ? '➕' : '➖'} ${esc(label)}<br><small class="tiny muted">${esc(item.data.date)}</small></span>
      <span style="display:flex;align-items:center;gap:4px;flex-shrink:0"><b${isInc ? ' style="color:#4F7F52"' : ''}>${valText}</b><button type="button" class="m-del" data-m-del="${esc(item.id)}" data-m-kind="${item.kind}" aria-label="${esc(t('حذف', 'Delete'))}">🗑️</button></span>
    </li>`;
  };

  function render() {
    const hidden = Boolean(settings.hideAmounts);
    const entries = ledger().entries || [];
    const activeCur = currency;
    const monthExpenses = entries.filter(e => String(e.date).startsWith(month + '-'));
    const monthIncomes = incomeList().filter(x => String(x.date).startsWith(month + '-'));
    const fxOpts = { baseCurrency: activeCur, rates: fxLive?.rates || {}, ratesBaseCurrency: fxLive?.base || 'USD', manualRates: manualPairMap() };
    const normExp = computeNormalizedCategoryTotals(monthExpenses, fxOpts);
    const normInc = computeNormalizedCategoryTotals(monthIncomes, fxOpts);
    const expMinor = normExp.totalMinor;
    const incMinor = normInc.totalMinor;
    const netMinor = incMinor - expMinor;
    const goalMinor = Number(state.savingsGoal?.[activeCur] || 0);
    const money = (amt, c = activeCur) => hidden ? '••••' : esc(formatMinorUnits(amt, c) + ' ' + c);

    const convertedList = [...new Set([...normExp.convertedCurrencies, ...normInc.convertedCurrencies])];
    const skippedCount = normExp.unconvertedCount + normInc.unconvertedCount;
    const fxNote = t(
      `العملة الأساسية للرسوم: ${activeCur}${convertedList.length ? ` · تم تحويل: ${convertedList.join('، ')}` : ''}${skippedCount ? ` · (${skippedCount} حركة بدون سعر صرف)` : ''}`,
      `Charts normalized to ${activeCur}${convertedList.length ? ` · converted: ${convertedList.join(', ')}` : ''}${skippedCount ? ` · (${skippedCount} missing FX rate)` : ''}`
    );

    const expSlices = EXP_CATS.map(c => ({ label: ar ? c.ar : c.en, color: c.color, amount: normExp.totalsByCategory[c.id] || 0 }));
    const incSlices = INC_CATS.map(c => ({ label: ar ? c.ar : c.en, color: c.color, amount: normInc.totalsByCategory[c.id] || 0 }));

    const combined = [
      ...monthIncomes.map((x, idx) => ({ kind: /** @type {'income'} */ ('income'), id: String(x.id), date: String(x.date || ''), ts: Number(x.updatedAt || idx), data: x })),
      ...monthExpenses.map((e, idx) => ({ kind: /** @type {'expense'} */ ('expense'), id: String(e.entryId || e.receiptId), date: String(e.date || ''), ts: Number(e.updatedAt || idx), data: e }))
    ].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
    const shown = combined.slice(0, visibleLimit);
    const remaining = Math.max(0, combined.length - shown.length);

    const balanceComment = incMinor === 0 && expMinor === 0
      ? t('أضيفي دخلكِ ومصروفاتكِ ليظهر لكِ صافي رصيدكِ وتوزيع نسبتكِ تلقائيًا ♡', 'Add income and expenses to see your balance and charts ♡')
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
        <div class="m-row" style="justify-content:space-between">
          <input class="m-inp" type="month" id="mMonthIn" value="${esc(month)}" style="min-height:36px;padding:4px 8px;font-size:.86rem">
          <button type="button" class="btn soft sm" id="mHideBtn">${hidden ? '👁️ ' + t('إظهار', 'Show') : '🙈 ' + t('إخفاء', 'Hide')}</button>
        </div>
        <div class="m-stats">
          <div class="m-stat-box"><small class="tiny muted">${esc(t('الدخل', 'Income'))}</small><b style="color:#4F7F52" id="mIncTotal">${money(incMinor)}</b></div>
          <div class="m-stat-box"><small class="tiny muted">${esc(t('المصاريف', 'Expenses'))}</small><b style="color:var(--primary-strong)" class="m-total">${money(expMinor)}</b></div>
          <div class="m-stat-box"><small class="tiny muted">${esc(t('الصافي', 'Net'))}</small><b style="color:${netMinor >= 0 ? '#4F7F52' : '#B33B4B'}" id="mNetTotal">${netMinor < 0 && !hidden ? '−' : ''}${money(Math.abs(netMinor))}</b></div>
        </div>
        <p class="tiny" style="text-align:center">${balanceComment}</p>
        ${goalMinor > 0 ? `<div><div class="tiny muted" style="display:flex;justify-content:space-between"><span>${esc(t('هدف الادخار', 'Savings Goal'))}: ${money(goalMinor)}</span><b>${goalPct}%</b></div><progress style="width:100%" value="${goalPct}" max="100"></progress></div>` : ''}
      </div>

      <section class="card" style="display:grid;gap:10px">
        <div class="seg" role="tablist">
          <button type="button" role="tab" data-m-mode="expense" aria-selected="${mode === 'expense'}">➖ ${esc(t('إضافة مصروف', 'Add Expense'))}</button>
          <button type="button" role="tab" data-m-mode="income" aria-selected="${mode === 'income'}">➕ ${esc(t('إضافة دخل', 'Add Income'))}</button>
        </div>
        <div class="m-row">
          <input id="mAmountIn" class="m-inp" type="text" inputmode="decimal" placeholder="${esc(t('المبلغ (مثال: ١٠٫٢٥)', 'Amount (e.g. 10.25)'))}" style="flex:1 1 110px">
          ${curSelect('mCur', currency)}
        </div>
        <div class="m-cats" role="group">${cats.map(c => `<button type="button" class="m-cat" data-m-cat="${c.id}" aria-pressed="${selectedCat === c.id}">${c.icon} ${esc(ar ? c.ar : c.en)}</button>`).join('')}</div>
        <div class="m-row">
          <input id="mNoteIn" class="m-inp" maxlength="100" placeholder="${esc(mode === 'income' ? t('ملاحظة (مثال: راتب مايو، مشروع)', 'Note (e.g. salary, freelance)') : t('ملاحظة أو نص (مثال: اشتريت 2 قهوة بإجمالي 10 جنيه)', 'Note or text (e.g. paid 10 USD coffee)'))}" style="flex:1 1 160px">
          <button type="button" class="btn sm" id="mAddBtn">${esc(t('حفظ', 'Add'))}</button>
        </div>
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
          <input id="mGoalIn" class="m-inp" type="text" inputmode="decimal" value="${goalMinor ? esc(formatMinorUnits(goalMinor, activeCur).replace(/,/g, '')) : ''}" placeholder="${esc(t('مثال: 2000', 'e.g. 2000'))}" style="flex:1 1 120px">
          <button type="button" class="btn soft sm" id="mGoalSave">${esc(t('حفظ الهدف', 'Save goal'))}</button>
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
            <button type="button" class="btn soft sm m-fx-swap" id="fxSwapBtn" aria-label="${esc(t('تبديل العملتين', 'Swap currencies'))}">⇄</button>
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
          <div id="mPhotoPreview"></div>
        </div>
      </details>`;

    const updateFx = () => {
      const out = root.querySelector('#fxOutput'), meta = root.querySelector('#fxMeta');
      if (!out || !meta) return;
      const amtNorm = normalizeDecimalString(fxAmount);
      const useExactSwap = fxExactManualPair && fxExactManualPair.from === fxTo && fxExactManualPair.to === fxFrom;
      const r = convertCurrencyExact({
        amount: amtNorm ?? fxAmount,
        from: fxFrom,
        to: fxTo,
        manualRate: useExactSwap ? null : (fxManual ? (normalizeDecimalString(fxManual) ?? fxManual) : null),
        rates: useExactSwap ? { [fxFrom]: fxExactManualPair.rate, [fxTo]: 1 } : fxLive?.rates,
        baseCurrency: useExactSwap ? fxTo : (fxLive?.base || 'USD'),
        fetchedAt: fxLive?.date
      });
      out.textContent = r.convertedMinor == null
        ? t('أدخلي مبلغًا وسعرًا صالحين', 'Enter valid amount and rate')
        : `${formatMinorUnits(r.convertedMinor, fxTo)} ${fxTo} · 1 ${fxFrom} = ${Number(r.rate.toPrecision(6))} ${fxTo}`;
      meta.textContent = fxFrom === fxTo ? t('نفس العملة', 'Same currency') : fxManual ? t('سعر يدوي', 'Manual rate') : (fxFailed ? t('تعذّر التحديث · ', 'Refresh failed · ') : '') + (fxLive ? `${fxLive.source || 'Frankfurter'} · ${fxLive.date || ''}` : '');
    };
    updateFx();

    bindEvents(combined, hidden);
  }

  function bindEvents(combined, hidden) {
    root.querySelector('#mMonthIn')?.addEventListener('change', e => {
      const v = /** @type {HTMLInputElement} */ (e.target).value;
      if (/^\d{4}-\d\d$/.test(v)) { month = v; visibleLimit = PAGE_SIZE; render(); }
    });
    root.querySelector('[name="mCur"]')?.addEventListener('change', e => { currency = /** @type {HTMLSelectElement} */ (e.target).value; render(); });
    root.querySelector('#mHideBtn')?.addEventListener('click', () => { settings.hideAmounts = !hidden; render(); ctx.saveNow(); });
    root.querySelectorAll('[data-m-mode]').forEach(b => b.addEventListener('click', () => {
      mode = /** @type {HTMLElement} */ (b).dataset.mMode || 'expense';
      selectedCat = (mode === 'income' ? INC_CATS : EXP_CATS)[0].id;
      render();
    }));
    root.querySelectorAll('[data-m-cat]').forEach(b => b.addEventListener('click', () => {
      selectedCat = /** @type {HTMLElement} */ (b).dataset.mCat || 'other';
      root.querySelectorAll('[data-m-cat]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    }));
    root.querySelector('#mAddBtn')?.addEventListener('click', handleAdd);
    root.querySelector('#mGoalSave')?.addEventListener('click', () => {
      const raw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mGoalIn'))?.value || '').trim();
      const norm = raw ? normalizeDecimalString(raw) : '';
      const minor = norm ? toMinorUnits(norm, currency) : 0;
      state.savingsGoal ??= {};
      state.savingsGoal[currency] = Math.max(0, Number.isSafeInteger(minor) ? minor : 0);
      ctx.saveNow(); toast(t('تم حفظ هدف الادخار ✓', 'Savings goal saved ✓')); render();
    });
    root.querySelector('#mUndoBtn')?.addEventListener('click', () => {
      if (popDeltaUndo(state).ok) { ctx.saveNow(); render(); }
    });
    root.querySelector('#mRedoBtn')?.addEventListener('click', () => {
      if (popDeltaUndo(state, { redo: true }).ok) { ctx.saveNow(); render(); }
    });
    root.querySelectorAll('[data-m-del]').forEach(btn => btn.addEventListener('click', () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.mDel || '';
      const kind = /** @type {'expense'|'income'} */ (/** @type {HTMLElement} */ (btn).dataset.mKind || 'expense');
      if (kind === 'income') {
        const list = incomeList();
        const idx = list.findIndex(x => String(x.id) === id);
        if (idx < 0) return;
        const [removed] = list.splice(idx, 1);
        pushDeltaUndo(state, { op: 'delete', kind: 'income', id, prev: removed, next: null });
      } else {
        const l = ledger();
        const idx = l.entries.findIndex(e => String(e.entryId || e.receiptId) === id);
        if (idx < 0) return;
        const [removed] = l.entries.splice(idx, 1);
        if (removed?.idempotencyKey) l.postedKeys = (l.postedKeys || []).filter(k => k !== removed.idempotencyKey);
        l.deletedIds ??= [];
        if (!l.deletedIds.includes(id)) l.deletedIds.push(id);
        pushDeltaUndo(state, { op: 'delete', kind: 'expense', id, prev: removed, next: null });
      }
      ctx.saveNow(); render();
    }));
    root.querySelector('#mShowMoreBtn')?.addEventListener('click', () => {
      const list = root.querySelector('#mEntryList');
      const prevLimit = visibleLimit;
      visibleLimit += PAGE_SIZE;
      if (!list) { render(); return; }
      const extra = combined.slice(prevLimit, visibleLimit);
      if (extra.length) list.insertAdjacentHTML('beforeend', extra.map(it => rowHtml(it, hidden, true)).join(''));
      const shownNow = Math.min(combined.length, visibleLimit);
      const rem = combined.length - shownNow;
      const counter = root.querySelector('#mPageCounter');
      if (counter) counter.textContent = t(`معروض ${shownNow} من ${combined.length}`, `Showing ${shownNow} of ${combined.length}`);
      const btn = /** @type {HTMLButtonElement|null} */ (root.querySelector('#mShowMoreBtn'));
      if (btn) {
        if (rem > 0) btn.textContent = t(`عرض المزيد (+${Math.min(PAGE_SIZE, rem)})`, `Show more (+${Math.min(PAGE_SIZE, rem)})`);
        else btn.remove();
      }
      bindDeleteForNew(list, prevLimit);
      if (!root.querySelector('#mShowLessBtn') && visibleLimit > PAGE_SIZE) render();
    });
    root.querySelector('#mShowLessBtn')?.addEventListener('click', () => { visibleLimit = PAGE_SIZE; render(); });
    bindFxAndAdvanced();
  }

  function bindDeleteForNew(list, startIdx) {
    const items = list.querySelectorAll('[data-m-del]');
    for (let i = startIdx; i < items.length; i++) {
      items[i].addEventListener('click', () => {
        const el = /** @type {HTMLElement} */ (items[i]);
        const id = el.dataset.mDel || '';
        const kind = el.dataset.mKind || 'expense';
        if (kind === 'income') {
          const idx = incomeList().findIndex(x => String(x.id) === id);
          if (idx >= 0) { const [rem] = incomeList().splice(idx, 1); pushDeltaUndo(state, { op: 'delete', kind: 'income', id, prev: rem, next: null }); }
        } else {
          const l = ledger();
          const idx = l.entries.findIndex(e => String(e.entryId || e.receiptId) === id);
          if (idx >= 0) { const [rem] = l.entries.splice(idx, 1); if (rem?.idempotencyKey) l.postedKeys = (l.postedKeys || []).filter(k => k !== rem.idempotencyKey); pushDeltaUndo(state, { op: 'delete', kind: 'expense', id, prev: rem, next: null }); }
        }
        ctx.saveNow(); render();
      });
    }
  }

  function handleAdd() {
    try {
      const amtRaw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mAmountIn'))?.value || '').trim();
      const noteRaw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mNoteIn'))?.value || '').trim();
      let minor = null, entryCur = currency, entryDate = today, entryCat = selectedCat, entryMode = mode, entryNote = noteRaw;
      if (amtRaw) {
        const norm = normalizeDecimalString(amtRaw);
        if (!norm) throw Error();
        minor = toMinorUnits(norm, entryCur);
      } else if (noteRaw) {
        const parsed = parseFinanceText(noteRaw, { defaultCurrency: currency, defaultDate: today });
        if (parsed.amountMinor == null || parsed.amountMinor <= 0) throw Error();
        minor = parsed.amountMinor;
        entryCur = parsed.currency || currency;
        entryDate = parsed.date || today;
        entryCat = parsed.category || selectedCat;
        entryMode = parsed.kind || mode;
      }
      if (!Number.isSafeInteger(minor) || minor <= 0) throw Error();
      if (entryMode === 'income') {
        const catObj = INC_CATS.find(c => c.id === entryCat) || INC_CATS[0];
        const rec = { id: `inc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, category: catObj.id, label: ar ? catObj.ar : catObj.en, note: entryNote || (ar ? catObj.ar : catObj.en), amountMinor: minor, currency: entryCur, date: entryDate, updatedAt: Date.now() };
        incomeList().push(rec);
        pushDeltaUndo(state, { op: 'add', kind: 'income', id: rec.id, prev: null, next: rec });
        month = entryDate.slice(0, 7); ctx.saveNow(); toast(t('تم تسجيل الدخل ♡', 'Income added ♡')); render();
      } else {
        const catObj = EXP_CATS.find(c => c.id === entryCat) || EXP_CATS[EXP_CATS.length - 1];
        const draft = createReceiptDraft({ merchant: entryNote || (ar ? catObj.ar : catObj.en), date: entryDate, currency: entryCur, total: minor, lines: [{ amount: minor, category: SAFE_CAT(entryCat) }] });
        if (commitExpenseNoSnapshot(state, draft).saved) {
          month = entryDate.slice(0, 7); ctx.saveNow(); toast(t('تم تسجيل المصروف ♡', 'Expense added ♡')); render();
        }
      }
    } catch { toast(t('أدخلي مبلغًا صحيحًا أكبر من صفر.', 'Enter a valid amount greater than zero.')); }
  }

  function bindFxAndAdvanced() {
    const fxBox = /** @type {HTMLDetailsElement|null} */ (root.querySelector('#moneyFxBox'));
    if (fxBox) fxBox.ontoggle = () => { fxOpen = fxBox.open; };
    const refreshFxText = () => {
      const out = root.querySelector('#fxOutput'), meta = root.querySelector('#fxMeta');
      if (!out || !meta) return;
      const amtNorm = normalizeDecimalString(fxAmount);
      const useExactSwap = fxExactManualPair && fxExactManualPair.from === fxTo && fxExactManualPair.to === fxFrom;
      const r = convertCurrencyExact({
        amount: amtNorm ?? fxAmount, from: fxFrom, to: fxTo,
        manualRate: useExactSwap ? null : (fxManual ? (normalizeDecimalString(fxManual) ?? fxManual) : null),
        rates: useExactSwap ? { [fxFrom]: fxExactManualPair.rate, [fxTo]: 1 } : fxLive?.rates,
        baseCurrency: useExactSwap ? fxTo : (fxLive?.base || 'USD'), fetchedAt: fxLive?.date
      });
      out.textContent = r.convertedMinor == null ? t('أدخلي مبلغًا وسعرًا صالحين', 'Enter valid amount and rate') : `${formatMinorUnits(r.convertedMinor, fxTo)} ${fxTo} · 1 ${fxFrom} = ${Number(r.rate.toPrecision(6))} ${fxTo}`;
      meta.textContent = fxFrom === fxTo ? t('نفس العملة', 'Same currency') : fxManual ? t('سعر يدوي', 'Manual rate') : (fxFailed ? t('تعذّر التحديث · ', 'Refresh failed · ') : '') + (fxLive ? `${fxLive.source || 'Frankfurter'} · ${fxLive.date || ''}` : '');
    };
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
    root.querySelector('#fxLiveBtn')?.addEventListener('click', async e => {
      const btn = /** @type {HTMLButtonElement} */ (e.currentTarget); btn.disabled = true;
      try {
        const apiBase = ctx.getApiBase();
        const r = await fetchReferenceRates({ optedIn: true, apiBase, symbols: [...new Set([fxFrom, fxTo])].filter(c => c !== 'USD') });
        if (r.unavailable || !Object.keys(r.rates || {}).length) throw Error();
        fxLive = r; fxFailed = false; fxManual = ''; fxExactManualPair = null;
      } catch { fxFailed = true; }
      btn.disabled = false; render();
    });
    root.querySelector('#mCsvBtn')?.addEventListener('click', () => {
      const raw = (/** @type {HTMLTextAreaElement|null} */ (root.querySelector('#mCsvIn'))?.value || '').trim();
      if (!raw) return;
      try {
        const parsed = parseFinanceCsv(raw, { defaultCurrency: currency, defaultDate: today });
        if (!parsed.rows.length) throw Error();
        let added = 0;
        for (const row of parsed.rows) {
          if (row.type === 'income') {
            const rec = { id: `inc_${Date.now()}_${added}_${Math.random().toString(36).slice(2, 5)}`, category: row.category, label: row.note, note: row.note, amountMinor: row.amountMinor, currency: row.currency, date: row.date, updatedAt: Date.now() };
            incomeList().push(rec);
            pushDeltaUndo(state, { op: 'add', kind: 'income', id: rec.id, prev: null, next: rec });
            added++;
          } else {
            const draft = createReceiptDraft({ merchant: row.note, date: row.date, currency: row.currency, total: row.amountMinor, lines: [{ amount: row.amountMinor, category: SAFE_CAT(row.category) }] });
            if (!detectDuplicateReceipts(draft, ledger().entries).hasDuplicates && commitExpenseNoSnapshot(state, draft).saved) added++;
          }
        }
        ctx.saveNow(); toast(t(`تم استيراد ${added} بند ✓`, `Imported ${added} entries ✓`)); render();
      } catch { toast(t('تعذّر قراءة ملف CSV.', 'Could not parse CSV.')); }
    });
    root.querySelector('#mPhotoIn')?.addEventListener('change', async e => {
      const f = /** @type {HTMLInputElement} */ (e.target).files?.[0];
      const box = root.querySelector('#mPhotoPreview');
      if (!f || !box) return;
      try { box.replaceChildren(await receiptCanvas(f)); } catch { box.textContent = t('صورة غير صالحة.', 'Invalid image.'); }
    });
  }

  render();
}

export { invertRate, swapFxPair };
