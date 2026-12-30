// @ts-check
// BloomDay Roadmap Module — F08, F09 Savings & F10 Global Routine Library (Wave 36 split from public/js/roadmap-modules.js).
// Zero circular imports: depends only on ./roadmap-core.js.
import { ROADMAP_SCHEMA_VERSION, CURRENCY_MINOR_DECIMALS, CURRENCY_RE, makeId, cleanText, isPlainObject, isValidDateKey, cloneData } from './roadmap-core.js';

/* ========================= F08 • Smart Wardrobe ========================== */

const COLOR_NEUTRALS = new Set(['black', 'white', 'beige', 'cream', 'gray', 'grey', 'navy', 'brown', 'ivory', 'camel', 'taupe']);

/**
 * F08: Add a garment locally with manual crop/EXIF flags and zero body/size/attractiveness analysis.
 * @param {{ items: Array<any>, schemaVersion?: string }} wardrobe
 * @param {{
 *   id?: string,
 *   name: string,
 *   category: 'top' | 'bottom' | 'outerwear' | 'dress' | 'shoes' | 'accessory' | 'hijab',
 *   season?: string | string[],
 *   colors?: string[],
 *   occasion?: string | string[],
 *   availability?: boolean,
 *   excluded?: boolean,
 *   photoRef?: string | null,
 *   cropApplied?: boolean,
 *   exifStripped?: boolean
 * }} garmentInput
 */
export function addGarment(wardrobe, garmentInput) {
  const prevItems = Array.isArray(wardrobe?.items) ? wardrobe.items : [];
  const name = cleanText(garmentInput?.name, 80);
  if (!name) throw new Error('Garment name is required');
  const category = garmentInput.category;
  const seasons = (Array.isArray(garmentInput.season) ? garmentInput.season : [garmentInput.season || 'all'])
    .map((s) => cleanText(s, 24).toLowerCase())
    .filter(Boolean);
  const colors = (Array.isArray(garmentInput.colors) ? garmentInput.colors : [])
    .map((c) => cleanText(c, 30).toLowerCase())
    .filter(Boolean);
  const occasions = (Array.isArray(garmentInput.occasion) ? garmentInput.occasion : [garmentInput.occasion || 'casual'])
    .map((o) => cleanText(o, 30).toLowerCase())
    .filter(Boolean);

  const dupKey = `${name.toLowerCase()}|${category}|${[...colors].sort().join(',')}`;
  const isDuplicate = prevItems.some((it) => `${String(it.name || '').toLowerCase()}|${it.category}|${[...(it.colors || [])].sort().join(',')}` === dupKey);
  const photoRef = garmentInput.photoRef ? cleanText(garmentInput.photoRef, 200) : null;
  const exifStripped = Boolean(garmentInput.exifStripped);

  const garment = {
    id: makeId('gar', garmentInput.id),
    name,
    category,
    season: seasons.length > 0 ? seasons : ['all'],
    colors,
    occasion: occasions.length > 0 ? occasions : ['casual'],
    availability: garmentInput.availability !== false,
    excluded: Boolean(garmentInput.excluded),
    photoRef,
    cropApplied: Boolean(garmentInput.cropApplied),
    exifStripped,
    uploaded: false,
    localOnly: true,
    bodyAnalysisPerformed: false,
    displayFallback: photoRef ? null : { name, colors }
  };

  return {
    wardrobe: {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      moduleId: 'F08',
      items: [...prevItems, garment]
    },
    garment,
    duplicateWarning: isDuplicate,
    privacyWarning: photoRef && !exifStripped ? 'exif_not_yet_stripped' : null,
    uploaded: false,
    bodyAnalysisPerformed: false
  };
}

/**
 * F08: Rule-based outfit matching respecting availability, exclusions, season, occasion, and color harmony.
 * @param {{ items: Array<any> }} wardrobe
 * @param {{ season?: string, occasion?: string, preferredColors?: string[], excludeIds?: string[] }} [criteria]
 */
