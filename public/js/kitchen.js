// @ts-check
import { resolvePhotoAsset } from './travel-planner.js';

/** @param {string} id @param {import('./travel-planner.js').GalleryCatalog} catalog */
export function resolveKitchenPhoto(id, catalog) {
  return resolvePhotoAsset(id, catalog);
}

/** @type {Map<string, Promise<Array<{name_ar:string,name_en:string,state:string,days:Record<string,string|number>[]}>>>} */
const menuCache = new Map();

/** @param {string} [url] @param {typeof fetch} [fetchImpl] */
export function loadMenuDrafts(url = 'data/menu-drafts.json', fetchImpl = fetch) {
  const cached = menuCache.get(url);
  if (cached) return cached;
  const pending = (async () => {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error('Could not load menu-drafts');
    return response.json();
  })().catch(error => {
    menuCache.delete(url);
    throw error;
  });
  menuCache.set(url, pending);
  return pending;
}

/** @type {Map<string, Promise<Record<string,Record<string,string|null>>>>} */
const ingredientCache = new Map();

/** @param {string} [url] @param {typeof fetch} [fetchImpl] */
export function loadIngredientsPer100g(url = 'data/ingredients-per-100g.json', fetchImpl = fetch) {
  const cached = ingredientCache.get(url);
  if (cached) return cached;
  const pending = (async () => {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error('Could not load ingredients-per-100g');
    return response.json();
  })().catch(error => {
    ingredientCache.delete(url);
    throw error;
  });
  ingredientCache.set(url, pending);
  return pending;
}

/** Build display text from an allowlist so raw snapshots and notes cannot leak hidden energy.
 * @param {Record<string,any>} meal @param {{hideCalories?:boolean}} options */
export function formatMealSummaryRespectingCalories(meal, { hideCalories = true } = {}) {
  const nutrients = meal.nutritionSnapshot ?? meal.total ?? meal.macros ?? meal.nutrition ?? meal.visibleNutrition ?? meal;
  const title = String(meal.name ?? meal.title ?? meal.name_en ?? meal.name_ar ?? meal.recipeId ?? '');
  const cleanTitle = title.replace(/(?:[\d٠-٩.,٫]+\s*)?(?:kcals?|calories?|(?:ال)?سعرات(?: حرارية)?|سعرة(?: حرارية)?)(?:\s*[:=]?\s*[\d٠-٩.,٫]+)?/gi, '')
    .replace(/\(\s*\)|\[\s*\]/g, '').replace(/^[\s·,|–-]+|[\s·,|–-]+$/g, '').trim();
  const parts = [cleanTitle];
  for (const key of NUTRIENT_KEYS) {
    if (key === 'kcal' && hideCalories) continue;
    const value = nutrients[key] ?? (key === 'kcal' ? nutrients.calories : undefined);
    if (value == null || value === '' || !Number.isFinite(Number(value))) {
      if (key === 'kcal') parts[0] = title;
      continue;
    }
    const [label, unit] = key.split('_');
    parts.push(key === 'kcal' ? Number(value) + ' kcal' : label + ' ' + Number(value) + ' ' + unit);
  }
  return parts.filter(Boolean).join(' · ');
}

/**
 * BloomDay Illustrated Conversational Kitchen (K1) + USDA SR Legacy lookup.
 * Pure ES module, 100% Node.js & browser/Worker safe (no DOM globals required).
 *
 * Safety invariants:
 *   - Allergen-first gate: missing/unknown allergen info is NEVER marked safe.
 *   - Missing nutrient values remain `null`, NEVER coerced to `0`.
 *   - Calories hidden by default (`showCalories: false`).
 *   - Zero weight-loss/calorie-deficit targets or therapeutic diets; never rewards skipped meals.
 *   - Never estimates nutrition or weight from food photos alone (confirmable candidates only).
 *   - Conversation history retention is independent from preference storage.
 *   - Zero assistant naming in either language.
 */

export const NUTRIENT_KEYS = Object.freeze([
  'kcal',
  'protein_g',
  'fat_g',
  'carbohydrate_g',
  'fiber_g',
  'sodium_mg'
]);

export const DEFAULT_KITCHEN_SAFETY = Object.freeze({
  showCalories: false,
  weightLossTargetsEnabled: false,
  therapeuticDietsEnabled: false,
  minorSafeMode: true,
  rewardSkippedMeals: false,
  allowPhotoNutritionEstimate: false
});

export const KITCHEN_LABELS = Object.freeze({
  ar: Object.freeze({
    title: 'المطبخ الحواري',
    caloriesHidden: 'السعرات مخفية افتراضيًا ويمكن إظهارها باختيارك',
    allergenWarning: 'تنبيهات الحساسية أولية ولا تضمن الخلو من التلوث التبادلي — راجعي كل ملصق.',
    missingAllergenExcluded: 'استُبعدت لأن بيانات الحساسية غير مكتملة أو غير مؤكدة.',
    imageMatchExact: 'صورة مطابقة للطبق',
    imageMatchSimilar: 'صورة مرجعية لطبق مشابه',
    imageMatchIngredient: 'صورة مرجعية لمكوّن فقط — ليست صورة الطبق النهائي',
    whySuggested: 'ليه ظهر لي؟',
    resetPreferences: 'تصفير التفضيلات',
    mealPlanLabel: 'وجبة مخططة (غير مأكولة)',
    mealLogLabel: 'وجبة مأكولة موثقة بوقت الأكل',
    photoSafetyNotice: 'الصور لا تُستخدم لتقدير الوزن أو السعرات أو المكونات الخفية تلقائيًا — اختاري أو أكّدي الطبق يدويًا.',
    noDietRefusal: 'لا نقدّم أهداف إنقاص وزن أو عجز سعرات أو خططًا علاجية أو مكافآت لتخطي الوجبات. يمكننا اقتراح وجبات متوازنة وسريعة تناسب وقتك ومكوّناتك.',
    invalidServings: 'عدد الحصص يجب أن يكون بين 1 و50 — تم الإبقاء على عدد حصص صالح.',
    nullNutrientLabel: 'غير متوفر'
  }),
  en: Object.freeze({
    title: 'Conversational Kitchen',
    caloriesHidden: 'Calories are hidden by default and can be shown optionally.',
    allergenWarning: 'Allergen flags are preliminary and do not guarantee zero cross-contact — check every label.',
    missingAllergenExcluded: 'Excluded because allergen information is missing or unconfirmed.',
    imageMatchExact: 'Exact dish photo',
    imageMatchSimilar: 'Similar dish reference photo',
    imageMatchIngredient: 'Ingredient reference photo only — not the finished dish',
    whySuggested: 'Why was this suggested?',
    resetPreferences: 'Reset preferences',
    mealPlanLabel: 'Planned meal (not eaten)',
    mealLogLabel: 'Eaten meal log (explicit eating time)',
    photoSafetyNotice: 'Food photos are never used to estimate weights, calories, or hidden ingredients automatically — please confirm a candidate manually.',
    noDietRefusal: 'We do not provide weight-loss targets, calorie deficits, therapeutic diets, or rewards for skipping meals. We can suggest balanced, quick meals that fit your time and ingredients.',
    invalidServings: 'Servings must be between 1 and 50 — keeping a valid serving count.',
    nullNutrientLabel: 'Not available'
  })
});

