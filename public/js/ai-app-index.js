// @ts-check
// BloomDay v9.0 — Pure, zero-cycle App Knowledge Index & Strict `bloom://` Deep-Link Validator.

const ALLOWED_SECTIONS = new Set([
  'kitchen', 'travel', 'play', 'outfit', 'money', 'habits',
  'faith', 'study', 'printable', 'calm', 'privacy', 'achievements'
]);
const TRAVEL_COUNTRIES = new Set(['EG', 'DZ', 'IN', 'BD']);
const BLOOM_ROUTE_RE = /^bloom:\/\/([a-z]+)(?:\/([A-Za-z0-9_-]{1,40}(?:\/[A-Za-z0-9_-]{1,40})?))?$/;

/**
 * Strictly validates a `bloom://` URI against the allowlist.
 * Rejects unknown schemes, traversal, scripts, or unlisted sections.
 * @param {string} raw
 * @returns {{section:string, id:string, route:string}|null}
 */
export function validateBloomRoute(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length > 80) return null;
  const m = trimmed.match(BLOOM_ROUTE_RE);
  if (!m) return null;
  const section = m[1];
  const id = m[2] || '';
  if (!ALLOWED_SECTIONS.has(section)) return null;
  return { section, id, route: id ? `bloom://${section}/${id}` : `bloom://${section}` };
}

/**
 * Cleans stray markdown/symbol noise (@ # $ * & ` ~) from AI display text without breaking
 * readable punctuation, Arabic/English letters, or validated `[label](bloom://...)` links.
 * @param {string} raw
 */
export function cleanAiDisplayText(raw) {
  return String(raw || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/`{1,3}/g, '')
    .replace(/[@#$*&~^\\]+/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Extracts validated `bloom://` pills from assistant reply text.
 * Supports markdown `[label](bloom://...)` and raw `bloom://...` tokens.
 * @param {string} text
 * @returns {{cleanText:string, links:{route:string, label:string}[]}}
 */
export function parseAiDeepLinks(text) {
  const src = String(text || '');
  /** @type {{route:string, label:string}[]} */
  const links = [];
  const seen = new Set();

  let clean = src.replace(/\[([^\]]{1,80})\]\((bloom:\/\/[^\s)]+)\)/g, (full, label, rawRoute) => {
    const v = validateBloomRoute(rawRoute);
    if (!v) return label;
    if (!seen.has(v.route)) {
      seen.add(v.route);
      links.push({ route: v.route, label: String(label).trim() || v.section });
    }
    return String(label).trim();
  });

  clean = clean.replace(/\[([^\]]{1,80})\]\((?:javascript|data|vbscript):[^\s)]*\)/gi, '$1');

  clean = clean.replace(/(?<!\()bloom:\/\/[A-Za-z0-9_/-]+/g, (raw) => {
    const v = validateBloomRoute(raw);
    if (!v) return '';
    if (!seen.has(v.route)) {
      seen.add(v.route);
      links.push({ route: v.route, label: v.id ? `${v.section}: ${v.id}` : v.section });
    }
    return '';
  });

  return { cleanText: cleanAiDisplayText(clean), links: links.slice(0, 6) };
}

/** @type {Map<string, Promise<any>>} */
const cache = new Map();
function readJson(/** @type {string} */ url) {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null);
    cache.set(url, p);
  }
  return p;
}

/** @param {string} s */
function norm(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0640]/g, '').trim();
}

/**
 * Searches BloomDay's live catalog (recipes, entertainment, outfits, habits, country-gated travel, FX/faith/etc.)
 * and returns up to 5 validated clickable `bloom://` recommendations.
 * @param {string} prompt
 * @param {{lang?:string, countryCode?:string}} [opts]
 * @returns {Promise<{route:string, labelAr:string, labelEn:string, kind:string}[]>}
 */
