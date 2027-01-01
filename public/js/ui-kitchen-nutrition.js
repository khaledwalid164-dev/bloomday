// @ts-check
// BloomDay v10.0 — Modular Kitchen Nutrition, 100% Arabic USDA Lookup & Personal Diet Plan Builder.
import { searchUsdaFoods } from './kitchen.js';

/** @typedef {{id:string, ar:string, en:string, icon:string, minKcal:number, targetOffset:number, proteinPct:number, carbsPct:number, fatPct:number, descAr:string, descEn:string, preferredCats:string[]}} DietGoal */

export const DIET_GOALS = /** @type {DietGoal[]} */ ([
  {
    id: 'sport', icon: '💪', ar: 'رياضة وبناء عضل', en: 'Sport & Muscle',
    minKcal: 1800, targetOffset: 200, proteinPct: 30, carbsPct: 45, fatPct: 25,
    descAr: 'تركيز على البروتين الكافي والكربوهيدرات المعقدة للطاقة والتعافي العضلي بعد التمرين.',
    descEn: 'Higher protein and complex carbs to fuel training and muscle recovery.',
    preferredCats: ['breakfast', 'healthy_protein', 'grills_roasts', 'sandwiches', 'pizzas', 'drinks']
  },
  {
    id: 'lose', icon: '🥗', ar: 'تنحيف صحي وآمن', en: 'Healthy Fat Loss',
    minKcal: 1400, targetOffset: -300, proteinPct: 32, carbsPct: 38, fatPct: 30,
    descAr: 'عجز سعرات لطيف ومستدام مع ألياف وبروتين للشبع دون حرمان أو إرهاق.',
    descEn: 'Gentle sustainable calorie deficit with protein & fiber for fullness without deprivation.',
    preferredCats: ['breakfast', 'salads_soups', 'healthy_protein', 'seafood', 'sandwiches']
  },
  {
    id: 'gain', icon: '🥑', ar: 'زيادة وزن صحية', en: 'Healthy Weight Gain',
    minKcal: 2100, targetOffset: 350, proteinPct: 22, carbsPct: 50, fatPct: 28,
    descAr: 'وجبات مغذية وغنية بالطاقة الصحية مع سناكس أو تحليات منزلية لطيفة بين الوجبات.',
    descEn: 'Nutrient-dense hearty meals plus wholesome snacks & desserts to build steadily.',
    preferredCats: ['breakfast', 'pizzas', 'crepes', 'sandwiches', 'grills_roasts', 'desserts_baking']
  },
  {
    id: 'clean', icon: '🌿', ar: 'أكل صحي متوازن', en: 'Clean Balanced',
    minKcal: 1600, targetOffset: 0, proteinPct: 25, carbsPct: 45, fatPct: 30,
    descAr: 'توازن يومي هادئ بين الخضار والحبوب الكاملة والبروتين والدهون المفيدة.',
    descEn: 'Steady everyday balance of produce, whole grains, protein, and healthy fats.',
    preferredCats: ['breakfast', 'salads_soups', 'healthy_protein', 'sandwiches', 'pizzas']
  },
  {
    id: 'explore', icon: '🌍', ar: 'شامل وأحب تجربة كل شيء', en: 'Explore Everything',
    minKcal: 1650, targetOffset: 0, proteinPct: 22, carbsPct: 48, fatPct: 30,
    descAr: 'تشكيلة ممتعة تجمع بين الوجبات الدسمة والخفيفة والبيتزا والكريب والسندوتشات والتحليات والمشروبات المنعشة.',
    descEn: 'Fun rotating variety across hearty mains, pizzas, crepes, sandwiches, fresh bowls, desserts, and drinks.',
    preferredCats: ['breakfast', 'pizzas', 'crepes', 'sandwiches', 'grills_roasts', 'rice_pasta', 'desserts_baking', 'drinks']
  }
]);

const CAT_LABELS = {
  all: { ar: 'الكل', en: 'All', icon: '🍽️' },
  protein: { ar: 'بروتينات', en: 'Protein', icon: '🍗' },
  produce: { ar: 'خضار وفواكه', en: 'Produce', icon: '🥗' },
  grains: { ar: 'حبوب ونشويات', en: 'Grains', icon: '🌾' },
  dairy: { ar: 'ألبان وأجبان', en: 'Dairy', icon: '🥛' },
  fats_nuts: { ar: 'دهون ومكسرات', en: 'Fats & Nuts', icon: '🥑' },
  sweets_drinks: { ar: 'حلويات ومشروبات', en: 'Sweets & Drinks', icon: '🍫' }
};