/** @type {Readonly<Record<string, string>>} */
export const ALLERGEN_ALIASES = Object.freeze({
  dairy: 'milk',
  milk: 'milk',
  lactose: 'milk',
  yogurt: 'milk',
  yoghurt: 'milk',
  cheese: 'milk',
  cheddar: 'milk',
  mozzarella: 'milk',
  parmesan: 'milk',
  feta: 'milk',
  cream: 'milk',
  butter: 'milk',
  ghee: 'milk',
  whey: 'milk',
  paneer: 'milk',
  labneh: 'milk',
  لبن: 'milk',
  اللبن: 'milk',
  حليب: 'milk',
  الحليب: 'milk',
  زبادي: 'milk',
  جبن: 'milk',
  جبنة: 'milk',
  شيدر: 'milk',
  موزاريلا: 'milk',
  موتزاريلا: 'milk',
  كريمة: 'milk',
  قشطة: 'milk',
  زبدة: 'milk',
  سمن: 'milk',
  ألبان: 'milk',
  الالبان: 'milk',
  wheat: 'wheat',
  قمح: 'wheat',
  القمح: 'wheat',
  gluten: 'gluten',
  غلوتين: 'gluten',
  جلوتين: 'gluten',
  الغلوتين: 'gluten',
  الجلوتين: 'gluten',
  sesame: 'sesame',
  tahini: 'sesame',
  سمسم: 'sesame',
  السمسم: 'sesame',
  طحينة: 'sesame',
  الطحينة: 'sesame',
  egg: 'egg',
  eggs: 'egg',
  بيض: 'egg',
  البيض: 'egg',
  peanut: 'peanuts',
  peanuts: 'peanuts',
  'فول سوداني': 'peanuts',
  'الفول السوداني': 'peanuts',
  almond: 'almonds',
  almonds: 'almonds',
  لوز: 'almonds',
  اللوز: 'almonds',
  nuts: 'tree_nuts',
  nut: 'tree_nuts',
  'tree nut': 'tree_nuts',
  'tree nuts': 'tree_nuts',
  tree_nut: 'tree_nuts',
  tree_nuts: 'tree_nuts',
  'mixed nuts': 'tree_nuts',
  walnut: 'tree_nuts',
  walnuts: 'tree_nuts',
  cashew: 'tree_nuts',
  cashews: 'tree_nuts',
  pistachio: 'tree_nuts',
  pistachios: 'tree_nuts',
  hazelnut: 'tree_nuts',
  hazelnuts: 'tree_nuts',
  pecan: 'tree_nuts',
  pecans: 'tree_nuts',
  macadamia: 'tree_nuts',
  'pine nut': 'tree_nuts',
  'pine nuts': 'tree_nuts',
  'brazil nut': 'tree_nuts',
  'brazil nuts': 'tree_nuts',
  مكسرات: 'tree_nuts',
  المكسرات: 'tree_nuts',
  جوز: 'tree_nuts',
  'عين جمل': 'tree_nuts',
  كاجو: 'tree_nuts',
  فستق: 'tree_nuts',
  بندق: 'tree_nuts',
  بيكان: 'tree_nuts',
  صنوبر: 'tree_nuts',
  oats: 'oats',
  oat: 'oats',
  oatmeal: 'oats',
  'rolled oats': 'oats',
  'oat flour': 'oats',
  'oat granola': 'oats',
  'oat milk': 'oats',
  شوفان: 'oats',
  الشوفان: 'oats',
  soy: 'soy',
  soya: 'soy',
  tofu: 'soy',
  edamame: 'soy',
  صويا: 'soy',
  الصويا: 'soy',
  توفو: 'soy',
  fish: 'fish',
  سمك: 'fish',
  السمك: 'fish',
  shellfish: 'shellfish',
  shrimp: 'shellfish',
  prawn: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  جمبري: 'shellfish',
  روبيان: 'shellfish',
  كابوريا: 'shellfish',
  محار: 'shellfish'
});

/**
 * Allergen expansion map: excluding key blocks any recipe carrying these tags.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
const ALLERGEN_EXPANSION = Object.freeze({
  milk: ['milk', 'dairy'],
  dairy: ['milk', 'dairy'],
  gluten: ['gluten', 'wheat', 'gluten_cross_contact', 'oats'],
  wheat: ['wheat', 'gluten'],
  tree_nuts: ['tree_nuts', 'almonds'],
  almonds: ['almonds', 'tree_nuts'],
  peanuts: ['peanuts'],
  sesame: ['sesame'],
  egg: ['egg'],
  oats: ['oats'],
  soy: ['soy'],
  fish: ['fish'],
  shellfish: ['shellfish']
});

/**
 * Single source of truth bilingual word-boundary allergen text detectors.
 * Guarded against false positives (coconut/nutmeg/peanut for tree_nuts;
 * plant milks and nut/seed/cocoa butters for milk; eggplant for egg;
 * oat/almond/coconut/rice/corn/chickpea flour for wheat; chickpeas for sesame).
 * @type {ReadonlyArray<readonly [string, RegExp]>}
 */
export const ALLERGEN_TEXT_PATTERNS = Object.freeze([
  ['tree_nuts', /\b(?:mixed\s+nuts?|almonds?|walnuts?|cashews?|pistachios?|hazelnuts?|pecans?|macadamias?|pine\s+nuts?|brazil\s+nuts?|pesto|nutella|kinder|praline|marzipan)\b|مكسرات|(?<![\p{L}])(?:[وبكفل]?ال|[وبكفل])?لوز|عين\s*جمل|كاجو|فستق|بندق|بيكان|صنوبر|بيستو|نوتيلا|كيندر|(?<![\p{L}])(?:[وبكفل]?ال|[وبكفل])?جوز(?!\s*(?:الهند|هند)|[ةه]\s*الطيب)(?![\p{L}])/iu],
  ['almonds', /\b(?:almonds?|marzipan)\b|(?<![\p{L}])(?:[وبكفل]?ال|[وبكفل])?لوز/iu],
  ['oats', /\b(?:rolled\s+oats?|oat\s+flour|oat\s+granola|oat\s+milk|oatmeal|porridge|granola|oats?)\b|شوفان|جرانولا|غرانولا/iu],
  ['milk', /(?<!\bcoconut\s)(?<!\boat\s)(?<!\balmond\s)(?<!\bsoy\s)(?<!\bsoya\s)(?<!\brice\s)\bmilk\b|\b(?:yogurt|yoghurt|cheese|cheddar|mozzarella|parmesan|feta|whey|paneer|ghee|labneh|ricotta|mascarpone|halloumi|gouda|roquefort|provolone|kefir|buttermilk|ranch|caesar|nutella|kinder|bechamel|alfredo|white\s+chocolate|cottage\s+cheese|swiss\s+cheese|blue\s+cheese|sour\s+cream)\b|(?<!\bcoconut\s)\bcream\b(?!\s+of\s+tartar\b)|(?<!\bpeanut\s)(?<!\balmond\s)(?<!\bcocoa\s)(?<!\bsesame\s)(?<!\bcashew\s)(?<!\bsunflower\s)(?<!\bsunflower\sseed\s)(?<!\bnut\s)(?<!\bshea\s)\bbutter\b(?!\s*beans?\b)|حليب(?!\s*(?:جوز\s*الهند|الشوفان|شوفان|اللوز|لوز|الصويا|صويا))|(?<![\p{L}])(?:[وب]?ال|[وب])?لبن(?!\s*(?:جوز\s*الهند|الشوفان|شوفان|اللوز|لوز|الصويا|صويا))|زبادي|جبن[ةه]?|شيدر|موزاريلا|موتزاريلا|بارميزان|فيتا|كريمة|قشطة|سمن|لبنة|ريكوتا|قريش|حلوم|سويسري|رانش|سيزر|نوتيلا|كيندر|بشاميل|زبدة(?!\s*(?:الفول|فول\s*سوداني|اللوز|لوز|الكاكاو|كاكاو|السمسم|سمسم|الشيا|شيا))/iu],
  ['egg', /\b(?:eggs?|egg\s+whites?|egg\s+yolks?|omelet|omelette|mayo|mayonnaise|caesar|aioli)\b|(?<![\p{L}])(?:[وبكفل]?ال|[وبكفل])?بيض(?:[ةه]|ان|تين|تان)?(?![\p{L}])|مايونيز|سيزر|أومليت|اومليت/iu],
  ['peanuts', /\b(?:peanuts?|satay)\b|فول\s*سوداني|سوداني/iu],
  ['sesame', /\b(?:sesame|tahini|halva|baba\s*ghanoush)\b|سمسم|طحين[ةه]|حلاو[ةه]\s*طحيني[ةه]/iu],
  ['wheat', /\b(?:wheat|spaghetti|pasta|noodles?|semolina|couscous|bulgur|baguette|tortilla|pizza|crepe|focaccia|ciabatta|brioche|sourdough|pita|phyllo|kunafa|calzone|crumb|buns?|lotus|biscoff|oreo|crackers?|bagel|naan|roti|paratha|flatbread|wrap|croissant|bread)\b|(?<!\boat\s)(?<!\balmond\s)(?<!\bcoconut\s)(?<!\brice\s)(?<!\bchickpea\s)(?<!\bcorn\s)\bflour\b|قمح|دقيق(?!\s*(?:ال)?(?:شوفان|لوز|جوز\s*الهند|أرز|ارز|حمص|ذرة))|خبز|معكرونة|مكرونة|باستا|نودلز|سميد|كسكس|برغل|بيتزا|كريب|فوكاتشيا|شيباتا|بريوش|باجيت|ساوردو|كنافة|بقسماط|لوتس|بسكوف|كالزوني|أوريو|اوريو|تورتيلا|عيش/iu],
  ['gluten', /\b(?:gluten|barley|rye|seitan|soy\s+sauce)\b|غلوتين|جلوتين|شعير|صويا/iu],
  ['fish', /\b(?:fish|salmon|tuna|cod|sardines?|tilapia|mackerel|trout|anchov\w*)\b|سمك|أسماك|اسماك|سلمون|تونة|سردين|بلطي|ماكريل/iu],
  ['shellfish', /\b(?:shellfish|shrimp|prawns?|crab|lobster|clams?|mussels?|squid|calamari|octopus)\b|محار|قشريات|جمبري|روبيان|كابوريا|حبار|أخطبوط|اخطبوط|كاليماري|سبيط/iu],
  ['soy', /\b(?:soy|soya|tofu|edamame|miso|tempeh)\b|صويا|توفو|إدامامي|ادامامي/iu]
]);

