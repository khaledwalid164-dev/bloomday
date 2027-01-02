// @ts-check
/**
 * Quantity normalizer, smart task parser, multi-dialect detector (L2), and
 * negation-aware mood detector (X08) for BloomDay.
 * Covers BD-15 (normalize BEFORE splitting, ZERO silent clamping, exact canonical units),
 * L2 (AR dialects + Arabizi + EN slang, never inferring country/currency from dialect alone),
 * and X08 (negation windows, word boundaries, reported speech safety).
 * Pure ESM, zero side effects, browser & Node.js safe.
 */

/**
 * @typedef {'mL'|'seconds'|'steps'|'pages'|'minorUnits'|'count'} CanonicalUnit
 */

/**
 * @typedef {Object} ParsedQuantity
 * @property {number} value
 * @property {CanonicalUnit} unit
 * @property {number} displayValue
 * @property {string} displayUnit
 * @property {boolean} needsConfirmation
 * @property {number[]} candidates
 * @property {number} [approxMl]
 */

/**
 * @typedef {Object} ParsedSmartTask
 * @property {string} t
 * @property {string} cat
 * @property {'check'|'count'|'time'} kind
 * @property {number} target
 * @property {string} unit
 * @property {'morning'|'noon'|'evening'|null} time
 * @property {string} raw
 * @property {string} normalizedText
 * @property {ParsedQuantity|null} canonical
 * @property {{ value: number, unit: string }|null} display
 * @property {boolean} needsConfirmation
 * @property {number[]} candidates
 * @property {string} detectedDialect
 * @property {string} replyLocale
 * @property {boolean} codeSwitching
 * @property {string} intent
 * @property {boolean} negated
 * @property {Record<string, any>|null} expense
 */

/**
 * @typedef {Object} MoodDetectionResult
 * @property {string[]} moods
 * @property {string[]} negatedMoods
 * @property {string|null} primaryMood
 * @property {number} confidence
 * @property {boolean} reportedSpeech
 * @property {boolean} autoStoreAllowed
 * @property {boolean} needsUserConfirmation
 * @property {Record<string, string[]>} matches
 * @property {Record<string, string[]>} negatedMatches
 */

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const BIDI_MARKS_RE = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;
const VULGAR_FRACTIONS = /** @type {Record<string, number>} */ ({
  '\u00BD': 0.5,   // ½
  '\u00BC': 0.25,  // ¼
  '\u00BE': 0.75,  // ¾
  '\u2153': 0.33,  // ⅓
  '\u2154': 0.67   // ⅔
});

/**
 * Normalize Arabic-Indic (٠-٩), Persian (۰-۹), Arabic decimal (٫), Arabic thousands (٬),
 * Unicode/ASCII vulgar fractions (½, ¼, ¾, 1 1/2), bidi marks, and narrow/NBSP spaces inside numbers.
 * @param {unknown} raw
 * @returns {{ text: string, ambiguous: Array<{ raw: string, value: number, candidates: number[] }> }}
 */