export function composeOutfit(wardrobe, criteria = {}) {
  const season = cleanText(criteria.season, 24).toLowerCase();
  const occasion = cleanText(criteria.occasion, 30).toLowerCase();
  const prefColors = new Set((Array.isArray(criteria.preferredColors) ? criteria.preferredColors : []).map((c) => c.toLowerCase()));
  const excludeSet = new Set(Array.isArray(criteria.excludeIds) ? criteria.excludeIds : []);

  const pool = (Array.isArray(wardrobe?.items) ? wardrobe.items : []).filter((it) => {
    if (!it || it.availability === false || it.excluded === true || excludeSet.has(it.id)) return false;
    if (season && season !== 'all' && !(it.season || []).includes('all') && !(it.season || []).includes(season)) return false;
    if (occasion && occasion !== 'any' && !(it.occasion || []).includes('any') && !(it.occasion || []).includes(occasion)) return false;
    return true;
  });

  /** @param {any} a @param {any} b */
  const colorScore = (a, b) => {
    const ca = a.colors || [];
    const cb = b.colors || [];
    let score = 0;
    for (const c of ca) {
      if (COLOR_NEUTRALS.has(c)) score += 2;
      if (prefColors.has(c)) score += 3;
      if (cb.includes(c)) score += 2;
    }
    for (const c of cb) {
      if (COLOR_NEUTRALS.has(c)) score += 2;
      if (prefColors.has(c)) score += 3;
    }
    return score;
  };

  const tops = pool.filter((i) => i.category === 'top');
  const bottoms = pool.filter((i) => i.category === 'bottom');
  const dresses = pool.filter((i) => i.category === 'dress');
  const shoes = pool.filter((i) => i.category === 'shoes');
  const outer = pool.filter((i) => i.category === 'outerwear');

  /** @type {Array<{ itemIds: string[], items: any[], score: number }>} */
  const outfits = [];
  for (const t of tops) {
    for (const b of bottoms) {
      const ids = [t.id, b.id];
      const items = [t, b];
      let score = colorScore(t, b);
      if (shoes[0]) { ids.push(shoes[0].id); items.push(shoes[0]); score += 1; }
      if (season === 'winter' && outer[0]) { ids.push(outer[0].id); items.push(outer[0]); score += 1; }
      outfits.push({ itemIds: ids, items, score });
    }
  }
  for (const d of dresses) {
    const ids = [d.id];
    const items = [d];
    let score = /** @type {string[]} */ (d.colors || []).reduce((s, c) => s + (COLOR_NEUTRALS.has(c) ? 2 : 0) + (prefColors.has(c) ? 3 : 0), 0);
    if (shoes[0]) { ids.push(shoes[0].id); items.push(shoes[0]); score += 1; }
    outfits.push({ itemIds: ids, items, score });
  }
  outfits.sort((a, b) => b.score - a.score);

  if (outfits.length === 0) {
    return {
      ok: false,
      engine: 'rule_based',
      outfits: [],
      itemIds: [],
      bodyAnalysisPerformed: false,
      emptyReason: {
        ar: 'لا يوجد تنسيق متاح يطابق الشروط المختارة حاليًا.',
        en: 'No available outfit matches the selected criteria right now.'
      }
    };
  }
  return {
    ok: true,
    engine: 'rule_based',
    aiRequired: false,
    bodyAnalysisPerformed: false,
    suggestsPurchases: false,
    outfits: outfits.slice(0, 3),
    itemIds: outfits[0].itemIds
  };
}

/**
 * F08: Toggle garment availability, exclusion, or remove local photo/thumbnail cleanly.
 * @param {{ items: Array<any> }} wardrobe
 * @param {string} garmentId
 * @param {boolean} available
 * @param {{ excluded?: boolean, clearPhoto?: boolean }} [opts]
 */
export function toggleGarmentAvailability(wardrobe, garmentId, available, opts = {}) {
  const nextItems = (Array.isArray(wardrobe?.items) ? wardrobe.items : []).map((it) => {
    if (it.id !== garmentId) return it;
    const clearPhoto = opts.clearPhoto === true;
    const nextPhoto = clearPhoto ? null : it.photoRef;
    return {
      ...it,
      availability: Boolean(available),
      excluded: opts.excluded !== undefined ? Boolean(opts.excluded) : it.excluded,
      photoRef: nextPhoto,
      displayFallback: nextPhoto ? null : { name: it.name, colors: it.colors }
    };
  });
  return { ...wardrobe, items: nextItems };
}

/* ============================= F09 • Savings ============================= */

/**
 * Exact integer minor-unit formatter (zero floating point!).
 * @param {number} minorUnits
 * @param {0 | 2 | 3} precision
 * @param {string} currency
 * @returns {string}
 */