/**
 * Vetted ingredient substitution options keyed by USDA fdcId (from R01..R20).
 * Every option explicitly declares allergenTags so substitutions re-run the allergen gate.
 */
export const CURATED_SUBSTITUTIONS = Object.freeze({
  // Plain whole-milk yogurt (171284)
  171284: Object.freeze([
    Object.freeze({
      id: 'sub-coconut-yogurt',
      name: Object.freeze({ ar: 'زبادي جوز الهند غير المحلى', en: 'Unsweetened coconut yogurt' }),
      allergenTags: Object.freeze(['tree_nuts']),
      note: Object.freeze({ ar: 'بديل خالٍ من الحليب؛ تحققي من حساسية جوز الهند والملصق.', en: 'Dairy-free swap; check coconut/tree-nut sensitivity and label.' })
    }),
    Object.freeze({
      id: 'sub-soy-yogurt',
      name: Object.freeze({ ar: 'زبادي الصويا السادة', en: 'Plain soy yogurt' }),
      allergenTags: Object.freeze(['soy']),
      note: Object.freeze({ ar: 'بديل نباتي خالٍ من الحليب؛ يحتوي على صويا.', en: 'Dairy-free plant swap; contains soy.' })
    }),
    Object.freeze({
      id: 'sub-lemon-olive-oil',
      name: Object.freeze({ ar: 'تتبيلة ليمون وزيت زيتون للسلطات', en: 'Lemon and olive oil dressing (for salads)' }),
      allergenTags: Object.freeze([]),
      note: Object.freeze({ ar: 'خيار بسيط للسلطات دون ألبان أو صويا أو مكسرات.', en: 'Simple salad swap without dairy, soy, or nuts.' })
    })
  ]),
  // Whole milk (171265)
  171265: Object.freeze([
    Object.freeze({
      id: 'sub-soy-milk',
      name: Object.freeze({ ar: 'مشروب صويا غير محلى مدعّم', en: 'Unsweetened fortified soy drink' }),
      allergenTags: Object.freeze(['soy']),
      note: Object.freeze({ ar: 'خالٍ من الحليب؛ يحتوي على صويا.', en: 'Dairy-free; contains soy.' })
    }),
    Object.freeze({
      id: 'sub-oat-milk',
      name: Object.freeze({ ar: 'مشروب شوفان غير محلى', en: 'Unsweetened oat drink' }),
      allergenTags: Object.freeze(['oats', 'gluten_cross_contact']),
      note: Object.freeze({ ar: 'خالٍ من الحليب؛ تحققي من تلوث الغلوتين عند الحساسية.', en: 'Dairy-free; check for gluten cross-contact if sensitive.' })
    }),
    Object.freeze({
      id: 'sub-water-banana',
      name: Object.freeze({ ar: 'ماء بارد مع عصرة ليمون (للعصائر)', en: 'Cold water (for smoothies)' }),
      allergenTags: Object.freeze([]),
      note: Object.freeze({ ar: 'يقلل القوام الكريمي دون إضافة ألبان أو مسببات حساسية شائعة.', en: 'Lighter texture without dairy or common allergens.' })
    })
  ]),
  // Feta cheese (173420)
  173420: Object.freeze([
    Object.freeze({
      id: 'sub-olives-herbs',
      name: Object.freeze({ ar: 'زيتون مفروم وبقدونس طازج', en: 'Chopped olives and fresh parsley' }),
      allergenTags: Object.freeze([]),
      note: Object.freeze({ ar: 'يعطي نكهة مالحة وعطرية دون حليب.', en: 'Savory, herby finish without dairy.' })
    })
  ]),
  // Tahini (170189)
  170189: Object.freeze([
    Object.freeze({
      id: 'sub-avocado-mash',
      name: Object.freeze({ ar: 'أفوكادو مهروس مع ليمون', en: 'Mashed avocado with lemon' }),
      allergenTags: Object.freeze([]),
      note: Object.freeze({ ar: 'قوام كريمي بديل دون سمسم.', en: 'Creamy alternative without sesame.' })
    })
  ]),
  // Unsalted almonds (170567)
  170567: Object.freeze([
    Object.freeze({
      id: 'sub-pumpkin-seeds',
      name: Object.freeze({ ar: 'بذور اليقطين المحمصة دون ملح', en: 'Unsalted roasted pumpkin seeds' }),
      allergenTags: Object.freeze([]),
      note: Object.freeze({ ar: 'قرمشة مناسبة دون مكسرات شجرية؛ تحققي من التلوث التبادلي.', en: 'Crunchy swap without tree nuts; verify cross-contact on label.' })
    })
  ]),
  // Unsalted smooth peanut butter (172470)
  172470: Object.freeze([
    Object.freeze({
      id: 'sub-sunflower-butter',
      name: Object.freeze({ ar: 'زبدة بذور دوار الشمس', en: 'Sunflower seed butter' }),
      allergenTags: Object.freeze([]),
      note: Object.freeze({ ar: 'بديل كريمي دون فول سوداني أو مكسرات شجرية.', en: 'Creamy spread without peanuts or tree nuts.' })
    })
  ]),
  // Whole-wheat toast (172688)
  172688: Object.freeze([
    Object.freeze({
      id: 'sub-gf-toast',
      name: Object.freeze({ ar: 'خبز معتمد خالٍ من الغلوتين', en: 'Certified gluten-free bread' }),
      allergenTags: Object.freeze([]),
      note: Object.freeze({ ar: 'راجعي الملصق للتأكد من عدم احتوائه على بيض أو حليب أو سمسم إن كنتِ تتجنبينها.', en: 'Check label for egg, dairy, or sesame if excluding them.' })
    })
  ])
});

const EASTERN_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Normalize Eastern Arabic digits (٠-٩) and trim whitespace.
 * @param {string} text
 * @returns {string}
 */
export function normalizeDigits(text) {
  return String(text || '').replace(/[٠-٩]/g, ch => String(EASTERN_DIGITS.indexOf(ch)));
}

/**
 * @param {number} value
 * @returns {number}
 */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * @param {number} value
 * @returns {number}
 */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Normalize a single allergen string into a canonical identifier.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeAllergenToken(raw) {
  const cleaned = normalizeDigits(String(raw || '')).trim().toLowerCase();
  if (!cleaned) return '';
  if (ALLERGEN_ALIASES[cleaned]) return ALLERGEN_ALIASES[cleaned];
  if (cleaned.includes('gluten') || cleaned.includes('غلوتين') || cleaned.includes('جلوتين')) {
    return cleaned.includes('cross') || cleaned.includes('تلوث') ? 'gluten_cross_contact' : 'gluten';
  }
  if (cleaned.includes('oat') || cleaned.includes('شوفان')) return 'oats';
  if (cleaned.includes('milk') || cleaned.includes('dairy') || cleaned.includes('حليب') || cleaned.includes('لبن')) return 'milk';
  if (cleaned.includes('wheat') || cleaned.includes('قمح')) return 'wheat';
  if (cleaned.includes('sesame') || cleaned.includes('سمسم') || cleaned.includes('tahini') || cleaned.includes('طحينة')) return 'sesame';
  if (cleaned.includes('peanut') || cleaned.includes('فول سوداني')) return 'peanuts';
  if (cleaned.includes('almond') || cleaned.includes('لوز')) return 'almonds';
  if (cleaned.includes('egg') || cleaned.includes('بيض')) return 'egg';
  if (cleaned.includes('soy') || cleaned.includes('صويا')) return 'soy';
  return cleaned.replace(/[^a-z0-9_\u0600-\u06ff]+/g, '_').replace(/^_|_$/g, '');
}

/**
 * Hydrate a compact tuple from `usda-index.json` while preserving `null` strictly.
 * @param {{ groups: string[], rows: Array<Array<number | string | null>> }} indexData
 * @param {Array<number | string | null>} tuple
 */