export async function searchAppKnowledge(prompt, { lang = 'ar', countryCode = '' } = {}) {
  const q = norm(prompt);
  if (!q || q.length < 2) return [];
  const cc = String(countryCode || '').trim().toUpperCase();
  /** @type {{route:string, labelAr:string, labelEn:string, kind:string, score:number}[]} */
  const hits = [];

  const wantsFood = /اكل|أكل|وصف|طبخ|غداء|عشاء|فطار|إفطار|تحلي|سناك|حلا|حلو|مشروب|مكرون|دجاج|لحم|سمك|بيض|سلط|شورب|قهو|لاتيه|بان كيك|food|cook|recipe|meal|breakfast|lunch|dinner|dessert|snack|drink|pasta|chicken|salmon|salad|soup|latte|brownie|waffle/.test(q);
  const wantsPlay = /فيلم|افلام|أفلام|كرتون|أنمي|انمي|مسلسل|كتاب|كتب|قصة|ألعاب|لعب|movie|film|cartoon|animat|anime|book|watch|bored|game|fun|pixar|ghibli|disney/.test(q);
  const wantsTravel = /سفر|رحل|سياح|مدينة|مدن|أماكن|اماكن|خروج|فسح|شاطئ|travel|trip|itinerary|visit|city|beach|tour|weekend/.test(q);
  const wantsOutfit = /لبس|ملابس|إطلال|اطلال|تنسيق|ألوان|الوان|طقم|فستان|بليزر|حجاب|معطف|outfit|style|wear|dress|color|palette|fashion|blazer|coat/.test(q);
  const wantsHabits = /عاد[ةه]|عادات|روتين|نوم|ماء|ترطيب|مشي|رياض|تنظيم|habit|routine|water|sleep|walk|stretch|tidy|skincare/.test(q);
  const wantsMoney = /عمل[ةه]|دولار|يورو|جنيه|دينار|روبي|تاكا|صرف|ميزاني|مصروف|مصاريف|ادخار|currency|fx|convert|usd|egp|dzd|inr|bdt|budget|spend|money|save/.test(q);
  const wantsFaith = /قران|قرآن|سورة|آية|ايه|حديث|احاديث|أحاديث|quran|surah|ayah|hadith|faith/.test(q);
  const wantsStudy = /مذاكر|دراس|امتحان|ملخص|بطاقات|نوت|study|exam|notes|flashcard|quiz|pdf|notebook/.test(q);
  const wantsCalm = /تنفس|قلق|توتر|هدوء|استرخاء|عناي|breathe|calm|stress|anxious|relax|selfcare/.test(q);
  const wantsPrint = /طباع|ورق|pdf|جدول للطباع|printable|print|planner/.test(q);
  const wantsAch = /انجاز|إنجاز|وسام|اوسم|نقاط|achievement|badge|streak|points/.test(q);
  const wantsRem = /تذكير|تنبيه|مزامن|خصوصي|remind|sync|privacy|backup/.test(q);

  if (wantsFood) {
    const data = await readJson('./data/recipes-bilingual.json');
    const recipes = data?.recipes || [];
    const tokens = q.split(/\s+/).filter(w => w.length >= 2);
    for (const r of recipes) {
      const hay = norm(`${r.title?.ar} ${r.title?.en} ${r.mealCategory}`);
      let sc = 0;
      for (const tok of tokens) if (hay.includes(tok)) sc += 3;
      if (/فطار|إفطار|breakfast/.test(q) && r.mealCategory === 'breakfast') sc += 2;
      if (/غداء|lunch/.test(q) && r.mealCategory === 'lunch') sc += 2;
      if (/عشاء|dinner/.test(q) && r.mealCategory === 'dinner') sc += 2;
      if (/تحلي|حلو|حلا|سناك|dessert|snack/.test(q) && r.mealCategory === 'snacks_sweets') sc += 2;
      if (/مشروب|قهو|لاتيه|drink|coffee|tea|latte/.test(q) && r.mealCategory === 'drinks') sc += 2;
      if (sc > 0) hits.push({ route: `bloom://kitchen/${r.recipeId}`, labelAr: `🍲 ${r.title.ar}`, labelEn: `🍲 ${r.title.en}`, kind: 'kitchen', score: sc });
    }
    if (!hits.some(h => h.kind === 'kitchen')) {
      hits.push({ route: 'bloom://kitchen', labelAr: '🍳 استوديو المطبخ (530 وصفة)', labelEn: '🍳 Kitchen Studio (530 recipes)', kind: 'kitchen', score: 2 });
    }
  }

  if (wantsPlay) {
    const data = await readJson('./data/entertainment-v100.json') || await readJson('./data/entertainment-v90.json');
    const items = data?.items || [];
    const tokens = q.split(/\s+/).filter(w => w.length >= 2);
    for (const it of items) {
      const hay = norm(`${it.title?.ar} ${it.title?.en} ${it.kind} ${it.genre}`);
      let sc = 0;
      for (const tok of tokens) if (hay.includes(tok)) sc += 4;
      if (/كرتون|cartoon|pixar|disney/.test(q) && it.kind === 'cartoon') sc += 2;
      if (/أنمي|انمي|anime|ghibli/.test(q) && it.kind === 'anime') sc += 2;
      if (/فيلم|افلام|أفلام|movie|film/.test(q) && it.kind === 'movie') sc += 2;
      if (/كتاب|كتب|book/.test(q) && it.kind === 'book') sc += 2;
      if (sc > 0) hits.push({ route: `bloom://play/${it.id}`, labelAr: `🎬 ${it.title.ar}`, labelEn: `🎬 ${it.title.en}`, kind: 'play', score: sc });
    }
    if (/لعب|ألعاب|العاب|trivia|maths|math|pattern|emoji|word|quiz|game/.test(q)) {
      const gm = /حساب|رياض|math/.test(q) ? 'maths' : /نمط|pattern/.test(q) ? 'pattern' : /مختلف|شاذ|odd/.test(q) ? 'odd' : /ايموجي|إيموجي|emoji/.test(q) ? 'emoji' : /كلم|word/.test(q) ? 'word' : 'trivia';
      hits.push({ route: `bloom://play/game/${gm}`, labelAr: '🎮 الألعاب السريعة (12,000 سؤال)', labelEn: '🎮 Quick Games (12,000 questions)', kind: 'play', score: 4 });
    }
    if (!hits.some(h => h.kind === 'play')) {
      const sub = /كرتون|cartoon/.test(q) ? '/cartoon' : /أنمي|انمي|anime/.test(q) ? '/anime' : /كتاب|book/.test(q) ? '/book' : '';
      hits.push({ route: `bloom://play${sub}`, labelAr: '🎬 مكتبة الأفلام والكرتون والأنمي (300)', labelEn: '🎬 Movies, Cartoons & Anime (300)', kind: 'play', score: 2 });
    }
  }

  if (wantsTravel && TRAVEL_COUNTRIES.has(cc)) {
    const data = await readJson(`./data/travel-${cc}.json`);
    const trips = data?.trips || [];
    const tokens = q.split(/\s+/).filter(w => w.length >= 2);
    for (const tr of trips) {
      const hay = norm(`${tr.title_ar} ${tr.title_en}`);
      let sc = tr.multiCity ? 1 : 0;
      for (const tok of tokens) if (hay.includes(tok)) sc += 4;
      if (sc >= 3) hits.push({ route: `bloom://travel/${tr.id}`, labelAr: `🗺️ ${tr.title_ar.slice(0, 48)}`, labelEn: `🗺️ ${tr.title_en.slice(0, 48)}`, kind: 'travel', score: sc });
    }
    if (!hits.some(h => h.kind === 'travel') && trips[0]) {
      hits.push({ route: `bloom://travel/${trips[0].id}`, labelAr: `🗺️ ${trips[0].title_ar.slice(0, 48)}`, labelEn: `🗺️ ${trips[0].title_en.slice(0, 48)}`, kind: 'travel', score: 2 });
    }
  }

  if (wantsOutfit) {
    const data = await readJson('./data/outfits-v100.json');
    const looks = data?.looks || [];
    const pickOcc = /عمل|work|office/.test(q) ? 'work' : /محتشم|حجاب|modest/.test(q) ? 'modest' : /جامعة|campus/.test(q) ? 'campus' : /مساء|سهر|evening/.test(q) ? 'evening' : /خريف|autumn/.test(q) ? 'autumn' : '';
    const matched = looks.filter((/** @type {{id:string,ar:string,en:string,occasion?:string}} */ l) => !pickOcc || l.occasion === pickOcc).slice(0, 2);
    for (const lk of matched) {
      hits.push({ route: `bloom://outfit/${lk.id}`, labelAr: `👗 ${lk.ar}`, labelEn: `👗 ${lk.en}`, kind: 'outfit', score: 3 });
    }
    if (!matched.length) hits.push({ route: 'bloom://outfit', labelAr: '👗 تنسيقات محجبات وماكيت الألوان', labelEn: '👗 Modest Hijabi Lookbook & Mannequin', kind: 'outfit', score: 2 });
  }

  if (wantsHabits) {
    const cat = /ماء|water/.test(q) ? 'hydration' : /نوم|sleep/.test(q) ? 'sleep' : /مشي|رياض|walk/.test(q) ? 'movement' : /بشر|عناي|skin/.test(q) ? 'selfcare' : /ترتيب|بيت|tidy/.test(q) ? 'home' : 'all';
    hits.push({ route: cat === 'all' ? 'bloom://habits' : `bloom://habits/${cat}`, labelAr: '✨ مكتبة العادات المقترحة (196 عادة)', labelEn: '✨ Habits Library (196 habits)', kind: 'habits', score: 3 });
  }
  if (wantsMoney) {
    const isFx = /عمل[ةه]|دولار|يورو|جنيه|دينار|روبي|تاكا|صرف|currency|fx|convert|usd|egp|dzd|inr|bdt/.test(q);
    hits.push({ route: isFx ? 'bloom://money/fx' : 'bloom://money', labelAr: isFx ? '💱 محول العملات المباشر' : '💰 المصاريف والدخل والادخار', labelEn: isFx ? '💱 Currency Converter (FX)' : '💰 Income, Spending & Savings', kind: 'money', score: 4 });
  }
  if (wantsFaith) hits.push({ route: 'bloom://faith', labelAr: '📖 المصحف (604) والصحيحين (145) والأدعية (80)', labelEn: '📖 Mushaf (604) & Verbatim Hadith/Duas', kind: 'faith', score: 3 });
  if (wantsStudy) hits.push({ route: 'bloom://study', labelAr: '📚 استوديو المذاكرة', labelEn: '📚 Study Studio', kind: 'study', score: 3 });
  if (wantsPrint) hits.push({ route: 'bloom://printable', labelAr: '🖨️ مخططي الورقي PDF (6 قوالب A4)', labelEn: '🖨️ Printable A4 PDF Planner (6 templates)', kind: 'printable', score: 3 });
  if (wantsCalm) hits.push({ route: 'bloom://calm', labelAr: '🫧 تهدئة الأفكار (30) وراحة 5-4-3-2-1', labelEn: '🫧 Calmer Perspective (30) & 5-4-3-2-1 Rest', kind: 'calm', score: 3 });
  if (wantsAch) hits.push({ route: 'bloom://achievements', labelAr: '🏆 إنجازاتي (84 وسامًا)', labelEn: '🏆 Achievements (84 badges)', kind: 'achievements', score: 3 });
  if (wantsRem) hits.push({ route: 'bloom://privacy', labelAr: '🔔 الخصوصية والتذكيرات', labelEn: '🔔 Privacy & Reminders', kind: 'privacy', score: 3 });

  hits.sort((a, b) => b.score - a.score);
  const seen = new Set();
  const out = [];
  for (const h of hits) {
    if (!validateBloomRoute(h.route) || seen.has(h.route)) continue;
    seen.add(h.route);
    out.push({ route: h.route, labelAr: h.labelAr, labelEn: h.labelEn, kind: h.kind });
    if (out.length >= 5) break;
  }
  void lang;
  return out;
}