function formatMinorUnitsExact(minorUnits, precision, currency) {
  const sign = minorUnits < 0 ? '-' : '';
  const abs = Math.abs(minorUnits);
  if (precision === 0) return `${sign}${abs} ${currency}`;
  const factor = precision === 3 ? 1000 : 100;
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(precision, '0');
  return `${sign}${whole}.${frac} ${currency}`;
}

/**
 * F09: Create a local savings wallet with exact ISO currency minor-unit precision (0/2/3).
 * @param {{
 *   id?: string,
 *   currency: string,
 *   precision?: 0 | 2 | 3,
 *   label?: string,
 *   masked?: boolean,
 *   locked?: boolean,
 *   goal?: { targetMinorUnits: number, due?: string | null } | null
 * }} input
 */
export function createWallet(input) {
  const currency = String(input?.currency || '').trim().toUpperCase();
  if (!CURRENCY_RE.test(currency)) throw new Error('Valid 3-letter ISO currency code required');
  const known = CURRENCY_MINOR_DECIMALS[currency];
  const precision = /** @type {0 | 2 | 3} */ (known !== undefined ? known : (input.precision === 0 || input.precision === 3 ? input.precision : 2));
  if (input.precision !== undefined && input.precision !== precision) {
    throw new Error(`Currency ${currency} requires precision ${precision}`);
  }
  let goal = null;
  if (input.goal) {
    if (!Number.isSafeInteger(input.goal.targetMinorUnits) || input.goal.targetMinorUnits < 0) {
      throw new Error('goal.targetMinorUnits must be a non-negative safe integer');
    }
    goal = {
      targetMinorUnits: input.goal.targetMinorUnits,
      due: input.goal.due && isValidDateKey(input.goal.due) ? input.goal.due : null
    };
  }
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F09',
    id: makeId(`wal_${currency.toLowerCase()}`, input.id),
    currency,
    precision,
    label: cleanText(input.label, 80) || `${currency} Savings`,
    masked: Boolean(input.masked),
    locked: Boolean(input.locked),
    goal,
    entries: /** @type {Array<{ id: string, kind: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out', minorUnits: number, category: string, date: string, reverseOf: string | null, note: string }>} */ ([]),
    bankLinked: false,
    smsReading: false,
    developerAccess: false,
    investmentAdvice: false
  };
}

/**
 * F09: Add an idempotent exact-integer savings entry matching the wallet currency.
 * @param {ReturnType<typeof createWallet>} wallet
 * @param {{
 *   id: string,
 *   kind: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out',
 *   minorUnits: number,
 *   currency?: string,
 *   category?: string,
 *   date: string,
 *   reverseOf?: string | null,
 *   note?: string
 * }} entryInput
 */
export function addSavingsEntry(wallet, entryInput) {
  if (!isPlainObject(wallet)) throw new Error('Valid wallet required');
  if (wallet.locked === true) {
    return { ok: false, wallet, applied: false, reason: 'wallet_locked' };
  }
  const entryId = cleanText(entryInput?.id, 100);
  if (!entryId) throw new Error('Entry id is required for idempotency');
  if (wallet.entries.some((e) => e.id === entryId)) {
    return { ok: true, wallet, duplicate: true, applied: false };
  }
  if (entryInput.currency && String(entryInput.currency).toUpperCase() !== wallet.currency) {
    return { ok: false, wallet, applied: false, reason: 'currency_mismatch' };
  }
  const kind = entryInput.kind;
  if (kind !== 'deposit' && kind !== 'withdrawal' && kind !== 'transfer_in' && kind !== 'transfer_out') {
    return { ok: false, wallet, applied: false, reason: 'invalid_kind' };
  }
  if (!Number.isSafeInteger(entryInput.minorUnits) || entryInput.minorUnits <= 0) {
    return { ok: false, wallet, applied: false, reason: 'minor_units_must_be_positive_safe_integer' };
  }
  if (!isValidDateKey(entryInput.date)) {
    return { ok: false, wallet, applied: false, reason: 'invalid_date' };
  }
  const nextEntry = {
    id: entryId,
    kind,
    minorUnits: entryInput.minorUnits,
    category: cleanText(entryInput.category, 40) || 'general',
    date: entryInput.date,
    reverseOf: entryInput.reverseOf ? cleanText(entryInput.reverseOf, 100) : null,
    note: cleanText(entryInput.note, 200)
  };
  return {
    ok: true,
    applied: true,
    duplicate: false,
    wallet: { ...wallet, entries: [...wallet.entries, nextEntry] },
    entry: nextEntry
  };
}