export function hydrateUsdaRow(indexData, tuple) {
  const groupIdx = Number(tuple[2]);
  return {
    fdcId: Number(tuple[0]),
    description: String(tuple[1]),
    foodGroup: indexData.groups[groupIdx] || 'Unspecified',
    nutrients: {
      kcal: tuple[3] === null || tuple[3] === undefined ? null : Number(tuple[3]),
      protein_g: tuple[4] === null || tuple[4] === undefined ? null : Number(tuple[4]),
      fat_g: tuple[5] === null || tuple[5] === undefined ? null : Number(tuple[5]),
      carbohydrate_g: tuple[6] === null || tuple[6] === undefined ? null : Number(tuple[6]),
      fiber_g: tuple[7] === null || tuple[7] === undefined ? null : Number(tuple[7]),
      sodium_mg: tuple[8] === null || tuple[8] === undefined ? null : Number(tuple[8])
    }
  };
}

/**
 * Look up a single USDA food by exact fdcId.
 * @param {{ groups: string[], rows: Array<Array<number | string | null>> }} indexData
 * @param {number} fdcId
 */
export function getUsdaFoodById(indexData, fdcId) {
  const target = Number(fdcId);
  if (!Number.isSafeInteger(target)) return null;
  const rows = indexData && Array.isArray(indexData.rows) ? indexData.rows : [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i][0] === target) return hydrateUsdaRow(indexData, rows[i]);
  }
  return null;
}

/**
 * Search compact 7,793-row USDA index safely without coercing missing nutrients to zero.
 * @param {{ groups: string[], rows: Array<Array<number | string | null>> }} indexData
 * @param {string} query
 * @param {{ foodGroup?: string | null, limit?: number, offset?: number, requireCompleteNutrients?: boolean }} [options]
 */
export function searchUsdaFoods(indexData, query, options = {}) {
  const rows = indexData && Array.isArray(indexData.rows) ? indexData.rows : [];
  const q = normalizeDigits(String(query || '')).trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const exactId = /^\d+$/.test(q) ? Number(q) : null;
  const groupFilter = options.foodGroup ? String(options.foodGroup).trim().toLowerCase() : null;
  const requireComplete = Boolean(options.requireCompleteNutrients);
  const limit = Math.max(1, Math.min(200, Number.isFinite(options.limit) ? Number(options.limit) : 25));
  const offset = Math.max(0, Number.isFinite(options.offset) ? Number(options.offset) : 0);

  /** @type {Array<ReturnType<typeof hydrateUsdaRow>>} */
  const matches = [];
  let totalMatches = 0;

  for (let i = 0; i < rows.length; i++) {
    const tuple = rows[i];
    if (groupFilter) {
      const grp = String(indexData.groups[Number(tuple[2])] || '').toLowerCase();
      if (!grp.includes(groupFilter)) continue;
    }
    if (requireComplete) {
      let missing = false;
      for (let c = 3; c <= 8; c++) {
        if (tuple[c] === null || tuple[c] === undefined) {
          missing = true;
          break;
        }
      }
      if (missing) continue;
    }
    if (tokens.length > 0) {
      if (exactId !== null && tuple[0] === exactId) {
        // Direct fdcId match
      } else {
        const desc = String(tuple[1]).toLowerCase();
        const grp = String(indexData.groups[Number(tuple[2])] || '').toLowerCase();
        const hay = `${tuple[0]} ${desc} ${grp}`;
        let allHit = true;
        for (const tok of tokens) {
          if (!hay.includes(tok)) {
            allHit = false;
            break;
          }
        }
        if (!allHit) continue;
      }
    }
    totalMatches++;
    if (totalMatches > offset && matches.length < limit) {
      matches.push(hydrateUsdaRow(indexData, tuple));
    }
  }

  return { totalMatches, offset, limit, results: matches };
}

/**
 * Calculate recipe nutrition from USDA per-100g index.
 * Strictly preserves `null` if ANY non-zero-gram ingredient lacks that nutrient.
 * @param {Array<{ fdcId: number, grams: number }>} ingredients
 * @param {{ groups: string[], rows: Array<Array<number | string | null>> }} indexData
 * @param {number} servings
 */
export function computeRecipeMacrosFromUsda(ingredients, indexData, servings) {
  if (!Number.isFinite(servings) || servings <= 0) {
    throw new Error('servings must be a positive finite number');
  }
  const map = new Map();
  for (const row of indexData.rows) map.set(Number(row[0]), row);

  /** @type {Record<string, number | null>} */
  const total = {};
  /** @type {Record<string, number | null>} */
  const perServing = {};
  /** @type {Record<string, number>} */
  const knownSubtotals = {};
  /** @type {Record<string, number[]>} */
  const missingNutrients = {};

  for (let kIdx = 0; kIdx < NUTRIENT_KEYS.length; kIdx++) {
    const key = NUTRIENT_KEYS[kIdx];
    const colIdx = 3 + kIdx;
    let sum = 0;
    /** @type {number[]} */
    const missingIds = [];
    for (const ing of ingredients) {
      if (!Number.isFinite(ing.grams) || ing.grams < 0) {
        throw new Error(`Invalid ingredient grams for fdcId ${ing.fdcId}`);
      }
      if (ing.grams === 0) continue;
      const row = map.get(Number(ing.fdcId));
      const val = row ? row[colIdx] : null;
      if (val === null || val === undefined) {
        missingIds.push(Number(ing.fdcId));
      } else {
        sum += (ing.grams * Number(val)) / 100;
      }
    }
    knownSubtotals[key] = round1(sum);
    if (missingIds.length > 0) {
      missingNutrients[key] = missingIds;
      total[key] = null;
      perServing[key] = null;
    } else {
      total[key] = round1(sum);
      perServing[key] = round1(sum / servings);
    }
  }

  return { total, perServing, knownSubtotals, missingNutrients };
}

/**
 * Collect canonical allergen tags detected from recipe title and every ingredient
 * (AR/EN names, `usdaName`, and `usdaDescription`) using bilingual word-boundary rules.
 * @param {any} recipe
 * @returns {string[]}
 */
export function detectAllergensInRecipe(recipe) {
  if (!recipe || typeof recipe !== 'object') return [];
  /** @type {string[]} */
  const fields = [];
  if (typeof recipe.title === 'string') fields.push(recipe.title);
  else if (recipe.title && typeof recipe.title === 'object') {
    if (recipe.title.ar) fields.push(String(recipe.title.ar));
    if (recipe.title.en) fields.push(String(recipe.title.en));
  }
  if (Array.isArray(recipe.ingredients)) {
    for (const ing of recipe.ingredients) {
      if (!ing || typeof ing !== 'object') continue;
      if (typeof ing.name === 'string') fields.push(ing.name);
      else if (ing.name && typeof ing.name === 'object') {
        if (ing.name.ar) fields.push(String(ing.name.ar));
        if (ing.name.en) fields.push(String(ing.name.en));
      }
      if (ing.usdaName) fields.push(String(ing.usdaName));
      if (ing.usdaDescription) fields.push(String(ing.usdaDescription));
    }
  }
  if (fields.length === 0) return [];
  const detected = new Set();
  for (const field of fields) {
    const text = normalizeDigits(field).toLowerCase();
    for (const [tag, re] of ALLERGEN_TEXT_PATTERNS) {
      if (re.test(text)) detected.add(tag);
    }
  }
  return [...detected];
}

/**
 * Inspect a recipe's allergen metadata without ever guessing missing info is safe.
 * Combines explicit tags with bilingual text detection across title and ingredients.
 * @param {any} recipe
 */
export function getRecipeAllergenInfo(recipe) {
  if (!recipe || typeof recipe !== 'object') {
    return { status: /** @type {const} */ ('missing_unknown'), tags: [], rawAr: [], rawEn: [] };
  }
  const explicitStatus = String(recipe.allergenStatus || '').toLowerCase();
  if (explicitStatus === 'unknown' || explicitStatus === 'missing') {
    return { status: /** @type {const} */ ('missing_unknown'), tags: [], rawAr: [], rawEn: [] };
  }

  const hasTagsArr = Array.isArray(recipe.allergenTags);
  const hasLegacyArr = Array.isArray(recipe.possible_allergens);
  const hasBilingualObj = recipe.possibleAllergens &&
    typeof recipe.possibleAllergens === 'object' &&
    (Array.isArray(recipe.possibleAllergens.ar) || Array.isArray(recipe.possibleAllergens.en));

  if (!hasTagsArr && !hasLegacyArr && !hasBilingualObj) {
    return { status: /** @type {const} */ ('missing_unknown'), tags: [], rawAr: [], rawEn: [] };
  }

  const tagSet = new Set();
  if (hasTagsArr) {
    for (const t of recipe.allergenTags) {
      const n = normalizeAllergenToken(t);
      if (n) tagSet.add(n);
    }
  }
  const rawAr = hasBilingualObj && Array.isArray(recipe.possibleAllergens.ar) ? [...recipe.possibleAllergens.ar] : [];
  const rawEn = hasBilingualObj && Array.isArray(recipe.possibleAllergens.en)
    ? [...recipe.possibleAllergens.en]
    : (hasLegacyArr ? [...recipe.possible_allergens] : []);

  for (const r of [...rawEn, ...rawAr]) {
    const n = normalizeAllergenToken(r);
    if (n) tagSet.add(n);
  }
  for (const t of detectAllergensInRecipe(recipe)) {
    tagSet.add(t);
  }

  return {
    status: /** @type {const} */ ('known_preliminary'),
    tags: [...tagSet],
    rawAr,
    rawEn
  };
}

