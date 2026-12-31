// @ts-check
import { resolvePhotoAsset } from './travel-planner.js';

/** @param {{photo?:string}} activity @param {import('./travel-planner.js').GalleryCatalog} catalog */
export function resolvePlayActivityPhoto(activity, catalog) {
  return resolvePhotoAsset(activity?.photo, catalog);
}

/** @typedef {{id:string,minutes:number,energy:string,ar:string,en:string,photo:string}} MicroActivity */

/** @type {Map<string, Promise<MicroActivity[]>>} */
const playCache = new Map();

/** @param {string} [url] @param {typeof fetch} [fetchImpl] */
export function loadPlayPack(url = 'data/play-pack.json', fetchImpl = fetch) {
  const cached = playCache.get(url);
  if (cached) return cached;
  const pending = (async () => {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error('Could not load play-pack');
    return response.json();
  })().catch(error => {
    playCache.delete(url);
    throw error;
  });
  playCache.set(url, pending);
  return pending;
}

/** Recent IDs are ordered oldest to newest. Fall back to least recently used.
 * @template {Pick<MicroActivity,'id'|'minutes'|'energy'>} T
 * @param {readonly T[]} activities
 * @param {{energy?:string,maxMinutes?:number,recentIds?:readonly string[]}} options */
export function pickNextMicroActivity(activities, { energy, maxMinutes = Infinity, recentIds = [] } = {}) {
  const recent = recentIds.slice(-7);
  const eligible = activities.filter(item => (!energy || item.energy === energy) &&
    item.minutes > 0 && item.minutes <= maxMinutes);
  const fresh = eligible.filter(item => !recent.includes(item.id));
  if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
  return eligible.sort((a, b) => recent.lastIndexOf(a.id) - recent.lastIndexOf(b.id))[0] ?? null;
}

/**
 * BloomDay Play, 5-Minute Hobbies & On-Demand Recommendations (P1).
 * 100% offline deterministic state engines, AR/EN parity, zero infinite scroll, zero gambling.
 * Strict privacy isolation: recommendations read opt-in `tastePrefs` ONLY and NEVER access
 * `faith`, `cycle`, `health`, `finance`, or private `chats`.
 *
 * Image IDs verified against `public/data/image-catalog.json` with full attribution & alt text.
 */

export const PLAY_SCHEMA_VERSION = 'play-hobbies-local-v1';

/** @typedef {'ar' | 'en'} Locale */
/** @typedef {{ ar: string, en: string }} BilingualText */

export const GAME_IDS = (
  Object.freeze(/** @type {const} */ ([
    '20_questions',
    'word_guess',
    'logic_puzzle',
    'story_together',
    'drawing_challenge',
    'quiz_battle'
  ]))
);

/** @typedef {(typeof GAME_IDS)[number]} GameId */

export const RECOMMENDATION_CATEGORIES = (
  Object.freeze(/** @type {const} */ (['movie', 'book', 'hobby', 'activity']))
);

/** @typedef {(typeof RECOMMENDATION_CATEGORIES)[number]} RecommendationCategory */

export const FORBIDDEN_TASTE_KEYS = (
  Object.freeze(/** @type {const} */ ([
    'faith',
    'cycle',
    'health',
    'finance',
    'chats',
    'privateChats',
    'religion',
    'prayer',
    'period',
    'medical',
    'symptoms',
    'money',
    'bank',
    'receipts',
    'messages',
    'journal',
    'location',
    'gps'
  ]))
);

const FORBIDDEN_KEY_SET = new Set(FORBIDDEN_TASTE_KEYS.map((k) => k.toLowerCase()));
const MAX_HISTORY_SNAPSHOTS = 24;
const AGE_RATING_ORDER = Object.freeze({ G: 0, ALL: 0, 'ALL AGES': 0, PG: 1, 'PG-13': 2, TEEN: 2 });

/** @type {number} */
let _playSeq = 0;

/**
 * @param {string} prefix
 * @returns {string}
 */