/**
 * F09: Idempotent reversal referencing `reverseOf`. Prevents double reversals.
 * @param {ReturnType<typeof createWallet>} wallet
 * @param {string} entryId
 * @param {{ id?: string, date?: string, note?: string }} [opts]
 */
export function reverseSavingsEntry(wallet, entryId, opts = {}) {
  const original = wallet.entries.find((e) => e.id === entryId);
  if (!original) return { ok: false, wallet, applied: false, reason: 'entry_not_found' };
  if (original.reverseOf) return { ok: false, wallet, applied: false, reason: 'cannot_reverse_reversal' };
  if (wallet.entries.some((e) => e.reverseOf === entryId)) {
    return { ok: true, wallet, applied: false, alreadyReversed: true };
  }
  /** @type {Record<'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out', 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out'>} */
  const inverse = {
    deposit: 'withdrawal',
    withdrawal: 'deposit',
    transfer_in: 'transfer_out',
    transfer_out: 'transfer_in'
  };
  return addSavingsEntry(wallet, {
    id: opts.id || `rev:${entryId}`,
    kind: inverse[original.kind],
    minorUnits: original.minorUnits,
    category: original.category,
    date: opts.date && isValidDateKey(opts.date) ? opts.date : original.date,
    reverseOf: entryId,
    note: opts.note || `Reversal of ${entryId}`
  });
}

/**
 * Compute exact integer balance for one wallet.
 * @param {ReturnType<typeof createWallet>} wallet
 */
function summarizeSingleWallet(wallet) {
  let balanceMinorUnits = 0;
  let totalInMinorUnits = 0;
  let totalOutMinorUnits = 0;
  for (const e of wallet.entries) {
    if (e.kind === 'deposit' || e.kind === 'transfer_in') {
      balanceMinorUnits += e.minorUnits;
      totalInMinorUnits += e.minorUnits;
    } else {
      balanceMinorUnits -= e.minorUnits;
      totalOutMinorUnits += e.minorUnits;
    }
  }
  const goalRemainingMinorUnits = wallet.goal ? Math.max(0, wallet.goal.targetMinorUnits - balanceMinorUnits) : null;
  const formattedBalance = formatMinorUnitsExact(balanceMinorUnits, wallet.precision, wallet.currency);
  return {
    walletId: wallet.id,
    currency: wallet.currency,
    precision: wallet.precision,
    masked: wallet.masked,
    locked: wallet.locked,
    entryCount: wallet.entries.length,
    balanceMinorUnits,
    totalInMinorUnits,
    totalOutMinorUnits,
    formattedBalance,
    displayBalance: wallet.masked ? '•••' : formattedBalance,
    goalRemainingMinorUnits,
    displayGoalRemaining: goalRemainingMinorUnits === null
      ? null
      : (wallet.masked ? '•••' : formatMinorUnitsExact(goalRemainingMinorUnits, wallet.precision, wallet.currency)),
    bankLinked: false,
    smsReading: false,
    developerAccess: false,
    investmentAdvice: false
  };
}

/**
 * F09: Summarize one or more wallets. NEVER auto-sums across different currencies.
 * @param {ReturnType<typeof createWallet> | Array<ReturnType<typeof createWallet>>} walletsOrWallet
 * @param {{ maskOverride?: boolean }} [opts]
 */