export function normalizeNumbers(raw) {
  let s = String(raw ?? '').replace(BIDI_MARKS_RE, '');
  // 1. Convert Arabic-Indic and Persian digits to ASCII digits
  s = s.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)));
  s = s.replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)));
  // 2. Convert Arabic decimal separator (٫ U+066B) -> '.' and thousands separator (٬ U+066C) -> ','
  s = s.replace(/\u066B/g, '.').replace(/\u066C/g, ',');
  // 2b. Convert Unicode vulgar fractions (e.g. "1 ½" -> "1.5", "½" -> "0.5") & mixed fractions ("1 1/2" -> "1.5")
  s = s.replace(/(\d+)\s*([\u00BD\u00BC\u00BE\u2153\u2154])/g, (_m, whole, frac) => String(Number(whole) + (VULGAR_FRACTIONS[frac] ?? 0)));
  s = s.replace(/([\u00BD\u00BC\u00BE\u2153\u2154])/g, (frac) => String(VULGAR_FRACTIONS[frac] ?? frac));
  s = s.replace(/(?<![\d/.-])(\d+)\s+([1-9])\s*\/\s*([1-9]\d?)(?![\d/])/g, (m, whole, num, den) => {
    const n = Number(num), d = Number(den);
    if (!d || n >= d || d > 16) return m;
    return String(Math.round((Number(whole) + n / d) * 100) / 100);
  });
  // 3. Remove apostrophe/underscore/thin-space/NBSP thousands separators strictly between digit groups (e.g. 10 000 -> 10000)
  s = s.replace(/(?<=\d)[\u00A0\u202F\u2009'](?=\d{3}(?!\d))/g, '');

  /** @type {Array<{ raw: string, value: number, candidates: number[] }>} */
  const ambiguous = [];

  // 4. Multi-group thousands separators (e.g. 1,000,000 or 10,000) -> strip commas cleanly
  s = s.replace(/(?<!\d)(\d{1,3}(?:,\d{3})+)(?!\d|[.,]\d)/g, (match) => {
    const clean = match.replace(/,/g, '');
    const intVal = Number(clean);
    // Exactly one comma with 3 trailing digits (e.g. 1,500) can be ambiguous between 1500 and 1.5
    if (/^\d{1,3},\d{3}$/.test(match)) {
      const decAlt = Number(match.replace(',', '.'));
      if (Number.isFinite(decAlt) && Number.isFinite(intVal)) {
        ambiguous.push({ raw: match, value: intVal, candidates: [intVal, decAlt] });
      }
    }
    return clean;
  });

  // 5. Handle single decimal comma with 1 or 2 trailing digits (e.g. 2,5 liters -> 2.5 liters)
  //    Wait: only when NO space follows the comma, so "read 20 pages, walk 30" is untouched.
  s = s.replace(/(?<![\d.])(\d+),(\d{1,2})(?!\d)/g, '$1.$2');

  // 6. Flag single-dot 3-digit numbers (e.g. 1.500 liters) as potentially ambiguous (1.5 vs 1500)
  const dotRe = /(?<![\d.,])(\d{1,3})\.(\d{3})(?!\d|[.,]\d)/g;
  let dm;
  while ((dm = dotRe.exec(s)) !== null) {
    const rawNum = dm[0];
    const decVal = Number(rawNum);
    const intAlt = Number(rawNum.replace('.', ''));
    if (Number.isFinite(decVal) && Number.isFinite(intAlt)) {
      ambiguous.push({ raw: rawNum, value: decVal, candidates: [decVal, intAlt] });
    }
  }

  return { text: s, ambiguous };
}

/**
 * Full Arabic/Latin text normalization preserving numeric separators first via normalizeNumbers.
 * @param {unknown} s
 * @returns {string}
 */
export function normText(s) {
  return normalizeNumbers(s).text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/['’`]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** @param {number} code */
const isWsCode = (code) => code === 32 || code === 9 || code === 10 || code === 13 || code === 160 || code === 12 || code === 11;
const INPUT_DELIMS = new Set(['\n', '\r', '،', ',', '؛', ';', '+']);
const INPUT_CONJ = new Set(['ثم', 'وبعدين', 'then']);
const MOOD_DELIMS = new Set([',', '.', ';', ':', '!', '؟', '،', '؛', '\n', '\r']);
const MOOD_CONJ = new Set(['but', 'though', 'however', 'yet', 'بس', 'لكن', 'ولكن']);

/**
 * O(n) single-pass splitter avoiding quadratic regex backtracking on long whitespace runs.
 * @param {string} input
 * @param {Set<string>} delimsSet
 * @param {Set<string>} conjWordsSet
 * @returns {string[]}
 */
function splitOnDelimitersAndWords(input, delimsSet, conjWordsSet) {
  const s = String(input ?? '');
  const len = s.length;
  /** @type {string[]} */
  const out = [];
  let segStart = 0;
  let i = 0;
  while (i < len) {
    const ch = s[i];
    if (delimsSet.has(ch)) {
      const seg = s.slice(segStart, i).trim();
      if (seg) out.push(seg);
      segStart = i + 1;
      i++;
      continue;
    }
    if (isWsCode(s.charCodeAt(i))) {
      const wsStart = i;
      while (i < len && isWsCode(s.charCodeAt(i))) i++;
      const wordStart = i;
      while (i < len && !isWsCode(s.charCodeAt(i)) && !delimsSet.has(s[i])) i++;
      const wordEnd = i;
      if (wordEnd > wordStart && wordEnd < len && isWsCode(s.charCodeAt(wordEnd))) {
        const w = s.slice(wordStart, wordEnd).toLowerCase();
        if (conjWordsSet.has(w)) {
          const seg = s.slice(segStart, wsStart).trim();
          if (seg) out.push(seg);
          while (i < len && isWsCode(s.charCodeAt(i))) i++;
          segStart = i;
          continue;
        }
      }
      continue;
    }
    i++;
  }
  const tail = s.slice(segStart).trim();
  if (tail) out.push(tail);
  return out;
}

/**
 * Normalize numbers BEFORE splitting multi-item clauses so "Walk 10,000 steps" and
 * "Drink 2,5 liters" stay single clauses (BD-15). Strictly O(n) linear scan.
 * @param {unknown} raw
 * @returns {string[]}
 */
export function splitInputClauses(raw) {
  const { text } = normalizeNumbers(raw);
  return splitOnDelimitersAndWords(text, INPUT_DELIMS, INPUT_CONJ);
}

const CAT_KEYS = /** @type {Record<string, string[]>} */ ({
  study: ['مذاكر', 'ذاكر', 'دراس', 'مراجع', 'امتحان', 'اختبار', 'محاضر', 'كيمياء', 'فيزياء', 'رياضيات', 'حل مسا', 'واجب', 'ملخص', 'تلخيص', 'سيكشن', 'كورس', 'تعلم', 'انجليزي', 'لغه', 'بحث', 'فصل', 'درس', 'اذاكر', 'مسائل', 'تسليم', 'كويز',
    'study', 'studying', 'revise', 'revision', 'exam', 'test', 'lecture', 'chemistry', 'physics', 'math', 'homework', 'summary', 'course', 'learn', 'english', 'research', 'chapter', 'lesson', 'quiz', 'assignment', 'essay', 'uni', 'college'],
  read: ['قراء', 'اقرا', 'كتاب', 'روايه', 'صفح', 'مقال', 'read', 'reading', 'book', 'novel', 'page', 'pages', 'article'],
  water: ['ماء', 'مياه', 'ميه', 'كوب', 'اكواب', 'اشرب', 'شرب', 'شربت', 'لتر', 'ليتر', 'مل', 'مليلتر', 'كبايه', 'كوبايه', 'mayya', 'moya', 'shrebt', 'kobaya', 'kobbaya', 'water', 'hydrate', 'hydration', 'cup of water', 'cups of water', 'liter', 'liters', 'litre', 'litres', 'ml'],
  fitness: ['جيم', 'رياضه', 'تمرين', 'تمارين', 'مشي', 'امشي', 'جري', 'كارديو', 'يوجا', 'خطو', 'سباحه', 'بيلاتس', 'اتمرن', 'رقص', 'تمدد',
    'gym', 'workout', 'exercise', 'walk', 'walking', 'run', 'jog', 'cardio', 'yoga', 'step', 'steps', 'swim', 'pilates', 'dance', 'stretch'],
  selfcare: ['بشره', 'عنايه', 'ماسك', 'شعر', 'استحمام', 'تامل', 'استرخاء', 'راحه', 'مساج', 'وقت لنفسي', 'لنفسي', 'امتنان', 'دعاء', 'اذكار', 'صلاه', 'قران', 'ورد يومي', 'تنفس', 'يوميات',
    'skin', 'skincare', 'mask', 'hair', 'shower', 'bath', 'meditate', 'meditation', 'relax', 'self care', 'me time', 'gratitude', 'grateful', 'pray', 'breathe', 'breathing', 'journal', 'outfit'],
  home: ['ترتيب', 'رتب', 'تنظيم', 'نظف', 'تنظيف', 'غسيل', 'مطبخ', 'اطبخ', 'طبخ', 'غرفه', 'اوضه', 'كنس', 'مكان', 'تسوق', 'وجبه', 'تحضير',
    'tidy', 'organize', 'clean', 'laundry', 'kitchen', 'cook', 'room', 'dishes', 'dinner', 'groceries', 'meal'],
  work: ['شغل', 'عمل', 'مشروع', 'ايميل', 'اجتماع', 'تقرير', 'تدريب', 'وظيفه', 'عميل', 'ديدلاين', 'فريلانس', 'تخطيط الغد', 'ملفات',
    'work', 'job', 'project', 'email', 'meeting', 'report', 'deadline', 'freelance', 'plan tomorrow', 'organize files', 'cv', 'resume'],
  creative: ['رسم', 'ارسم', 'كتابه', 'اكتب', 'تصميم', 'موسيقي', 'عزف', 'تصوير', 'كروشيه', 'تلوين', 'ابداع', 'مدونه',
    'draw', 'drawing', 'write', 'writing', 'design', 'music', 'photography', 'crochet', 'creative', 'blog', 'paint', 'painting'],
  social: ['اتصل', 'مكالمه', 'زياره', 'صديق', 'صاحب', 'اهلي', 'ماما', 'بابا', 'خروج', 'اخت', 'اخ', 'جدتي', 'رد علي', 'رساله', 'عائله',
    'call', 'visit', 'friend', 'family', 'mom', 'dad', 'sister', 'brother', 'reply', 'message', 'thank-you'],
  sleep: ['نوم', 'انام', 'استيقاظ', 'اصحي', 'صحيان', 'سهر', 'اريح', 'قيلوله', 'sleep', 'nap', 'wake up', 'bedtime'],
  health: ['دوا', 'دواء', 'فيتامين', 'دكتور', 'طبيب', 'تحليل', 'فحص', 'علاج', 'حبوب', 'صحه', 'اسنان', 'صحي', 'medicine', 'vitamin', 'doctor', 'checkup', 'health', 'dentist', 'healthy'],
  money: ['ميزانيه', 'مصروف', 'ادخار', 'فلوس', 'حساب', 'فاتوره', 'دفع', 'دفعت', 'صرف', 'صرفنا', 'رجعولي', 'مدخرات', 'جنيه', 'ريال', 'درهم', 'دينار', 'دولار',
    'budget', 'expense', 'saving', 'savings', 'money', 'bill', 'payment', 'paid', 'pay', 'spent', 'spend', 'tenner', 'fiver', 'quid', 'bucks', 'refund', 'split']
});

const CAT_KEYS_N = Object.fromEntries(
  Object.entries(CAT_KEYS).map(([k, list]) => [k, list.map(normText)])
);

/**
 * Categorize text into a BloomDay category ID.
 * @param {string} text
 * @returns {string}
 */
export function categorizeText(text) {
  const tStr = normText(text);
  let best = 'general';
  let bs = 0;
  for (const [c, keys] of Object.entries(CAT_KEYS_N)) {
    let s = 0;
    for (const w of keys) {
      if (!w) continue;
      if (w.length <= 2) {
        const re = new RegExp(`(?:^|\\s)${escapeRegex(w)}(?:\\s|$)`, 'i');
        if (re.test(tStr)) s += 1;
      } else if (tStr.includes(w)) {
        s += w.length >= 4 ? 2 : 1;
      }
    }
    if (s > bs) {
      bs = s;
      best = c;
    }
  }
  return best;
}

/** @param {string} s */
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const AR_NUMW = /** @type {Record<string, number>} */ ({
  'واحد': 1, 'واحده': 1, 'اثنين': 2, 'اتنين': 2, 'اثنان': 2,
  'ثلاث': 3, 'ثلاثه': 3, 'تلات': 3, 'تلاته': 3,
  'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5,
  'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7,
  'ثمان': 8, 'ثماني': 8, 'ثمانيه': 8, 'تمن': 8, 'تمانيه': 8,
  'تسع': 9, 'تسعه': 9, 'عشر': 10, 'عشره': 10, 'عشرين': 20, 'ثلاثين': 30, 'تلاتين': 30
});
const EN_NUMW = /** @type {Record<string, number>} */ ({
  one: 1, two: 2, 'a couple of': 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30
});

/**
 * @typedef {{ re: string, kind: 'time'|'count', mult?: number, base: string, canonicalUnit: CanonicalUnit, volMlMult?: number, approxMlEach?: number }} UnitSpec
 */

/** @type {UnitSpec[]} */
const AR_UNITS = [
  { re: '(?:ثانيه|ثواني|ثوان)', kind: 'time', mult: 1 / 60, base: 'دقيقة', canonicalUnit: 'seconds' },
  { re: '(?:دقيقه|دقايق|دقائق|دقيقتين|د)', kind: 'time', mult: 1, base: 'دقيقة', canonicalUnit: 'seconds' },
  { re: '(?:ساعه|ساعات|ساعتين|س)', kind: 'time', mult: 60, base: 'دقيقة', canonicalUnit: 'seconds' },
  { re: '(?:ملليتر|مليلتر|مللي|ملي|مل)', kind: 'count', base: 'مل', canonicalUnit: 'mL', volMlMult: 1 },
  { re: '(?:لترين|ليترين)', kind: 'count', base: 'لتر', canonicalUnit: 'mL', volMlMult: 1000 },
  { re: '(?:لتر|لترات|ليتر|ليترات)', kind: 'count', base: 'لتر', canonicalUnit: 'mL', volMlMult: 1000 },
  { re: '(?:صفحه|صفحات|صفحتين)', kind: 'count', base: 'صفحة', canonicalUnit: 'pages' },
  { re: '(?:كوب|اكواب|كوبين|كبايه|كبايات|كوبايه|كوبايات)', kind: 'count', base: 'كوب', canonicalUnit: 'count', approxMlEach: 250 },
  { re: '(?:مساله|مسائل|مسايل|مسالتين)', kind: 'count', base: 'مسألة', canonicalUnit: 'count' },
  { re: '(?:تمرين|تمارين|تمرينين)', kind: 'count', base: 'تمرين', canonicalUnit: 'count' },
  { re: '(?:درس|دروس|درسين)', kind: 'count', base: 'درس', canonicalUnit: 'count' },
  { re: '(?:فصل|فصول|فصلين)', kind: 'count', base: 'فصل', canonicalUnit: 'count' },
  { re: '(?:محاضره|محاضرات|محاضرتين)', kind: 'count', base: 'محاضرة', canonicalUnit: 'count' },
  { re: '(?:خطوه|خطوات|خطوتين)', kind: 'count', base: 'خطوة', canonicalUnit: 'steps' },
  { re: '(?:مره|مرات|مرتين)', kind: 'count', base: 'مرة', canonicalUnit: 'count' }
];

/** @type {UnitSpec[]} */
const EN_UNITS = [
  { re: '(?:second|seconds|sec|secs)', kind: 'time', mult: 1 / 60, base: 'minute', canonicalUnit: 'seconds' },
  { re: '(?:minute|minutes|min|mins)', kind: 'time', mult: 1, base: 'minute', canonicalUnit: 'seconds' },
  { re: '(?:hour|hours|hr|hrs)', kind: 'time', mult: 60, base: 'minute', canonicalUnit: 'seconds' },
  { re: '(?:milliliter|milliliters|millilitre|millilitres|ml)', kind: 'count', base: 'mL', canonicalUnit: 'mL', volMlMult: 1 },
  { re: '(?:liter|liters|litre|litres|l)', kind: 'count', base: 'liter', canonicalUnit: 'mL', volMlMult: 1000 },
  { re: '(?:page|pages)', kind: 'count', base: 'page', canonicalUnit: 'pages' },
  { re: '(?:cup|cups|glass|glasses|kobaya|kobbaya|kobayat)', kind: 'count', base: 'cup', canonicalUnit: 'count', approxMlEach: 250 },
  { re: '(?:problem|problems)', kind: 'count', base: 'problem', canonicalUnit: 'count' },
  { re: '(?:exercise|exercises)', kind: 'count', base: 'exercise', canonicalUnit: 'count' },
  { re: '(?:lesson|lessons)', kind: 'count', base: 'lesson', canonicalUnit: 'count' },
  { re: '(?:chapter|chapters)', kind: 'count', base: 'chapter', canonicalUnit: 'count' },
  { re: '(?:step|steps|khatwa|khotwa)', kind: 'count', base: 'step', canonicalUnit: 'steps' },
  { re: '(?:time|times)', kind: 'count', base: 'time', canonicalUnit: 'count' }
];

const AR_FIRST_UNITS = [...AR_UNITS, ...EN_UNITS];
const EN_FIRST_UNITS = [...EN_UNITS, ...AR_UNITS];
const AR_FIRST_NUMW = { ...AR_NUMW, ...EN_NUMW };
const EN_FIRST_NUMW = { ...EN_NUMW, ...AR_NUMW };
const AR_NUM_RE = new RegExp(`(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(${AR_FIRST_UNITS.map((u) => u.re).join('|')})(?=\\s|$|[،,.؛;])`, 'i');
const EN_NUM_RE = new RegExp(`(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(${EN_FIRST_UNITS.map((u) => u.re).join('|')})(?=\\s|$|[،,.؛;])`, 'i');
const AR_UNIT_RES = AR_FIRST_UNITS.map((u) => ({ spec: u, re: new RegExp(`^${u.re}$`, 'i') }));
const EN_UNIT_RES = EN_FIRST_UNITS.map((u) => ({ spec: u, re: new RegExp(`^${u.re}$`, 'i') }));
const AR_WORD_RE = new RegExp(`(?:^|\\s)(${Object.keys(AR_FIRST_NUMW).map(escapeRegex).join('|')})\\s+(${AR_FIRST_UNITS.map((u) => u.re).join('|')})(?=\\s|$)`, 'i');
const EN_WORD_RE = new RegExp(`(?:^|\\s)(${Object.keys(EN_FIRST_NUMW).map(escapeRegex).join('|')})\\s+(${EN_FIRST_UNITS.map((u) => u.re).join('|')})(?=\\s|$)`, 'i');

const AR_TIME_HINTS = /** @type {Array<{ re: RegExp, v: 'morning'|'noon'|'evening' }>} */ ([
  { re: /(بعد العصر|العصر)/, v: 'noon' },
  { re: /(الصبح|صباحا|بدري|فجرا|الفجر|اول اليوم)/, v: 'morning' },
  { re: /(الضهر|الظهر|ظهرا|بعد الضهر|بعد الظهر)/, v: 'noon' },
  { re: /(المغرب|مساء|العشاء|بالليل|الليل|ليلا|قبل النوم|اخر اليوم)/, v: 'evening' }
]);
const EN_TIME_HINTS = /** @type {Array<{ re: RegExp, v: 'morning'|'noon'|'evening' }>} */ ([
  { re: /\b(this afternoon|afternoon|noon|midday|at noon)\b/, v: 'noon' },
  { re: /\b(this morning|early morning|morning|early|dawn|first thing)\b/, v: 'morning' },
  { re: /\b(tonight|this evening|evening|at night|night|before bed|end of day|late)\b/, v: 'evening' }
]);

/**
 * Detect Arabic dialect / English variety / Arabizi / code-switching without inferring country or currency (L2).
 * @param {string} raw
 * @param {string} [replyLocale='ar']
 * @returns {{ detectedDialect: string, replyLocale: string, codeSwitching: boolean, isArabizi: boolean, hasArabic: boolean, hasLatin: boolean }}
 */
export function detectDialect(raw, replyLocale = 'ar') {
  const s = String(raw ?? '');
  const n = normText(s);
  const hasArabic = /[\u0600-\u06FF]/.test(s);
  const hasLatin = /[a-zA-Z]/.test(s);
  const codeSwitching = hasArabic && hasLatin;

  const isArabizi = !hasArabic && hasLatin && (
    /\b(?:shrebt|mayya|moya|kobaya|kobbaya|msh|mesh|mosh|3ayza|3ayez|7aga|7abib|5alas|bta3|ezzay|keda|awi|bardo|wla|mafesh|mafeesh|el7|ya3ni)\b/i.test(s)
  );

  let detectedDialect = 'unknown';
  if (isArabizi) {
    detectedDialect = 'arabizi_ar';
  } else if (hasArabic) {
    if (/(?:عايزه|عايز|ميه|كبايه|كوبايه|النهارده|ازيك|ايه|ليه|عشان|مش |قوي|اوي|بتاع|بينا|رجعولي|صرفنا|دفعت|حاسه|مفيش|تعبانه|زعلانه|سعيده)/.test(n)) {
      detectedDialect = 'ar_eg';
    } else if (/(?:بدي|شو|هيك|منيح|كتير|هلأ|هلق|ليش|مش عم|عنجد|مي|كاسه|إمبارح|امبارح)/.test(n)) {
      detectedDialect = 'ar_lev';
    } else if (/(?:ابي|ابغي|أبغى|وش|مره|زين|مو |الحين|شلونك|ودك|يبيلها|ياخي|وايد|خوش)/.test(n)) {
      detectedDialect = 'ar_gulf';
    } else if (/(?:شكو|ماكو|هسه|لعد|شلون|خوش|جاي|مو |هواي|يابه)/.test(n)) {
      detectedDialect = 'ar_iq';
    } else if (/(?:زول|شنو|شديد|برضو|اسع|الزول|داير|دايره|خلاص|سماح)/.test(n)) {
      detectedDialect = 'ar_sd';
    } else if (/(?:بغيت|واش|بزاف|دابا|غادي|كاين|ماشي|شحال|مزيان|عافاك|ديال)/.test(n)) {
      detectedDialect = 'ar_mag';
    } else {
      detectedDialect = 'ar_msa';
    }
  } else if (hasLatin) {
    if (/\b(?:tenner|fiver|quid|mate|knackered|uni|cheeky|sorted|cheers|lovely|colour|litre|litres|flat)\b/i.test(s)) {
      detectedDialect = 'en_uk';
    } else if (/\b(?:arvo|brekkie|heaps|reckon|no worries|mate|ta)\b/i.test(s)) {
      detectedDialect = 'en_au';
    } else if (/\b(?:toonie|loonie|double-double|washroom|eh)\b/i.test(s)) {
      detectedDialect = 'en_ca';
    } else if (/\b(?:lah|leh|lor|shiok|tapao|makan)\b/i.test(s)) {
      detectedDialect = 'en_sg';
    } else if (/\b(?:grand|craic|eejit|deadly)\b/i.test(s)) {
      detectedDialect = 'en_ie';
    } else if (/\b(?:abeg|wahala|gist|na wa|dey)\b/i.test(s)) {
      detectedDialect = 'en_ng';
    } else if (/\b(?:prepone|lakh|crore|do the needful|yaar)\b/i.test(s)) {
      detectedDialect = 'en_in';
    } else {
      detectedDialect = 'en_us';
    }
  }

  return {
    detectedDialect,
    replyLocale: replyLocale === 'en' ? 'en' : 'ar',
    codeSwitching,
    isArabizi,
    hasArabic,
    hasLatin
  };
}

/**
 * Parse natural expense/refund/split/outfit/negation intents (L2) WITHOUT inferring currency from dialect.
 * @param {string} raw
 * @param {string} normalized
 * @returns {{ intent: string, negated: boolean, expense: Record<string, any>|null }}
 */
function detectSpecialIntent(raw, normalized) {
  const lower = String(raw ?? '').toLowerCase();

  // Negated payment: "didn't actually pay", "ما دفعتش", "مش دفعت"
  if (/\b(?:did\s*n['’]?t|never)\s+(?:actually\s+|really\s+)?(?:pay|spend|buy)\b/i.test(lower)
    || /(?:^|\s)(?:ما|لم|مش|مو)\s*(?:دفعت|صرفت|اشتريت|ادفع)/.test(normalized)) {
    return {
      intent: 'expense_negated',
      negated: true,
      expense: { shouldLogExpense: false, negated: true, currency: null }
    };
  }

  // Explicit currency ONLY if named in text — never inferred from dialect!
  /** @type {string|null} */
  let explicitCurrency = null;
  if (/(?:\$|usd|دولار)/i.test(lower)) explicitCurrency = 'USD';
  else if (/(?:£|gbp|جنيه استرليني)/i.test(lower)) explicitCurrency = 'GBP';
  else if (/(?:€|eur|يورو)/i.test(lower)) explicitCurrency = 'EUR';
  else if (/(?:egp|ج\.م|جنيه)/i.test(normalized)) explicitCurrency = 'EGP';
  else if (/(?:sar|ر\.س|ريال)/i.test(normalized)) explicitCurrency = 'SAR';
  else if (/(?:aed|د\.إ|درهم)/i.test(normalized)) explicitCurrency = 'AED';
  else if (/(?:kwd|دينار)/i.test(normalized)) explicitCurrency = 'KWD';

  // Paid + refund: "دفعت ١٢٠ وبعدين رجعولي ٢٠"
  const paidRefundMatch = normalized.match(/(?:دفعت|paid|spent)\s*(\d+(?:\.\d+)?)\s*(?:و?\s*(?:بعدين|ثم|then)\s*)?(?:رجعولي|رجعلي|ردولي|refunded?|got back)\s*(\d+(?:\.\d+)?)/i);
  if (paidRefundMatch) {
    const paid = Number(paidRefundMatch[1]);
    const refund = Number(paidRefundMatch[2]);
    return {
      intent: 'expense_with_refund',
      negated: false,
      expense: {
        paidMinorUnits: Math.round(paid * 100),
        refundMinorUnits: Math.round(refund * 100),
        netMinorUnits: Math.round((paid - refund) * 100),
        currency: explicitCurrency,
        needsCurrencyConfirmation: explicitCurrency === null,
        shouldLogExpense: true
      }
    };
  }

  // Split bill: "صرفنا 300 split بينا"
  const splitMatch = normalized.match(/(?:صرفنا|دفعنا|spent|paid|bill)\s*(\d+(?:\.\d+)?).*?(?:split|تقسيم|بينا|بيننا)/i);
  if (splitMatch) {
    const total = Number(splitMatch[1]);
    return {
      intent: 'expense_split',
      negated: false,
      expense: {
        totalMinorUnits: Math.round(total * 100),
        isSplit: true,
        needsSplitCount: true,
        currency: explicitCurrency,
        needsCurrencyConfirmation: explicitCurrency === null,
        shouldLogExpense: false
      }
    };
  }

  // UK/slang tenner / fiver — NEVER force GBP without confirmation!
  if (/\b(?:tenner|fiver)\b/i.test(lower)) {
    const amt = /\btenner\b/i.test(lower) ? 10 : 5;
    return {
      intent: 'expense',
      negated: false,
      expense: {
        amount: amt,
        minorUnits: amt * 100,
        currency: explicitCurrency, // null unless explicitly stated
        needsCurrencyConfirmation: explicitCurrency === null,
        currencyHintUnconfirmed: explicitCurrency === null ? 'slang_unconfirmed' : null,
        shouldLogExpense: false
      }
    };
  }

  // Outfit advice request: "عايزة outfit for uni"
  if (/(?:\boutfit\b|اطلاله|إطلاله|طقم|ملابس|لبس)/.test(normalized)) {
    return { intent: 'outfit_advice', negated: false, expense: null };
  }

  return { intent: 'goal', negated: false, expense: null };
}

/**
 * Parse a single task/goal string with exact canonical base units and ZERO silent clamping (BD-15, L2).
 * @param {unknown} raw
 * @param {string} [uiLang='ar']
 * @returns {ParsedSmartTask|null}
 */
export function parseSmartTask(raw, uiLang = 'ar') {
  const rawStr = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!rawStr) return null;

  const numNorm = normalizeNumbers(rawStr);
  const text = normText(rawStr);
  const dialectInfo = detectDialect(rawStr, uiLang);
  const isArabicText = dialectInfo.hasArabic || dialectInfo.isArabizi;
  const unitSpecs = dialectInfo.hasArabic ? AR_UNIT_RES : EN_UNIT_RES;
  const numW = dialectInfo.hasArabic ? AR_FIRST_NUMW : EN_FIRST_NUMW;
  const numRe = dialectInfo.hasArabic ? AR_NUM_RE : EN_NUM_RE;
  const wRe = dialectInfo.hasArabic ? AR_WORD_RE : EN_WORD_RE;

  /** @type {'check'|'count'|'time'} */
  let kind = 'check';
  let target = 1;
  let unit = '';
  /** @type {string|null} */
  let qtyMatch = null;
  /** @type {ParsedQuantity|null} */
  let canonical = null;
  let needsConfirmation = false;
  /** @type {number[]} */
  let candidates = [];

  // Helper to attach ambiguity metadata when a parsed number matches a flagged ambiguous token
  /** @param {number} parsedVal @param {UnitSpec} u */
  const applyAmbiguity = (parsedVal, u) => {
    for (const amb of numNorm.ambiguous) {
      if (amb.value === parsedVal) {
        // Steps are always integer counts in practice, unless clearly fractional
        if (u.canonicalUnit === 'steps' && Number.isInteger(parsedVal)) {
          continue;
        }
        needsConfirmation = true;
        candidates = [...amb.candidates];
        break;
      }
    }
  };

  // 1. Arabic/EN dual & fraction shortcuts (no leading digit): "لترين ماء", "نصف لتر", "نص كوب", "ربع"
  const volSpecials = /** @type {Array<[RegExp, number, string, string, CanonicalUnit, number?]>} */ ([
    [/(?:^|\s)لترين\s+(?:و\s*)?(?:نص|نصف)(?=\s|$)/, 2.5, 'لتر', 'L', 'mL'],
    [/(?:^|\s)لتر\s+(?:و\s*)?(?:نص|نصف)(?=\s|$)/, 1.5, 'لتر', 'L', 'mL'],
    [/(?:^|\s)لترين(?=\s|$)/, 2, 'لتر', 'L', 'mL'],
    [/(?:^|\s)(?:نص|نصف)\s+لتر(?=\s|$)/, 0.5, 'لتر', 'L', 'mL'],
    [/(?:^|\s)ربع\s+لتر(?=\s|$)/, 0.25, 'لتر', 'L', 'mL'],
    [/(?:^|\s)half\s+a\s+lit(?:er|re)(?=\s|$)/i, 0.5, 'liter', 'L', 'mL'],
    [/(?:^|\s)a\s+lit(?:er|re)\s+and\s+a\s+half(?=\s|$)/i, 1.5, 'liter', 'L', 'mL'],
    [/(?:^|\s)(?:كوبين|كبايتين|كوبايتين)\s+(?:و\s*)?(?:نص|نصف)(?=\s|$)/, 2.5, 'كوب', 'كوب', 'count', 250],
    [/(?:^|\s)(?:كوب|كبايه|كوبايه)\s+(?:و\s*)?(?:نص|نصف)(?=\s|$)/, 1.5, 'كوب', 'كوب', 'count', 250],
    [/(?:^|\s)(?:كوب|كبايه|كوبايه)\s+(?:و\s*)?ربع(?=\s|$)/, 1.25, 'كوب', 'كوب', 'count', 250],
    [/(?:^|\s)(?:نص|نصف)\s+(?:كوب|كبايه|كوبايه)(?=\s|$)/, 0.5, 'كوب', 'كوب', 'count', 250],
    [/(?:^|\s)ربع\s+(?:كوب|كبايه|كوبايه)(?=\s|$)/, 0.25, 'كوب', 'كوب', 'count', 250],
    [/(?:^|\s)(?:تلت|ثلث)\s+(?:كوب|كبايه|كوبايه)(?=\s|$)/, 0.33, 'كوب', 'كوب', 'count', 250],
    [/(?:^|\s)half\s+a\s+cup(?=\s|$)/i, 0.5, 'cup', 'cup', 'count', 250],
    [/(?:^|\s)(?:a\s+)?quarter\s+(?:of\s+a\s+)?cup(?=\s|$)/i, 0.25, 'cup', 'cup', 'count', 250],
    [/(?:^|\s)a\s+cup\s+and\s+a\s+half(?=\s|$)/i, 1.5, 'cup', 'cup', 'count', 250]
  ]);

  // 2. Numeric + unit (handles decimals like 1.5, ١٫٥, 2,5, large ints like 8000, 10000, 10,000, ٨٬٠٠٠, 250 ml, 500 مل)
  const m = text.match(numRe);
  if (m && m[1] && m[2]) {
    const n = Number(m[1]);
    const matchedUnit = m[2];
    const u = unitSpecs.find((x) => x.re.test(matchedUnit))?.spec;
    if (u && Number.isFinite(n) && n > 0) {
      applyAmbiguity(n, u);
      if (u.kind === 'time') {
        kind = 'time';
        const mult = u.mult ?? 1;
        const mins = n * mult;
        target = Number.isInteger(mins) ? mins : Math.round(mins * 100) / 100;
        const secs = Math.round(mins * 60);
        unit = dialectInfo.hasArabic ? 'دقيقة' : 'minute';
        canonical = {
          value: secs,
          unit: 'seconds',
          displayValue: target,
          displayUnit: unit,
          needsConfirmation,
          candidates
        };
      } else if (u.canonicalUnit === 'mL') {
        kind = 'count';
        const volMult = u.volMlMult ?? 1;
        const mlVal = Math.round(n * volMult);
        target = n; // exact numeric value in user's stated unit (1.5 for 1.5 L, 250 for 250 ml, 500 for 500 ml)
        unit = u.base;
        canonical = {
          value: mlVal,
          unit: 'mL',
          displayValue: n,
          displayUnit: volMult === 1000 ? 'L' : 'mL',
          needsConfirmation,
          candidates
        };
      } else if (u.canonicalUnit === 'steps') {
        kind = 'count';
        target = Math.round(n);
        unit = u.base;
        canonical = {
          value: target,
          unit: 'steps',
          displayValue: target,
          displayUnit: u.base,
          needsConfirmation,
          candidates
        };
      } else if (u.canonicalUnit === 'pages') {
        kind = 'count';
        target = Number.isInteger(n) ? n : n;
        unit = u.base;
        canonical = {
          value: target,
          unit: 'pages',
          displayValue: target,
          displayUnit: u.base,
          needsConfirmation,
          candidates
        };
      } else {
        kind = 'count';
        target = Number.isInteger(n) ? n : n;
        unit = u.base;
        canonical = {
          value: target,
          unit: 'count',
          displayValue: target,
          displayUnit: u.base,
          needsConfirmation,
          candidates,
          ...(u.approxMlEach ? { approxMl: Math.round(target * u.approxMlEach) } : {})
        };
      }
      qtyMatch = m[0].trim();
    }
  }

  // 3. Volume/cup dual/fraction word expressions ("لترين ماء", "نص كوب")
  if (!qtyMatch) {
    for (const [re, qtyVal, uBase, dispU, canonU, approxMlEach] of volSpecials) {
      const vm = text.match(re);
      if (vm) {
        kind = 'count';
        target = qtyVal;
        unit = uBase;
        canonical = {
          value: canonU === 'mL' ? Math.round(qtyVal * 1000) : qtyVal,
          unit: canonU,
          displayValue: qtyVal,
          displayUnit: dispU,
          needsConfirmation: false,
          candidates: [],
          ...(approxMlEach ? { approxMl: Math.round(qtyVal * approxMlEach) } : {})
        };
        qtyMatch = vm[0].trim();
        break;
      }
    }
  }

  // 4. Number words + unit ("قراءة عشر صفحات", "eight cups")
  if (!qtyMatch) {
    const w = text.match(wRe);
    if (w && w[1] && w[2]) {
      const n = numW[w[1]];
      const matchedUnit = w[2];
      const u = unitSpecs.find((x) => x.re.test(matchedUnit))?.spec;
      if (u && n) {
        if (u.kind === 'time') {
          kind = 'time';
          const mins = n * (u.mult ?? 1);
          target = mins;
          unit = dialectInfo.hasArabic ? 'دقيقة' : 'minute';
          canonical = {
            value: Math.round(mins * 60),
            unit: 'seconds',
            displayValue: mins,
            displayUnit: unit,
            needsConfirmation: false,
            candidates: []
          };
        } else {
          kind = 'count';
          target = n;
          unit = u.base;
          canonical = {
            value: u.canonicalUnit === 'mL' ? Math.round(n * (u.volMlMult ?? 1)) : n,
            unit: u.canonicalUnit,
            displayValue: n,
            displayUnit: u.canonicalUnit === 'mL' ? (u.volMlMult === 1000 ? 'L' : 'mL') : u.base,
            needsConfirmation: false,
            candidates: [],
            ...(u.approxMlEach ? { approxMl: Math.round(n * u.approxMlEach) } : {})
          };
        }
        qtyMatch = w[0].trim();
      }
    }
  }

  // 5. Special time phrases (exact minutes + seconds)
  if (!qtyMatch) {
    const specials = /** @type {Array<[RegExp, number, 'ar'|'en']>} */ ([
      [/(?:^|\s)ساعتين\s+(?:و\s*)?(?:نص|نصف)(?=\s|$)/, 150, 'ar'],
      [/(?:^|\s)ساعتين\s+(?:و\s*)?ربع(?=\s|$)/, 135, 'ar'],
      [/(?:^|\s)ساعه\s+(?:و\s*)?(?:نص|نصف)(?=\s|$)/, 90, 'ar'],
      [/(?:^|\s)ساعه\s+(?:و\s*)?ربع(?=\s|$)/, 75, 'ar'],
      [/(?:^|\s)(?:نص|نصف)\s+ساعه(?=\s|$)/, 30, 'ar'],
      [/(?:^|\s)ربع\s+ساعه(?=\s|$)/, 15, 'ar'],
      [/(?:^|\s)ساعتين(?=\s|$)/, 120, 'ar'],
      [/(?:^|\s)ساعه(?:\s+واحده)?(?=\s|$)/, 60, 'ar'],
      [/(?:^|\s)دقيقتين(?=\s|$)/, 2, 'ar'],
      [/(?:^|\s)(?:an?\s+)?hour and a half(?=\s|$)/, 90, 'en'],
      [/(?:^|\s)(?:an?\s+)?hour and a quarter(?=\s|$)/, 75, 'en'],
      [/(?:^|\s)two hours and a half(?=\s|$)/, 150, 'en'],
      [/(?:^|\s)half an? hour(?=\s|$)/, 30, 'en'],
      [/(?:^|\s)(?:a\s+)?quarter of an hour(?=\s|$)/, 15, 'en'],
      [/(?:^|\s)two hours(?=\s|$)/, 120, 'en'],
      [/(?:^|\s)an? hour(?=\s|$)/, 60, 'en']
    ]);
    for (const [re, mins, spLang] of specials) {
      const s = text.match(re);
      if (s) {
        kind = 'time';
        target = mins;
        unit = spLang === 'ar' ? 'دقيقة' : 'minute';
        canonical = {
          value: mins * 60,
          unit: 'seconds',
          displayValue: mins,
          displayUnit: unit,
          needsConfirmation: false,
          candidates: []
        };
        qtyMatch = s[0].trim();
        break;
      }
    }
  }

  /** @type {'morning'|'noon'|'evening'|null} */
  let time = null;
  for (const th of [...AR_TIME_HINTS, ...EN_TIME_HINTS]) {
    if (th.re.test(text)) {
      time = th.v;
      break;
    }
  }

  let title = rawStr;
  if (qtyMatch) {
    const qWords = qtyMatch.split(' ');
    const words = rawStr.split(' ');
    const nWords = words.map(normText);
    for (let i = 0; i <= nWords.length - qWords.length; i++) {
      if (nWords.slice(i, i + qWords.length).join(' ') === qtyMatch) {
        words.splice(i, qWords.length);
        title = words.join(' ');
        break;
      }
    }
  }

  title = title
    .replace(/(?:^|\s)(بعد العصر|العصر|الصبح|صباحا|صباحًا|بدري|الضهر|الظهر|ظهرا|ظهرًا|بعد الضهر|بعد الظهر|المغرب|مساء|مساءً|بالليل|الليل|ليلا|قبل النوم)(?=\s|$)/g, ' ')
    .replace(/(?:^|\s)(?:in the|this|at)?\s*(afternoon|morning|early|first thing|noon|midday|tonight|evening|night|before bed|end of day|late)(?=\s|$)/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—،,.:;]+|[\s\-–—،,.:;]+$/g, '')
    .trim();

  if (dialectInfo.hasArabic) {
    title = title.replace(/^(?:(?:عايزه|عايز|نفسي|لازم|محتاجه|محتاج|اريد|أريد|ابغي|أبغى|بدي)\s+(?:ان\s+|أن\s+)?)+/i, '').trim();
  } else {
    title = title
      .replace(/^(?:(?:i want to|i wanna|i need to|i gotta|i have to|i should|i must|gonna|going to)\s+)+/i, '')
      .replace(/(?:^|\s)(?:for|of|a|an|to|in)(?=\s|$)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (!title) {
    const useAr = isArabicText || uiLang === 'ar';
    if (kind === 'count' && (unit === 'كوب' || unit === 'cup' || unit === 'لتر' || unit === 'liter' || unit === 'مل' || unit === 'mL')) {
      title = useAr ? 'شرب الماء' : 'Drink water';
    } else if (kind === 'count' && (unit === 'صفحة' || unit === 'page')) {
      title = useAr ? 'قراءة' : 'Reading';
    } else if (kind === 'time') {
      title = useAr ? 'وقت مخصّص' : 'Dedicated time';
    } else {
      title = rawStr;
    }
  }

  const nn = normText(title);
  if (/^(اشرب|شرب)\s*(ماء|مياه|ميه)?$/.test(nn) || nn === 'ماء' || nn === 'مياه') title = 'شرب الماء';
  if (/^drink\s*(water)?$/.test(nn) || nn === 'water') title = 'Drink water';

  const special = detectSpecialIntent(rawStr, text);
  const cat = special.intent.startsWith('expense') ? 'money' : categorizeText(rawStr);

  // NOTE: ZERO silent clamping! (BD-15: 8000 steps -> 8000, 10000 -> 10000, 11 hours -> 660 min)
  return {
    t: title,
    cat,
    kind,
    target,
    unit,
    time,
    raw: rawStr,
    normalizedText: text,
    canonical,
    display: canonical ? { value: canonical.displayValue, unit: canonical.displayUnit } : null,
    needsConfirmation: needsConfirmation || Boolean(special.expense?.needsCurrencyConfirmation),
    candidates,
    detectedDialect: dialectInfo.detectedDialect,
    replyLocale: dialectInfo.replyLocale,
    codeSwitching: dialectInfo.codeSwitching,
    intent: special.intent,
    negated: special.negated,
    expense: special.expense
  };
}

/**
 * Backwards-compatible multi-clause quick input parser.
 * Splits normalized clauses first so "Walk 10,000 steps" stays 1 item while
 * "قراءة 20 صفحة، مشي 30 دقيقة" splits into 2 items (BD-15).
 * @param {unknown} raw
 * @param {string} [uiLang='ar']
 * @returns {ParsedSmartTask[]}
 */
export function parseQuickInput(raw, uiLang = 'ar') {
  return splitInputClauses(raw)
    .map((clause) => parseSmartTask(clause, uiLang))
    .filter(/** @returns {item is ParsedSmartTask} */ (item) => item !== null);
}

const LEX = /** @type {Record<string, string[]>} */ ({
  tired: ['تعب', 'مرهق', 'منهك', 'ارهاق', 'نعسان', 'مش قادر', 'خلصان', 'مفيش طاقه', 'هلكان', 'مصدع', 'صداع', 'tired', 'exhausted', 'worn out', 'drained', 'sleepy', 'burnt out', 'no energy', 'headache', 'knackered'],
  stress: ['ضغط', 'متوتر', 'قلق', 'خوف', 'خايف', 'توتر', 'مضغوط', 'مخنوق', 'متلخبط', 'مرتبك', 'stressed', 'anxious', 'worried', 'scared', 'afraid', 'tense', 'pressured', 'overwhelmed'],
  exam: ['امتحان', 'اختبار', 'كويز', 'فاينال', 'ميدتيرم', 'تسليم', 'ديدلاين', 'exam', 'test', 'quiz', 'final', 'midterm', 'submission', 'deadline'],
  lazy: ['كسل', 'زهق', 'زهقان', 'مفيش مزاج', 'مماطل', 'تسويف', 'مش مركز', 'تشتت', 'موبايل', 'lazy', 'bored', 'no mood', 'procrastinating', 'unfocused', 'distracted'],
  happy: ['مبسوط', 'سعيد', 'فخور', 'فرحان', 'جميل', 'رائع', 'حماس', 'متحمس', 'مرتاح', 'انجزت', 'ممتاز', 'الحمدلله', 'happy', 'proud', 'glad', 'great', 'excited', 'motivated', 'relaxed', 'thankful'],
  sad: ['حزين', 'زعلان', 'مكتئب', 'وحيد', 'بكيت', 'مضايق', 'محبط', 'احباط', 'يأس', 'ياس', 'sad', 'upset', 'depressed', 'lonely', 'cried', 'frustrated', 'disappointed', 'hopeless', 'down'],
  sick: ['مريض', 'مرض', 'برد', 'حراره', 'عيان', 'وجع', 'الم', 'مغص', 'انفلونزا', 'دوخه', 'sick', 'ill', 'cold', 'fever', 'unwell', 'ache', 'pain', 'cramps', 'flu', 'dizzy'],
  crisis: ['انتحار', 'اموت', 'اقتل نفسي', 'اذي نفسي', 'اوذي نفسي', 'ايذاء نفسي', 'انهي حياتي', 'مش عايزه اعيش', 'مش عايز اعيش', 'اتخلص من حياتي', 'كرهت حياتي', 'نفسي اختفي', 'suicide', 'suicidal', 'kill myself', 'want to die', 'hurt myself', 'self harm', 'selfharm', 'dont want to live', 'end my life', 'hate my life', 'want to disappear', 'no reason to live']
});

const LEX_N = Object.fromEntries(
  Object.entries(LEX).map(([k, list]) => [k, list.map(normText)])
);

// Words that must match whole word boundaries (never inside "paint", "painting", "testimonial", "مدرسة", etc.)
const EXACT_WORDS = new Set(['الم', 'برد', 'مرض', 'down', 'ill', 'cold', 'pain', 'test', 'sad', 'exam', 'ache', 'tired']);

// Negation tokens checked in a window BEFORE the matched keyword (up to 3 words in the same clause)
const NEGATION_TOKENS = new Set([
  'مش', 'مو', 'ما', 'ليس', 'ليست', 'لست', 'غير', 'بلا', 'بدون', 'مب', 'لا',
  'مفيش', 'معدتش', 'مبقتش', 'ابدا', 'ماهو', 'ماهي',
  'not', 'no', 'never', 'hardly', 'barely', 'scarcely', 'neither', 'nor', 'without',
  'dont', 'doesnt', 'didnt', 'cant', 'couldnt', 'wouldnt', 'shouldnt', 'wont',
  'isnt', 'arent', 'wasnt', 'werent', 'aint',
  'msh', 'mesh', 'mosh', 'mafish', 'mafeesh'
]);

const NEGATION_PHRASES = [
  'no longer', 'not really', 'not feeling', 'مش حاسس', 'مش حاسه', 'ما عدت', 'ما بقيت', 'ما عاد', 'عمري ما', 'free of'
];

// Keywords that inherently contain negation as part of their idiomatic meaning (must NOT self-negate!)
const INHERENT_NEG_KW = new Set([
  'مش قادر', 'مفيش طاقه', 'مفيش مزاج', 'مش مركز',
  'مش عايزه اعيش', 'مش عايز اعيش',
  'no energy', 'no mood', 'dont want to live', 'no reason to live'
]);

// Reported/quoted speech markers (X08: never auto-store mood inferred from quotes)
const REPORTED_SPEECH_RE = /(?:["“”«»]|قالت\s*:?|قال\s*:?|تقول\s*:?|بيقول\s*:?|she said|he said|they said|friend said|quoted)/i;

// Arabic prefixes allowed before Arabic mood roots
const AR_PREFIX_RE = /^(?:ال|و|وال|بال|لل|فال|ف|ب|م|مت)?/;

// Precompiled per-keyword matchers (zero `new RegExp` inside detectMood hot loops!)
/** @type {Map<string, { isPhrase: boolean, isAscii: boolean, freeHyphenRe: RegExp | null, asciiInflectRe: RegExp | null, arExactRe: RegExp | null }>} */
const KW_MATCHERS = new Map();
for (const words of Object.values(LEX_N)) {
  for (const kw of words) {
    if (KW_MATCHERS.has(kw)) continue;
    const isPhrase = kw.includes(' ');
    const isAscii = /^[a-z0-9]+$/.test(kw);
    const escKw = escapeRegex(kw);
    KW_MATCHERS.set(kw, {
      isPhrase,
      isAscii,
      freeHyphenRe: isPhrase ? null : new RegExp(`(?:^|\\s)${escKw}-free(?:\\s|$)`, 'i'),
      asciiInflectRe: !isPhrase && isAscii && !EXACT_WORDS.has(kw) ? new RegExp(`^${escKw}(?:s|ed|ing|er|ness|ly|ful)?$`) : null,
      arExactRe: !isPhrase && !isAscii && EXACT_WORDS.has(kw) ? new RegExp(`^(?:ال|و|وال|ب|بال|ف|فال)?${escKw}$`) : null
    });
  }
}

/**
 * Split text into clause segments at punctuation or adversative conjunctions so
 * "I am not sad, I am happy" and "مش تعبانة بس متوترة" scope negation properly.
 * Strictly O(n) linear scan.
 * @param {string} raw
 * @returns {string[]}
 */
function splitMoodClauses(raw) {
  return splitOnDelimitersAndWords(normText(raw), MOOD_DELIMS, MOOD_CONJ);
}

/**
 * Check if a token matches a lexicon keyword safely using precompiled regexes.
 * @param {string} clause
 * @param {string} rawClauseWithHyphens
 * @param {string[]} tokens
 * @param {string} kw
 * @returns {{ matched: boolean, negated: boolean }}
 */
function matchKeywordInClause(clause, rawClauseWithHyphens, tokens, kw) {
  const meta = KW_MATCHERS.get(kw);
  const isPhrase = meta ? meta.isPhrase : kw.includes(' ');

  if (isPhrase) {
    const idx = clause.indexOf(kw);
    if (idx === -1) return { matched: false, negated: false };
    const beforeChar = idx === 0 ? ' ' : clause[idx - 1] || ' ';
    const afterChar = clause[idx + kw.length] || ' ';
    if (!/\s/.test(beforeChar) || (afterChar && !/\s/.test(afterChar))) {
      return { matched: false, negated: false };
    }
    if (INHERENT_NEG_KW.has(kw)) {
      return { matched: true, negated: false };
    }
    const prefixText = clause.slice(0, idx).trim();
    const prevTokens = prefixText ? prefixText.split(' ') : [];
    const window = prevTokens.slice(-3);
    const windowJoined = window.join(' ');
    const isNeg = window.some((tok) => NEGATION_TOKENS.has(tok))
      || NEGATION_PHRASES.some((ph) => windowJoined.includes(ph));
    return { matched: true, negated: isNeg };
  }

  // Exclude "<kw>-free" constructions (e.g. "deadline-free weekend") without dynamic RegExp compilation
  if (rawClauseWithHyphens.includes('-free') && meta?.freeHyphenRe?.test(rawClauseWithHyphens)) {
    return { matched: true, negated: true };
  }

  const isAscii = meta ? meta.isAscii : /^[a-z0-9]+$/.test(kw);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i] || '';
    let hit = false;
    if (isAscii) {
      if (EXACT_WORDS.has(kw)) {
        hit = tok === kw;
      } else {
        hit = tok === kw || Boolean(meta?.asciiInflectRe?.test(tok));
        if (kw === 'pain' && (tok === 'paint' || tok === 'painting' || tok === 'painter' || tok === 'paints')) {
          hit = false;
        }
        if (kw === 'test' && (tok === 'testimonial' || tok === 'testimonials' || tok === 'testify')) {
          hit = false;
        }
      }
    } else if (EXACT_WORDS.has(kw)) {
      hit = tok === kw || Boolean(meta?.arExactRe?.test(tok));
    } else {
      const idx = tok.indexOf(kw);
      hit = idx !== -1 && AR_PREFIX_RE.test(tok.slice(0, idx));
    }

    if (!hit) continue;

    const window = tokens.slice(Math.max(0, i - 3), i);
    const windowJoined = window.join(' ');
    const isNeg = window.some((t) => NEGATION_TOKENS.has(t))
      || NEGATION_PHRASES.some((ph) => windowJoined.includes(ph));
    return { matched: true, negated: isNeg };
  }

  return { matched: false, negated: false };
}

/**
 * Full negation-aware mood detection (X08).
 * Distinguishes negated moods ("أنا مش تعبانة", "I am not happy") from asserted moods,
 * detects reported speech, and marks `autoStoreAllowed: false` so a single inference never auto-saves.
 * @param {unknown} text
 * @returns {MoodDetectionResult}
 */
export function detectMood(text) {
  const raw = String(text ?? '').replace(BIDI_MARKS_RE, '');
  const reportedSpeech = REPORTED_SPEECH_RE.test(raw);
  const rawLower = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/['’`]/g, '')
    .toLowerCase();

  // Preserve hyphens inside hyphenated words like "deadline-free" while splitting clauses in O(n)
  const rawClauses = splitOnDelimitersAndWords(rawLower, MOOD_DELIMS, MOOD_CONJ)
    .map((c) => c.replace(/\s+/g, ' '));
  const normClauses = splitMoodClauses(raw);

  /** @type {Record<string, string[]>} */
  const matches = {};
  /** @type {Record<string, string[]>} */
  const negatedMatches = {};
  for (const k of Object.keys(LEX_N)) {
    matches[k] = [];
    negatedMatches[k] = [];
  }

  for (let ci = 0; ci < normClauses.length; ci++) {
    const clause = (normClauses[ci] || '').replace(/[^\u0600-\u06FFa-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const rawHyp = (rawClauses[ci] || '').replace(/[^\u0600-\u06FFa-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clause) continue;
    const tokens = clause.split(' ').filter(Boolean);

    for (const [mood, words] of Object.entries(LEX_N)) {
      const mArr = matches[mood];
      const nArr = negatedMatches[mood];
      if (!mArr || !nArr) continue;
      for (const kw of words) {
        const res = matchKeywordInClause(clause, rawHyp, tokens, kw);
        if (!res.matched) continue;
        if (res.negated) {
          if (!nArr.includes(kw)) nArr.push(kw);
        } else {
          if (!mArr.includes(kw)) mArr.push(kw);
        }
      }
    }
  }

  const moods = Object.keys(matches).filter((k) => (matches[k]?.length || 0) > 0);
  const negatedMoods = Object.keys(negatedMatches).filter((k) => (negatedMatches[k]?.length || 0) > 0);
  const primaryMood = moods.includes('crisis') ? 'crisis' : (moods[0] || null);
  const confidence = moods.length > 0 ? (reportedSpeech ? 0.35 : 0.72) : 0;

  return {
    moods,
    negatedMoods,
    primaryMood,
    confidence,
    reportedSpeech,
    autoStoreAllowed: false, // X08: never store mood from a single automatic inference
    needsUserConfirmation: moods.length > 0,
    matches,
    negatedMatches
  };
}

/**
 * Backwards-compatible `readFeelings(text)` returning `{ tired: [], stress: [], ... }`
 * with X08 negation windows & word-boundary guards applied!
 * @param {unknown} text
 * @returns {Record<string, string[]>}
 */
export function readFeelingsSafe(text) {
  return detectMood(text).matches;
}