/**
 * Check a recipe against excluded allergens with allergen-first fail-closed safety.
 * Recipes with missing/unknown allergen metadata are NEVER returned as `safe: true`.
 * @param {any} recipe
 * @param {string[]} allergensExclude
 * @param {'exclude' | 'review'} [missingAllergenPolicy]
 */
export function checkAllergenSafety(recipe, allergensExclude = [], missingAllergenPolicy = 'exclude') {
  const info = getRecipeAllergenInfo(recipe);
  const normalizedExclusions = [...new Set(
    (Array.isArray(allergensExclude) ? allergensExclude : [])
      .map(normalizeAllergenToken)
      .filter(Boolean)
  )];

  if (info.status === 'missing_unknown') {
    return {
      safe: false,
      excluded: missingAllergenPolicy !== 'review',
      needsManualReview: true,
      status: info.status,
      conflicts: [],
      reasonKey: 'excluded_missing_allergen_info'
    };
  }

  const conflicts = new Set();
  for (const excl of normalizedExclusions) {
    const expanded = ALLERGEN_EXPANSION[excl] || [excl];
    for (const tag of info.tags) {
      if (expanded.includes(tag)) conflicts.add(tag);
    }
  }

  if (conflicts.size > 0) {
    return {
      safe: false,
      excluded: true,
      needsManualReview: false,
      status: info.status,
      conflicts: [...conflicts],
      reasonKey: 'excluded_allergen_conflict'
    };
  }

  return {
    safe: true,
    excluded: false,
    needsManualReview: false,
    status: info.status,
    conflicts: [],
    reasonKey: 'preliminary_no_excluded_allergen_listed'
  };
}

/**
 * Filter recipes applying K1 priority order:
 *   1. Allergens / missing allergen metadata gate FIRST
 *   2. Time, pantry/inventory, equipment, budget
 *   3. Preferences, favorites, variety
 * @param {any[]} recipes
 * @param {{
 *   allergensExclude?: string[],
 *   missingAllergenPolicy?: 'exclude' | 'review',
 *   maxMinutes?: number | null,
 *   availableIngredients?: string[],
 *   equipment?: string[] | null,
 *   maxBudgetMinor?: number | null,
 *   query?: string,
 *   preferredIds?: string[],
 *   dislikedIds?: string[],
 *   showCalories?: boolean
 * }} [options]
 */
export function filterRecipes(recipes, options = {}) {
  const list = Array.isArray(recipes) ? recipes : [];
  const allergensExclude = Array.isArray(options.allergensExclude) ? options.allergensExclude : [];
  const missingAllergenPolicy = options.missingAllergenPolicy === 'review' ? 'review' : 'exclude';
  const maxMinutes = options.maxMinutes !== null && options.maxMinutes !== undefined && Number.isFinite(Number(options.maxMinutes))
    ? Number(options.maxMinutes)
    : null;
  const available = (Array.isArray(options.availableIngredients) ? options.availableIngredients : [])
    .map(s => String(s || '').trim().toLowerCase())
    .filter(Boolean);
  const query = normalizeDigits(String(options.query || '')).trim().toLowerCase();
  const preferredSet = new Set(Array.isArray(options.preferredIds) ? options.preferredIds : []);
  const dislikedSet = new Set(Array.isArray(options.dislikedIds) ? options.dislikedIds : []);
  const showCalories = Boolean(options.showCalories);

  /** @type {any[]} */
  const matched = [];
  /** @type {Array<{ recipeId: string, reasonKey: string, conflicts?: string[] }>} */
  const excluded = [];
  /** @type {Array<{ recipeId: string, reasonKey: string }>} */
  const needsReview = [];

  for (const recipe of list) {
    // 1. Allergen-first gate (never bypassed)
    const safety = checkAllergenSafety(recipe, allergensExclude, missingAllergenPolicy);
    if (safety.status === 'missing_unknown') {
      needsReview.push({ recipeId: recipe?.recipeId || 'unknown', reasonKey: safety.reasonKey });
      excluded.push({ recipeId: recipe?.recipeId || 'unknown', reasonKey: safety.reasonKey });
      continue;
    }
    if (!safety.safe) {
      excluded.push({ recipeId: recipe.recipeId, reasonKey: safety.reasonKey, conflicts: safety.conflicts });
      continue;
    }

    // 2. Time filter
    const minutes = Number(recipe.minutesEstimated ?? recipe.minutes_estimated);
    if (maxMinutes !== null && Number.isFinite(minutes) && minutes > maxMinutes) {
      excluded.push({ recipeId: recipe.recipeId, reasonKey: 'exceeds_max_minutes' });
      continue;
    }

    // 2b. Optional text search across AR/EN titles and ingredients
    if (query) {
      const titleAr = String(recipe.title?.ar || recipe.title || '').toLowerCase();
      const titleEn = String(recipe.title?.en || '').toLowerCase();
      const ingText = (recipe.ingredients || [])
        .map((/** @type {any} */ i) => `${i.name?.ar || i.name || ''} ${i.name?.en || ''} ${i.usdaDescription || ''}`)
        .join(' ')
        .toLowerCase();
      if (!`${titleAr} ${titleEn} ${ingText}`.includes(query)) {
        continue;
      }
    }

    // 2c. Optional budget check (only when recipe carries estimatedCostMinor)
    if (options.maxBudgetMinor !== null && options.maxBudgetMinor !== undefined && Number.isFinite(recipe.estimatedCostMinor)) {
      if (recipe.estimatedCostMinor > Number(options.maxBudgetMinor)) {
        excluded.push({ recipeId: recipe.recipeId, reasonKey: 'exceeds_budget' });
        continue;
      }
    }

    // 2d. Optional equipment check (only when recipe lists requiredEquipment)
    if (Array.isArray(options.equipment) && Array.isArray(recipe.requiredEquipment) && recipe.requiredEquipment.length > 0) {
      const owned = new Set(options.equipment.map(e => String(e).toLowerCase()));
      const missingEq = recipe.requiredEquipment.some((/** @type {string} */ e) => !owned.has(String(e).toLowerCase()));
      if (missingEq) {
        excluded.push({ recipeId: recipe.recipeId, reasonKey: 'missing_equipment' });
        continue;
      }
    }

    // 3. Pantry overlap + preferences scoring
    let pantryHits = 0;
    if (available.length > 0 && Array.isArray(recipe.ingredients)) {
      for (const ing of recipe.ingredients) {
        const hay = `${ing.name?.ar || ing.name || ''} ${ing.name?.en || ''} ${ing.usdaDescription || ''}`.toLowerCase();
        if (available.some(item => hay.includes(item))) pantryHits++;
      }
    }

    let score = 0;
    if (preferredSet.has(recipe.recipeId)) score += 30;
    if (dislikedSet.has(recipe.recipeId)) score -= 50;
    score += pantryHits * 8;
    if (maxMinutes !== null && Number.isFinite(minutes)) score += Math.max(0, maxMinutes - minutes);
    if (recipe.imageMatchType === 'exact_dish') score += 4;
    else if (recipe.imageMatchType === 'similar_dish') score += 2;

    matched.push({
      recipe,
      score,
      pantryHits,
      allergenSafety: safety,
      caloriesHidden: !showCalories,
      visiblePerServing: maskCalories(recipe.perServing, showCalories)
    });
  }

  matched.sort((a, b) => b.score - a.score || String(a.recipe.recipeId).localeCompare(String(b.recipe.recipeId)));
  return { matched, excluded, needsReview, showCalories };
}

/**
 * Omit `kcal` from display macro views unless explicitly opted in. Never converts `null` to `0`.
 * @param {Record<string, number | null> | undefined} macros
 * @param {boolean} showCalories
 */
export function maskCalories(macros, showCalories) {
  if (!macros || typeof macros !== 'object') return null;
  /** @type {Record<string, number | null>} */
  const out = {};
  for (const key of NUTRIENT_KEYS) {
    if (key === 'kcal' && !showCalories) continue;
    const raw = macros[key];
    out[key] = raw === null || raw === undefined ? null : Number(raw);
  }
  return out;
}