export function getSavingsSummary(walletsOrWallet, opts = {}) {
  const list = Array.isArray(walletsOrWallet) ? walletsOrWallet : [walletsOrWallet];
  /** @type {Record<string, { currency: string, precision: 0 | 2 | 3, walletCount: number, balanceMinorUnits: number, formattedBalance: string, displayBalance: string, masked: boolean }>} */
  const byCurrency = {};
  const walletSummaries = list.map((w) => {
    const eff = opts.maskOverride !== undefined ? { ...w, masked: Boolean(opts.maskOverride) } : w;
    const s = summarizeSingleWallet(eff);
    if (!byCurrency[s.currency]) {
      byCurrency[s.currency] = {
        currency: s.currency,
        precision: s.precision,
        walletCount: 0,
        balanceMinorUnits: 0,
        formattedBalance: '',
        displayBalance: '',
        masked: s.masked
      };
    }
    byCurrency[s.currency].walletCount += 1;
    byCurrency[s.currency].balanceMinorUnits += s.balanceMinorUnits;
    byCurrency[s.currency].masked = byCurrency[s.currency].masked || s.masked;
    byCurrency[s.currency].formattedBalance = formatMinorUnitsExact(byCurrency[s.currency].balanceMinorUnits, s.precision, s.currency);
    byCurrency[s.currency].displayBalance = byCurrency[s.currency].masked ? '•••' : byCurrency[s.currency].formattedBalance;
    return s;
  });

  const currencyCodes = Object.keys(byCurrency).sort();
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F09',
    currencyCodes,
    byCurrency,
    wallets: walletSummaries,
    crossCurrencySummed: false,
    totalAcrossCurrencies: currencyCodes.length > 1 ? null : (currencyCodes.length === 1 ? byCurrency[currencyCodes[0]].balanceMinorUnits : 0),
    bankLinked: false,
    smsReading: false,
    developerAccess: false,
    investmentAdvice: false,
    notice: currencyCodes.length > 1
      ? {
          ar: 'العملات مفصولة تمامًا ولا تُجمع تلقائيًا بسعر صرف مفترض.',
          en: 'Currencies remain strictly separated and are never auto-summed.'
        }
      : {
          ar: 'حساب محلي بأعداد صحيحة دون ربط بنكي أو نصائح استثمارية.',
          en: 'Local integer ledger with zero bank links or investment advice.'
        }
  };
}

/* ===================== F10 • Global Routine Library ====================== */