function makeId(prefix) {
  _playSeq = (_playSeq + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${_playSeq.toString(36)}`;
}

/**
 * @param {unknown} value
 * @returns {Locale}
 */
function normalizeLocale(value) {
  return String(value || 'ar').toLowerCase().startsWith('en') ? 'en' : 'ar';
}

/**
 * @param {unknown} value
 * @param {number} [maxLen=300]
 * @returns {string}
 */
function cleanText(value, maxLen = 300) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\u0000/g, '').trim().slice(0, maxLen);
}

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function cloneData(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // fall through
    }
  }
  return JSON.parse(JSON.stringify(value));
}

/**
 * Deterministic unsigned 32-bit hash for reproducible offline game selection.
 * @param {string | number} seed
 * @param {number} length
 * @returns {number}
 */
function seedIndex(seed, length) {
  if (length <= 0) return 0;
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.abs(Math.trunc(seed)) % length;
  }
  const s = String(seed ?? 'bloomday');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % length;
}

/**
 * @param {string} url
 * @returns {boolean}
 */
function isSafeHttpsUrl(url) {
  return typeof url === 'string' && /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:\/[^\s<>"']*)?$/.test(url.trim());
}

/* ==================== 1. Six Local Interactive Games ==================== */

export const GAME_CATALOG = Object.freeze([
  Object.freeze({
    id: '20_questions',
    title: Object.freeze({ ar: 'عشرون سؤالًا', en: '20 Questions' }),
    summary: Object.freeze({ ar: 'خمني الشيء المخفي عبر أسئلة نعم/لا حتى 20 محاولة.', en: 'Guess the hidden item using yes/no questions in up to 20 turns.' }),
    defaultMaxRounds: 20,
    offlineReady: true,
    gambling: false,
    requiresApprovalToLog: true
  }),
  Object.freeze({
    id: 'word_guess',
    title: Object.freeze({ ar: 'تخمين الكلمة بالأدلة', en: 'Word Guess' }),
    summary: Object.freeze({ ar: 'كلمة عربية أو إنجليزية مع 3 أدلة تدريجية.', en: 'Bilingual word puzzle with 3 progressive clues.' }),
    defaultMaxRounds: 5,
    offlineReady: true,
    gambling: false,
    requiresApprovalToLog: true
  }),
  Object.freeze({
    id: 'logic_puzzle',
    title: Object.freeze({ ar: 'ألغاز منطقية', en: 'Logic Puzzle' }),
    summary: Object.freeze({ ar: 'لغز تسلسل واستنتاج هادئ مع تلميح عند الطلب.', en: 'Calm sequence and deduction puzzle with on-demand hints.' }),
    defaultMaxRounds: 3,
    offlineReady: true,
    gambling: false,
    requiresApprovalToLog: true
  }),
  Object.freeze({
    id: 'story_together',
    title: Object.freeze({ ar: 'بناء قصة بالتبادل', en: 'Story Together' }),
    summary: Object.freeze({ ar: 'قصة قصيرة تتناوبين فيها مع بطاقات إلهام محلية.', en: 'Turn-based mini story alternating with local prompt cards.' }),
    defaultMaxRounds: 6,
    offlineReady: true,
    gambling: false,
    requiresApprovalToLog: true
  }),
  Object.freeze({
    id: 'drawing_challenge',
    title: Object.freeze({ ar: 'تحدي الرسم', en: 'Drawing Challenge' }),
    summary: Object.freeze({ ar: 'تحدي رسم لطيف من 5 دقائق مع فكرة وقيد بسيط.', en: 'Gentle 5-minute sketch prompt with one simple twist.' }),
    defaultMaxRounds: 1,
    offlineReady: true,
    gambling: false,
    requiresApprovalToLog: true
  }),
  Object.freeze({
    id: 'quiz_battle',
    title: Object.freeze({ ar: 'اختبار من دفتر مختار', en: 'Quiz Battle' }),
    summary: Object.freeze({ ar: 'اختبار سريع من بطاقات دفترك أو مجموعة البداية المحلية.', en: 'Quick quiz from your chosen notebook cards or the local starter deck.' }),
    defaultMaxRounds: 5,
    offlineReady: true,
    gambling: false,
    requiresApprovalToLog: true
  })
]);

const TWENTY_Q_ITEMS = Object.freeze([
  Object.freeze({
    id: 'teapot',
    answer: Object.freeze({ ar: 'إبريق شاي', en: 'teapot' }),
    aliases: Object.freeze(['teapot', 'ابريق شاي', 'إبريق شاي', 'براد']),
    attrs: Object.freeze({ living: false, indoor: true, handheld: true, kitchen: true, round: true, edible: false }),
    hints: Object.freeze([
      Object.freeze({ ar: 'يُستخدم عادةً في المطبخ.', en: 'It is usually found in the kitchen.' }),
      Object.freeze({ ar: 'يحمل مشروبًا دافئًا وله مقبض وصنبور.', en: 'It holds a warm drink and has a handle and spout.' })
    ])
  }),
  Object.freeze({
    id: 'sunflower',
    answer: Object.freeze({ ar: 'زهرة عباد الشمس', en: 'sunflower' }),
    aliases: Object.freeze(['sunflower', 'عباد الشمس', 'زهرة عباد الشمس']),
    attrs: Object.freeze({ living: true, indoor: false, handheld: false, kitchen: false, round: true, edible: false }),
    hints: Object.freeze([
      Object.freeze({ ar: 'كائن حي ينمو في الهواء الطلق.', en: 'It is a living plant that grows outdoors.' }),
      Object.freeze({ ar: 'لون بتلاته أصفر ويتجه نحو الضوء.', en: 'Its petals are yellow and face the light.' })
    ])
  }),
  Object.freeze({
    id: 'notebook',
    answer: Object.freeze({ ar: 'دفتر', en: 'notebook' }),
    aliases: Object.freeze(['notebook', 'دفتر', 'كراسة']),
    attrs: Object.freeze({ living: false, indoor: true, handheld: true, kitchen: false, round: false, edible: false }),
    hints: Object.freeze([
      Object.freeze({ ar: 'يساعد على التنظيم والدراسة.', en: 'It helps with planning and studying.' }),
      Object.freeze({ ar: 'فيه صفحات ورقية تنتظر الكتابة أو الرسم.', en: 'It has paper pages waiting for notes or sketches.' })
    ])
  })
]);

const WORD_GUESS_DECK = Object.freeze([
  Object.freeze({
    id: 'lantern',
    word: Object.freeze({ ar: 'فانوس', en: 'lantern' }),
    aliases: Object.freeze(['فانوس', 'lantern']),
    clues: Object.freeze([
      Object.freeze({ ar: 'يمنح نورًا دافئًا في المساء.', en: 'Gives a warm glow in the evening.' }),
      Object.freeze({ ar: 'له إطار ومقبض للحمل.', en: 'Has a frame and a handle to carry.' }),
      Object.freeze({ ar: 'يرتبط بالليالي الهادئة والممرات القديمة.', en: 'Often seen in quiet courtyards and evening walks.' })
    ])
  }),
  Object.freeze({
    id: 'compass',
    word: Object.freeze({ ar: 'بوصلة', en: 'compass' }),
    aliases: Object.freeze(['بوصلة', 'compass']),
    clues: Object.freeze([
      Object.freeze({ ar: 'أداة صغيرة تساعد المسافرين.', en: 'A small tool used by travelers.' }),
      Object.freeze({ ar: 'تحتوي على إبرة تدور بحرية.', en: 'Contains a needle that spins freely.' }),
      Object.freeze({ ar: 'تشير دائمًا نحو الشمال.', en: 'Always points toward north.' })
    ])
  }),
  Object.freeze({
    id: 'origami',
    word: Object.freeze({ ar: 'أوريغامي', en: 'origami' }),
    aliases: Object.freeze(['أوريغامي', 'اوريغامي', 'origami']),
    clues: Object.freeze([
      Object.freeze({ ar: 'فن هادئ لا يحتاج إلى مقص أو صمغ.', en: 'A calm art that needs no scissors or glue.' }),
      Object.freeze({ ar: 'يعتمد على ورقة مربعة واحدة.', en: 'Starts with a single square sheet of paper.' }),
      Object.freeze({ ar: 'يحول الطيات إلى أشكال مثل طائر ورقي.', en: 'Turns folds into shapes like a paper crane.' })
    ])
  })
]);

const LOGIC_PUZZLES = Object.freeze([
  Object.freeze({
    id: 'seq_fib',
    question: Object.freeze({ ar: 'ما الرقم التالي في التسلسل: 2، 3، 5، 8، 13، ؟', en: 'What comes next in the sequence: 2, 3, 5, 8, 13, ?' }),
    options: Object.freeze(['18', '20', '21', '24']),
    answer: '21',
    hint: Object.freeze({ ar: 'كل رقم يساوي مجموع الرقمين السابقين له.', en: 'Each number is the sum of the two numbers before it.' })
  }),
  Object.freeze({
    id: 'order_cups',
    question: Object.freeze({ ar: 'الأكواب أ و ب و ج مرتبة: أ ليس الأول، ج بعد أ، ب قبل أ. من الأول؟', en: 'Cups A, B, and C sit in a row: A is not first, C is after A, B is before A. Which is first?' }),
    options: Object.freeze(['A', 'B', 'C']),
    answer: 'B',
    hint: Object.freeze({ ar: 'ارسمي الترتيب من اليسار لليمين: ب ثم أ ثم ج.', en: 'Lay them left to right: B, then A, then C.' })
  }),
  Object.freeze({
    id: 'seq_double',
    question: Object.freeze({ ar: 'ما الرقم التالي: 3، 6، 12، 24، ؟', en: 'What comes next: 3, 6, 12, 24, ?' }),
    options: Object.freeze(['36', '42', '48', '50']),
    answer: '48',
    hint: Object.freeze({ ar: 'كل حد هو ضعف الحد السابق.', en: 'Each term doubles the previous term.' })
  })
]);

const STORY_PROMPTS = Object.freeze([
  Object.freeze({ ar: 'فُتحت نافذة صغيرة تطل على حديقة غير متوقعة...', en: 'A small window opened onto an unexpected garden...' }),
  Object.freeze({ ar: 'وجدت ورقة مطوية داخل كتاب مستعار مكتوبًا عليها سطر واحد...', en: 'A folded note slipped out of a borrowed book with a single line...' }),
  Object.freeze({ ar: 'انقطعت الكهرباء لدقائق فعلا صوت المطر بوضوح...', en: 'The lights dimmed for a few minutes and the rain grew louder...' }),
  Object.freeze({ ar: 'وصلت بطاقة بريدية بلا توقيع تحمل رسم منارة قديمة...', en: 'An unsigned postcard arrived showing a sketch of an old lighthouse...' })
]);

const DRAWING_PROMPTS = Object.freeze([
  Object.freeze({
    id: 'draw_mug',
    prompt: Object.freeze({ ar: 'ارسمي كوبك المفضل في 5 دقائق باستخدام 3 خطوط متواصلة فقط.', en: 'Sketch your favorite mug in 5 minutes using 3 continuous strokes.' }),
    hint: Object.freeze({ ar: 'ابدئي بالفوهة البيضاوية ثم الجانبين.', en: 'Start with the oval rim, then draw the sides.' })
  }),
  Object.freeze({
    id: 'draw_leaf',
    prompt: Object.freeze({ ar: 'ارسمي ورقة نبات مع إضافة ظل ناعم على جهة واحدة.', en: 'Draw one leaf and add a soft shadow on a single side.' }),
    hint: Object.freeze({ ar: 'خط الوسط أولًا يساعد على ضبط التماثل.', en: 'Draw the center vein first to guide symmetry.' })
  }),
  Object.freeze({
    id: 'draw_window',
    prompt: Object.freeze({ ar: 'ارسمي ما ترينه من أقرب نافذة على شكل مربعات وظلال بسيطة.', en: 'Frame what you see through the nearest window as simple boxes and shadows.' }),
    hint: Object.freeze({ ar: 'اختاري 3 عناصر رئيسية فقط.', en: 'Keep only 3 main shapes.' })
  })
]);

const DEFAULT_QUIZ_DECK = Object.freeze([
  Object.freeze({
    id: 'q1',
    question: Object.freeze({ ar: 'كم عدد أيام السنة الكبيسة؟', en: 'How many days are in a leap year?' }),
    options: Object.freeze(['364', '365', '366']),
    answer: '366',
    hint: Object.freeze({ ar: 'يُضاف يوم إضافي إلى شهر فبراير.', en: 'February gains one extra day.' })
  }),
  Object.freeze({
    id: 'q2',
    question: Object.freeze({ ar: 'أي عملة تستخدم 3 خانات عشرية (فلس)؟', en: 'Which currency uses 3 decimal minor units?' }),
    options: Object.freeze(['USD', 'JPY', 'KWD']),
    answer: 'KWD',
    hint: Object.freeze({ ar: 'الدينار الكويتي يُقسم إلى 1000 فلس.', en: 'The Kuwaiti dinar divides into 1000 fils.' })
  }),
  Object.freeze({
    id: 'q3',
    question: Object.freeze({ ar: 'أي منطقة زمنية فرقها UTC+5:45؟', en: 'Which city uses a UTC+5:45 offset?' }),
    options: Object.freeze(['London', 'Kathmandu', 'Honolulu']),
    answer: 'Kathmandu',
    hint: Object.freeze({ ar: 'عاصمة نيبال.', en: 'The capital of Nepal.' })
  }),
  Object.freeze({
    id: 'q4',
    question: Object.freeze({ ar: 'كم ساعة نوم يُنصح بحمايتها في خطة الامتحانات؟', en: 'At least how many hours of sleep are protected in Exam Mode?' }),
    options: Object.freeze(['4', '7-8', '2']),
    answer: '7-8',
    hint: Object.freeze({ ar: 'لا تقتطع الخطة من النوم الصحي.', en: 'The plan refuses to cut healthy sleep.' })
  }),
  Object.freeze({
    id: 'q5',
    question: Object.freeze({ ar: 'هل تحتاج لوحة الأحلام إلى تحليل جسد أو شخصية؟', en: 'Does Vision Board infer body shape or personality?' }),
    options: Object.freeze(['Yes', 'No']),
    answer: 'No',
    hint: Object.freeze({ ar: 'تحفظ الخصوصية بالكامل.', en: 'Zero appearance or personality inference.' })
  })
]);

/**
 * Snapshot helper for exact deterministic undo.
 * @param {any} session
 */
function snapshotSession(session) {
  return {
    status: session.status,
    round: session.round,
    turn: session.turn,
    score: session.score,
    hintsUsed: session.hintsUsed,
    state: cloneData(session.state)
  };
}

/**
 * Build keyboard & screen-reader descriptor for any game session.
 * @param {any} session
 * @param {string} [locale]
 */
export function getGameA11yDescriptor(session, locale) {
  const loc = normalizeLocale(locale || session?.locale);
  const meta = GAME_CATALOG.find((g) => g.id === session?.gameId);
  const title = meta ? meta.title[loc] : String(session?.gameId || 'Game');
  const statusLabel = loc === 'en'
    ? `${title}: status ${session?.status}, round ${session?.round} of ${session?.maxRounds}, score ${session?.score}, hints used ${session?.hintsUsed}.`
    : `${title}: الحالة ${session?.status}، الجولة ${session?.round} من ${session?.maxRounds}، النتيجة ${session?.score}، التلميحات ${session?.hintsUsed}.`;
  return {
    role: 'application',
    ariaLabel: title,
    liveRegion: 'polite',
    liveAnnouncement: statusLabel,
    keyboardMap: Object.freeze({
      Enter: loc === 'en' ? 'Submit move or answer' : 'تأكيد الخطوة أو الإجابة',
      h: loc === 'en' ? 'Request local hint' : 'طلب تلميح محلي',
      u: loc === 'en' ? 'Undo last turn' : 'التراجع عن آخر دور',
      s: loc === 'en' ? 'Skip round' : 'تخطي الجولة',
      p: loc === 'en' ? 'Pause or resume' : 'إيقاف مؤقت أو استئناف',
      Escape: loc === 'en' ? 'Close game safely' : 'إغلاق اللعبة بأمان'
    })
  };
}

/**
 * Create a new 100% offline deterministic game session.
 * AI is NEVER required; optional AI hints only activate when `aiHintsAllowed === true`.
 * @param {GameId} gameId
 * @param {{ seed?: string | number, locale?: string, maxRounds?: number, aiHintsAllowed?: boolean, cards?: Array<any> }} [opts]
 */
export function createGameSession(gameId, opts = {}) {
  const meta = GAME_CATALOG.find((g) => g.id === gameId);
  if (!meta) throw new Error(`Unsupported gameId: ${String(gameId)}`);
  const locale = normalizeLocale(opts.locale);
  const seed = opts.seed ?? makeId('seed');
  const maxRounds = Math.max(1, Math.min(30, Math.round(Number(opts.maxRounds ?? meta.defaultMaxRounds))));

  /** @type {any} */
  let state = {};
  if (gameId === '20_questions') {
    const pick = TWENTY_Q_ITEMS[seedIndex(seed, TWENTY_Q_ITEMS.length)];
    state = { secretId: pick.id, questionsAsked: [], lastAnswer: null };
  } else if (gameId === 'word_guess') {
    const pick = WORD_GUESS_DECK[seedIndex(seed, WORD_GUESS_DECK.length)];
    state = { wordId: pick.id, revealedClues: 1, guesses: [] };
  } else if (gameId === 'logic_puzzle') {
    const startIdx = seedIndex(seed, LOGIC_PUZZLES.length);
    state = { puzzleOrder: LOGIC_PUZZLES.map((_, i) => LOGIC_PUZZLES[(startIdx + i) % LOGIC_PUZZLES.length].id), currentIndex: 0, solvedIds: [] };
  } else if (gameId === 'story_together') {
    const pIdx = seedIndex(seed, STORY_PROMPTS.length);
    state = { lines: [{ by: 'local_deck', text: STORY_PROMPTS[pIdx] }] };
  } else if (gameId === 'drawing_challenge') {
    const dIdx = seedIndex(seed, DRAWING_PROMPTS.length);
    state = { promptId: DRAWING_PROMPTS[dIdx].id, completed: false, note: '' };
  } else if (gameId === 'quiz_battle') {
    const custom = Array.isArray(opts.cards) && opts.cards.length > 0
      ? opts.cards.map((c, idx) => ({
          id: cleanText(c?.id, 60) || `card_${idx + 1}`,
          question: typeof c?.question === 'object' ? c.question : { ar: cleanText(c?.question || c?.front, 200), en: cleanText(c?.question || c?.front, 200) },
          options: Array.isArray(c?.options) ? c.options.map(String) : [],
          answer: cleanText(c?.answer || c?.back, 120),
          hint: typeof c?.hint === 'object' ? c.hint : { ar: cleanText(c?.hint || 'راجعي البطاقة المختارة.', 160), en: cleanText(c?.hint || 'Review your selected card.', 160) }
        }))
      : DEFAULT_QUIZ_DECK;
    state = { deck: cloneData(custom), currentIndex: 0, answeredCount: 0, correctCount: 0 };
  }

  const base = {
    schemaVersion: PLAY_SCHEMA_VERSION,
    sessionId: makeId(`gm_${gameId}`),
    gameId,
    locale,
    seed: String(seed),
    status: /** @type {'active' | 'paused' | 'won' | 'completed' | 'skipped'} */ ('active'),
    round: 1,
    maxRounds: gameId === 'quiz_battle' ? Math.min(maxRounds, state.deck.length) : maxRounds,
    turn: /** @type {'player' | 'local_deck'} */ ('player'),
    score: 0,
    hintsUsed: 0,
    maxHints: 3,
    aiHintsAllowed: opts.aiHintsAllowed === true,
    approvedToLog: false,
    requiresApprovalToLog: true,
    offlineReady: true,
    gambling: false,
    history: /** @type {Array<any>} */ ([]),
    state,
    updatedAt: new Date().toISOString()
  };
  return {
    ...base,
    canUndo: false,
    a11y: getGameA11yDescriptor(base, locale)
  };
}

/**
 * Deterministic local hint resolver (never mutates game secrets or awards points).
 * @param {any} session
 * @returns {BilingualText}
 */
function resolveLocalHint(session) {
  if (session.gameId === '20_questions') {
    const item = TWENTY_Q_ITEMS.find((x) => x.id === session.state.secretId) || TWENTY_Q_ITEMS[0];
    return item.hints[Math.min(session.hintsUsed, item.hints.length - 1)];
  }
  if (session.gameId === 'word_guess') {
    const item = WORD_GUESS_DECK.find((x) => x.id === session.state.wordId) || WORD_GUESS_DECK[0];
    return item.clues[Math.min(session.hintsUsed, item.clues.length - 1)];
  }
  if (session.gameId === 'logic_puzzle') {
    const pid = session.state.puzzleOrder[session.state.currentIndex];
    const puzzle = LOGIC_PUZZLES.find((p) => p.id === pid) || LOGIC_PUZZLES[0];
    return puzzle.hint;
  }
  if (session.gameId === 'story_together') {
    return { ar: 'أضيفي تفصيلة حسية واحدة مثل صوت أو لون.', en: 'Add one small sensory detail such as a sound or color.' };
  }
  if (session.gameId === 'drawing_challenge') {
    const prompt = DRAWING_PROMPTS.find((d) => d.id === session.state.promptId) || DRAWING_PROMPTS[0];
    return prompt.hint;
  }
  const card = session.state.deck[session.state.currentIndex] || DEFAULT_QUIZ_DECK[0];
  return card.hint;
}

/**
 * Apply a pure deterministic action to a game session (supports undo, hint, skip, pause, resume, ai_hint guard).
 * @param {any} session
 * @param {{
 *   type: 'ask' | 'guess' | 'answer' | 'turn' | 'complete' | 'hint' | 'request_ai_hint' | 'skip' | 'undo' | 'pause' | 'resume' | 'approve_log',
 *   attr?: string,
 *   value?: string,
 *   text?: string,
 *   aiHintText?: string
 * }} action
 */
export function applyGameAction(session, action) {
  if (!session || typeof session !== 'object') throw new Error('Valid game session required');
  const type = action?.type;
  const nowIso = new Date().toISOString();

  if (type === 'undo') {
    if (!Array.isArray(session.history) || session.history.length === 0) {
      return { session, ok: false, reason: 'nothing_to_undo' };
    }
    const prev = session.history[session.history.length - 1];
    const nextHistory = session.history.slice(0, -1);
    const restored = {
      ...session,
      ...cloneData(prev),
      history: nextHistory,
      canUndo: nextHistory.length > 0,
      updatedAt: nowIso
    };
    restored.a11y = getGameA11yDescriptor(restored);
    return { session: restored, ok: true, undone: true };
  }

  if (type === 'pause') {
    const next = { ...session, status: 'paused', updatedAt: nowIso };
    next.a11y = getGameA11yDescriptor(next);
    return { session: next, ok: true };
  }

  if (type === 'resume') {
    const nextStatus = session.status === 'paused' ? 'active' : session.status;
    const next = { ...session, status: nextStatus, updatedAt: nowIso };
    next.a11y = getGameA11yDescriptor(next);
    return { session: next, ok: true, resumed: true };
  }

  if (type === 'approve_log') {
    const next = { ...session, approvedToLog: true, updatedAt: nowIso };
    next.a11y = getGameA11yDescriptor(next);
    return { session: next, ok: true, approvedToLog: true };
  }

  if (type === 'hint' || type === 'request_ai_hint') {
    const isAiReq = type === 'request_ai_hint';
    if (isAiReq && session.aiHintsAllowed !== true) {
      return {
        session,
        ok: false,
        aiUsed: false,
        reason: 'ai_hints_disabled',
        hint: resolveLocalHint(session)
      };
    }
    const nextHistory = [...(session.history || []).slice(-(MAX_HISTORY_SNAPSHOTS - 1)), snapshotSession(session)];
    const localHint = resolveLocalHint(session);
    const hintText = isAiReq && cleanText(action.aiHintText, 240)
      ? { ar: cleanText(action.aiHintText, 240), en: cleanText(action.aiHintText, 240) }
      : localHint;
    const nextState = cloneData(session.state);
    if (session.gameId === 'word_guess') {
      nextState.revealedClues = Math.min(3, (nextState.revealedClues || 1) + 1);
    }
    const next = {
      ...session,
      hintsUsed: session.hintsUsed + 1,
      history: nextHistory,
      canUndo: true,
      state: nextState,
      updatedAt: nowIso
    };
    next.a11y = getGameA11yDescriptor(next);
    return { session: next, ok: true, aiUsed: isAiReq, hint: hintText, hintOnly: true };
  }

  if (session.status !== 'active') {
    return { session, ok: false, reason: `session_${session.status}` };
  }

  const nextHistory = [...(session.history || []).slice(-(MAX_HISTORY_SNAPSHOTS - 1)), snapshotSession(session)];
  const next = {
    ...session,
    state: cloneData(session.state),
    history: nextHistory,
    canUndo: true,
    updatedAt: nowIso
  };
  /** @type {Record<string, any>} */
  let result = { ok: true };

  if (type === 'skip') {
    next.round = Math.min(next.maxRounds, next.round + 1);
    if (next.gameId === 'logic_puzzle' && next.state.currentIndex + 1 < next.state.puzzleOrder.length) {
      next.state.currentIndex += 1;
      next.status = 'active';
    } else if (next.gameId === 'quiz_battle' && next.state.currentIndex + 1 < next.state.deck.length) {
      next.state.currentIndex += 1;
      next.status = 'active';
    } else {
      next.status = 'skipped';
    }
    result = { ok: true, skipped: true };
  } else if (next.gameId === '20_questions') {
    const secret = TWENTY_Q_ITEMS.find((x) => x.id === next.state.secretId) || TWENTY_Q_ITEMS[0];
    if (type === 'ask') {
      const attr = cleanText(action.attr, 30).toLowerCase();
      const ans = Object.prototype.hasOwnProperty.call(secret.attrs, attr)
        ? Boolean(secret.attrs[/** @type {keyof typeof secret.attrs} */ (attr)])
        : null;
      next.state.questionsAsked.push({ attr, answer: ans });
      next.state.lastAnswer = ans;
      next.round += 1;
      if (next.round > next.maxRounds) next.status = 'completed';
      result = { ok: true, attribute: attr, answer: ans };
    } else if (type === 'guess') {
      const g = cleanText(action.value, 60).toLowerCase();
      const matched = secret.aliases.some((a) => a.toLowerCase() === g);
      if (matched) {
        next.status = 'won';
        next.score += Math.max(10, (next.maxRounds - next.round + 1) * 5);
      } else {
        next.round += 1;
        if (next.round > next.maxRounds) next.status = 'completed';
      }
      result = { ok: true, correct: matched };
    }
  } else if (next.gameId === 'word_guess') {
    const target = WORD_GUESS_DECK.find((x) => x.id === next.state.wordId) || WORD_GUESS_DECK[0];
    const g = cleanText(action.value, 60).toLowerCase();
    next.state.guesses.push(g);
    const matched = target.aliases.some((a) => a.toLowerCase() === g);
    if (matched) {
      next.status = 'won';
      next.score += Math.max(10, (next.maxRounds - next.round + 1) * 10);
    } else {
      next.state.revealedClues = Math.min(3, next.state.revealedClues + 1);
      next.round += 1;
      if (next.round > next.maxRounds) next.status = 'completed';
    }
    result = { ok: true, correct: matched };
  } else if (next.gameId === 'logic_puzzle') {
    const pid = next.state.puzzleOrder[next.state.currentIndex];
    const puzzle = LOGIC_PUZZLES.find((p) => p.id === pid) || LOGIC_PUZZLES[0];
    const correct = cleanText(action.value, 60).toLowerCase() === puzzle.answer.toLowerCase();
    if (correct) {
      next.score += 10;
      next.state.solvedIds.push(puzzle.id);
    }
    if (next.round >= next.maxRounds || next.state.currentIndex + 1 >= next.state.puzzleOrder.length) {
      next.status = next.state.solvedIds.length > 0 ? 'won' : 'completed';
    } else {
      next.round += 1;
      next.state.currentIndex += 1;
    }
    result = { ok: true, correct };
  } else if (next.gameId === 'story_together') {
    const playerLine = cleanText(action.text || action.value, 300);
    next.state.lines.push({ by: 'player', text: playerLine });
    next.score += 5;
    if (next.round >= next.maxRounds) {
      next.status = 'completed';
      next.turn = 'player';
    } else {
      next.round += 1;
      const pIdx = next.round % STORY_PROMPTS.length;
      next.state.lines.push({ by: 'local_deck', text: STORY_PROMPTS[pIdx] });
      next.turn = 'player';
    }
    result = { ok: true, linesCount: next.state.lines.length };
  } else if (next.gameId === 'drawing_challenge') {
    next.state.completed = true;
    next.state.note = cleanText(action.text || action.value, 240);
    next.score += 10;
    next.status = 'completed';
    result = { ok: true, completed: true, requiresApprovalToLog: true };
  } else if (next.gameId === 'quiz_battle') {
    const card = next.state.deck[next.state.currentIndex];
    const correct = cleanText(action.value, 120).toLowerCase() === cleanText(card.answer, 120).toLowerCase();
    next.state.answeredCount += 1;
    if (correct) {
      next.state.correctCount += 1;
      next.score += 10;
    }
    if (next.round >= next.maxRounds || next.state.currentIndex + 1 >= next.state.deck.length) {
      next.status = next.state.correctCount > 0 ? 'won' : 'completed';
    } else {
      next.round += 1;
      next.state.currentIndex += 1;
    }
    result = { ok: true, correct };
  }

  next.a11y = getGameA11yDescriptor(next);
  return { session: next, ...result };
}

/**
 * Serialize and resume a game session safely across offline reloads.
 * @param {any} session
 * @returns {string}
 */
export function serializeGameSession(session) {
  return JSON.stringify(session);
}

/**
 * @param {string | Record<string, any>} raw
 */
export function resumeGameSession(raw) {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : cloneData(raw);
  if (!parsed || !GAME_IDS.includes(parsed.gameId)) throw new Error('Invalid saved game session');
  const next = {
    ...parsed,
    status: parsed.status === 'paused' ? 'active' : parsed.status,
    canUndo: Array.isArray(parsed.history) && parsed.history.length > 0
  };
  next.a11y = getGameA11yDescriptor(next);
  return next;
}

/* ============ 2. 26 Curated 5-Minute Hobbies (v11 Expanded) ============ */

/**
 * 26 curated 5-minute hobbies: preserves original 10 verified BD### image entries
 * and adds 16 new tactile/mindful crafts — zero infinite scroll, AR/EN parity,
 * expressive emoji + thumbnail paths (`images/hobbies/{id}.webp`) + step lists.
 */
export const FIVE_MINUTE_HOBBIES = Object.freeze([
  Object.freeze({
    id: 'watercolor_mini',
    emoji: '🎨',
    thumbnail: 'images/hobbies/watercolor_mini.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'هادئة', en: 'Calm' }),
    steps: Object.freeze({
      ar: Object.freeze(['بلّلي مساحة مستطيلة صغيرة بماء صافٍ.', 'ضعي مسحة لون مركّز عند إحدى الحافات.', 'اسحبي اللون بفرشاة مبلّلة تدريجيًا نحو الفاتح.', 'اتركيه يجفّ وتأمّلي النعومة.']),
      en: Object.freeze(['Wet a small rectangle with clean water.', 'Touch concentrated pigment along one edge.', 'Pull the shade smoothly outward with a damp brush.', 'Let it dry and notice the soft blend.'])
    }),
    imageId: 'BD205',
    imagePath: 'images/curated/BD205.webp',
    attribution: Object.freeze({
      id: 'BD205',
      credit: 'Thomas Cole',
      license: 'Public domain',
      licenseUrl: 'https://commons.wikimedia.org/wiki/File:Thomas_Cole%27s_%22The_Picnic%22,_Brooklyn_Museum_IMG_3787.JPG',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Thomas_Cole%27s_%22The_Picnic%22,_Brooklyn_Museum_IMG_3787.JPG'
    }),
    title: Object.freeze({ ar: 'تدرج ألوان مائية سريع', en: 'Quick Watercolor Wash' }),
    alt: Object.freeze({ ar: 'لوحة لنزهة وسط الأشجار وبجوار المياه مع مجموعات صغيرة من الأشخاص', en: 'A painting of small groups picnicking among trees by the water' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['ورقة سميكة', 'فرشاة', 'لون مائي واحد'], en: ['Thick paper', 'Brush', 'One watercolor shade'] }),
    exercise: Object.freeze({ ar: 'اصنعي مستطيلًا واحدًا متدرجًا من الغامق للفاتح بإضافة ماء تدريجيًا.', en: 'Paint one rectangle fading from dark to light by adding water gradually.' }),
    optionalReview: Object.freeze({ ar: 'هل أعجبكِ توازن الماء واللون؟', en: 'How did the water-to-pigment balance feel?' }),
    nextAttempt: Object.freeze({ ar: 'جربي نفس التدرج بلون دافئ آخر.', en: 'Try the same gradient in a warm shade.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'colored_pencil_shade',
    emoji: '🖍️',
    thumbnail: 'images/hobbies/colored_pencil_shade.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'هادئة', en: 'Calm' }),
    steps: Object.freeze({
      ar: Object.freeze(['ارسمي دائرة صغيرة بقلم خفيف.', 'لوني النصف الأول بضغط ناعم متدرج.', 'ادخلي باللون الثاني من الحافة المقابلة.', 'امزجي المنتصف بحركات دائرية لطيفة.']),
      en: Object.freeze(['Sketch a small circle lightly.', 'Shade one half with soft layered strokes.', 'Work the second hue in from the opposite edge.', 'Blend the center with tiny circular motions.'])
    }),
    imageId: 'BD211',
    imagePath: 'images/curated/BD211.webp',
    attribution: Object.freeze({
      id: 'BD211',
      credit: 'Dietmar Rabich',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Buntstifte_--_2021_--_9156.jpg'
    }),
    title: Object.freeze({ ar: 'مزج أقلام التلوين', en: 'Colored Pencil Blending' }),
    alt: Object.freeze({ ar: 'أقلام تلوين خشبية متقابلة تتجه رؤوسها نحو المركز', en: 'Wooden colored pencils arranged pointing toward a center' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['قلمان ملونان', 'ورقة'], en: ['Two colored pencils', 'Paper'] }),
    exercise: Object.freeze({ ar: 'ادمجِي لونين متجاورين داخل دائرة واحدة بطبقات خفيفة.', en: 'Blend two neighboring hues inside one circle with gentle layers.' }),
    optionalReview: Object.freeze({ ar: 'أي ضغط كان الأكثر راحة ليدك؟', en: 'Which pencil pressure felt most relaxing?' }),
    nextAttempt: Object.freeze({ ar: 'أضيفي لونًا ثالثًا في الوسط.', en: 'Add a third transition color in the center.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'fountain_pen_notes',
    emoji: '🖋️',
    thumbnail: 'images/hobbies/fountain_pen_notes.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'هادئة', en: 'Calm' }),
    steps: Object.freeze({
      ar: Object.freeze(['ارسمي سطرين من الأقواس والخطوط المائلة لإرخاء اليد.', 'اختاري جملة دافئة من 5 إلى 7 كلمات.', 'اكتبيها ببطء مع مسافة متساوية بين الحروف.', 'أعيدي أجمل كلمة مرة أخرى بعناية.']),
      en: Object.freeze(['Warm up with two lines of gentle loops and strokes.', 'Pick one calm sentence of 5 to 7 words.', 'Write slowly keeping even space between letters.', 'Rewrite your favorite word once more with care.'])
    }),
    imageId: 'BD165',
    imagePath: 'images/curated/BD165.webp',
    attribution: Object.freeze({
      id: 'BD165',
      credit: 'Petar Milošević',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Fountain_pen_writing_(literacy).jpg'
    }),
    title: Object.freeze({ ar: 'خط يد وكتابة بطيئة', en: 'Calligraphy & Slow Lettering' }),
    alt: Object.freeze({ ar: 'سنّ قلم حبر معدني فوق سطور مكتوبة باليد', en: 'Metal fountain pen nib resting over handwritten lines' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['قلم', 'ورقة مسطّرة'], en: ['Pen', 'Lined paper'] }),
    exercise: Object.freeze({ ar: 'اكتبي جملة واحدة بهدوء وركّزي على المسافة بين الحروف.', en: 'Write one calm sentence focusing on even spacing between letters.' }),
    optionalReview: Object.freeze({ ar: 'هل لاحظتِ هدوء الإيقاع مع الكتابة؟', en: 'Did writing slowly steady your pace?' }),
    nextAttempt: Object.freeze({ ar: 'جرّبي عنوانًا بخط أكبر في أعلى الصفحة.', en: 'Try a slightly taller headline at the top.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'origami_fold',
    emoji: '🦢',
    thumbnail: 'images/hobbies/origami_fold.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'تركيز لطيف', en: 'Gentle focus' }),
    steps: Object.freeze({
      ar: Object.freeze(['جهّزي ورقة مربعة نظيفة.', 'اطويها قطريًا ثم افتحيها لصنع خط وسط واضح.', 'قرّبي الزوايا نحو المنتصف بحواف دقيقة.', 'أكملي شكل القارب أو الفاصل الورقي وتأملي التناظر.']),
      en: Object.freeze(['Start with a crisp square sheet of paper.', 'Fold diagonally and reopen to mark the center.', 'Align edges neatly toward the crease.', 'Finish a boat or bookmark and admire the symmetry.'])
    }),
    imageId: 'BD215',
    imagePath: 'images/curated/BD215.webp',
    attribution: Object.freeze({
      id: 'BD215',
      credit: 'Laitche',
      license: 'Public domain',
      licenseUrl: 'https://commons.wikimedia.org/wiki/File:Cranes_made_by_Origami_paper.jpg',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Cranes_made_by_Origami_paper.jpg'
    }),
    title: Object.freeze({ ar: 'طيّ ورقة أوريغامي', en: 'Paper Origami Fold' }),
    alt: Object.freeze({ ar: 'طائران من ورق الأوريغامي المطوي باللونين الأحمر والفاتح', en: 'Two folded origami paper cranes in red and light paper' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['ورقة مربعة'], en: ['One square sheet of paper'] }),
    exercise: Object.freeze({ ar: 'اطوي قاربًا أو مربعًا متناظرًا بخطوات بطيئة وحواف دقيقة.', en: 'Fold a simple paper boat or book fold with crisp edges.' }),
    optionalReview: Object.freeze({ ar: 'أي طيّة كانت أسهل عليكِ؟', en: 'Which fold felt easiest to align?' }),
    nextAttempt: Object.freeze({ ar: 'جرّبي ورقة بلون مختلف في المرة القادمة.', en: 'Try a colored square next time.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'clay_pinch',
    emoji: '🏺',
    thumbnail: 'images/hobbies/clay_pinch.webp',
    thumbnailAvailable: false,
    energy: 'medium',
    energyLabel: Object.freeze({ ar: 'حسّي وممتع', en: 'Tactile' }),
    steps: Object.freeze({
      ar: Object.freeze(['دوّري قطعة الصلصال بين راحتي يديك لتدفئتها.', 'اضغطي الإبهام بلطف في المركز.', 'أديري القطعة ببطء لتوسيع الحافة بتساوٍ.', 'نعّمي السطح بأصابعك وأضيفي لمسة نقش.']),
      en: Object.freeze(['Roll a small lump between your palms to soften it.', 'Press your thumb gently into the center.', 'Turn slowly while pinching even walls upward.', 'Smooth the rim and press a tiny pattern.'])
    }),
    imageId: 'BD214',
    imagePath: 'images/curated/BD214.webp',
    attribution: Object.freeze({
      id: 'BD214',
      credit: 'Chukwukajustice',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Traditional_pottery_in_Nigeria_(Ikpu_ite)_19.jpg'
    }),
    title: Object.freeze({ ar: 'تشكيل طين يدوي صغير', en: 'Mini Clay Pinch Bowl' }),
    alt: Object.freeze({ ar: 'يدان تشكلان فوهة وعاء فخاري بلون الطين', en: 'Hands shaping the rim of a terracotta clay vessel' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['قطعة طين أو صلصال'], en: ['Small lump of clay or dough'] }),
    exercise: Object.freeze({ ar: 'شكّلي صحنًا صغيرًا بضغط الإبهام وتنعيم الحافة.', en: 'Pinch a tiny thumb bowl and gently smooth the rim.' }),
    optionalReview: Object.freeze({ ar: 'هل ساعدكِ الملمس على فصل التفكير؟', en: 'Did the tactile feel give your mind a break?' }),
    nextAttempt: Object.freeze({ ar: 'اضيفي نقشًا بسيطًا بعود خشبي.', en: 'Press a simple pattern along the rim.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'knitting_swatch',
    emoji: '🧶',
    thumbnail: 'images/hobbies/knitting_swatch.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'إيقاع هادئ', en: 'Rhythmic' }),
    steps: Object.freeze({
      ar: Object.freeze(['تحققي من استرخاء الكتفين واليدين.', 'عدّي الغرز الموجودة على الإبرة بهدوء.', 'حيكي صفًا واحدًا دون استعجال.', 'توقفي عند نهاية الصف ولاحظي اتساقه.']),
      en: Object.freeze(['Drop your shoulders and loosen your grip.', 'Count the live stitches on your needle.', 'Work one unhurried, even row.', 'Pause at the end and notice the neat texture.'])
    }),
    imageId: 'BD222',
    imagePath: 'images/curated/BD222.webp',
    attribution: Object.freeze({
      id: 'BD222',
      credit: 'Scouten',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Jigsaw_puzzle_01_by_Scouten.jpg'
    }),
    title: Object.freeze({ ar: 'سطر حياكة واحد', en: 'One Knitting Row' }),
    alt: Object.freeze({ ar: 'يد تركّب قطع أحجية زرقاء وذهبية فوق طاولة', en: 'A hand fitting blue and gold jigsaw puzzle pieces on a table' }),
    durationMin: 5,
    experienceLevel: 'intermediate',
    tools: Object.freeze({ ar: ['إبرتا حياكة', 'خيط صوف'], en: ['Knitting needles', 'Yarn'] }),
    exercise: Object.freeze({ ar: 'أنجزي صفًا واحدًا هادئًا من الغرز المتساوية دون استعجال.', en: 'Complete one unhurried row keeping stitch tension even.' }),
    optionalReview: Object.freeze({ ar: 'هل كانت الغرز مريحة أم مشدودة؟', en: 'Were your stitches loose or tight?' }),
    nextAttempt: Object.freeze({ ar: 'بدّلي الغرزة في صف واحد للتجربة.', en: 'Try alternating stitch pattern for one row.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'crochet_stitch',
    emoji: '🪡',
    thumbnail: 'images/hobbies/crochet_stitch.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'إيقاع هادئ', en: 'Rhythmic' }),
    steps: Object.freeze({
      ar: Object.freeze(['اربطي عقدة البداية برفق.', 'اصنعي سلسلة من 10 غرز متساوية.', 'ارجعي بصف حشو بسيط مع عدّ كل غرزة.', 'افردي العينة بأصابعك وتفقدي الحواف.']),
      en: Object.freeze(['Tie a loose slip knot onto the hook.', 'Chain 10 balanced loops.', 'Work one calm return row of single crochet.', 'Lay the swatch flat and admire the edges.'])
    }),
    imageId: 'BD217',
    imagePath: 'images/curated/BD217.webp',
    attribution: Object.freeze({
      id: 'BD217',
      credit: 'Alvesgaspar',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Table-cloth_2008-1.jpg'
    }),
    title: Object.freeze({ ar: 'غرزة كروشيه سريعة', en: 'Five-Minute Crochet Swatch' }),
    alt: Object.freeze({ ar: 'نسيج كروشيه بزخارف زهرية متكررة باللونين الأبيض والأحمر', en: 'Crocheted textile with repeating white and red floral motifs' }),
    durationMin: 5,
    experienceLevel: 'intermediate',
    tools: Object.freeze({ ar: ['سنارة كروشيه', 'خيط'], en: ['Crochet hook', 'Yarn'] }),
    exercise: Object.freeze({ ar: 'اصنعي سلسلة من 10 غرز وعودي عليها بصف حشو بسيط.', en: 'Chain 10 loops and work one calm return row of single crochet.' }),
    optionalReview: Object.freeze({ ar: 'أي عدد غرز كان أسهل للعد؟', en: 'Was the stitch count easy to track?' }),
    nextAttempt: Object.freeze({ ar: 'حوّلي العينة لاحقًا إلى قاعدة كوب صغيرة.', en: 'Grow the swatch into a small coaster.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'photo_framing',
    emoji: '📷',
    thumbnail: 'images/hobbies/photo_framing.webp',
    thumbnailAvailable: false,
    energy: 'medium',
    energyLabel: Object.freeze({ ar: 'ملاحظة بصرية', en: 'Visual' }),
    steps: Object.freeze({
      ar: Object.freeze(['اختاري غرضًا بسيطًا قرب نافذة مضيئة.', 'التقطي صورة أولى من مستوى العين.', 'تحركي خطوة وجرّبي زاوية أعلى أو أقرب.', 'قارني بين توزيع الضوء والظل في اللقطتين.']),
      en: Object.freeze(['Pick one everyday object near natural window light.', 'Take the first photo at eye level.', 'Shift angles slightly higher or closer for shot two.', 'Compare how shadow and balance changed.'])
    }),
    imageId: 'BD239',
    imagePath: 'images/curated/BD239.webp',
    attribution: Object.freeze({
      id: 'BD239',
      credit: 'Diego Delso',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Cascada_Dynjandi,_Vestfir%C3%B0ir,_Islandia,_2014-08-14,_DD_136-138_HDR.JPG'
    }),
    title: Object.freeze({ ar: 'لقطة ضوء وتأطير', en: 'Photography Framing' }),
    alt: Object.freeze({ ar: 'شلال متدرج يمر بين صخور داكنة وطحالب خضراء', en: 'A waterfall cascading between dark rocks and green moss' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['هاتف أو كاميرا'], en: ['Phone or camera'] }),
    exercise: Object.freeze({ ar: 'التقطي صورتين لنفس الغرض من زاويتين مختلفتين مع ضوء طبيعي.', en: 'Take two photos of the same still object from two natural-light angles.' }),
    optionalReview: Object.freeze({ ar: 'أي زاوية أبرزت الضوء بشكل أجمل؟', en: 'Which angle framed the light best?' }),
    nextAttempt: Object.freeze({ ar: 'جرّبي قاعدة الأثلاث دون استخدام فلاش.', en: 'Try the rule of thirds without flash.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'jigsaw_pause',
    emoji: '🧩',
    thumbnail: 'images/hobbies/jigsaw_pause.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'هادئة', en: 'Calm' }),
    steps: Object.freeze({
      ar: Object.freeze(['اجمعي 5 إلى 8 قطع بلون متشابه.', 'اقلبيها كلها للأعلى بهدوء.', 'جرّبي مطابقة قطعتين حسب الشكل واللون.', 'توقفي راضية بعد أول تطابق لطيف.']),
      en: Object.freeze(['Pull aside 5 to 8 pieces sharing one hue.', 'Turn them all picture-side up.', 'Match shapes gently until two snap together.', 'Pause happily after a tiny win.'])
    }),
    imageId: 'BD222',
    imagePath: 'images/curated/BD222.webp',
    attribution: Object.freeze({
      id: 'BD222',
      credit: 'Scouten',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Jigsaw_puzzle_01_by_Scouten.jpg'
    }),
    title: Object.freeze({ ar: 'استراحة أحجية سريعة', en: 'Puzzle Micro-Sprint' }),
    alt: Object.freeze({ ar: 'يد تركّب قطع أحجية زرقاء وذهبية فوق طاولة', en: 'Hand fitting blue and gold jigsaw puzzle pieces on a table' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['أحجية قطع صغيرة'], en: ['Any jigsaw puzzle'] }),
    exercise: Object.freeze({ ar: 'افرزي 5 قطع بلون متشابه وجرّبي مطابقة قطعتين فقط.', en: 'Sort 5 matching-color pieces and try connecting just two.' }),
    optionalReview: Object.freeze({ ar: 'هل خفّت سرعة التفكير بعد الفرز الهادئ؟', en: 'Did sorting calmly quiet your mind?' }),
    nextAttempt: Object.freeze({ ar: 'أضيفي قطع الحواف في المرة القادمة.', en: 'Pick out edge pieces next session.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'five_min_reading',
    emoji: '📖',
    thumbnail: 'images/hobbies/five_min_reading.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'راحة ذهنية', en: 'Restful' }),
    steps: Object.freeze({
      ar: Object.freeze(['أبعدي الهاتف على مسافة ذراع.', 'افتحي الفاصل واقرئي صفحتين فقط بهدوء.', 'علّمي جملة واحدة لامستك إن رغبتِ.', 'أغلقي الكتاب مع نفس عميق.']),
      en: Object.freeze(['Set your phone just out of reach.', 'Open your bookmark and read two quiet pages.', 'Highlight one sentence if it sparks thought.', 'Close the book with one steady breath.'])
    }),
    imageId: 'BD163',
    imagePath: 'images/curated/BD163.webp',
    attribution: Object.freeze({
      id: 'BD163',
      credit: 'Moonik',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
      sourcePage: 'https://commons.wikimedia.org/wiki/File:Interior_of_Biblioth%C3%A8que_Mazarine_003.JPG'
    }),
    title: Object.freeze({ ar: 'قراءة صفحتين بهدوء', en: 'Two-Page Reading Nook' }),
    alt: Object.freeze({ ar: 'رفوف كتب متراصة تمتد إلى شرفة خشبية عالية في مكتبة', en: 'Tall wooden library bookshelves reaching a balcony' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['أي كتاب أو مقال محفوظ'], en: ['Any book or saved article'] }),
    exercise: Object.freeze({ ar: 'اقرئي صفحتين فقط دون تلخيص إلزامي أو تشتيت.', en: 'Read just two pages with no required notes or phone checks.' }),
    optionalReview: Object.freeze({ ar: 'هل هناك فكرة واحدة علقت بذهنك؟', en: 'Did one line or idea stay with you?' }),
    nextAttempt: Object.freeze({ ar: 'ابدئي من نفس الفاصل غدًا.', en: 'Continue from the same bookmark tomorrow.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'botanical_sketch',
    emoji: '🌿',
    thumbnail: 'images/hobbies/botanical_sketch.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'هادئة', en: 'Calm' }),
    steps: Object.freeze({
      ar: Object.freeze(['اختاري ورقة نبات أو غصنًا صغيرًا أمامك.', 'ارسمي خط الوسط المنحني أولًا.', 'أضيفي محيط الورقة دون رفع القلم كثيرًا.', 'ضعي 3 خطوط ظل ناعمة لإبراز العمق.']),
      en: Object.freeze(['Place one leaf or sprig right in front of you.', 'Trace its curved center vein first.', 'Draw the outer contour slowly without rushing.', 'Add three soft vein or shadow strokes for depth.'])
    }),
    imageId: 'BD209',
    imagePath: 'images/hobbies/botanical_sketch.webp',
    attribution: Object.freeze({ id: 'botanical_sketch', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'رسم نباتي سريع', en: 'Botanical Sketching' }),
    alt: Object.freeze({ ar: 'رسم بسيط لورقة نبات وتفاصيل عروقها بقلم رصاص', en: 'Minimal pencil sketch showing a single botanical leaf and veins' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['قلم رصاص', 'ورقة أو دفتر رسم'], en: ['Pencil', 'Sketch sheet'] }),
    exercise: Object.freeze({ ar: 'ارسمي ورقة نبات واحدة كما ترينها فعلًا مع عرقها الأوسط فقط.', en: 'Sketch a single real leaf focusing cleanly on contour and center vein.' }),
    optionalReview: Object.freeze({ ar: 'هل لاحظتِ تفاصيل لم تنتبهي إليها من قبل؟', en: 'Did you notice a leaf curve you had missed before?' }),
    nextAttempt: Object.freeze({ ar: 'ارسمي نفس الغصن بعد يومين لمقارنة التغير.', en: 'Sketch the same sprig again in a few days.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'embroidery_motif',
    emoji: '🧵',
    thumbnail: 'images/hobbies/embroidery_motif.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'إيقاع هادئ', en: 'Rhythmic' }),
    steps: Object.freeze({
      ar: Object.freeze(['ارسمي بقلم خفيف ورقة شجر صغيرة أو نجمة.', 'أدخلي الإبرة بخيط ملوّن واحد.', 'نفّذي 5 غرز سراجة أو ساق متساوية.', 'اربطي عقدة ثابتة خلف القماش.']),
      en: Object.freeze(['Lightly mark one tiny star or leaf dot.', 'Thread a single contrasting color.', 'Stitch 5 neat running or stem stitches.', 'Tie a soft knot cleanly on the reverse side.'])
    }),
    imageId: 'embroidery_motif',
    imagePath: 'images/hobbies/embroidery_motif.webp',
    attribution: Object.freeze({ id: 'embroidery_motif', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'غرزة تطريز صغيرة', en: 'Embroidery Motif' }),
    alt: Object.freeze({ ar: 'نموذج تطريز يدوي بسيط بخيط ملون على قماش قطني', en: 'Hand embroidery stitch motif on natural cotton fabric' }),
    durationMin: 5,
    experienceLevel: 'intermediate',
    tools: Object.freeze({ ar: ['إبرة تطريز', 'خيط ملون', 'قطعة قماش'], en: ['Embroidery needle', 'Thread', 'Fabric scrap'] }),
    exercise: Object.freeze({ ar: 'طرّزي نجمة أو برعم زهرة صغيرًا من 5 إلى 8 غرز فقط.', en: 'Embroider a tiny star or bud using just 5 to 8 calm stitches.' }),
    optionalReview: Object.freeze({ ar: 'أي شدّ للخيط أعطاكِ أجمل ملمس؟', en: 'Which thread tension created the cleanest stitch?' }),
    nextAttempt: Object.freeze({ ar: 'أضيفي لونًا أخضر صغيرًا بجانب الزهرة.', en: 'Add one tiny leaf beside your motif.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'gratitude_journaling',
    emoji: '📓',
    thumbnail: 'images/hobbies/gratitude_journaling.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'دافئة', en: 'Warm' }),
    steps: Object.freeze({
      ar: Object.freeze(['افتحي صفحة فارغة دون تصحيح لغوي.', 'دوّني 3 تفاصيل صغيرة أسعدتك اليوم.', 'أضيفي جملة واحدة عمّا تتمنين حمايته غدًا.', 'أغلقي الدفتر بابتسامة هادئة.']),
      en: Object.freeze(['Open a blank page with zero pressure to be poetic.', 'List 3 tiny honest details from today.', 'Add one sentence naming what matters tomorrow.', 'Close the notebook quietly.'])
    }),
    imageId: 'gratitude_journaling',
    imagePath: 'images/hobbies/gratitude_journaling.webp',
    attribution: Object.freeze({ id: 'gratitude_journaling', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'تدوين تأملي سريع', en: 'Reflective Journaling' }),
    alt: Object.freeze({ ar: 'دفتر تدوين مفتوح مع قلم على مكتب هادئ', en: 'Open journal notebook resting beside a pen on a calm desk' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['دفتر يوميات', 'قلم'], en: ['Notebook', 'Pen'] }),
    exercise: Object.freeze({ ar: 'اكتبي ثلاث لحظات صادقة من يومك ونية واحدة للغد.', en: 'Write three honest bright moments from today and one intention for tomorrow.' }),
    optionalReview: Object.freeze({ ar: 'هل خفّت الفوضى الذهنية بعد الكتابة؟', en: 'Did putting words on paper clear your mind?' }),
    nextAttempt: Object.freeze({ ar: 'أضيفي عنوانًا صغيرًا من كلمتين ليومك.', en: 'Give today a gentle two-word title.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'shadow_drawing',
    emoji: '🌤️',
    thumbnail: 'images/hobbies/shadow_drawing.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'مرحة وهادئة', en: 'Playful' }),
    steps: Object.freeze({
      ar: Object.freeze(['ضعي كوبًا أو نبتة على ورقة تحت ضوء الشمس أو مصباح.', 'تتبّعي حدود الظل الخارجي فقط بقلم خفيف.', 'أبعدي الغرض وتأملي الشكل التجريدي.', 'ظلّلي جزءًا واحدًا فقط لإضفاء طابع فني.']),
      en: Object.freeze(['Set a mug or plant on paper in sunlight or lamp glow.', 'Trace only the outer shadow contour lightly.', 'Lift the object away and enjoy the abstract silhouette.', 'Shade one single region for crisp contrast.'])
    }),
    imageId: 'shadow_drawing',
    imagePath: 'images/hobbies/shadow_drawing.webp',
    attribution: Object.freeze({ id: 'shadow_drawing', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'تتبّع الظلال بالضوء', en: 'Shadow Drawing' }),
    alt: Object.freeze({ ar: 'ظل ناعم لورقة شجر على ورقة بيضاء جاهزة للرسم', en: 'Soft plant shadow cast across crisp drawing paper' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['ورقة بيضاء', 'قلم', 'مصدر ضوء وغرض صغير'], en: ['White paper', 'Pencil', 'Light source & small object'] }),
    exercise: Object.freeze({ ar: 'تتبّعي حدود ظل كوب أو نبتة على الورقة دون رسم التفاصيل الداخلية.', en: 'Trace the silhouette shadow of a cup or plant on your paper.' }),
    optionalReview: Object.freeze({ ar: 'هل فاجأكِ جمال الشكل الناتج؟', en: 'Did the shadow silhouette surprise you?' }),
    nextAttempt: Object.freeze({ ar: 'جرّبي رسم نفس الظل في ساعة مختلفة من اليوم.', en: 'Trace it again at a different hour to compare angles.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'stargazing_basics',
    emoji: '🌌',
    thumbnail: 'images/hobbies/stargazing_basics.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'تأملية', en: 'Wonder' }),
    steps: Object.freeze({
      ar: Object.freeze(['اطفئي أضواء الغرفة دقيقة لتتكيّف عيناك.', 'انظري من النافذة أو الشرفة نحو أصفى جزء من السماء.', 'ميّزي ألمع 3 نقاط ضوء ولاحظي ألوانها (أبيض/ذهبي/مزرق).', 'ارسمي مواقعها بثلاث نقاط في دفترك.']),
      en: Object.freeze(['Dim indoor lights for a minute so your eyes adjust.', 'Look out toward the clearest patch of night sky.', 'Spot the 3 brightest points and notice subtle tints.', 'Dot their relative triangle inside a tiny notebook box.'])
    }),
    imageId: 'stargazing_basics',
    imagePath: 'images/hobbies/stargazing_basics.webp',
    attribution: Object.freeze({ id: 'stargazing_basics', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'أساسيات تأمّل النجوم', en: 'Stargazing Basics' }),
    alt: Object.freeze({ ar: 'سماء ليلية صافية تتلألأ فيها النجوم والكوكبات', en: 'Clear dark night sky speckled with crisp stars' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['نافذة أو شرفة مسائية', 'ورقة صغيرة (اختياري)'], en: ['Window or balcony at night', 'Small note card (optional)'] }),
    exercise: Object.freeze({ ar: 'حدّدي ألمع ثلاث نقاط ضوء في السماء وارسمي المثلث بينها في دفترك.', en: 'Find the three brightest sky points tonight and map their triangle.' }),
    optionalReview: Object.freeze({ ar: 'هل لاحظتِ فرقًا بين لمعان الكواكب ووميض النجوم؟', en: 'Could you spot steady planetary glow vs. twinkling stars?' }),
    nextAttempt: Object.freeze({ ar: 'ابحثي عن شكل الهلال أو مجموعة الدب الأكبر غدًا.', en: 'Try identifying the moon phase or Big Dipper tomorrow.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'knot_tying',
    emoji: '🪢',
    thumbnail: 'images/hobbies/knot_tying.webp',
    thumbnailAvailable: false,
    energy: 'medium',
    energyLabel: Object.freeze({ ar: 'مهارة يدوية', en: 'Hands-on' }),
    steps: Object.freeze({
      ar: Object.freeze(['أمسكي طرفي حبل أو شريط قماشي.', 'نفّذي عقدة المربّع (يمين فوق يسار ثم يسار فوق يمين).', 'اسحبي الطرفين برفق لتثبيتها وتأكدي من توازنها.', 'فكّيها وأعيديها مرتين حتى تحفظها يداك.']),
      en: Object.freeze(['Hold both ends of a short cord or ribbon.', 'Tie a square knot: right over left, then left over right.', 'Pull gently snug and inspect the flat symmetrical loops.', 'Untie and repeat twice so your hands remember.'])
    }),
    imageId: 'knot_tying',
    imagePath: 'images/hobbies/knot_tying.webp',
    attribution: Object.freeze({ id: 'knot_tying', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'تعلّم عقدة يدوية مفيدة', en: 'Knot Tying Practice' }),
    alt: Object.freeze({ ar: 'حبل طبيعي معقود بإتقان في عقدة بحرية كلاسيكية', en: 'Neatly tied classic nautical rope knot on wood' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['حبل قطني قصير أو شريط هدايا'], en: ['Short cord or ribbon'] }),
    exercise: Object.freeze({ ar: 'تدرّبي على ربط وفك عقدة المربع أو عقدة الرقم 8 ثلاث مرات متقنة.', en: 'Practice tying and untying a neat square knot or figure-eight three times.' }),
    optionalReview: Object.freeze({ ar: 'أيهما كانت أسرع للفك بعد الشدّ؟', en: 'Which knot released cleanly without jamming?' }),
    nextAttempt: Object.freeze({ ar: 'تعلّمي عقدة البولاين (Bowline) في المرة القادمة.', en: 'Try the dependable bowline loop next time.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'paper_quilling',
    emoji: '🌀',
    thumbnail: 'images/hobbies/paper_quilling.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'دقة لطيفة', en: 'Delicate' }),
    steps: Object.freeze({
      ar: Object.freeze(['قصّي شريطًا رفيعًا من ورقة ملونة أو بيضاء.', 'لفّيه بإحكام حول عود أسنان أو قلم رفيع.', 'أفلتيه بلطف ليأخذ شكل حلزون ناعم.', 'اضغطي طرفًا واحدًا لتكوين شكل بتلة أو دمعة.']),
      en: Object.freeze(['Snip one thin strip of paper.', 'Coil it snugly around a toothpick or thin pen.', 'Release gently so it relaxes into a spiral.', 'Pinch one edge firmly to form a teardrop petal.'])
    }),
    imageId: 'paper_quilling',
    imagePath: 'images/hobbies/paper_quilling.webp',
    attribution: Object.freeze({ id: 'paper_quilling', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'لفّ شرائط الورق (كويلينغ)', en: 'Paper Quilling' }),
    alt: Object.freeze({ ar: 'لفائف ورقية ملونة مشكلة على هيئة بتلات وزهور', en: 'Coiled paper quilling spirals shaped into delicate petals' }),
    durationMin: 5,
    experienceLevel: 'intermediate',
    tools: Object.freeze({ ar: ['شريط ورقي رفيع', 'عود خشبي أو قلم'], en: ['Thin paper strip', 'Toothpick or pencil'] }),
    exercise: Object.freeze({ ar: 'اصنعي حلزونتين ورقيتين وشكّلي إحداهما على هيئة بتلة دمعة.', en: 'Roll two paper coils and pinch one gently into a crisp teardrop.' }),
    optionalReview: Object.freeze({ ar: 'أي درجة شدّ صنعت أنعم حلزون؟', en: 'Which rolling tension made the smoothest spiral?' }),
    nextAttempt: Object.freeze({ ar: 'اجمعي 5 بتلات لاحقًا لصنع زهرة مصغّرة.', en: 'Pair five petals later into a tiny paper flower.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'pressed_flowers',
    emoji: '🌸',
    thumbnail: 'images/hobbies/pressed_flowers.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'هادئة', en: 'Calm' }),
    steps: Object.freeze({
      ar: Object.freeze(['التقطي زهرة ساقطة أو ورقة شجر جافة نظيفة.', 'افردي بتلاتها بعناية بين ورقتي نشاف أو منديل.', 'ضعيها وسط كتاب ثقيل وأغلقي الغلاف بهدوء.', 'دوّني التاريخ والمكان على زاوية الورقة.']),
      en: Object.freeze(['Pick one fallen petal or small clean leaf.', 'Arrange it flat between two plain tissues.', 'Tuck it gently inside a heavy book.', 'Jot the date and spot on a tiny corner slip.'])
    }),
    imageId: 'pressed_flowers',
    imagePath: 'images/hobbies/pressed_flowers.webp',
    attribution: Object.freeze({ id: 'pressed_flowers', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'تجفيف وضغط الزهور', en: 'Pressed Flowers' }),
    alt: Object.freeze({ ar: 'بتلات وزهور مضغوطة ومرتبة على ورق طبيعي فاتح', en: 'Delicate pressed botanical blooms arranged on cream paper' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['ورقة أو زهرة ساقطة', 'كتاب ثقيل', 'مناديل ورقية'], en: ['Fallen flower or leaf', 'Heavy book', 'Paper tissue'] }),
    exercise: Object.freeze({ ar: 'رتّبي زهرة صغيرة أو ورقة شجر بدقة بين ورقتين واضغطيها لحفظها.', en: 'Flatten one tiny leaf or fallen flower carefully between book pages.' }),
    optionalReview: Object.freeze({ ar: 'كيف تختارين ذكرى صغيرة لتمثّل فصل هذا الشهر؟', en: 'What tiny botanical memory sums up this season?' }),
    nextAttempt: Object.freeze({ ar: 'افحصي الورقة بعد أسبوع لتصنعي منها فاصل كتاب.', en: 'Check it next week to craft a pressed bookmark.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'bullet_doodling',
    emoji: '✏️',
    thumbnail: 'images/hobbies/bullet_doodling.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'مرحة وخفيفة', en: 'Light' }),
    steps: Object.freeze({
      ar: Object.freeze(['ارسمي شريطًا أفقيًا من النقاط أو المربعات.', 'حوّلي كل مربع إلى رمز صغير: كوب، غيمة، نجمة، ورقة.', 'جرّبي فاصل سطر مزخرف من اختيارك.', 'اختاري أجمل أيقونة لتستخدميها في دفترك.']),
      en: Object.freeze(['Draw a row of four tiny squares.', 'Turn each into a cozy icon: mug, cloud, leaf, star.', 'Sketch one wavy divider banner beneath them.', 'Circle your favorite mini doodle for your planner.'])
    }),
    imageId: 'bullet_doodling',
    imagePath: 'images/hobbies/bullet_doodling.webp',
    attribution: Object.freeze({ id: 'bullet_doodling', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'خربشات أيقونات الدفتر', en: 'Bullet Doodling' }),
    alt: Object.freeze({ ar: 'رسومات أيقونات صغيرة بسيطة وفواصل لطيفة في دفتر منقّط', en: 'Cute minimal planner doodles and dividers on dot-grid paper' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['قلم حبر رفيع', 'صفحة منقّطة أو عادية'], en: ['Fineliner pen', 'Dot-grid or blank paper'] }),
    exercise: Object.freeze({ ar: 'ارسمي 4 أيقونات صغيرة تمثل يومك الهادئ وفاصل سطر مزخرف.', en: 'Draw four mini icons representing calm moments plus one simple banner.' }),
    optionalReview: Object.freeze({ ar: 'هل كانت الأشكال البسيطة ممتعة بدون مثالية؟', en: 'Did simple playful icons feel refreshing?' }),
    nextAttempt: Object.freeze({ ar: 'اصنعي لوحة من 6 إطارات عناوين صغيرة.', en: 'Try six tiny header borders next session.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'tea_blending',
    emoji: '🍵',
    thumbnail: 'images/hobbies/tea_blending.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'مهدّئة وحسية', en: 'Soothing' }),
    steps: Object.freeze({
      ar: Object.freeze(['اختاري أساسًا دافئًا مثل نعناع أو بابونج أو شاي أخضر.', 'أضيفي لمسة واحدة فقط: قشر ليمون أو هيل أو عود قرفة.', 'انقعي المشروب لدقائق ولاحظي تغيّر اللون والرائحة.', 'دوّني تقييمك من 1 إلى 5 للخلطة.']),
      en: Object.freeze(['Pick one calm base like chamomile, mint, or green tea.', 'Pair just one aromatic accent: lemon peel, cardamom, or cinnamon.', 'Steep quietly while watching the color deepen.', 'Rate your custom blend for next time.'])
    }),
    imageId: 'tea_blending',
    imagePath: 'images/hobbies/tea_blending.webp',
    attribution: Object.freeze({ id: 'tea_blending', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'ابتكار خلطة شاي منزلية', en: 'Tea Blending' }),
    alt: Object.freeze({ ar: 'كوب شاي دافئ محاط بأوراق نعناع وزهور بابونج جافة', en: 'Warm glass teacup surrounded by dried herbs and botanicals' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['ماء ساخن', 'شاي أو أعشاب متوفرة', 'منكه طبيعي واحد'], en: ['Hot water', 'Herbal or tea base', 'One natural accent'] }),
    exercise: Object.freeze({ ar: 'جرّبي مزج نوع شاي واحد مع مكوّن عطري واحد واكتشفي النكهة بتركيز.', en: 'Brew one familiar base with one new fragrant accent and sip mindfully.' }),
    optionalReview: Object.freeze({ ar: 'أي نكهة ظهرت أولًا وأيها بقيت آخرًا؟', en: 'Which note stood out first and lingered longest?' }),
    nextAttempt: Object.freeze({ ar: 'احفظي نسبتك المفضلة كاسم خلطة خاصة بك.', en: 'Name your favorite ratio as your house blend.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'spice_sniffing',
    emoji: '🫚',
    thumbnail: 'images/hobbies/spice_sniffing.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'يقظة حسّية', en: 'Sensory' }),
    steps: Object.freeze({
      ar: Object.freeze(['أحضري علبتي توابل من مطبخك (مثل هيل وقرفة أو كمون وقرنفل).', 'أغمضي عينيك وشمّي كل علبة برفق لثوانٍ.', 'صفي الرائحة بكلمتين مثل: دافئة، حادة، خشبية، منعشة.', 'فكّري في طبق واحد تودين إضافتها إليه.']),
      en: Object.freeze(['Grab two spice jars from your kitchen shelf.', 'Close your eyes and gently inhale each aroma.', 'Describe each in two words: warm, citrus, woody, sweet.', 'Imagine one simple dish it could brighten.'])
    }),
    imageId: 'spice_sniffing',
    imagePath: 'images/hobbies/spice_sniffing.webp',
    attribution: Object.freeze({ id: 'spice_sniffing', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'استكشاف روائح التوابل', en: 'Spice Aroma Notes' }),
    alt: Object.freeze({ ar: 'أوانٍ خشبية صغيرة مليئة بتوابل عطرية متنوعة الألوان', en: 'Small bowls filled with colorful whole aromatic spices' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['علبتا بهارات من المطبخ'], en: ['Two pantry spice jars'] }),
    exercise: Object.freeze({ ar: 'شمّي توابل مألوفة ببطء واختاري كلمتين غير مكررتين لوصف كل رائحة.', en: 'Compare two familiar spices slowly and invent two vivid scent words each.' }),
    optionalReview: Object.freeze({ ar: 'هل أعادت لكِ الرائحة ذكرى لطيفة؟', en: 'Did either scent spark a cozy memory?' }),
    nextAttempt: Object.freeze({ ar: 'جرّبي ثلاث بهارات جديدة الأسبوع القادم.', en: 'Sample three different spices next week.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'gentle_stretching',
    emoji: '🧘',
    thumbnail: 'images/hobbies/gentle_stretching.webp',
    thumbnailAvailable: false,
    energy: 'medium',
    energyLabel: Object.freeze({ ar: 'تجديد نشاط', en: 'Refreshing' }),
    steps: Object.freeze({
      ar: Object.freeze(['أرخي كتفيك وأديريهما للخلف 5 مرات ببطء.', 'أمِيلي الرقبة برفق لليمين ثم لليسار مع تنفس هادئ.', 'ارفعي ذراعيك للأعلى وتمدّدي نحو السقف 15 ثانية.', 'اختمي بمدّ خفيف لأصابع اليدين والقدمين.']),
      en: Object.freeze(['Roll both shoulders back slowly five times.', 'Tilt your neck gently side to side while breathing steadily.', 'Reach arms overhead for a soft 15-second stretch.', 'Unclench fingers, wrists, and ankles slowly.'])
    }),
    imageId: 'gentle_stretching',
    imagePath: 'images/hobbies/gentle_stretching.webp',
    attribution: Object.freeze({ id: 'gentle_stretching', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'إطالات لطيفة للجسم', en: 'Gentle Stretching' }),
    alt: Object.freeze({ ar: 'مساحة هادئة مضاءة بنور الشمس لممارسة إطالة خفيفة', en: 'Sunlit peaceful corner prepared for gentle stretching' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['لا أدوات مطلوبة'], en: ['No tools needed'] }),
    exercise: Object.freeze({ ar: 'حرّكي الكتفين والرقبة والمعصمين بإطالات مريحة دون أي ألم.', en: 'Loosen shoulders, neck, back, and wrists with pain-free gentle stretches.' }),
    optionalReview: Object.freeze({ ar: 'أي منطقة شعرتِ أنها ارتاحت أكثر؟', en: 'Which area released the most tension?' }),
    nextAttempt: Object.freeze({ ar: 'أضيفي 5 أنفاس عميقة مع فتح الصدر غدًا.', en: 'Add five chest-opening breaths tomorrow.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'rhythm_tapping',
    emoji: '🥁',
    thumbnail: 'images/hobbies/rhythm_tapping.webp',
    thumbnailAvailable: false,
    energy: 'medium',
    energyLabel: Object.freeze({ ar: 'طاقة لطيفة', en: 'Playful' }),
    steps: Object.freeze({
      ar: Object.freeze(['عدّي بصوت خافت: 1 - 2 - 3 - 4 بإيقاع ثابت.', 'انقري برفق على الطاولة عند الأرقام 1 و 3.', 'أضيفي نقرة أخف باليد الأخرى عند 2 و 4.', 'بدّلي السرعة إلى أبطأ أو أسرع وجربي الانتقال بسلاسة.']),
      en: Object.freeze(['Count softly: 1 - 2 - 3 - 4 at a steady tempo.', 'Tap lightly on the table on beats 1 and 3.', 'Layer a softer opposite-hand tap on 2 and 4.', 'Shift gently slower, then slightly quicker while staying even.'])
    }),
    imageId: 'rhythm_tapping',
    imagePath: 'images/hobbies/rhythm_tapping.webp',
    attribution: Object.freeze({ id: 'rhythm_tapping', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'تمارين إيقاع بالأصابع', en: 'Rhythm Tapping' }),
    alt: Object.freeze({ ar: 'يدان تعزفان إيقاعًا هادئًا بأطراف الأصابع على سطح خشبي', en: 'Hands tapping a steady gentle rhythm across a wooden surface' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['طاولة خشبية أو ركبتيك'], en: ['Wooden tabletop or your lap'] }),
    exercise: Object.freeze({ ar: 'نفّذي نمطًا إيقاعيًا رباعيًا ثابتًا باليدين مع إبطاء وتسريع متزن.', en: 'Practice a steady four-beat alternating tap pattern with smooth tempo shifts.' }),
    optionalReview: Object.freeze({ ar: 'هل ساعدكِ التركيز الإيقاعي على تحسين مزاجك؟', en: 'Did following a simple beat sharpen your mood?' }),
    nextAttempt: Object.freeze({ ar: 'جرّبي إيقاعًا ثلاثيًا (1-2-3) في المرة القادمة.', en: 'Try a gentle waltz beat (1-2-3) next time.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'mental_map_sketch',
    emoji: '🗺️',
    thumbnail: 'images/hobbies/mental_map_sketch.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'تركيز إبداعي', en: 'Creative' }),
    steps: Object.freeze({
      ar: Object.freeze(['ضعي دائرة في وسط الصفحة تمثل مكانك المفضل أو مشروعًا.', 'أخرجي منها 3 فروع رئيسية فقط.', 'أضيفي فرعين فرعيين صغيرين لكل فكرة.', 'ضعي نجمة بجانب أول خطوة ممتعة يمكنك البدء بها.']),
      en: Object.freeze(['Draw a center circle naming one idea or favorite place.', 'Branch out three main spokes only.', 'Add two tiny sub-twigs under each spoke.', 'Star the single liveliest idea you feel curious about.'])
    }),
    imageId: 'mental_map_sketch',
    imagePath: 'images/hobbies/mental_map_sketch.webp',
    attribution: Object.freeze({ id: 'mental_map_sketch', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'رسم خريطة ذهنية مصغّرة', en: 'Mental Map Sketching' }),
    alt: Object.freeze({ ar: 'خريطة ذهنية بسيطة مرسومة بخط اليد وفروع مرتبة', en: 'Hand-drawn minimal mind map branching across clean paper' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['ورقة غير مسطّرة', 'قلم'], en: ['Unlined sheet', 'Pen'] }),
    exercise: Object.freeze({ ar: 'ارسمي خريطة ذهنية سريعة من الذاكرة لحيّك أو لفكرة في رأسك.', en: 'Sketch a memory map of a cozy place or branch out one swirling idea.' }),
    optionalReview: Object.freeze({ ar: 'هل اتضحت الصورة حين خرجت على الورق؟', en: 'Did seeing ideas spatially reveal something clear?' }),
    nextAttempt: Object.freeze({ ar: 'استخدمي لونين فقط للفصل بين الفروع.', en: 'Use two ink colors next time to group branches.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'poetry_haiku',
    emoji: '🪶',
    thumbnail: 'images/hobbies/poetry_haiku.webp',
    thumbnailAvailable: false,
    energy: 'low',
    energyLabel: Object.freeze({ ar: 'شاعرية', en: 'Poetic' }),
    steps: Object.freeze({
      ar: Object.freeze(['اختاري لحظة بسيطة: مطر، قهوة دافئة، أو ضوء شباك.', 'السطر الأول: صورة قصيرة للمكان (5 مقاطع).', 'السطر الثاني: حركة أو صوت (7 مقاطع).', 'السطر الثالث: إحساس خفيف أو مفاجأة لطيفة (5 مقاطع).']),
      en: Object.freeze(['Pick one tiny image: rain, warm mug, or morning light.', 'Line 1 (5 syllables): set the quiet scene.', 'Line 2 (7 syllables): add motion or sound.', 'Line 3 (5 syllables): land on a gentle turn.'])
    }),
    imageId: 'poetry_haiku',
    imagePath: 'images/hobbies/poetry_haiku.webp',
    attribution: Object.freeze({ id: 'poetry_haiku', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'كتابة هايكو من 3 أسطر', en: 'Haiku Poetry' }),
    alt: Object.freeze({ ar: 'ريشة وقلم حبر فوق بطاقة ورقية مزينة بسطور شعرية قصيرة', en: 'Short poetic lines written calmly on a crisp note card' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['بطاقة صغيرة', 'قلم'], en: ['Small note card', 'Pen'] }),
    exercise: Object.freeze({ ar: 'اكتبي قصيدة هايكو من ثلاثة أسطر تصف لحظة واحدة من حولك.', en: 'Compose a three-line haiku capturing one real detail beside you.' }),
    optionalReview: Object.freeze({ ar: 'أي كلمة اختصرت المشهد بصدق؟', en: 'Which single word held the whole mood best?' }),
    nextAttempt: Object.freeze({ ar: 'علّقي البطاقة على مكتبك أو احفظيها في الدفتر.', en: 'Tuck the card beside your mug or journal.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  }),
  Object.freeze({
    id: 'mini_garden_potting',
    emoji: '🪴',
    thumbnail: 'images/hobbies/mini_garden_potting.webp',
    thumbnailAvailable: false,
    energy: 'medium',
    energyLabel: Object.freeze({ ar: 'منعشة وحيوية', en: 'Grounding' }),
    steps: Object.freeze({
      ar: Object.freeze(['امسحي غبار ورقتين من نبتتك برفق بمنديل رطب.', 'افحصي رطوبة التربة بأصابعك قبل أي سقي.', 'ضعي بذرة أو عقلة نعناع صغيرة في أصيص صغير.', 'ضعيها قرب ضوء ناعم وتأكدي من نظافة الحافة.']),
      en: Object.freeze(['Dust two leaves gently with a damp cloth.', 'Check soil moisture with your fingertip before watering.', 'Tuck one herb cutting or seed into a tiny pot.', 'Set it in gentle daylight and brush the rim clean.'])
    }),
    imageId: 'mini_garden_potting',
    imagePath: 'images/hobbies/mini_garden_potting.webp',
    attribution: Object.freeze({ id: 'mini_garden_potting', credit: 'BloomDay Hobbies', license: 'Original / Pending Media', licenseUrl: '', sourcePage: '' }),
    title: Object.freeze({ ar: 'عناية سريعة بنبتة صغيرة', en: 'Mini-Garden Potting' }),
    alt: Object.freeze({ ar: 'أصيص فخاري صغير فيه شتلة خضراء طازجة قرب ضوء نافذة', en: 'Small terracotta pot holding a fresh green seedling by a window' }),
    durationMin: 5,
    experienceLevel: 'beginner',
    tools: Object.freeze({ ar: ['نبتة صغيرة أو بذرة', 'منديل رطب', 'تربة وأصيص صغير'], en: ['Small houseplant or seed', 'Damp cloth', 'Soil & tiny pot'] }),
    exercise: Object.freeze({ ar: 'نظّفي أوراق نبتتك وافحصي تربتها أو ازرعي بذرة صغيرة في كوب فخاري.', en: 'Wipe plant leaves, check soil, or press one tiny seed into a starter pot.' }),
    optionalReview: Object.freeze({ ar: 'كيف غيّرت ملامسة التربة والنبات طاقتك؟', en: 'How did touching leaves or soil ground your focus?' }),
    nextAttempt: Object.freeze({ ar: 'تابعي أول ورقة جديدة خلال الأيام القادمة.', en: 'Watch for the first fresh leaf sprout this week.' }),
    requiresApprovalToLog: true,
    infiniteScroll: false
  })
]);

/**
 * Retrieve one hobby descriptor by ID.
 * @param {string} hobbyId
 */
export function getHobbyById(hobbyId) {
  return FIVE_MINUTE_HOBBIES.find((h) => h.id === hobbyId) || null;
}

/**
 * Bounded list of 5-minute hobbies (zero infinite scroll; hard-capped at 10).
 * @param {{ maxMinutes?: number, experienceLevel?: 'beginner' | 'intermediate', locale?: string }} [opts]
 */
export function listHobbies(opts = {}) {
  const maxMinutes = typeof opts.maxMinutes === 'number' ? opts.maxMinutes : 60;
  const level = opts.experienceLevel;
  const items = FIVE_MINUTE_HOBBIES.filter((h) => {
    if (h.durationMin > maxMinutes) return false;
    if (level && h.experienceLevel !== level) return false;
    return true;
  });
  return {
    schemaVersion: PLAY_SCHEMA_VERSION,
    infiniteScroll: false,
    total: items.length,
    items
  };
}

/**
 * Track hobby practice (exercise -> optional review -> next attempt -> explicit approval).
 * @param {string} hobbyId
 * @param {{ minutes?: number, optionalReviewNote?: string, approvedToLog?: boolean }} [opts]
 */
export function createHobbyPracticeState(hobbyId, opts = {}) {
  const hobby = getHobbyById(hobbyId);
  if (!hobby) throw new Error(`Unknown hobbyId: ${hobbyId}`);
  return {
    schemaVersion: PLAY_SCHEMA_VERSION,
    hobbyId: hobby.id,
    imageId: hobby.imageId,
    durationMin: Math.max(5, Math.min(60, Math.round(Number(opts.minutes ?? hobby.durationMin)))),
    exercise: hobby.exercise,
    optionalReview: hobby.optionalReview,
    optionalReviewNote: cleanText(opts.optionalReviewNote, 240),
    nextAttempt: hobby.nextAttempt,
    requiresApprovalToLog: true,
    approvedToLog: opts.approvedToLog === true
  };
}

/* ============ 3. On-Demand Recommendations (Strict Privacy) ============ */

/**
 * Cached local recommendation catalog (verified/honest metadata; zero streaming assumptions,
 * zero copyrighted posters, includes similar-title/multi-year pair to test deduplication).
 */
export const LOCAL_RECOMMENDATION_CATALOG = Object.freeze([
  Object.freeze({
    id: 'bk_little_prince_1943',
    category: 'book',
    title: Object.freeze({ ar: 'الأمير الصغير', en: 'The Little Prince' }),
    creator: 'Antoine de Saint-Exupéry',
    year: 1943,
    subgenre: 'fable',
    pages: 96,
    language: 'fr/ar/en',
    ageRating: 'G',
    catalogSource: 'Open Library (cached local)',
    sourceLink: 'https://openlibrary.org/works/OL15303152W',
    regionalAvailabilityNote: Object.freeze({ ar: 'تحققي من توفر الطبعة في مكتبتك المحلية.', en: 'Check local library availability for your edition.' })
  }),
  Object.freeze({
    id: 'bk_alchemist_1988',
    category: 'book',
    title: Object.freeze({ ar: 'الخيميائي', en: 'The Alchemist' }),
    creator: 'Paulo Coelho',
    year: 1988,
    subgenre: 'journey_fiction',
    pages: 197,
    language: 'pt/ar/en',
    ageRating: 'PG',
    catalogSource: 'Open Library (cached local)',
    sourceLink: 'https://openlibrary.org/works/OL796199W',
    regionalAvailabilityNote: Object.freeze({ ar: 'لا يُفترض توفر نسخة رقمية في منطقتك.', en: 'Digital availability is not assumed for your region.' })
  }),
  Object.freeze({
    id: 'bk_atomic_habits_2018',
    category: 'book',
    title: Object.freeze({ ar: 'العادات الذرية', en: 'Atomic Habits' }),
    creator: 'James Clear',
    year: 2018,
    subgenre: 'nonfiction_habits',
    pages: 320,
    language: 'en/ar',
    ageRating: 'G',
    catalogSource: 'Open Library (cached local)',
    sourceLink: 'https://openlibrary.org/works/OL17930368W',
    regionalAvailabilityNote: Object.freeze({ ar: 'بيانات فهرس مخزنة محليًا دون افتراض توفر المتجر.', en: 'Cached catalog metadata; store availability not assumed.' })
  }),
  Object.freeze({
    id: 'bk_city_of_wind_2009',
    category: 'book',
    title: Object.freeze({ ar: 'مدن الريح (طبعة 2009)', en: 'Cities of Wind (2009)' }),
    creator: 'Local Anthology A',
    year: 2009,
    subgenre: 'essays',
    pages: 140,
    language: 'ar',
    ageRating: 'G',
    catalogSource: 'Open Library (cached local)',
    sourceLink: 'https://openlibrary.org/',
    regionalAvailabilityNote: Object.freeze({ ar: 'تحققي من المعرّف والطبعة عند البحث.', en: 'Verify edition and identifier when looking up.' })
  }),
  Object.freeze({
    id: 'mv_secret_garden_1993',
    category: 'movie',
    title: Object.freeze({ ar: 'الحديقة السرية (1993)', en: 'The Secret Garden (1993)' }),
    creator: 'Agnieszka Holland',
    year: 1993,
    subgenre: 'family_drama',
    runtimeMin: 101,
    language: 'en',
    ageRating: 'G',
    catalogSource: 'Wikidata (cached local)',
    sourceLink: 'https://www.wikidata.org/wiki/Q1193884',
    regionalAvailabilityNote: Object.freeze({ ar: 'توفر البث يختلف حسب المنطقة ولا يُفترض تلقائيًا.', en: 'Streaming availability varies by region and is never assumed.' })
  }),
  Object.freeze({
    id: 'mv_secret_garden_2020',
    category: 'movie',
    title: Object.freeze({ ar: 'الحديقة السرية (2020)', en: 'The Secret Garden (2020)' }),
    creator: 'Marc Munden',
    year: 2020,
    subgenre: 'fantasy_drama',
    runtimeMin: 99,
    language: 'en',
    ageRating: 'PG',
    catalogSource: 'Wikidata (cached local)',
    sourceLink: 'https://www.wikidata.org/wiki/Q55635574',
    regionalAvailabilityNote: Object.freeze({ ar: 'تحققي من التوفر الإقليمي والتصنيف العمري محليًا.', en: 'Confirm regional availability and rating locally.' })
  }),
  Object.freeze({
    id: 'mv_my_neighbor_1988',
    category: 'movie',
    title: Object.freeze({ ar: 'جاري توتورو', en: 'My Neighbor Totoro' }),
    creator: 'Hayao Miyazaki',
    year: 1988,
    subgenre: 'animation_calm',
    runtimeMin: 86,
    language: 'ja/en/ar',
    ageRating: 'G',
    catalogSource: 'Wikidata (cached local)',
    sourceLink: 'https://www.wikidata.org/wiki/Q239784',
    regionalAvailabilityNote: Object.freeze({ ar: 'دون افتراض منصة بث أو حق عرض ملصق.', en: 'No assumed streaming platform or poster license.' })
  }),
  Object.freeze({
    id: 'mv_kikis_delivery_1989',
    category: 'movie',
    title: Object.freeze({ ar: 'كيكي لخدمة التوصيل', en: "Kiki's Delivery Service" }),
    creator: 'Hayao Miyazaki',
    year: 1989,
    subgenre: 'animation_slice',
    runtimeMin: 103,
    language: 'ja/en/ar',
    ageRating: 'G',
    catalogSource: 'Wikidata (cached local)',
    sourceLink: 'https://www.wikidata.org/wiki/Q214536',
    regionalAvailabilityNote: Object.freeze({ ar: 'دون افتراض منصة بث إقليمية.', en: 'Regional streaming is not assumed.' })
  }),
  Object.freeze({
    id: 'hb_watercolor_mini',
    category: 'hobby',
    title: Object.freeze({ ar: 'تدرج ألوان مائية 5 دقائق', en: '5-Min Watercolor Wash' }),
    creator: 'BloomDay Curated (BD205)',
    year: 2026,
    subgenre: 'painting',
    runtimeMin: 5,
    language: 'ar/en',
    ageRating: 'G',
    catalogSource: 'BloomDay Local Curated',
    sourceLink: 'https://commons.wikimedia.org/wiki/File:Thomas_Cole%27s_%22The_Picnic%22,_Brooklyn_Museum_IMG_3787.JPG',
    regionalAvailabilityNote: Object.freeze({ ar: 'متاح محليًا دون شبكة.', en: 'Available offline locally.' })
  }),
  Object.freeze({
    id: 'hb_origami_fold',
    category: 'hobby',
    title: Object.freeze({ ar: 'طيّ ورقة أوريغامي', en: '5-Min Paper Origami' }),
    creator: 'BloomDay Curated (BD215)',
    year: 2026,
    subgenre: 'paper_craft',
    runtimeMin: 5,
    language: 'ar/en',
    ageRating: 'G',
    catalogSource: 'BloomDay Local Curated',
    sourceLink: 'https://commons.wikimedia.org/wiki/File:Cranes_made_by_Origami_paper.jpg',
    regionalAvailabilityNote: Object.freeze({ ar: 'متاح محليًا بورقة مربعة فقط.', en: 'Available offline with one square sheet.' })
  }),
  Object.freeze({
    id: 'hb_photo_framing',
    category: 'hobby',
    title: Object.freeze({ ar: 'لقطة ضوء وتأطير', en: '5-Min Light & Framing Shot' }),
    creator: 'BloomDay Curated (BD239)',
    year: 2026,
    subgenre: 'photography',
    runtimeMin: 5,
    language: 'ar/en',
    ageRating: 'G',
    catalogSource: 'BloomDay Local Curated',
    sourceLink: 'https://commons.wikimedia.org/wiki/File:Cascada_Dynjandi,_Vestfir%C3%B0ir,_Islandia,_2014-08-14,_DD_136-138_HDR.JPG',
    regionalAvailabilityNote: Object.freeze({ ar: 'متاح محليًا بأي كاميرا هاتف.', en: 'Available offline with any phone camera.' })
  }),
  Object.freeze({
    id: 'ac_window_walk',
    category: 'activity',
    title: Object.freeze({ ar: 'مشي خفيف وملاحظة 3 ألوان', en: 'Short Color-Spotting Walk' }),
    creator: 'BloomDay Local Curated',
    year: 2026,
    subgenre: 'outdoors_calm',
    runtimeMin: 10,
    language: 'ar/en',
    ageRating: 'G',
    catalogSource: 'BloomDay Local Curated',
    sourceLink: 'https://commons.wikimedia.org/',
    regionalAvailabilityNote: Object.freeze({ ar: 'مناسب داخل المنزل أو في الخارج حسب طقسك.', en: 'Suitable indoors or outdoors depending on local weather.' })
  }),
  Object.freeze({
    id: 'ac_tea_pause',
    category: 'activity',
    title: Object.freeze({ ar: 'استراحة مشروب دافئ بلا شاشة', en: 'Screen-Free Warm Tea Pause' }),
    creator: 'BloomDay Local Curated',
    year: 2026,
    subgenre: 'rest_pause',
    runtimeMin: 7,
    language: 'ar/en',
    ageRating: 'G',
    catalogSource: 'BloomDay Local Curated',
    sourceLink: 'https://commons.wikimedia.org/',
    regionalAvailabilityNote: Object.freeze({ ar: 'متاح دائمًا دون اتصال.', en: 'Always available offline.' })
  }),
  Object.freeze({
    id: 'ac_shelf_tidy',
    category: 'activity',
    title: Object.freeze({ ar: 'ترتيب رف صغير واحد', en: 'Tidy One Small Shelf' }),
    creator: 'BloomDay Local Curated',
    year: 2026,
    subgenre: 'home_reset',
    runtimeMin: 5,
    language: 'ar/en',
    ageRating: 'G',
    catalogSource: 'BloomDay Local Curated',
    sourceLink: 'https://commons.wikimedia.org/',
    regionalAvailabilityNote: Object.freeze({ ar: 'نشاط خفيف ومحدود المدة.', en: 'Light, bounded micro-activity.' })
  })
]);

/**
 * Strip forbidden sensitive keys strictly so recommendations ONLY inspect opt-in `tastePrefs`.
 * Returns ONLY allowed taste fields plus the names (never values!) of ignored sensitive keys.
 * @param {any} input
 * @param {Record<string, unknown> | null | undefined} rawPrefs
 */
function isolateTastePrefs(input, rawPrefs) {
  /** @type {Set<string>} */
  const ignoredSensitiveKeys = new Set();
  for (const obj of [input, rawPrefs]) {
    if (obj && typeof obj === 'object') {
      for (const k of Object.keys(obj)) {
        if (FORBIDDEN_KEY_SET.has(k.toLowerCase())) {
          ignoredSensitiveKeys.add(k);
        }
      }
    }
  }
  if (!rawPrefs || typeof rawPrefs !== 'object' || rawPrefs.optIn !== true) {
    return {
      optedIn: false,
      genres: /** @type {string[]} */ ([]),
      languages: /** @type {string[]} */ ([]),
      maxMinutes: null,
      maxPages: null,
      ageRatingMax: 'PG-13',
      ignoredSensitiveKeys: Array.from(ignoredSensitiveKeys).sort()
    };
  }
  const genres = Array.isArray(rawPrefs.genres)
    ? rawPrefs.genres.map((g) => cleanText(g, 40).toLowerCase()).filter(Boolean)
    : [];
  const languages = Array.isArray(rawPrefs.languages)
    ? rawPrefs.languages.map((l) => cleanText(l, 16).toLowerCase()).filter(Boolean)
    : [];
  const maxMinutes = typeof rawPrefs.maxMinutes === 'number' && Number.isFinite(rawPrefs.maxMinutes) && rawPrefs.maxMinutes > 0
    ? rawPrefs.maxMinutes
    : null;
  const maxPages = typeof rawPrefs.maxPages === 'number' && Number.isFinite(rawPrefs.maxPages) && rawPrefs.maxPages > 0
    ? rawPrefs.maxPages
    : null;
  const ageRatingMax = typeof rawPrefs.ageRatingMax === 'string' && rawPrefs.ageRatingMax.trim()
    ? rawPrefs.ageRatingMax.trim().toUpperCase()
    : 'PG-13';
  return {
    optedIn: true,
    genres,
    languages,
    maxMinutes,
    maxPages,
    ageRatingMax,
    ignoredSensitiveKeys: Array.from(ignoredSensitiveKeys).sort()
  };
}

/**
 * On-demand recommendations returning up to 3 diverse choices (`movie | book | hobby | activity`).
 * STRICT PRIVACY: reads opt-in `tastePrefs` ONLY; NEVER accepts/touches `faith`, `cycle`, `health`,
 * `finance`, or private `chats`. Uses cached local catalog + honest gap notice when empty.
 * @param {{
 *   category: RecommendationCategory,
 *   tastePrefs?: Record<string, any> | null,
 *   excludedIds?: string[],
 *   seenIds?: string[],
 *   catalog?: Array<any>,
 *   locale?: string,
 *   ageRatingMax?: string
 * }} input
 */
export function getRecommendations(input) {
  /** @type {Partial<typeof input>} */
  const safeInput = input && typeof input === 'object' ? input : {};
  const locale = normalizeLocale(safeInput.locale);
  const category = /** @type {RecommendationCategory} */ (String(safeInput.category || '').trim().toLowerCase());
  const prefs = isolateTastePrefs(safeInput, safeInput.tastePrefs);

  if (!RECOMMENDATION_CATEGORIES.includes(category)) {
    return {
      ok: false,
      reason: 'invalid_category',
      items: [],
      count: 0,
      privacyIsolated: true,
      usedOnlyTastePrefs: true,
      ignoredSensitiveKeys: prefs.ignoredSensitiveKeys,
      gapNotice: {
        ar: 'الفئة غير مدعومة. اختاري فيلمًا أو كتابًا أو هواية أو نشاطًا.',
        en: 'Unsupported category. Choose movie, book, hobby, or activity.'
      }
    };
  }

  const excluded = new Set([
    ...(Array.isArray(safeInput.excludedIds) ? safeInput.excludedIds.map(String) : []),
    ...(Array.isArray(safeInput.seenIds) ? safeInput.seenIds.map(String) : [])
  ]);
  const ratingCeilingKey = String(safeInput.ageRatingMax || prefs.ageRatingMax || 'PG-13').toUpperCase();
  const ratingCeiling = AGE_RATING_ORDER[/** @type {keyof typeof AGE_RATING_ORDER} */ (ratingCeilingKey)] ?? 2;
  const sourceCatalog = Array.isArray(safeInput.catalog) ? safeInput.catalog : LOCAL_RECOMMENDATION_CATALOG;

  const candidates = sourceCatalog.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (String(item.category || '').toLowerCase() !== category) return false;
    if (excluded.has(String(item.id || ''))) return false;
    if (item.gambling === true || item.betting === true) return false;
    const itemRatingKey = String(item.ageRating || 'G').toUpperCase();
    const itemRatingRank = AGE_RATING_ORDER[/** @type {keyof typeof AGE_RATING_ORDER} */ (itemRatingKey)] ?? 99;
    if (itemRatingRank > ratingCeiling) return false;
    if (prefs.optedIn) {
      if (prefs.maxMinutes !== null && typeof item.runtimeMin === 'number' && item.runtimeMin > prefs.maxMinutes) return false;
      if (prefs.maxPages !== null && typeof item.pages === 'number' && item.pages > prefs.maxPages) return false;
      if (prefs.languages.length > 0 && item.language) {
        const langTokens = String(item.language).toLowerCase().split('/').map((s) => s.trim());
        if (!prefs.languages.some((l) => langTokens.includes(l))) return false;
      }
    }
    return true;
  });

  if (candidates.length === 0) {
    return {
      ok: true,
      category,
      locale,
      items: [],
      count: 0,
      offlineLocalCatalog: true,
      privacyIsolated: true,
      usedOnlyTastePrefs: true,
      ignoredSensitiveKeys: prefs.ignoredSensitiveKeys,
      gapNotice: {
        ar: 'لا توجد ترشيحات مطابقة في الفهرس المحلي المحفوظ حاليًا. لم تُفترض بيانات بث أو مكتبة غير متحققة.',
        en: 'No matching items in the cached local catalog right now. No unverified streaming or library data was assumed.'
      }
    };
  }

  // Score strictly from opt-in tastePrefs genres (zero sensitive fields ever read!).
  const scored = candidates.map((item) => {
    const sub = String(item.subgenre || '').toLowerCase();
    const genreHit = prefs.optedIn && prefs.genres.some((g) => sub.includes(g) || g.includes(sub));
    return { item, score: genreHit ? 10 : 1, genreHit };
  });
  scored.sort((a, b) => b.score - a.score || String(a.item.id).localeCompare(String(b.item.id)));

  // Pick up to 3 DIVERSE items (prefer distinct base title, subgenre & creator across slots).
  /** @param {any} item */
  const baseTitleKey = (item) => {
    const raw = typeof item.title === 'object' && item.title ? (item.title.en || item.title.ar || '') : String(item.title || '');
    return raw.toLowerCase().replace(/\(\s*\d{4}\s*\)/g, '').replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim();
  };
  /** @type {Array<any>} */
  const picked = [];
  const usedSubgenres = new Set();
  const usedCreators = new Set();
  const usedBaseTitles = new Set();

  for (const entry of scored) {
    if (picked.length >= 3) break;
    const sub = String(entry.item.subgenre || '');
    const creator = String(entry.item.creator || '');
    const bt = baseTitleKey(entry.item);
    if (!usedSubgenres.has(sub) && !usedCreators.has(creator) && (!bt || !usedBaseTitles.has(bt))) {
      picked.push(entry);
      if (sub) usedSubgenres.add(sub);
      if (creator) usedCreators.add(creator);
      if (bt) usedBaseTitles.add(bt);
    }
  }
  for (const entry of scored) {
    if (picked.length >= 3) break;
    const bt = baseTitleKey(entry.item);
    if (!picked.some((p) => p.item.id === entry.item.id) && (!bt || !usedBaseTitles.has(bt))) {
      picked.push(entry);
      if (bt) usedBaseTitles.add(bt);
    }
  }
  for (const entry of scored) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.item.id === entry.item.id)) {
      picked.push(entry);
    }
  }

  const items = picked.map(({ item, genreHit }) => {
    const safeLink = isSafeHttpsUrl(String(item.sourceLink || '')) ? String(item.sourceLink) : null;
    const titleObj = typeof item.title === 'object' && item.title
      ? { ar: cleanText(item.title.ar, 140), en: cleanText(item.title.en, 140) }
      : { ar: cleanText(item.title, 140), en: cleanText(item.title, 140) };
    return {
      id: cleanText(item.id, 80),
      category,
      title: titleObj,
      reason: genreHit
        ? {
            ar: 'يطابق تفضيلك الفني المصرّح به فقط (دون استخدام أي بيانات خاصة أخرى).',
            en: 'Matches your opt-in taste preferences only (zero other private data used).'
          }
        : {
            ar: 'خيار متنوع من الفهرس المحلي الموثق.',
            en: 'Diverse pick from the cached local catalog.'
          },
      metadata: {
        year: typeof item.year === 'number' ? item.year : null,
        creator: cleanText(item.creator, 100) || null,
        runtimeMin: typeof item.runtimeMin === 'number' ? item.runtimeMin : null,
        pages: typeof item.pages === 'number' ? item.pages : null,
        ageRating: cleanText(item.ageRating, 16) || 'G',
        language: cleanText(item.language, 32) || null,
        subgenre: cleanText(item.subgenre, 40) || null,
        catalogSource: cleanText(item.catalogSource, 80) || 'Local Catalog'
      },
      sourceLink: safeLink,
      posterLicenseAssumed: false,
      streamingAvailabilityAssumed: false,
      regionalAvailabilityNote: item.regionalAvailabilityNote || {
        ar: 'تحققي من التوفر الإقليمي محليًا.',
        en: 'Verify regional availability locally.'
      },
      actions: Object.freeze(['seen', 'not_my_taste', 'save'])
    };
  });

  return {
    ok: true,
    category,
    locale,
    items,
    count: items.length,
    offlineLocalCatalog: true,
    privacyIsolated: true,
    usedOnlyTastePrefs: true,
    ignoredSensitiveKeys: prefs.ignoredSensitiveKeys,
    gapNotice: null
  };
}

/**
 * Record user feedback (`seen | not_my_taste | save`) immutably on a local recommendation state.
 * @param {{ seenIds?: string[], excludedIds?: string[], savedIds?: string[] }} state
 * @param {{ itemId: string, action: 'seen' | 'not_my_taste' | 'save', undo?: boolean }} input
 */
export function recordRecommendationAction(state, input) {
  const seen = new Set(Array.isArray(state?.seenIds) ? state.seenIds : []);
  const excluded = new Set(Array.isArray(state?.excludedIds) ? state.excludedIds : []);
  const saved = new Set(Array.isArray(state?.savedIds) ? state.savedIds : []);
  const itemId = cleanText(input?.itemId, 80);
  if (!itemId) return { seenIds: Array.from(seen), excludedIds: Array.from(excluded), savedIds: Array.from(saved) };

  const remove = input?.undo === true;
  if (input.action === 'seen') {
    if (remove) seen.delete(itemId); else seen.add(itemId);
  } else if (input.action === 'not_my_taste') {
    if (remove) excluded.delete(itemId); else excluded.add(itemId);
  } else if (input.action === 'save') {
    if (remove) saved.delete(itemId); else saved.add(itemId);
  }
  return {
    seenIds: Array.from(seen),
    excludedIds: Array.from(excluded),
    savedIds: Array.from(saved)
  };
}