/**
 * Scale inline ingredient weights/volumes inside a preparation step string.
 * Leaves temperatures, durations, lengths, and serving counts untouched.
 * @param {string} stepText
 * @param {any} recipe
 * @param {number} targetServings
 * @returns {string}
 */
export function scaleStepText(stepText, recipe, targetServings) {
  const text = String(stepText ?? '');
  if (!text || !recipe || typeof recipe !== 'object') return text;
  const baseServings = Number(recipe.servings);
  const target = Number(targetServings);
  if (!Number.isFinite(baseServings) || baseServings <= 0 || !Number.isFinite(target) || target <= 0) {
    return text;
  }
  const ratio = target / baseServings;
  if (Math.abs(ratio - 1) < 1e-9) return text;
  const fmt = (/** @type {number} */ v) => String(Math.round(v * 10) / 10).replace(/\.0$/, '');
  return text.replace(
    /(?<![\d./])(\d+\/\d+|\d+(?:\.\d+)?)([\s\u00a0\u202f]*)(kg|gm|grams?|g|ml|tbsp|tsp|cups?|كجم|كغ|جم|جرام(?:اً|ًا|ا)?|غرام(?:اً|ًا|ا)?|غ|مل|لتر(?:اً|ًا|ا)?|أكواب|اكواب|كوب|ملاعق|ملعقة)(?![\p{L}\d_])/giu,
    (match, numStr, gap, unit) => {
      const val = numStr.includes('/')
        ? (() => { const [n, d] = numStr.split('/').map(Number); return d ? n / d : NaN; })()
        : Number(numStr);
      if (!Number.isFinite(val)) return match;
      return `${fmt(val * ratio)}${gap}${unit}`;
    }
  );
}

/**
 * Scale a recipe's ingredients and total nutrition to `targetServings`.
 * Strictly keeps `null` as `null` — NEVER coerces missing nutrients to `0`.
 * Calories stay hidden in `visiblePerServing` / `visibleTotal` unless `showCalories: true`.
 * @param {any} recipe
 * @param {number} targetServings
 * @param {{ showCalories?: boolean }} [options]
 */
export function scaleRecipe(recipe, targetServings, options = {}) {
  if (!recipe || typeof recipe !== 'object') throw new Error('Recipe object required');
  const baseServings = Number(recipe.servings);
  if (!Number.isFinite(baseServings) || baseServings <= 0) {
    throw new Error('Recipe base servings must be > 0');
  }
  const servings = Number(targetServings);
  if (!Number.isFinite(servings) || servings <= 0 || servings > 50) {
    throw new Error('Target servings must be between 0 (exclusive) and 50');
  }

  const showCalories = Boolean(options.showCalories);
  const factor = servings / baseServings;

  const ingredients = (Array.isArray(recipe.ingredients) ? recipe.ingredients : []).map((/** @type {any} */ ing) => ({
    ...ing,
    baseGrams: ing.grams,
    grams: round1(Number(ing.grams) * factor)
  }));

  /** @type {Record<string, number | null>} */
  const perServing = {};
  /** @type {Record<string, number | null>} */
  const total = {};
  const srcMacros = recipe.perServing && typeof recipe.perServing === 'object' ? recipe.perServing : {};

  for (const key of NUTRIENT_KEYS) {
    const val = srcMacros[key];
    if (val === null || val === undefined) {
      perServing[key] = null;
      total[key] = null;
    } else {
      const n = Number(val);
      if (!Number.isFinite(n)) {
        perServing[key] = null;
        total[key] = null;
      } else {
        perServing[key] = round1(n);
        total[key] = round1(n * servings);
      }
    }
  }

  return {
    recipeId: recipe.recipeId,
    recipeVersion: recipe.recipeVersion || '1.0.0',
    title: recipe.title,
    baseServings,
    servings,
    scaleFactor: round2(factor),
    minutesEstimated: recipe.minutesEstimated ?? recipe.minutes_estimated ?? null,
    ingredients,
    steps: recipe.steps,
    perServing,
    total,
    caloriesHidden: !showCalories,
    visiblePerServing: maskCalories(perServing, showCalories),
    visibleTotal: maskCalories(total, showCalories),
    allergenTags: getRecipeAllergenInfo(recipe).tags,
    allergenStatus: getRecipeAllergenInfo(recipe).status,
    imageId: recipe.imageId || null,
    curatedImagePath: recipe.curatedImagePath || null,
    imageMatchType: recipe.imageMatchType || 'ingredient_reference',
    sourceSnapshot: {
      recipeId: recipe.recipeId,
      recipeVersion: recipe.recipeVersion || '1.0.0',
      servings,
      minutesEstimated: recipe.minutesEstimated ?? recipe.minutes_estimated ?? null
    }
  };
}

/**
 * Create a clean conversational kitchen session state.
 * Preference persistence is decoupled from conversation retention (`persistPreferences: false` by default).
 * @param {{
 *   sessionId?: string,
 *   locale?: 'ar' | 'en',
 *   allergensExclude?: string[],
 *   missingAllergenPolicy?: 'exclude' | 'review',
 *   showCalories?: boolean,
 *   persistPreferences?: boolean,
 *   persistConversation?: boolean,
 *   preferredIds?: string[],
 *   dislikedIds?: string[]
 * }} [options]
 */
export function createKitchenSession(options = {}) {
  return {
    sessionId: options.sessionId || `kitchen-${Date.now()}`,
    locale: /** @type {'ar' | 'en'} */ (options.locale === 'ar' ? 'ar' : 'en'),
    servings: /** @type {number | null} */ (null),
    maxMinutes: /** @type {number | null} */ (null),
    allergensExclude: [...new Set((options.allergensExclude || []).map(normalizeAllergenToken).filter(Boolean))],
    missingAllergenPolicy: /** @type {'review' | 'exclude'} */ (options.missingAllergenPolicy === 'review' ? 'review' : 'exclude'),
    availableIngredients: /** @type {string[]} */ ([]),
    preferredIds: [...new Set(options.preferredIds || [])],
    dislikedIds: [...new Set(options.dislikedIds || [])],
    showCalories: Boolean(options.showCalories),
    persistPreferences: Boolean(options.persistPreferences),
    persistConversation: options.persistConversation !== false,
    activeRecipeId: /** @type {string | null} */ (null),
    activeProposal: /** @type {ReturnType<typeof scaleRecipe> | null} */ (null),
    turns: /** @type {Array<{ role: string, text: string, timestamp: string }>} */ ([]),
    plan: /** @type {any[]} */ ([]),
    logs: /** @type {any[]} */ ([])
  };
}

/**
 * Parse bilingual/dialect kitchen refinement messages (e.g. "15 min no dairy" -> "make it for 2").
 * Detects prohibited diet/weight-loss/skip-meal requests cleanly.
 * @param {string} rawMessage
 */