/** 5 built-in bilingual starter templates (copy-on-import isolated). */
export const STARTER_ROUTINE_TEMPLATES = Object.freeze([
  Object.freeze({
    id: 'tpl_calm_morning',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'صباح هادئ', en: 'Calm Morning' }),
    summary: Object.freeze({ ar: 'بداية لطيفة بدون شاشات لمدة 15 دقيقة.', en: 'Gentle screen-free 15-minute morning start.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 15,
    energyLevel: 'low',
    equipment: Object.freeze([]),
    days: Object.freeze([1, 2, 3, 4, 5, 6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 3, label: Object.freeze({ ar: 'كوب ماء وتنفس هادئ', en: 'Glass of water and calm breathing' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 5, label: Object.freeze({ ar: 'إطالة خفيفة بجانب النافذة', en: 'Light stretching by the window' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 7, label: Object.freeze({ ar: 'اختيار أولوية واحدة فقط لليوم', en: 'Pick just one priority for the day' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_short_study',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'مذاكرة قصيرة', en: 'Short Study' }),
    summary: Object.freeze({ ar: 'جلسة مركّزة لمدة 25 دقيقة بمقطع واحد واسترجاع سريع.', en: 'Focused 25-minute single-topic study sprint with quick recall.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 25,
    energyLevel: 'medium',
    equipment: Object.freeze(['notebook', 'timer']),
    days: Object.freeze([1, 2, 3, 4, 5]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 3, label: Object.freeze({ ar: 'تحديد سؤال واحد للمذاكرة', en: 'Write one study question' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 17, label: Object.freeze({ ar: 'تركيز هادئ على المقطع', en: 'Focused pass on the section' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 5, label: Object.freeze({ ar: 'تسميع ذاتي من الذاكرة', en: 'Closed-book self-recall' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_shift_day',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'يوم وردية', en: 'Shift Day' }),
    summary: Object.freeze({ ar: 'روتين مرن لا يعتمد على ساعة الصباح لمواعيد العمل المتغيرة.', en: 'Flexible clock-agnostic routine tailored for rotating shift schedules.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 20,
    energyLevel: 'low',
    equipment: Object.freeze(['water_bottle']),
    days: Object.freeze([1, 2, 3, 4, 5, 6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 5, label: Object.freeze({ ar: 'إفطار سريع وتجهيز الماء', en: 'Quick meal and water prep' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 5, label: Object.freeze({ ar: 'مراجعة موعد الراحة التالي', en: 'Mark the next recovery break' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 10, label: Object.freeze({ ar: 'فصل ذهني هادئ بعد انتهاء الوردية', en: 'Calm post-shift wind-down' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_weekend_reset',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'إعادة ضبط العطلة', en: 'Weekend Reset' }),
    summary: Object.freeze({ ar: 'ترتيب خفيف ومساحة راحة خلال 30 دقيقة.', en: 'Light 30-minute tidy-up and gentle rest reset.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 30,
    energyLevel: 'medium',
    equipment: Object.freeze([]),
    days: Object.freeze([6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 10, label: Object.freeze({ ar: 'جمع الأغراض المتناثرة في سطح واحد', en: 'Clear one visible surface' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 10, label: Object.freeze({ ar: 'مراجعة مهام الأسبوع القادم بلطف', en: 'Soft preview of the upcoming week' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 10, label: Object.freeze({ ar: 'استراحة دافئة دون مهام', en: 'Task-free warm pause' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_five_min_hobby',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'هواية خمس دقائق', en: '5-Minute Hobby' }),
    summary: Object.freeze({ ar: 'دفعة إبداعية سريعة دون ضغط أو إتقان.', en: 'Tiny pressure-free 5-minute creative pause.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 5,
    energyLevel: 'low',
    equipment: Object.freeze(['paper', 'pen']),
    days: Object.freeze([1, 2, 3, 4, 5, 6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 1, label: Object.freeze({ ar: 'تجهيز أداة واحدة فقط', en: 'Pick just one tool' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 4, label: Object.freeze({ ar: 'محاولة حرة لمدة 4 دقائق', en: 'Four minutes of free play' }) })
    ])
  })
]);

const FORBIDDEN_TEMPLATE_KEYS = new Set([
  '__proto__', 'constructor', 'prototype',
  'script', 'scripts', 'onclick', 'onerror', 'onload', 'onmouseover',
  'eval', 'function', 'code', 'command', 'exec', 'handler', 'sql',
  'html', 'innerhtml', 'dangerouslysetinnerhtml',
  'owneremail', 'email', 'phone', 'ownerphone', 'address', 'ownerid',
  'token', 'apikey', 'password', 'secret', 'ssn', 'iban', 'cardnumber', 'bankaccount'
]);
const DANGEROUS_VALUE_RE = /<\s*\/?\s*(script|iframe|object|embed|svg|img|style)\b|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|on(?:error|load|click|focus|mouseover)\s*=/i;

/**
 * Recursively scan imported routine JSON for depth, cycles, forbidden keys, XSS, and active URLs.
 * @param {unknown} node
 * @param {number} depth
 * @param {number} maxDepth
 * @param {WeakSet<object>} seen
 * @returns {string | null}
 */
function findUnsafeTemplateIssue(node, depth, maxDepth, seen) {
  if (depth > maxDepth) return 'excessive_nesting';
  if (typeof node === 'string') {
    if (DANGEROUS_VALUE_RE.test(node)) return 'unsafe_script_or_url';
    return null;
  }
  if (typeof node === 'function' || typeof node === 'symbol') return 'executable_value';
  if (!node || typeof node !== 'object') return null;
  if (seen.has(node)) return 'circular_reference';
  seen.add(node);
  if (Array.isArray(node)) {
    if (node.length > 200) return 'excessive_array_length';
    for (const item of node) {
      const err = findUnsafeTemplateIssue(item, depth + 1, maxDepth, seen);
      if (err) return err;
    }
    return null;
  }
  for (const [k, v] of Object.entries(node)) {
    if (FORBIDDEN_TEMPLATE_KEYS.has(k.toLowerCase())) {
      return /email|phone|address|owner|token|key|password|secret|ssn|iban|card|bank/i.test(k)
        ? 'owner_pii_or_secret_rejected'
        : 'executable_field_rejected';
    }
    const err = findUnsafeTemplateIssue(v, depth + 1, maxDepth, seen);
    if (err) return err;
  }
  return null;
}

/**
 * Detect circular `dependsOn` links inside routine steps.
 * @param {Array<any>} steps
 * @returns {boolean}
 */
function hasStepCycle(steps) {
  /** @type {Map<string, string[]>} */
  const graph = new Map();
  for (const s of steps) {
    if (s && s.id) {
      const deps = Array.isArray(s.dependsOn) ? s.dependsOn.map(String) : (s.dependsOn ? [String(s.dependsOn)] : []);
      graph.set(String(s.id), deps);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  /** @param {string} id @returns {boolean} */
  const dfs = (id) => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dep of graph.get(id) || []) {
      if (graph.has(dep) && dfs(dep)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  for (const id of graph.keys()) {
    if (dfs(id)) return true;
  }
  return false;
}

/**
 * F10: Strictly schema-validate and copy-on-import a routine template (JSON string or object).
 * Rejects `<script>`, `javascript:` URLs, executable fields, owner PII, excessive nesting, and cycles.
 * @param {string | Record<string, any>} rawInput
 * @param {{ existingImports?: Array<{ templateId: string, version: string }>, allowDuplicateVersion?: boolean, maxDepth?: number }} [opts]
 */
export function importRoutineTemplate(rawInput, opts = {}) {
  const maxDepth = Math.max(3, Math.min(10, Math.round(Number(opts.maxDepth ?? 6))));
  /** @type {unknown} */
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    if (rawInput.length > 64_000) return { ok: false, reason: 'payload_too_large' };
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      return { ok: false, reason: 'invalid_json' };
    }
  }
  if (!isPlainObject(parsed)) return { ok: false, reason: 'template_must_be_object' };

  const unsafe = findUnsafeTemplateIssue(parsed, 0, maxDepth, new WeakSet());
  if (unsafe) return { ok: false, rejected: true, reason: unsafe };

  const templateId = cleanText(parsed.id, 80);
  const version = cleanText(parsed.version, 32);
  const authorCredit = cleanText(parsed.authorCredit, 120);
  const license = cleanText(parsed.license, 60);
  if (!templateId || !version || !authorCredit || !license) {
    return { ok: false, rejected: true, reason: 'missing_required_metadata' };
  }
  if (!parsed.title || (typeof parsed.title !== 'string' && !isPlainObject(parsed.title))) {
    return { ok: false, rejected: true, reason: 'missing_title' };
  }
  if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    return { ok: false, rejected: true, reason: 'steps_required' };
  }
  if (hasStepCycle(parsed.steps)) {
    return { ok: false, rejected: true, reason: 'circular_step_dependency' };
  }

  const existing = Array.isArray(opts.existingImports) ? opts.existingImports : [];
  if (!opts.allowDuplicateVersion && existing.some((x) => x.templateId === templateId && x.version === version)) {
    return {
      ok: false,
      duplicate: true,
      status: 'exists',
      reason: 'template_already_exists',
      message: {
        ar: 'هذا القالب موجود بالفعل؛ يرجى التأكيد قبل إنشاء نسخة ثانية.',
        en: 'This template already exists; confirm before creating a second copy.'
      }
    };
  }

  const titleObj = typeof parsed.title === 'string'
    ? { ar: cleanText(parsed.title, 120), en: cleanText(parsed.title, 120) }
    : { ar: cleanText(parsed.title.ar || parsed.title.en, 120), en: cleanText(parsed.title.en || parsed.title.ar, 120) };

  const sanitizedSteps = parsed.steps.map((s, idx) => {
    const mins = Math.max(1, Math.min(480, Math.round(Number(s?.durationMinutes ?? 5))));
    const labelObj = typeof s?.label === 'string'
      ? { ar: cleanText(s.label, 160), en: cleanText(s.label, 160) }
      : { ar: cleanText(s?.label?.ar || s?.label?.en, 160), en: cleanText(s?.label?.en || s?.label?.ar, 160) };
    return {
      id: makeId(`step${idx + 1}`, s?.id),
      order: idx + 1,
      durationMinutes: mins,
      label: labelObj
    };
  });

  // Copy-on-import isolation: private deep copy decoupled from upstream template mutations/updates.
  const privateCopy = {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F10',
    copyId: makeId('routine_copy'),
    templateId,
    upstreamVersion: version,
    isPrivateCopy: true,
    isolatedFromUpstream: true,
    autoUpdateFromTemplate: false,
    title: cloneData(titleObj),
    authorCredit,
    license,
    estimatedMinutes: sanitizedSteps.reduce((sum, s) => sum + s.durationMinutes, 0),
    energyLevel: parsed.energyLevel === 'high' || parsed.energyLevel === 'medium' ? parsed.energyLevel : 'low',
    equipment: Array.isArray(parsed.equipment) ? parsed.equipment.map((x) => cleanText(x, 40)).filter(Boolean) : [],
    days: Array.isArray(parsed.days) ? parsed.days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7) : [1, 2, 3, 4, 5, 6, 7],
    accessibility: {
      screenReaderReady: true,
      lowEnergyOption: Boolean(parsed.accessibility?.lowEnergyOption ?? true),
      keyboardOnly: true
    },
    steps: sanitizedSteps,
    importedAt: new Date().toISOString()
  };

  return {
    ok: true,
    isolated: true,
    privateCopy
  };
}