/** @type {Promise<any>|null} */
let arCatalogPromise = null;
export function loadUsdaArCatalog() {
  arCatalogPromise ??= fetch('./data/usda-ar-catalog.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return arCatalogPromise;
}

const ALLERGEN_GROUPS = [
  ['milk', 'dairy'],
  ['egg', 'eggs'],
  ['wheat', 'gluten'],
  ['oat', 'oats'],
  ['peanut', 'peanuts'],
  ['nut', 'nuts', 'tree_nuts', 'tree_nut', 'almond', 'almonds'],
  ['sesame', 'tahini'],
  ['fish'],
  ['shellfish', 'shrimp', 'seafood'],
  ['soy', 'soya']
];
const ALLERGEN_REGEXES = {
  milk: /milk|cheese|yogurt|(?<!peanut\s)(?<!sesame\s)(?<!almond\s)(?<!cocoa\s)(?<!nut\s)\bbutter\b|\bcream\b|ghee|whey|feta|cheddar|mozzarella|parmesan|labneh|ricotta|cottage|swiss|halloumi|gouda|roquefort|blue cheese|ranch|caesar|provolone|nutella|white chocolate|kinder|bechamel|alfredo|mascarpone|paneer|kefir|sour cream|buttermilk|حليب|لبن|جبن|زبادي|زبدة(?!\s*(?:الفول|فول|سمسم|لوز))|كريمة|سمن|لبنة|ريكوتا|قريش|حلوم|سويسري|رانش|سيزر|نوتيلا|كيندر|بشاميل|موتزاريلا|شيدر|بارميزان|فيتا/,
  egg: /\begg|eggs|omelet|omelette|mayo|mayonnaise|caesar|aioli|بيض|مايونيز|سيزر|أومليت/,
  eggs: /\begg|eggs|omelet|omelette|mayo|mayonnaise|caesar|aioli|بيض|مايونيز|سيزر|أومليت/,
  wheat: /wheat|flour|bread|pasta|noodle|semolina|couscous|bulgur|baguette|tortilla|pizza|crepe|focaccia|ciabatta|brioche|sourdough|pita|phyllo|kunafa|calzone|crumb|bun|lotus|biscoff|oreo|cracker|bagel|ciabatta|naan|roti|paratha|flatbread|wrap|croissant|قمح|دقيق|خبز|معكرونة|باستا|نودلز|سميد|كسكس|برغل|بيتزا|كريب|فوكاتشيا|شيباتا|بريوش|باجيت|ساوردو|كنافة|بقسماط|لوتس|بسكوف|كالزوني|أوريو|تورتيلا|عيش/,
  gluten: /wheat|flour|bread|pasta|noodle|semolina|couscous|bulgur|baguette|tortilla|pizza|crepe|focaccia|ciabatta|brioche|sourdough|pita|phyllo|kunafa|calzone|crumb|bun|lotus|biscoff|oreo|oat|oats|barley|rye|soy sauce|seitan|cracker|bagel|naan|roti|paratha|flatbread|wrap|croissant|قمح|دقيق|خبز|معكرونة|باستا|نودلز|سميد|كسكس|برغل|شوفان|شعير|صويا|بيتزا|كريب|فوكاتشيا|شيباتا|بريوش|باجيت|ساوردو|كنافة|بقسماط|لوتس|بسكوف|كالزوني|أوريو|تورتيلا|عيش/,
  oats: /\boat|oats|oatmeal|porridge|granola|شوفان|جرانولا/,
  sesame: /sesame|tahini|halva|hummus|baba\s*ghanoush|سمسم|طحينة|حلاوة|حمص/,
  peanuts: /peanut|peanuts|satay|فول سوداني|سوداني/,
  tree_nuts: /almond|walnut|pistachio|cashew|hazelnut|pecan|pine nut|macadamia|pesto|nutella|kinder|praline|marzipan|لوز|جوز|عين جمل|فستق|كاجو|بندق|صنوبر|بيستو|نوتيلا|كيندر/,
  almonds: /almond|almonds|marzipan|لوز/,
  fish: /salmon|tuna|cod|fish|sardine|tilapia|mackerel|trout|anchov|سلمون|تونة|سمك|سردين|بلطي|ماكريل/,
  shellfish: /shrimp|prawn|crab|lobster|clam|mussel|squid|calamari|octopus|جمبري|روبيان|كابوريا|حبار|محار|أخطبوط/,
  soy: /\bsoy|soya|tofu|edamame|miso|tempeh|صويا|توفو|إدامامي/,
};
/** @param {string[]} list */
function expandAllergenExclusions(list) {
  const raw = new Set((list || []).map(x => String(x).toLowerCase().trim()).filter(Boolean));
  const out = new Set(raw);
  for (const grp of ALLERGEN_GROUPS) {
    if (grp.some(a => raw.has(a))) for (const a of grp) out.add(a);
  }
  return out;
}
/** @param {any} r @param {Set<string>} excl */
function isRecipeAllergenSafe(r, excl) {
  if (!r) return false;
  const tags = (r.allergenTags || []).map(a => String(a).toLowerCase().trim());
  if (tags.some(a => excl.has(a))) return false;
  const ingTxt = [
    r.title?.en || '',
    r.title?.ar || '',
    ...(r.ingredients || []).map(i => `${i.name?.en || ''} ${i.name?.ar || ''} ${i.usdaDescription || ''}`)
  ].join(' ').toLowerCase();
  for (const ex of excl) {
    const re = ALLERGEN_REGEXES[ex];
    if (re && re.test(ingTxt)) return false;
  }
  return true;
}
/**
 * BD-36: Detect whether a saved diet plan contains excluded allergens or predates new exclusions.
 * @param {any} plan @param {string[]} excludeAllergens @param {any[]} recipes
 */
export function isDietPlanStaleForExclusions(plan, excludeAllergens = [], recipes = []) {
  if (!plan || !Array.isArray(plan.days) || !plan.days.length) return false;
  const curNorm = [...new Set((excludeAllergens || []).map(x => String(x).toLowerCase().trim()).filter(Boolean))].sort();
  if (!curNorm.length) return false;
  const planExcl = new Set((Array.isArray(plan.excludedAllergens) ? plan.excludedAllergens : []).map(x => String(x).toLowerCase().trim()));
  if (curNorm.some(a => !planExcl.has(a))) return true;
  const excl = expandAllergenExclusions(curNorm);
  const byId = new Map((recipes || []).map(r => [r.recipeId, r]));
  for (const d of plan.days) {
    for (const s of (d.slots || [])) {
      const rec = byId.get(s.recipeId);
      if (rec && !isRecipeAllergenSafe(rec, excl)) return true;
    }
  }
  return false;
}

/**
 * Generates a safe, non-ED, balanced 7-day plan from real catalog recipes.
 * @param {{goalId:string, mealsPerDay:number, activity:string, baseTdee?:number, recipes:any[], excludeAllergens?:string[]}} opts
 */
export function buildSafeDietPlan(opts) {
  const goal = DIET_GOALS.find(g => g.id === opts.goalId) || DIET_GOALS[3];
  const actMult = opts.activity === 'high' ? 1.15 : opts.activity === 'low' ? 0.95 : 1.05;
  const rawTarget = Math.round(((Number(opts.baseTdee) || 1900) * actMult) + goal.targetOffset);
  // Safe medical floor: never recommend starvation diets
  const dailyKcal = Math.max(goal.minKcal, Math.min(3200, rawTarget));
  const exclRaw = [...new Set((opts.excludeAllergens || []).map(x => String(x).toLowerCase().trim()).filter(Boolean))].sort();
  const excl = expandAllergenExclusions(exclRaw);
  const safe = (opts.recipes || []).filter(r => isRecipeAllergenSafe(r, excl));
  const pickPool = (cats) => {
    const p = safe.filter(r => cats.includes(r.mealCategory));
    return p.length ? p : safe;
  };
  const safeByIds = (ids) => safe.filter(r => ids.includes(r.recipeId));
  const mergeUnique = (...pools) => {
    const seen = new Set();
    const out = [];
    for (const pool of pools) {
      for (const item of pool) {
        if (item && !seen.has(item.recipeId)) { seen.add(item.recipeId); out.push(item); }
      }
    }
    return out.length ? out : safe;
  };
  const sportFeaturedLunch = safeByIds(['R490', 'R526', 'R528', 'R527', 'R513', 'R512']);
  const sportFeaturedDinner = safeByIds(['R490', 'R526', 'R522', 'R519', 'R502', 'R500']);
  const cleanFeatured = safeByIds(['R490', 'R526', 'R519', 'R522', 'R529', 'R481', 'R489', 'R502', 'R510', 'R530']);
  const loseFeatured = safeByIds(['R490', 'R526', 'R522', 'R529', 'R481', 'R502']);
  const sweetCrepeIds = ['R503', 'R504', 'R505', 'R506', 'R507', 'R508', 'R509', 'R510'];
  const savoryCrepeIds = ['R491', 'R492', 'R493', 'R494', 'R495', 'R496', 'R497', 'R498', 'R499', 'R500', 'R501', 'R502'];
  const bPool = mergeUnique(pickPool(['breakfast']), safeByIds(['R530', 'R509', 'R510']));
  const lPool = goal.id === 'sport'
    ? mergeUnique(sportFeaturedLunch, pickPool(['healthy_protein', 'grills_roasts', 'seafood', 'lunch', 'rice_pasta']))
    : goal.id === 'lose'
      ? mergeUnique(loseFeatured, pickPool(['salads_soups', 'healthy_protein', 'lunch', 'seafood']))
      : goal.id === 'clean'
        ? mergeUnique(cleanFeatured, pickPool(['healthy_protein', 'salads_soups', 'grills_roasts', 'seafood', 'lunch']))
        : goal.id === 'gain'
          ? mergeUnique(pickPool(['pizzas', 'sandwiches', 'grills_roasts', 'stews_comfort', 'rice_pasta', 'fast_food']), safe.filter(r => savoryCrepeIds.includes(r.recipeId)))
          : mergeUnique(pickPool(['pizzas', 'sandwiches', 'grills_roasts', 'stews_comfort', 'rice_pasta', 'asian_bowls', 'fast_food', 'seafood']), safe.filter(r => savoryCrepeIds.includes(r.recipeId)));
  const dPool = goal.id === 'sport'
    ? mergeUnique(sportFeaturedDinner, pickPool(['healthy_protein', 'grills_roasts', 'seafood', 'dinner']))
    : goal.id === 'lose'
      ? mergeUnique(loseFeatured, pickPool(['salads_soups', 'healthy_protein', 'dinner', 'seafood']))
      : goal.id === 'clean'
        ? mergeUnique(cleanFeatured, pickPool(['salads_soups', 'healthy_protein', 'dinner', 'seafood']))
        : goal.id === 'gain'
          ? mergeUnique(safe.filter(r => savoryCrepeIds.includes(r.recipeId)), pickPool(['pizzas', 'sandwiches', 'grills_roasts', 'stews_comfort', 'rice_pasta', 'healthy_protein']))
          : mergeUnique(safe.filter(r => savoryCrepeIds.includes(r.recipeId)), pickPool(['sandwiches', 'pizzas', 'grills_roasts', 'stews_comfort', 'rice_pasta', 'dinner', 'healthy_protein']));
  const sPool = (goal.id === 'gain' || goal.id === 'explore')
    ? mergeUnique(safeByIds(sweetCrepeIds), pickPool(['desserts_baking', 'snacks_sweets', 'drinks']))
    : mergeUnique(safeByIds(['R509', 'R510', 'R530']), pickPool(['drinks', 'desserts_baking', 'snacks_sweets']));
  const mealsN = Math.min(4, Math.max(3, Number(opts.mealsPerDay) || 3));
  const kcalOf = (r) => Math.max(0, Number(r?.perServing?.kcal) || 0);
  const byHighKcal = (pool) => [...pool].sort((a, b) => kcalOf(b) - kcalOf(a));
  const byLowKcal = (pool) => [...pool].sort((a, b) => kcalOf(a) - kcalOf(b));
  const slotPools = [bPool, lPool, dPool, ...(mealsN >= 4 ? [sPool] : [])];

  const days = Array.from({ length: 7 }, (_, i) => {
    // Rotate evenly across each pool using prime stride so 7-day plans showcase broad catalog diversity.
    const pick = (pool, off) => {
      const len = pool.length;
      if (!len) return null;
      const stride = len > 7 ? 7 : Math.max(1, Math.min(3, len - 1));
      return pool[(i * stride + off) % len] || null;
    };
    const rawSlots = [
      { slot: 'breakfast', time: '08:30', rec: pick(bPool, 0), poolIdx: 0 },
      { slot: 'lunch', time: '14:00', rec: pick(lPool, 1), poolIdx: 1 },
      { slot: 'dinner', time: '19:30', rec: pick(dPool, 2), poolIdx: 2 },
      ...(mealsN >= 4 ? [{ slot: 'snack', time: '16:30', rec: pick(sPool, 0), poolIdx: 3 }] : [])
    ];
    let baseSum = rawSlots.reduce((s, x) => s + kcalOf(x.rec), 0);
    // Greedy swap pass: keep daily baseSum cleanly inside [dailyKcal / 2.2, dailyKcal / 0.65]
    // so reasonable serving scales converge within ±10% of dailyKcal without starving or over-scaling.
    for (let step = 0; step < 6 && baseSum > 0; step++) {
      if (baseSum < dailyKcal / 2.15) {
        let lowIdx = 0;
        for (let j = 1; j < rawSlots.length; j++) if (kcalOf(rawSlots[j].rec) < kcalOf(rawSlots[lowIdx].rec)) lowIdx = j;
        const pool = byHighKcal(slotPools[rawSlots[lowIdx].poolIdx] || safe);
        const upgrade = pool[(i + step) % Math.min(8, Math.max(1, pool.length))];
        const fallbackHigh = byHighKcal(safe)[i % Math.min(10, Math.max(1, safe.length))];
        const cand = (upgrade && kcalOf(upgrade) > kcalOf(rawSlots[lowIdx].rec)) ? upgrade : fallbackHigh;
        if (cand && kcalOf(cand) > kcalOf(rawSlots[lowIdx].rec)) {
          rawSlots[lowIdx].rec = cand;
          baseSum = rawSlots.reduce((s, x) => s + kcalOf(x.rec), 0);
        } else break;
      } else if (baseSum > dailyKcal / 0.65) {
        let hiIdx = 0;
        for (let j = 1; j < rawSlots.length; j++) if (kcalOf(rawSlots[j].rec) > kcalOf(rawSlots[hiIdx].rec)) hiIdx = j;
        const pool = byLowKcal(slotPools[rawSlots[hiIdx].poolIdx] || safe).filter(r => kcalOf(r) >= 60);
        const down = pool[(i + step) % Math.min(8, Math.max(1, pool.length))];
        const fallbackLow = byLowKcal(safe).filter(r => kcalOf(r) >= 60)[i % Math.min(10, Math.max(1, safe.length))];
        const cand = (down && kcalOf(down) < kcalOf(rawSlots[hiIdx].rec)) ? down : fallbackLow;
        if (cand && kcalOf(cand) < kcalOf(rawSlots[hiIdx].rec)) {
          rawSlots[hiIdx].rec = cand;
          baseSum = rawSlots.reduce((s, x) => s + kcalOf(x.rec), 0);
        } else break;
      } else break;
    }
    const rawScale = baseSum > 0 ? dailyKcal / baseSum : 1;
    let scale = Math.round(Math.max(0.55, Math.min(2.6, rawScale)) * 20) / 20;
    let slots = rawSlots.map(x => {
      const k = kcalOf(x.rec);
      return {
        slot: x.slot, time: x.time,
        recipeId: x.rec?.recipeId || '', title: x.rec?.title || null,
        servingScale: scale,
        kcal: Math.round(k * scale)
      };
    });
    let totalKcal = slots.reduce((s, x) => s + x.kcal, 0);
    // Fine-tune scale to 0.01 precision if 0.05 rounding left total outside ±8%.
    if (baseSum > 0 && Math.abs(totalKcal - dailyKcal) / dailyKcal > 0.08) {
      scale = Math.round(Math.max(0.5, Math.min(3.0, dailyKcal / baseSum)) * 100) / 100;
      slots = rawSlots.map(x => {
        const k = kcalOf(x.rec);
        return {
          slot: x.slot, time: x.time,
          recipeId: x.rec?.recipeId || '', title: x.rec?.title || null,
          servingScale: scale,
          kcal: Math.round(k * scale)
        };
      });
      totalKcal = slots.reduce((s, x) => s + x.kcal, 0);
    }
    return {
      day: i + 1,
      totalKcal,
      targetKcal: dailyKcal,
      slots
    };
  });

  return {
    goalId: goal.id,
    dailyKcal,
    proteinG: Math.round((dailyKcal * (goal.proteinPct / 100)) / 4),
    carbsG: Math.round((dailyKcal * (goal.carbsPct / 100)) / 4),
    fatG: Math.round((dailyKcal * (goal.fatPct / 100)) / 9),
    mealsPerDay: mealsN,
    activity: opts.activity || 'mid',
    excludedAllergens: exclRaw,
    createdAt: Date.now(),
    days
  };
}

/**
 * Renders the 100% Arabic-first visual Calorie Lookup tab.
 * @param {HTMLElement} host
 * @param {{lang:'ar'|'en', esc:(s:string)=>string, index:any, state:any, saveNow:()=>unknown, toast:(s:string)=>void}} ctx
 */
export async function renderArabicUsdaTab(host, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const catalog = await loadUsdaArCatalog();
  if (!host.isConnected) return;

  const byFdc = new Map((ctx.index?.rows || []).map(r => [Number(r[0]), r]));
  let activeCat = 'all';
  let query = '';
  let grams = 100;

  host.innerHTML = `<section class="k-box" style="display:grid;gap:10px">
    <h3>${esc(t('حاسبة السعرات الذكية (بالعربية بالكامل)', 'Smart Calorie Lookup'))}</h3>
    <p class="tiny muted">${esc(t('ابحثي بأي اسم عربي أو اختاري تصنيفًا، وضبطي الجرامات لتعرفي السعرات والبروتين والنشويات والدهون فورًا.', 'Search any Arabic or English food name, pick a category, and scale grams instantly.'))}</p>
    <div class="k-row">
      <input id="uaSearchIn" type="search" value="${esc(query)}" placeholder="${esc(t('مثال: دجاج، بيض، أرز، تفاح، شوفان، جبنة…', 'e.g. chicken, egg, rice, apple, oats…'))}" style="flex:1 1 180px">
      <label class="tiny">${esc(t('الوزن (جم)', 'Grams'))} <input id="uaGramsIn" type="number" min="1" max="2000" value="${grams}" style="width:78px"></label>
    </div>
    <div class="k-row k-category" id="uaCats">
      ${Object.entries(CAT_LABELS).map(([k, v]) => `<button type="button" data-ua-cat="${k}" aria-pressed="${k === activeCat}">${v.icon} ${esc(ar ? v.ar : v.en)}</button>`).join('')}
    </div>
  </section>
  <div class="k-grid" id="uaResults"></div>`;

  const resHost = /** @type {HTMLElement} */ (host.querySelector('#uaResults'));

  let uaLimit = 24;
  const drawResults = () => {
    const q = query.trim().toLowerCase();
    const factor = Math.max(1, Math.min(2000, grams)) / 100;
    const curated = (catalog?.items || catalog?.foods || []).filter(item => {
      if (activeCat !== 'all' && item.cat !== activeCat) return false;
      if (!q) return true;
      const hay = `${item.ar} ${item.en} ${(item.aliasesAr || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });

    /** @type {{id:number, title:string, sub:string, kcal:number|null, p:number|null, c:number|null, f:number|null, fb:number|null}[]} */
    const rows = curated.map(it => {
      const r = byFdc.get(Number(it.fdcId));
      return {
        id: Number(it.fdcId),
        title: ar ? it.ar : it.en,
        sub: ar ? (CAT_LABELS[it.cat]?.ar || '') : (CAT_LABELS[it.cat]?.en || ''),
        kcal: r?.[3] ?? null, p: r?.[4] ?? null, f: r?.[5] ?? null, c: r?.[6] ?? null, fb: r?.[7] ?? null
      };
    });

    // If user typed a specific Arabic or English term with few curated hits, translate via keywordMap & search all 7,793 USDA rows
    if (q && rows.length < 12 && ctx.index) {
      let enQ = q;
      const kwMap = catalog?.keywordMap || {};
      for (const [arKey, enVal] of Object.entries(kwMap)) {
        if (q.includes(arKey)) { enQ = String(enVal); break; }
      }
      const seen = new Set(rows.map(x => x.id));
      const fallback = searchUsdaFoods(ctx.index, enQ, { limit: 48, offset: 0 });
      for (const r of (fallback.results || fallback.rows || [])) {
        const fid = Number(r.fdcId ?? r[0]);
        if (!Number.isFinite(fid) || seen.has(fid)) continue;
        seen.add(fid);
        const desc = String(r.description ?? r[1] ?? '');
        const nut = r.nutrients || null;
        rows.push({
          id: fid,
          title: ar ? `${q} (${desc.slice(0, 38)})` : desc,
          sub: t('مرجع غذائي USDA', 'USDA SR Legacy'),
          kcal: nut ? nut.kcal : (r[3] ?? null),
          p: nut ? nut.protein_g : (r[4] ?? null),
          f: nut ? nut.fat_g : (r[5] ?? null),
          c: nut ? nut.carbohydrate_g : (r[6] ?? null),
          fb: nut ? nut.fiber_g : (r[7] ?? null)
        });
      }
    }

    const fmt = (v) => (v == null ? '—' : String(Math.round(Number(v) * factor * 10) / 10));
    const shownRows = rows.slice(0, uaLimit);
    resHost.innerHTML = shownRows.map(item => {
      const p = Number(item.p || 0) * factor, c = Number(item.c || 0) * factor, f = Number(item.f || 0) * factor;
      const sum = Math.max(1, p + c + f);
      return `<article class="k-box" style="gap:8px;padding:12px">
        <div class="k-row k-meta"><span class="k-tag">${esc(item.sub)}</span><b>${grams} ${esc(t('جم', 'g'))}</b></div>
        <h4 style="font-size:.98rem">${esc(item.title)}</h4>
        <div style="font-size:1.25rem;font-weight:800;color:var(--primary-strong)">${item.kcal == null ? '—' : Math.round(Number(item.kcal) * factor)} <small class="tiny muted">${esc(t('سعرة حرارية', 'kcal'))}</small></div>
        <div style="display:flex;height:8px;border-radius:999px;overflow:hidden;background:var(--blush)">
          <span style="width:${(p / sum * 100).toFixed(1)}%;background:#7B3F52" title="${esc(t('بروتين', 'Protein'))}"></span>
          <span style="width:${(c / sum * 100).toFixed(1)}%;background:#E6B77A" title="${esc(t('نشويات', 'Carbs'))}"></span>
          <span style="width:${(f / sum * 100).toFixed(1)}%;background:#8FA67A" title="${esc(t('دهون', 'Fat'))}"></span>
        </div>
        <div class="tiny muted">${esc(t('بروتين', 'Protein'))} ${fmt(item.p)}g · ${esc(t('نشويات', 'Carbs'))} ${fmt(item.c)}g · ${esc(t('دهون', 'Fat'))} ${fmt(item.f)}g</div>
        <button type="button" class="btn soft sm" data-ua-log="${esc(item.title)}" data-ua-kcal="${item.kcal == null ? 0 : Math.round(Number(item.kcal) * factor)}">${esc(t('+ سجّلها في يومي', '+ Log to today'))}</button>
      </article>`;
    }).join('') + (rows.length > uaLimit ? `<button type="button" class="btn soft" id="uaMoreBtn" style="grid-column:1/-1">${esc(t(`عرض المزيد (${rows.length - uaLimit})`, `Show more (${rows.length - uaLimit})`))}</button>` : '') || `<p class="tiny muted">${esc(t('لا توجد نتائج مطابقة — جرّبي كلمة أبسط مثل: بيض أو دجاج أو تفاح.', 'No matches found — try a simpler word like egg, chicken, or apple.'))}</p>`;

    resHost.querySelector('#uaMoreBtn')?.addEventListener('click', () => { uaLimit += 24; drawResults(); ctx.toast?.(t('+24 صنفًا جديدًا', '+24 more foods loaded')); });

    resHost.querySelectorAll('[data-ua-log]').forEach(b => b.addEventListener('click', () => {
      const ks = ctx.state.kitchenState ??= {};
      const log = ks.mealLog ??= [];
      const el = /** @type {HTMLElement} */ (b);
      log.push({ id: `ml_${Date.now()}`, title: el.dataset.uaLog || '', kcal: Number(el.dataset.uaKcal || 0), grams, date: new Date().toISOString().slice(0, 10) });
      ctx.saveNow();
      ctx.toast(t(`تم تسجيل ${el.dataset.uaLog} في يومكِ ✓`, `Logged ${el.dataset.uaLog} ✓`));
    }));
  };

  host.querySelector('#uaSearchIn')?.addEventListener('input', e => { query = /** @type {HTMLInputElement} */ (e.target).value; drawResults(); });
  host.querySelector('#uaGramsIn')?.addEventListener('input', e => { grams = Math.max(1, Number(/** @type {HTMLInputElement} */ (e.target).value) || 100); drawResults(); });
  host.querySelectorAll('[data-ua-cat]').forEach(b => b.addEventListener('click', () => {
    activeCat = /** @type {HTMLElement} */ (b).dataset.uaCat || 'all';
    host.querySelectorAll('[data-ua-cat]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    drawResults();
  }));
  drawResults();
}

/**
 * Renders the Personal Diet Plan Builder tab.
 * @param {HTMLElement} host
 * @param {{lang:'ar'|'en', esc:(s:string)=>string, recipes:any[], state:any, saveNow:()=>unknown, toast:(s:string)=>void, onOpenRecipe:(id:string)=>void}} ctx
 */
export function renderDietBuilderTab(host, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const existing = ctx.state.dietPlan || null;
  let goalId = existing?.goalId || 'clean';
  let mealsPerDay = existing?.mealsPerDay || 4;
  let activity = existing?.activity || 'mid';

  const draw = () => {
    const activeExcl = ctx.state.kitchenState?.allergensExclude || [];
    if (ctx.state.dietPlan && isDietPlanStaleForExclusions(ctx.state.dietPlan, activeExcl, ctx.recipes)) {
      ctx.state.dietPlan = buildSafeDietPlan({
        goalId: ctx.state.dietPlan.goalId || goalId,
        mealsPerDay: ctx.state.dietPlan.mealsPerDay || mealsPerDay,
        activity: ctx.state.dietPlan.activity || activity,
        recipes: ctx.recipes,
        excludeAllergens: activeExcl
      });
      ctx.saveNow();
    }
    const plan = ctx.state.dietPlan;
    const slotName = { breakfast: t('الإفطار', 'Breakfast'), lunch: t('الغداء', 'Lunch'), dinner: t('العشاء', 'Dinner'), snack: t('سناك / تحلية', 'Snack / Dessert') };
    host.innerHTML = `<section class="k-box" style="display:grid;gap:10px">
      <h3>${esc(t('صمّمي نظامكِ الغذائي الشخصي', 'Personal Diet Plan Builder'))}</h3>
      <p class="tiny muted">${esc(t(`اختاري هدفكِ وسنرتّب لكِ جدول وجبات 7 أيام متوازنًا وآمنًا من وصفات المطبخ (${(ctx.recipes || []).length} وصفة).`, `Pick your goal to build a safe, balanced 7-day plan from our ${(ctx.recipes || []).length} recipes.`))}</p>
      <div class="k-row" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));gap:8px">
        ${DIET_GOALS.map(g => `<button type="button" data-dp-goal="${g.id}" aria-pressed="${goalId === g.id}" style="display:grid;gap:4px;text-align:start;height:auto;padding:10px"><b>${g.icon} ${esc(ar ? g.ar : g.en)}</b><small class="tiny" style="opacity:.8">${esc(ar ? g.descAr : g.descEn)}</small></button>`).join('')}
      </div>
      <div class="k-row">
        <label class="tiny">${esc(t('عدد الوجبات', 'Meals/day'))} <select id="dpMeals" class="inp"><option value="3"${mealsPerDay === 3 ? ' selected' : ''}>3</option><option value="4"${mealsPerDay === 4 ? ' selected' : ''}>4</option></select></label>
        <label class="tiny">${esc(t('النشاط اليومي', 'Activity'))} <select id="dpAct" class="inp">
          <option value="low"${activity === 'low' ? ' selected' : ''}>${esc(t('هادئ', 'Light'))}</option>
          <option value="mid"${activity === 'mid' ? ' selected' : ''}>${esc(t('متوسط', 'Moderate'))}</option>
          <option value="high"${activity === 'high' ? ' selected' : ''}>${esc(t('نشيط / رياضة', 'Active / Sport'))}</option>
        </select></label>
        <button type="button" class="btn k-main" id="dpBuildBtn">${esc(t('إنشاء خطة 7 أيام', 'Build 7-Day Plan'))}</button>
      </div>
      <p class="tiny muted">${esc(t('تنبيه لطيف: الخطة تثقيفية ومتوازنة بحد أدنى آمن للسعرات — استشيري أخصائية تغذية للحالات الطبية الخاصة.', 'Educational balanced guidance with safe calorie floors — consult a dietitian for medical needs.'))}</p>
    </section>
    ${plan?.days?.length ? `<section class="k-box" style="display:grid;gap:8px">
      <div class="k-row k-meta">
        <b>${esc((DIET_GOALS.find(g => g.id === plan.goalId)?.[ar ? 'ar' : 'en']) || '')}</b>
        <span class="k-tag">${plan.dailyKcal} ${esc(t('سعرة/يوم', 'kcal/day'))}</span>
      </div>
      <div class="tiny muted">${esc(t('بروتين', 'Protein'))}: <b>${plan.proteinG}g</b> · ${esc(t('نشويات', 'Carbs'))}: <b>${plan.carbsG}g</b> · ${esc(t('دهون', 'Fat'))}: <b>${plan.fatG}g</b></div>
      <div class="k-grid">${plan.days.map(d => `<article class="k-box" style="padding:10px;gap:6px">
        <h4>${esc(t('اليوم', 'Day'))} ${d.day}</h4>
        ${d.slots.map(s => `<button type="button" class="k-line" style="width:100%;border:0;background:transparent;text-align:start;min-height:36px" data-dp-open="${esc(s.recipeId)}" data-dp-scale="${esc(String(s.servingScale || 1))}"><span><b>${esc(slotName[s.slot] || s.slot)}</b> · <small class="muted">${esc(s.time)}${s.servingScale && s.servingScale !== 1 ? ` · ${s.servingScale}×` : ''}</small><br>${esc(s.title?.[ctx.lang] || '')}</span><small dir="ltr">${s.kcal ? Math.round(s.kcal) + ' kcal' : ''}</small></button>`).join('')}
      </article>`).join('')}</div>
    </section>` : ''}`;

    host.querySelectorAll('[data-dp-goal]').forEach(b => b.addEventListener('click', () => { goalId = /** @type {HTMLElement} */ (b).dataset.dpGoal || 'clean'; draw(); }));
    host.querySelector('#dpMeals')?.addEventListener('change', e => { mealsPerDay = Number(/** @type {HTMLSelectElement} */ (e.target).value) || 4; });
    host.querySelector('#dpAct')?.addEventListener('change', e => { activity = /** @type {HTMLSelectElement} */ (e.target).value || 'mid'; });
    host.querySelector('#dpBuildBtn')?.addEventListener('click', () => {
      ctx.state.dietPlan = buildSafeDietPlan({
        goalId, mealsPerDay, activity, recipes: ctx.recipes,
        excludeAllergens: ctx.state.kitchenState?.allergensExclude || []
      });
      ctx.saveNow();
      ctx.toast(t('تم إنشاء خطتكِ الغذائية لـ 7 أيام ✓', 'Your 7-day plan is ready ✓'));
      draw();
    });
    host.querySelectorAll('[data-dp-open]').forEach(b => b.addEventListener('click', () => {
      const el = /** @type {HTMLElement} */ (b);
      const id = el.dataset.dpOpen;
      const sc = Number(el.dataset.dpScale);
      if (id) ctx.onOpenRecipe(id, Number.isFinite(sc) && sc > 0 ? sc : undefined);
    }));
  };
  draw();
}