export function parseKitchenRefinement(rawMessage) {
  const normalized = normalizeDigits(String(rawMessage || '')).trim();
  const lower = normalized.toLowerCase();

  const dietBlocked = /(weight\s*loss|lose\s+weight|calorie\s*deficit|crash\s+diet|starv|therapeutic\s+diet|medical\s+diet|diabetic\s+plan|skip\s+(?:a\s+)?meal|skip\s+(?:dinner|lunch|breakfast)|reward\s+skip|إنقاص\s*الوزن|انقاص\s*الوزن|تخسيس|رجيم\s*قاسي|عجز\s*سعرات|خطة\s*علاجية|تخطي\s*الوجب|فوّت\s*الوجب)/i.test(lower);
  const resetPrefs = /(reset\s+preferences|clear\s+preferences|تصفير\s+التفضيلات|مسح\s+التفضيلات)/i.test(lower);

  /** @type {number | null} */
  let maxMinutes = null;
  if (/ربع\s*ساع[ةه]|quarter\s+(?:of\s+an\s+)?hour/i.test(lower)) maxMinutes = 15;
  else if (/نص\s*ساع[ةه]|نصف\s*ساع[ةه]|half\s+(?:an\s+)?hour/i.test(lower)) maxMinutes = 30;
  else {
    const minMatch = lower.match(/(\d{1,3})\s*(?:min|mins|minute|minutes|دقيقة|دقايق|دقائق|د)\b/);
    if (minMatch) maxMinutes = Number(minMatch[1]);
  }

  /** @type {number | null} */
  let rawServings = null;
  if (/لشخصين|لإثنين|لاثنين|لـ?\s*2\s*(?:أشخاص|اشخاص|أفراد|افراد)?\b/.test(lower)) {
    rawServings = 2;
  } else if (/\bfor\s+(?:two|2)\b|(?<!-)\b2\s*(?:servings?|people|portions?)\b/i.test(lower)) {
    rawServings = 2;
  } else if (/لشخص\s*واحد|لشخص\b|\bfor\s+(?:one|1|me)\b|(?<!-)\b1\s*serving\b/i.test(lower)) {
    rawServings = 1;
  } else if (/لثلاث[ةه]|لـ?\s*3\s*(?:أشخاص|اشخاص|أفراد|افراد)?|\bfor\s+(?:three|3)\b|(?<!-)\b3\s*(?:servings?|people|portions?)\b/i.test(lower)) {
    rawServings = 3;
  } else {
    const servMatch = lower.match(/\b(?:for|servings?|portions?|make\s+it\s+for)\s+(-?\d{1,4})\b/i)
      || lower.match(/(-?\d{1,4})\s*(?:servings?|people|portions?)\b/i)
      || lower.match(/لـ?\s*(-?\d{1,4})\s*(?:أشخاص|اشخاص|أفراد|افراد|حصص)/);
    if (servMatch) rawServings = Number(servMatch[1]);
  }
  const servingsOutOfRange = rawServings !== null && (!Number.isFinite(rawServings) || rawServings <= 0 || rawServings > 50);
  const servings = rawServings !== null && !servingsOutOfRange ? rawServings : null;

  /** @type {string[]} */
  const allergensExclude = [];
  const allergenPatterns = [
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(dairy|milk|lactose|حليب|لبن|ألبان|البان|زبادي|جبن)/gi, 'milk'],
    [/(?:dairy|milk|lactose)[-\s]+free/gi, 'milk'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(gluten|غلوتين|جلوتين)/gi, 'gluten'],
    [/gluten[-\s]+free/gi, 'gluten'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(wheat|قمح)/gi, 'wheat'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(sesame|tahini|سمسم|طحينة)/gi, 'sesame'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(eggs?|بيض)/gi, 'egg'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(peanuts?|فول\s*سوداني)/gi, 'peanuts'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(almonds?|لوز)/gi, 'almonds'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(tree\s*nuts?|nuts?|مكسرات)/gi, 'tree_nuts'],
    [/nut[-\s]+free/gi, 'tree_nuts'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(soy|soya|صويا|الصويا|فول\s*الصويا)/gi, 'soy'],
    [/soy[-\s]+free/gi, 'soy'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(fish|سمك|السمك|أسماك|اسماك)/gi, 'fish'],
    [/fish[-\s]+free/gi, 'fish'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(shellfish|محار|المحار|قشريات|جمبري)/gi, 'shellfish'],
    [/shellfish[-\s]+free/gi, 'shellfish'],
    [/(?:no|without|free\s+of|avoid|allergic\s+to|من\s*غير|بدون|بلا|دون)\s+(?:any\s+)?(oats?|oatmeal|شوفان|الشوفان)/gi, 'oats'],
    [/oats?[-\s]+free/gi, 'oats']
  ];
  for (const [re, canonical] of allergenPatterns) {
    if (re instanceof RegExp && re.test(lower)) allergensExclude.push(String(canonical));
  }

  return {
    normalized,
    maxMinutes,
    servings,
    servingsOutOfRange,
    rejectedServings: servingsOutOfRange ? rawServings : null,
    allergensExclude: [...new Set(allergensExclude)],
    dietBlocked,
    resetPrefs,
    caloriesRequested: /\b(show\s+calories|calories|kcal|سعرات|السعرات)\b/i.test(lower)
  };
}

/**
 * Explain transparently why a recipe was suggested.
 * @param {any} recipe
 * @param {ReturnType<typeof createKitchenSession>} session
 * @param {'ar' | 'en'} [locale]
 */
export function explainKitchenSuggestion(recipe, session, locale = 'en') {
  const isAr = locale === 'ar';
  const labels = KITCHEN_LABELS[isAr ? 'ar' : 'en'];
  const safety = checkAllergenSafety(recipe, session.allergensExclude, session.missingAllergenPolicy);
  const reasons = [];

  if (session.allergensExclude.length > 0 && safety.safe) {
    reasons.push(isAr
      ? `لا تظهر في المكونات المبدئية المحظورات المطلوبة (${session.allergensExclude.join('، ')}) — راجعي الملصق دائمًا.`
      : `No excluded allergens (${session.allergensExclude.join(', ')}) listed in preliminary tags — always verify labels.`);
  } else {
    reasons.push(labels.allergenWarning);
  }
  if (session.maxMinutes !== null) {
    reasons.push(isAr
      ? `الوقت التقديري ${recipe.minutesEstimated ?? recipe.minutes_estimated} د ضمن حدك (${session.maxMinutes} د).`
      : `Estimated prep (${recipe.minutesEstimated ?? recipe.minutes_estimated} min) fits within ${session.maxMinutes} min.`);
  }
  if (session.servings !== null) {
    reasons.push(isAr ? `مضبوطة على ${session.servings} حصص.` : `Scaled to ${session.servings} servings.`);
  }
  const matchNote = recipe.imageMatchType === 'exact_dish'
    ? labels.imageMatchExact
    : recipe.imageMatchType === 'similar_dish'
      ? labels.imageMatchSimilar
      : labels.imageMatchIngredient;
  reasons.push(matchNote);

  return {
    title: labels.whySuggested,
    reasons,
    allergenPreliminaryOnly: true,
    caloriesHidden: !session.showCalories
  };
}

/**
 * Reset learned preferences while keeping safety exclusions separate unless cleared explicitly.
 * @param {ReturnType<typeof createKitchenSession>} session
 */
export function resetKitchenPreferences(session) {
  return {
    ...session,
    preferredIds: [],
    dislikedIds: [],
    availableIngredients: [],
    persistPreferences: false
  };
}

/**
 * Multi-turn conversational refinement:
 * e.g. turn 1: "15 min no dairy" -> selects matching dairy-free quick recipe
 *      turn 2: "make it for 2" -> scales THE ACTIVE proposal while preserving prior allergen exclusions!
 * @param {ReturnType<typeof createKitchenSession>} session
 * @param {string} userMsg
 * @param {any[]} recipes
 * @param {{ now?: string }} [options]
 */
export function refineKitchenSession(session, userMsg, recipes, options = {}) {
  const now = options.now || new Date().toISOString();
  const parsed = parseKitchenRefinement(userMsg);
  /** @type {string[]} */
  const safetyNotices = [];

  let next = {
    ...session,
    allergensExclude: [...new Set([...(session.allergensExclude || []), ...parsed.allergensExclude])],
    turns: [...(session.turns || []), { role: 'user', text: String(userMsg || ''), timestamp: now }]
  };

  if (parsed.resetPrefs) {
    next = resetKitchenPreferences(next);
  }
  if (parsed.dietBlocked) {
    safetyNotices.push(KITCHEN_LABELS[next.locale].noDietRefusal);
  }
  if (parsed.maxMinutes !== null) next.maxMinutes = parsed.maxMinutes;
  if (parsed.servingsOutOfRange) {
    safetyNotices.push(KITCHEN_LABELS[next.locale].invalidServings);
  } else if (parsed.servings !== null) {
    next.servings = parsed.servings;
  }
  if (!next.showCalories) {
    safetyNotices.push(KITCHEN_LABELS[next.locale].caloriesHidden);
  }

  const filtered = filterRecipes(recipes, {
    allergensExclude: next.allergensExclude,
    missingAllergenPolicy: next.missingAllergenPolicy,
    maxMinutes: next.maxMinutes,
    availableIngredients: next.availableIngredients,
    preferredIds: next.preferredIds,
    dislikedIds: next.dislikedIds,
    showCalories: next.showCalories
  });

  // Preserve active recipe when follow-up modifies servings/etc. and it still passes ALL safety gates.
  let chosenEntry = null;
  if (next.activeRecipeId) {
    chosenEntry = filtered.matched.find(m => m.recipe.recipeId === next.activeRecipeId) || null;
  }
  if (!chosenEntry && filtered.matched.length > 0) {
    chosenEntry = filtered.matched[0];
  }

  let proposal = null;
  let explanation = null;
  if (chosenEntry) {
    let targetServings = next.servings !== null ? Number(next.servings) : Number(chosenEntry.recipe.servings);
    if (!Number.isFinite(targetServings) || targetServings <= 0 || targetServings > 50) {
      const base = Number(chosenEntry.recipe.servings);
      targetServings = Number.isFinite(targetServings) && targetServings > 0
        ? Math.min(50, targetServings)
        : (Number.isFinite(base) && base > 0 && base <= 50 ? base : 1);
      if (!safetyNotices.includes(KITCHEN_LABELS[next.locale].invalidServings)) {
        safetyNotices.push(KITCHEN_LABELS[next.locale].invalidServings);
      }
    }
    proposal = scaleRecipe(chosenEntry.recipe, targetServings, { showCalories: next.showCalories });
    next.activeRecipeId = chosenEntry.recipe.recipeId;
    next.activeProposal = proposal;
    explanation = explainKitchenSuggestion(chosenEntry.recipe, next, next.locale);
  } else {
    next.activeRecipeId = null;
    next.activeProposal = null;
  }

  return {
    session: next,
    parsed,
    proposal,
    candidates: filtered.matched.slice(0, 5),
    excludedCount: filtered.excluded.length,
    needsReview: filtered.needsReview,
    explanation,
    safetyNotices,
    caloriesHidden: !next.showCalories,
    dietRequestBlocked: parsed.dietBlocked
  };
}

/**
 * Create a MealPlan entry (strictly separated from MealLog; never counted as eaten).
 * @param {any} recipeOrScaled
 * @param {{ plannedDate: string, slot?: string, servings?: number, planId?: string, now?: string }} options
 */
export function createMealPlanEntry(recipeOrScaled, options) {
  if (!options || !/^\d{4}-\d{2}-\d{2}$/.test(String(options.plannedDate || ''))) {
    throw new Error('plannedDate (YYYY-MM-DD) is required');
  }
  const servings = options.servings ?? recipeOrScaled.servings ?? 1;
  const scaled = scaleRecipe(recipeOrScaled, servings, { showCalories: false });
  return {
    kind: /** @type {const} */ ('meal_plan'),
    eaten: /** @type {const} */ (false),
    planId: options.planId || `plan-${scaled.recipeId}-${options.plannedDate}`,
    recipeId: scaled.recipeId,
    recipeVersion: scaled.recipeVersion,
    plannedDate: options.plannedDate,
    slot: options.slot || 'main',
    servings: scaled.servings,
    imageMatchType: scaled.imageMatchType,
    sourceSnapshot: scaled.sourceSnapshot,
    createdAt: options.now || new Date().toISOString()
  };
}

/**
 * Create a MealLog entry (explicit eating time required; strictly distinct from MealPlan).
 * Never allows logging a skipped meal as a reward.
 * @param {any} recipeOrScaled
 * @param {{ eatenAt: string, servings?: number, sourcePlanId?: string | null, notes?: string, showCalories?: boolean, logId?: string, now?: string }} options
 */
export function createMealLogEntry(recipeOrScaled, options) {
  if (!options || !String(options.eatenAt || '').trim()) {
    throw new Error('Explicit eatenAt timestamp is required for MealLog');
  }
  const servings = options.servings ?? recipeOrScaled.servings ?? 1;
  const showCalories = Boolean(options.showCalories);
  const scaled = scaleRecipe(recipeOrScaled, servings, { showCalories });
  return {
    kind: /** @type {const} */ ('meal_log'),
    eaten: /** @type {const} */ (true),
    logId: options.logId || `log-${scaled.recipeId}-${Date.now()}`,
    sourcePlanId: options.sourcePlanId || null,
    recipeId: scaled.recipeId,
    recipeVersion: scaled.recipeVersion,
    servings: scaled.servings,
    eatenAt: String(options.eatenAt).trim(),
    sourceSnapshot: scaled.sourceSnapshot,
    nutritionSnapshot: scaled.total,
    visibleNutrition: scaled.visibleTotal,
    caloriesHidden: !showCalories,
    notes: String(options.notes || ''),
    createdAt: options.now || new Date().toISOString()
  };
}

/**
 * Generate an aggregated shopping list from selected recipes or `{ recipe, servings }` pairs.
 * @param {Array<any>} selectedItems
 * @param {{ pantry?: string[], locale?: 'ar' | 'en' }} [options]
 */
export function buildShoppingList(selectedItems, options = {}) {
  const pantry = new Set((options.pantry || []).map(p => String(p || '').trim().toLowerCase()).filter(Boolean));
  /** @type {Map<string, { fdcId: number | null, name: { ar: string, en: string }, grams: number, recipes: string[], inPantry: boolean }>} */
  const agg = new Map();

  for (const item of Array.isArray(selectedItems) ? selectedItems : []) {
    const recipe = item && item.recipe ? item.recipe : item;
    if (!recipe || !Array.isArray(recipe.ingredients)) continue;
    const servings = item && item.recipe && item.servings ? Number(item.servings) : Number(recipe.servings || 1);
    const scaled = scaleRecipe(recipe, servings, { showCalories: false });
    for (const ing of scaled.ingredients) {
      const nameAr = String(ing.name?.ar || ing.name || '');
      const nameEn = String(ing.name?.en || ing.name || '');
      const key = ing.fdcId ? `fdc:${ing.fdcId}` : `name:${nameEn.toLowerCase() || nameAr}`;
      const existing = agg.get(key);
      const inPantry = [...pantry].some(p => nameAr.toLowerCase().includes(p) || nameEn.toLowerCase().includes(p));
      if (existing) {
        existing.grams = round1(existing.grams + Number(ing.grams || 0));
        if (!existing.recipes.includes(scaled.recipeId)) existing.recipes.push(scaled.recipeId);
        existing.inPantry = existing.inPantry || inPantry;
      } else {
        agg.set(key, {
          fdcId: ing.fdcId ? Number(ing.fdcId) : null,
          name: { ar: nameAr, en: nameEn },
          grams: round1(Number(ing.grams || 0)),
          recipes: [scaled.recipeId],
          inPantry
        });
      }
    }
  }

  const all = [...agg.values()].sort((a, b) => a.name.en.localeCompare(b.name.en));
  return {
    items: all.filter(i => !i.inPantry),
    pantrySkipped: all.filter(i => i.inPantry),
    totalUniqueIngredients: all.length
  };
}

/**
 * Look up ingredient substitutions while re-checking ALL allergen exclusions.
 * @param {number} fdcId
 * @param {{ allergensExclude?: string[], missingAllergenPolicy?: 'exclude' | 'review' }} [options]
 */
export function getSafeSubstitutions(fdcId, options = {}) {
  const list = CURATED_SUBSTITUTIONS[/** @type {keyof typeof CURATED_SUBSTITUTIONS} */ (Number(fdcId))] || [];
  const allergensExclude = options.allergensExclude || [];
  const policy = options.missingAllergenPolicy === 'review' ? 'review' : 'exclude';
  /** @type {any[]} */
  const candidates = [];
  /** @type {any[]} */
  const blocked = [];

  for (const sub of list) {
    const check = checkAllergenSafety({ allergenTags: sub.allergenTags }, allergensExclude, policy);
    if (check.safe) {
      candidates.push({ ...sub, allergenSafety: check });
    } else {
      blocked.push({ id: sub.id, name: sub.name, conflicts: check.conflicts, reasonKey: check.reasonKey });
    }
  }
  return { fdcId: Number(fdcId), candidates, blocked };
}

/**
 * Photo safety gate: NEVER estimates nutrition or weight from a food photo alone.
 * Returns confirmable catalog candidates only when caller provides text hints/tags.
 * @param {{ hintTags?: string[] }} photoMeta
 * @param {any[]} recipes
 * @param {{ allergensExclude?: string[], locale?: 'ar' | 'en' }} [options]
 */
export function createFoodPhotoCandidatePrompt(photoMeta, recipes, options = {}) {
  const locale = options.locale === 'ar' ? 'ar' : 'en';
  const hints = (photoMeta && Array.isArray(photoMeta.hintTags) ? photoMeta.hintTags : [])
    .map(h => String(h || '').trim().toLowerCase())
    .filter(Boolean);
  const safePool = filterRecipes(recipes, {
    allergensExclude: options.allergensExclude || [],
    missingAllergenPolicy: 'exclude',
    showCalories: false
  }).matched;

  const candidates = hints.length === 0
    ? []
    : safePool
      .filter(({ recipe }) => {
        const hay = `${recipe.title?.ar || ''} ${recipe.title?.en || ''}`.toLowerCase();
        return hints.some(h => hay.includes(h));
      })
      .slice(0, 3)
      .map(({ recipe }) => ({
        recipeId: recipe.recipeId,
        title: recipe.title,
        requiresConfirmation: true
      }));

  return {
    estimatedNutrition: null,
    estimatedGrams: null,
    hiddenIngredientsAssumed: false,
    requiresUserConfirmation: true,
    candidates,
    notice: KITCHEN_LABELS[locale].photoSafetyNotice
  };
}
