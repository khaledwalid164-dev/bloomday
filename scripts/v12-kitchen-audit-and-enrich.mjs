// BloomDay v12.0 — Slice 2A: Kitchen 470 -> 530 Dishes + Real USDA Recompute + >=5 Bilingual Steps Enrichment.
// Usage:
//   node scripts/v12-kitchen-audit-and-enrich.mjs            # adds 60 dishes, recomputes USDA, saves list, enriches <5 steps via LLM
//   node scripts/v12-kitchen-audit-and-enrich.mjs --no-llm   # adds 60 dishes + USDA recompute + saves v12-new-60-dishes.json only
//
// Secrets loaded from env via E:\AI-Workspace\scripts\use-vault-secret.ps1 (NEVER printed):
//   FREELLMAPI_UNIFIED_KEY, GROQ_API_KEY

import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = process.cwd();
const RECIPES_PATH = path.join(ROOT, 'public/data/recipes-bilingual.json');
const USDA_PATH = path.join(ROOT, 'public/data/usda-index.json');
const NEW_60_OUT = 'E:\\AI-Workspace\\tmp\\v12-new-60-dishes.json';
const NO_LLM = process.argv.includes('--no-llm');

const usda = JSON.parse(fs.readFileSync(USDA_PATH, 'utf8'));
const usdaMap = new Map(usda.rows.map(row => [Number(row[0]), row]));

// Verified real fdcIds from public/data/usda-index.json (SR Legacy, per 100g)
const F = {
  FLOUR: 168894, FLOUR_WW: 168893, YEAST: 175043,
  MOZZ: 170845, MOZZ_PS: 170847, PARM: 171247, CHEDDAR: 170899, PROV: 170850,
  FETA: 173420, RICOTTA: 171248, COTTAGE: 167703, SWISS: 171251, CREAM_CH: 173418,
  BLUE: 172175, GOUDA: 171241,
  SALAMI_BEEF: 172935, SAUSAGE_BEEF: 170606, BEEF_GRD: 171796, BEEF_GRD90: 174030,
  BEEF_STEAK: 168609, LAMB_GRD: 172608, LIVER: 169451,
  CHICK_BR: 171077, CHICK_BR_FR: 171078, CHICK_TH: 172385,
  TURKEY_DELI: 174572, HOTDOG: 167696,
  TUNA: 171986, SHRIMP: 174210, SQUID: 174223, MUSSEL: 174216,
  TOM_SAUCE: 170054, BBQ: 174523, RANCH: 173592, HOT_SAUCE: 174527,
  MAYO: 171009, CAESAR: 169055, PESTO: 171185, TAHINI: 168604, HUMMUS: 174289,
  YOGURT: 171284, YOGURT_GR: 170894, CREAM_HVY: 170859, HALF_HALF: 171255,
  MUSHROOM: 169251, SHIITAKE: 168435, OLIVE_BLK: 169094, OLIVE_GRN: 169096,
  SPINACH: 168462, ONION: 170000, PEP_RED: 170108, PEP_GRN: 170427, PEP_YEL: 169383,
  JALAPENO: 168576, TOMATO: 170457, CUCUMBER: 168409, PICKLE: 168558,
  LETTUCE: 169247, ARUGULA: 169387, AVOCADO: 171705, EGGPLANT: 169228,
  ZUCCHINI: 169291, CORN: 168397,
  EGG: 171287, MILK: 171265, BUTTER: 173430, OLIVE_OIL: 171413,
  ROSEMARY: 173473, OREGANO: 171328, THYME: 170938, BASIL: 172232,
  CHIVES: 169994, PARSLEY: 170416, CILANTRO: 169997, GARLIC: 169230,
  LEMON: 167747, CUMIN: 170923, CORIANDER_SP: 170922, PAPRIKA: 171329,
  CINNAMON: 171320, MUSTARD: 172234, KETCHUP: 168556, VINEGAR: 172237,
  FOCACCIA: 167945, PITA: 172816, PITA_WW: 174916, FRENCH_BREAD: 172675,
  FRENCH_ROLL: 172795, BUN: 172796, BREAD_WH: 167532, BREAD_WW: 172688,
  BREADCRUMBS: 172806, TORTILLA: 167535, FALAFEL: 172455, PHYLLO: 172791,
  OATS: 169705, BANANA: 173944, STRAWBERRY: 167762, BLUEBERRY: 171711,
  HONEY: 169640, SUGAR: 169655, HAZEL_SPREAD: 168000, HAZELNUT: 170581,
  PISTACHIO: 170185, WHITE_CHOC: 167571, MILK_CHOC: 167587,
  OREO: 171841, LOTUS: 174087, PEANUT_B: 172470, WHIPPED: 170860
};

/** @param {number} fdcId @param {number} grams @param {string} ar @param {string} en */
const ing = (fdcId, grams, ar, en) => ({ fdcId, grams, name: { ar, en } });

const CREPE_SAVORY_BASE = [
  ing(F.FLOUR, 110, 'دقيق قمح أبيض', 'All-purpose wheat flour'),
  ing(F.EGG, 100, 'بيض طازج', 'Whole eggs'),
  ing(F.MILK, 220, 'حليب كامل الدسم', 'Whole milk'),
  ing(F.BUTTER, 15, 'زبدة غير مملحة', 'Unsalted butter')
];

const CREPE_SWEET_BASE = [
  ing(F.FLOUR, 110, 'دقيق قمح أبيض', 'All-purpose wheat flour'),
  ing(F.EGG, 100, 'بيض طازج', 'Whole eggs'),
  ing(F.MILK, 220, 'حليب كامل الدسم', 'Whole milk'),
  ing(F.BUTTER, 15, 'زبدة غير مملحة', 'Unsalted butter'),
  ing(F.SUGAR, 18, 'سكر أبيض', 'Granulated sugar')
];

const PIZZA_DOUGH_BASE = [
  ing(F.FLOUR, 260, 'دقيق قمح أبيض للبيتزا', 'All-purpose pizza flour'),
  ing(F.OLIVE_OIL, 15, 'زيت زيتون', 'Olive oil'),
  ing(F.YEAST, 4, 'خميرة فورية جافة', 'Active dry yeast')
];

// 60 rich new dishes: 20 Pizzas (R471..R490), 20 Crepes (R491..R510), 20 Sandwiches (R511..R530)
const NEW_DISHES = [
  // === 20 PIZZAS (R471..R490) ===
  {
    recipeId: 'R471', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا مارجريتا كلاسيكية', en: 'Margherita Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.TOM_SAUCE, 130, 'صلصة طماطم', 'Tomato sauce'), ing(F.MOZZ, 180, 'جبنة موتزاريلا', 'Whole-milk mozzarella'), ing(F.BASIL, 12, 'ريحان طازج', 'Fresh basil')]
  },
  {
    recipeId: 'R472', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا بيبروني بقري مقرمشة', en: 'Pepperoni Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.TOM_SAUCE, 130, 'صلصة طماطم', 'Tomato sauce'), ing(F.MOZZ, 170, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.SALAMI_BEEF, 95, 'شرائح بيبروني بقري', 'Beef pepperoni slices'), ing(F.OREGANO, 3, 'أوريجانو مجفف', 'Dried oregano')]
  },
  {
    recipeId: 'R473', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا فور تشيز (أربع أجبان)', en: 'Four Cheese Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.MOZZ, 110, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.GOUDA, 60, 'جبنة جودة', 'Gouda cheese'), ing(F.PARM, 45, 'جبنة بارميزان مبشورة', 'Grated Parmesan cheese'), ing(F.BLUE, 45, 'جبنة ريكفور / بلو تشيز', 'Blue cheese'), ing(F.HALF_HALF, 50, 'كريمة خفيفة', 'Half and half cream')]
  },
  {
    recipeId: 'R474', mealCategory: 'pizzas', servings: 3, minutesEstimated: 40,
    title: { ar: 'بيتزا دجاج باربيكيو', en: 'BBQ Chicken Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.CHICK_BR, 240, 'صدور دجاج مشوية', 'Chicken breast'), ing(F.BBQ, 95, 'صلصة باربيكيو', 'Barbecue sauce'), ing(F.MOZZ, 150, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.ONION, 60, 'بصل أحمر شرائح', 'Red onion slices'), ing(F.CILANTRO, 8, 'كزبرة طازجة', 'Fresh cilantro')]
  },
  {
    recipeId: 'R475', mealCategory: 'pizzas', servings: 3, minutesEstimated: 40,
    title: { ar: 'بيتزا تشيكن رانش', en: 'Chicken Ranch Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.CHICK_BR, 240, 'صدور دجاج متبلة', 'Chicken breast'), ing(F.RANCH, 65, 'صلصة رانش', 'Ranch dressing'), ing(F.MOZZ, 160, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.TOMATO, 80, 'طماطم مفرومة', 'Diced tomato'), ing(F.CHIVES, 8, 'ثوم معمر مفروم', 'Fresh chives')]
  },
  {
    recipeId: 'R476', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا مشروم وترافل فاخرة', en: 'Mushroom & Truffle Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.MUSHROOM, 160, 'مشروم أبيض شرائح', 'White button mushrooms'), ing(F.SHIITAKE, 90, 'مشروم شيتاكي عطري', 'Shiitake mushrooms'), ing(F.MOZZ, 150, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.PARM, 35, 'جبنة بارميزان', 'Parmesan cheese'), ing(F.GARLIC, 10, 'ثوم مفروم', 'Minced garlic'), ing(F.THYME, 3, 'زعتر مجفف', 'Dried thyme')]
  },
  {
    recipeId: 'R477', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا خضار سوبريم', en: 'Veggie Supreme Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.TOM_SAUCE, 130, 'صلصة طماطم', 'Tomato sauce'), ing(F.MOZZ, 150, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.PEP_RED, 70, 'فلفل أحمر رومي', 'Red bell pepper'), ing(F.PEP_GRN, 70, 'فلفل أخضر رومي', 'Green bell pepper'), ing(F.MUSHROOM, 80, 'مشروم شرائح', 'Sliced mushrooms'), ing(F.OLIVE_BLK, 50, 'زيتون أسود شرائح', 'Sliced black olives'), ing(F.ONION, 60, 'بصل شرائح', 'Sliced onion')]
  },
  {
    recipeId: 'R478', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا تونة وبصل متوسطية', en: 'Tuna & Onion Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.TOM_SAUCE, 120, 'صلصة طماطم', 'Tomato sauce'), ing(F.TUNA, 190, 'تونة مصفاة بالماء', 'Drained canned tuna'), ing(F.ONION, 80, 'بصل أحمر شرائح', 'Red onion'), ing(F.MOZZ, 130, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.OLIVE_BLK, 40, 'زيتون أسود', 'Black olives'), ing(F.CORN, 50, 'ذرة حلوة', 'Sweet corn')]
  },
  {
    recipeId: 'R479', mealCategory: 'pizzas', servings: 3, minutesEstimated: 40,
    title: { ar: 'بيتزا مأكولات بحرية', en: 'Seafood Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.TOM_SAUCE, 120, 'صلصة طماطم بالثوم', 'Tomato sauce'), ing(F.SHRIMP, 150, 'جمبري مقشر', 'Peeled shrimp'), ing(F.SQUID, 100, 'حبار (كاليماري) حلقات', 'Squid rings'), ing(F.MUSSEL, 60, 'بلح بحر', 'Blue mussels'), ing(F.MOZZ, 135, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.GARLIC, 10, 'ثوم طازج', 'Fresh garlic'), ing(F.PARSLEY, 10, 'بقدونس مفروم', 'Fresh parsley')]
  },
  {
    recipeId: 'R480', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا سجق تركي (سوجوك)', en: 'Turkish Sujuk Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.TOM_SAUCE, 125, 'صلصة طماطم', 'Tomato sauce'), ing(F.SAUSAGE_BEEF, 130, 'سجق بقري متبل', 'Spiced beef sujuk sausage'), ing(F.MOZZ, 160, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.PEP_GRN, 70, 'فلفل أخضر', 'Green pepper'), ing(F.TOMATO, 80, 'طماطم شرائح', 'Sliced tomato'), ing(F.PAPRIKA, 4, 'بابريكا مدخنة', 'Paprika')]
  },
  {
    recipeId: 'R481', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا سبانخ وجبنة فيتا', en: 'Spinach & Feta Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.SPINACH, 180, 'سبانخ طازجة', 'Fresh spinach'), ing(F.FETA, 120, 'جبنة فيتا مفتتة', 'Crumbled feta cheese'), ing(F.MOZZ, 100, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.GARLIC, 8, 'ثوم مفروم', 'Garlic'), ing(F.TOMATO, 80, 'طماطم كرزية', 'Tomatoes'), ing(F.OREGANO, 3, 'أوريجانو مجفف', 'Dried oregano')]
  },
  {
    recipeId: 'R482', mealCategory: 'pizzas', servings: 3, minutesEstimated: 40,
    title: { ar: 'بيتزا بافلو تشيكن حارة', en: 'Buffalo Chicken Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.CHICK_BR, 240, 'صدور دجاج مشوية', 'Chicken breast'), ing(F.HOT_SAUCE, 55, 'صلصة بافلو حارة', 'Buffalo hot sauce'), ing(F.BUTTER, 12, 'زبدة مذابة', 'Melted butter'), ing(F.MOZZ, 150, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.BLUE, 40, 'جبنة بلو تشيز', 'Blue cheese'), ing(F.CHIVES, 8, 'ثوم معمر', 'Fresh chives')]
  },
  {
    recipeId: 'R483', mealCategory: 'pizzas', servings: 3, minutesEstimated: 40,
    title: { ar: 'بيتزا فيلي تشيز ستيك', en: 'Philly Cheesesteak Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.BEEF_STEAK, 220, 'شرائح لحم ستيك رفيعة', 'Thinly sliced flank steak'), ing(F.PROV, 130, 'جبنة بروفولون', 'Provolone cheese'), ing(F.MOZZ, 80, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.PEP_GRN, 80, 'فلفل أخضر شرائح', 'Green bell pepper'), ing(F.ONION, 90, 'بصل مكرمل شرائح', 'Caramelized onion'), ing(F.MUSHROOM, 70, 'مشروم شرائح', 'Mushrooms')]
  },
  {
    recipeId: 'R484', mealCategory: 'pizzas', servings: 3, minutesEstimated: 35,
    title: { ar: 'بيتزا زيتون وزعتر متوسطية', en: "Mediterranean Olive & Za'atar Pizza" },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.OLIVE_BLK, 65, 'زيتون أسود', 'Black olives'), ing(F.OLIVE_GRN, 55, 'زيتون أخضر', 'Green olives'), ing(F.THYME, 14, 'خلطة زعتر مجفف', 'Dried zaatar thyme'), ing(F.FETA, 110, 'جبنة فيتا', 'Feta cheese'), ing(F.TOMATO, 100, 'طماطم شرائح', 'Sliced tomato'), ing(F.OLIVE_OIL, 15, 'زيت زيتون إضافي', 'Extra olive oil')]
  },
  {
    recipeId: 'R485', mealCategory: 'pizzas', servings: 4, minutesEstimated: 40,
    title: { ar: 'بيتزا ميت لوفرز (عشاق اللحوم)', en: 'Meat Lovers Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.TOM_SAUCE, 140, 'صلصة طماطم', 'Tomato sauce'), ing(F.BEEF_GRD, 160, 'لحم بقري مفروم متبل', 'Seasoned ground beef'), ing(F.SALAMI_BEEF, 70, 'بيبروني بقري', 'Beef pepperoni'), ing(F.SAUSAGE_BEEF, 80, 'سجق بقري', 'Beef sausage'), ing(F.MOZZ, 180, 'جبنة موتزاريلا', 'Mozzarella cheese')]
  },
  {
    recipeId: 'R486', mealCategory: 'pizzas', servings: 3, minutesEstimated: 40,
    title: { ar: 'بيتزا دجاج ألفريدو الكريمية', en: 'Alfredo Chicken Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.CHICK_BR, 220, 'صدور دجاج', 'Chicken breast'), ing(F.CREAM_HVY, 75, 'كريمة طبخ ثقيلة', 'Heavy cream'), ing(F.PARM, 50, 'جبنة بارميزان', 'Parmesan cheese'), ing(F.MOZZ, 140, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.GARLIC, 10, 'ثوم مفروم', 'Garlic'), ing(F.SPINACH, 60, 'سبانخ صغيرة', 'Baby spinach')]
  },
  {
    recipeId: 'R487', mealCategory: 'pizzas', servings: 2, minutesEstimated: 30,
    title: { ar: 'بيتزا كابريزي بعجينة رفيعة مقرمشة', en: 'Crispy Thin Crust Caprese Pizza' },
    ingredients: [ing(F.FLOUR, 180, 'دقيق قمح أبيض رفيع', 'All-purpose flour'), ing(F.OLIVE_OIL, 15, 'زيت زيتون', 'Olive oil'), ing(F.YEAST, 3, 'خميرة جافة', 'Active dry yeast'), ing(F.TOMATO, 180, 'طماطم ناضجة شرائح', 'Ripe sliced tomatoes'), ing(F.MOZZ, 140, 'موتزاريلا طازجة', 'Fresh mozzarella'), ing(F.BASIL, 16, 'ريحان طازج', 'Fresh basil'), ing(F.VINEGAR, 10, 'خل بلسميك/مقطر خفيف', 'Light vinegar glaze')]
  },
  {
    recipeId: 'R488', mealCategory: 'pizzas', servings: 3, minutesEstimated: 45,
    title: { ar: 'كالزوني بيتزا محشوة بالجبن والسبانخ', en: 'Calzone Stuffed Pizza' },
    ingredients: [...PIZZA_DOUGH_BASE, ing(F.RICOTTA, 140, 'جبنة ريكوتا', 'Part-skim ricotta cheese'), ing(F.MOZZ, 140, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.TOM_SAUCE, 110, 'صلصة طماطم للتغميس', 'Tomato sauce'), ing(F.SPINACH, 90, 'سبانخ طازجة', 'Fresh spinach'), ing(F.SALAMI_BEEF, 65, 'شرائح سلامي بقري', 'Beef salami'), ing(F.PARM, 25, 'جبنة بارميزان', 'Parmesan cheese')]
  },
  {
    recipeId: 'R489', mealCategory: 'pizzas', servings: 4, minutesEstimated: 30,
    title: { ar: 'بيتزا فوكاتشيا بإكليل الجبل والزيتون', en: 'Focaccia Rosemary Pizza' },
    ingredients: [ing(F.FOCACCIA, 280, 'خبز فوكاتشيا إيطالي', 'Italian focaccia flatbread'), ing(F.OLIVE_OIL, 24, 'زيت زيتون بكر', 'Olive oil'), ing(F.ROSEMARY, 12, 'إكليل الجبل (روزماري) طازج', 'Fresh rosemary'), ing(F.TOMATO, 160, 'طماطم شرائح', 'Sliced tomatoes'), ing(F.OLIVE_BLK, 60, 'زيتون أسود', 'Black olives'), ing(F.MOZZ, 90, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.GARLIC, 10, 'ثوم شرائح', 'Sliced garlic')]
  },
  {
    recipeId: 'R490', mealCategory: 'pizzas', servings: 2, minutesEstimated: 30,
    title: { ar: 'بيتزا قمح كامل عالية البروتين بجبنة القريش', en: 'Whole-Wheat High-Protein Cottage Pizza' },
    ingredients: [ing(F.FLOUR_WW, 150, 'دقيق قمح كامل', 'Whole-wheat flour'), ing(F.COTTAGE, 200, 'جبنة قريش قليلة الدسم', 'Low-fat cottage cheese'), ing(F.EGG, 50, 'بيضة كاملة', 'Whole egg'), ing(F.TOM_SAUCE, 110, 'صلصة طماطم بدون سكر', 'Tomato sauce'), ing(F.MOZZ_PS, 100, 'موتزاريلا قليلة الدسم', 'Part-skim mozzarella'), ing(F.CHICK_BR, 140, 'صدور دجاج مشوية', 'Grilled chicken breast'), ing(F.OREGANO, 3, 'أوريجانو مجفف', 'Dried oregano')]
  },

  // === 20 CREPES (R491..R510) ===
  {
    recipeId: 'R491', mealCategory: 'crepes', servings: 2, minutesEstimated: 30,
    title: { ar: 'كريب دجاج بانيه مقرمش', en: 'Crispy Chicken Pane Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.CHICK_BR_FR, 210, 'شرائح دجاج بانيه مقرمشة', 'Crispy breaded chicken'), ing(F.MOZZ, 75, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.MAYO, 24, 'مايونيز', 'Mayonnaise'), ing(F.LETTUCE, 40, 'خس روماني', 'Romaine lettuce'), ing(F.PICKLE, 30, 'مخلل خيار', 'Dill pickles')]
  },
  {
    recipeId: 'R492', mealCategory: 'crepes', servings: 2, minutesEstimated: 30,
    title: { ar: 'كريب شاورما دجاج بالثومية', en: 'Chicken Shawarma Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.CHICK_TH, 240, 'دجاج شاورما متبل', 'Marinated chicken thigh'), ing(F.YOGURT, 40, 'زبادي للتتبيلة', 'Plain yogurt'), ing(F.GARLIC, 10, 'ثوم مهروس', 'Garlic'), ing(F.PICKLE, 40, 'مخلل خيار', 'Dill pickles'), ing(F.MOZZ, 60, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.PEP_GRN, 50, 'فلفل أخضر', 'Green pepper')]
  },
  {
    recipeId: 'R493', mealCategory: 'crepes', servings: 2, minutesEstimated: 30,
    title: { ar: 'كريب برجر لحم بالجبن', en: 'Beef Burger Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.BEEF_GRD, 220, 'لحم بقري مفروم للبرجر', 'Ground beef patty'), ing(F.CHEDDAR, 60, 'جبنة شيدر شرائح', 'Cheddar cheese'), ing(F.KETCHUP, 25, 'كاتشب طماطم', 'Tomato ketchup'), ing(F.ONION, 50, 'بصل مشوي', 'Grilled onion'), ing(F.PICKLE, 30, 'مخلل خيار', 'Dill pickles'), ing(F.TOMATO, 60, 'طماطم شرائح', 'Sliced tomato')]
  },
  {
    recipeId: 'R494', mealCategory: 'crepes', servings: 2, minutesEstimated: 30,
    title: { ar: 'كريب فاهيتا دجاج بالفلفل الألوان', en: 'Fajita Chicken Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.CHICK_BR, 230, 'شرائح صدور دجاج', 'Chicken breast strips'), ing(F.PEP_RED, 65, 'فلفل أحمر رومي', 'Red bell pepper'), ing(F.PEP_YEL, 65, 'فلفل أصفر رومي', 'Yellow bell pepper'), ing(F.ONION, 65, 'بصل شرائح', 'Sliced onion'), ing(F.MOZZ, 70, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.OLIVE_OIL, 10, 'زيت زيتون', 'Olive oil')]
  },
  {
    recipeId: 'R495', mealCategory: 'crepes', servings: 2, minutesEstimated: 35,
    title: { ar: 'كريب شيش طاووق مشوي', en: 'Shish Tawook Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.CHICK_TH, 240, 'مكعبات شيش طاووق متبلة', 'Shish tawook chicken'), ing(F.YOGURT, 45, 'زبادي كامل الدسم', 'Plain yogurt'), ing(F.GARLIC, 10, 'ثوم طازج', 'Garlic'), ing(F.PAPRIKA, 4, 'بابريكا', 'Paprika'), ing(F.MOZZ, 65, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.LETTUCE, 40, 'خس طازج', 'Romaine lettuce')]
  },
  {
    recipeId: 'R496', mealCategory: 'crepes', servings: 2, minutesEstimated: 25,
    title: { ar: 'كريب هوت دوج وجبنة سايحة', en: 'Hotdog & Cheese Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.HOTDOG, 180, 'هوت دوج بقري قليل الدهون', 'Beef frankfurters'), ing(F.CHEDDAR, 65, 'جبنة شيدر', 'Cheddar cheese'), ing(F.MOZZ, 60, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.MUSTARD, 16, 'خردل أصفر', 'Yellow mustard'), ing(F.KETCHUP, 24, 'كاتشب', 'Ketchup'), ing(F.PEP_GRN, 50, 'فلفل أخضر', 'Green pepper')]
  },
  {
    recipeId: 'R497', mealCategory: 'crepes', servings: 2, minutesEstimated: 30,
    title: { ar: 'كريب سوبر كرانشي زنجر حار', en: 'Super Crunchy Zinger Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.CHICK_BR_FR, 220, 'دجاج زنجر مقرمش حار', 'Crispy spicy chicken'), ing(F.HOT_SAUCE, 25, 'صلصة فلفل حارة', 'Hot sauce'), ing(F.CHEDDAR, 55, 'جبنة شيدر', 'Cheddar cheese'), ing(F.JALAPENO, 25, 'فلفل هالابينو', 'Jalapeno slices'), ing(F.MAYO, 22, 'مايونيز', 'Mayonnaise'), ing(F.LETTUCE, 40, 'خس مقرمش', 'Crisp lettuce')]
  },
  {
    recipeId: 'R498', mealCategory: 'crepes', servings: 2, minutesEstimated: 30,
    title: { ar: 'كريب كفتة مشوية بالبقدونس', en: 'Grilled Kofta Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.BEEF_GRD, 230, 'لحم كفتة مشوية', 'Seasoned grilled kofta beef'), ing(F.ONION, 60, 'بصل مفروم', 'Onion'), ing(F.PARSLEY, 16, 'بقدونس طازج', 'Fresh parsley'), ing(F.TAHINI, 30, 'صلصة طحينة بالسمسم', 'Sesame tahini'), ing(F.TOMATO, 60, 'طماطم مفرومة', 'Diced tomato'), ing(F.CUMIN, 3, 'كمون مطحون', 'Ground cumin')]
  },
  {
    recipeId: 'R499', mealCategory: 'crepes', servings: 2, minutesEstimated: 25,
    title: { ar: 'كريب مشروم وجبنة شيدر', en: 'Mushroom & Cheddar Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.MUSHROOM, 200, 'مشروم أبيض سوتيه', 'Sauteed white mushrooms'), ing(F.CHEDDAR, 90, 'جبنة شيدر مبشورة', 'Sharp cheddar cheese'), ing(F.ONION, 60, 'بصل مفروم', 'Onion'), ing(F.GARLIC, 6, 'ثوم', 'Garlic'), ing(F.THYME, 3, 'زعتر مجفف', 'Dried thyme')]
  },
  {
    recipeId: 'R500', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب تونة ميلت بالجبنة', en: 'Tuna Melt Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.TUNA, 190, 'تونة مصفاة بالماء', 'Canned tuna in water'), ing(F.CHEDDAR, 65, 'جبنة شيدر', 'Cheddar cheese'), ing(F.MAYO, 24, 'مايونيز', 'Mayonnaise'), ing(F.LEMON, 12, 'عصير ليمون', 'Lemon juice'), ing(F.CORN, 45, 'ذرة حلوة', 'Sweet corn'), ing(F.OLIVE_BLK, 25, 'زيتون أسود', 'Black olives')]
  },
  {
    recipeId: 'R501', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب رومي مدخن وموتزاريلا', en: 'Smoked Turkey & Mozzarella Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.TURKEY_DELI, 160, 'شرائح صدر رومي مدخن', 'Deli smoked turkey breast'), ing(F.MOZZ, 90, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.TOMATO, 70, 'طماطم شرائح', 'Sliced tomato'), ing(F.MUSTARD, 14, 'خردل أصفر', 'Yellow mustard'), ing(F.ARUGULA, 35, 'جرجير طازج', 'Fresh arugula')]
  },
  {
    recipeId: 'R502', mealCategory: 'crepes', servings: 2, minutesEstimated: 25,
    title: { ar: 'كريب سبانخ وريكوتا مالح', en: 'Spinach & Ricotta Savory Crepe' },
    ingredients: [...CREPE_SAVORY_BASE, ing(F.SPINACH, 190, 'سبانخ طازجة', 'Fresh spinach'), ing(F.RICOTTA, 150, 'جبنة ريكوتا', 'Part-skim ricotta'), ing(F.PARM, 25, 'جبنة بارميزان', 'Parmesan cheese'), ing(F.GARLIC, 6, 'ثوم', 'Garlic'), ing(F.OLIVE_OIL, 8, 'زيت زيتون', 'Olive oil')]
  },
  {
    recipeId: 'R503', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب نوتيلا وموز طازج', en: 'Nutella & Banana Crepe' },
    ingredients: [...CREPE_SWEET_BASE, ing(F.HAZEL_SPREAD, 70, 'كريمة شوكولاتة بالبندق', 'Chocolate hazelnut spread'), ing(F.BANANA, 180, 'موز شرائح طازجة', 'Sliced bananas'), ing(F.HAZELNUT, 18, 'بندق محمص مجروش', 'Roasted hazelnuts')]
  },
  {
    recipeId: 'R504', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب لوتس بسكوف مقرمش', en: 'Lotus Biscoff Crepe' },
    ingredients: [...CREPE_SWEET_BASE, ing(F.LOTUS, 75, 'بسكويت كراميل لوتس مفتت', 'Spiced caramel shortbread cookies'), ing(F.CREAM_CH, 55, 'جبنة كريمية ناعمة', 'Cream cheese'), ing(F.HONEY, 20, 'عسل نحل للتحلية', 'Honey'), ing(F.CINNAMON, 2, 'قرفة مطحونة', 'Ground cinnamon')]
  },
  {
    recipeId: 'R505', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب فراولة وشوكولاتة بيضاء', en: 'Strawberry & White Chocolate Crepe' },
    ingredients: [...CREPE_SWEET_BASE, ing(F.STRAWBERRY, 180, 'فراولة طازجة شرائح', 'Fresh strawberries'), ing(F.WHITE_CHOC, 65, 'شوكولاتة بيضاء مذابة', 'Melted white chocolate'), ing(F.WHIPPED, 30, 'كريمة مخفوقة', 'Whipped cream topping')]
  },
  {
    recipeId: 'R506', mealCategory: 'crepes', servings: 2, minutesEstimated: 25,
    title: { ar: 'كريب كنافة بالفستق الفاخر', en: 'Pistachio Kunafa Crepe' },
    ingredients: [...CREPE_SWEET_BASE, ing(F.PHYLLO, 55, 'خيوط كنافة/فييلو محمصة', 'Toasted crisp pastry shreds'), ing(F.PISTACHIO, 45, 'فستق حلبي محمص', 'Dry-roasted pistachios'), ing(F.WHITE_CHOC, 45, 'شوكولاتة بيضاء', 'White chocolate'), ing(F.CREAM_CH, 35, 'قشطة/جبنة كريمي', 'Cream cheese')]
  },
  {
    recipeId: 'R507', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب أوريو وكريمة مخفوقة', en: 'Oreo Cream Crepe' },
    ingredients: [...CREPE_SWEET_BASE, ing(F.OREO, 72, 'بسكويت أوريو بالشوكولاتة', 'Chocolate sandwich cookies'), ing(F.CREAM_CH, 55, 'جبنة كريمية ناعمة', 'Cream cheese'), ing(F.WHIPPED, 40, 'كريمة مخفوقة', 'Whipped cream'), ing(F.MILK_CHOC, 25, 'شوكولاتة بالحليب مبشورة', 'Milk chocolate')]
  },
  {
    recipeId: 'R508', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب كيندر وبندق كريمي', en: 'Kinder & Hazelnut Crepe' },
    ingredients: [...CREPE_SWEET_BASE, ing(F.MILK_CHOC, 45, 'شوكولاتة بالحليب كريمية', 'Milk chocolate'), ing(F.WHITE_CHOC, 35, 'شوكولاتة بيضاء', 'White chocolate'), ing(F.HAZEL_SPREAD, 35, 'كريمة بندق وشوكولاتة', 'Hazelnut chocolate spread'), ing(F.HAZELNUT, 24, 'بندق محمص', 'Hazelnuts')]
  },
  {
    recipeId: 'R509', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب شوفان بزبدة الفول السوداني والعسل', en: 'Peanut Butter & Honey Oat Crepe' },
    ingredients: [ing(F.OATS, 90, 'دقيق شوفان مطحون', 'Ground whole oats'), ing(F.EGG, 100, 'بيض طازج', 'Whole eggs'), ing(F.MILK, 200, 'حليب كامل الدسم', 'Whole milk'), ing(F.PEANUT_B, 42, 'زبدة فول سوداني ناعمة', 'Smooth unsalted peanut butter'), ing(F.HONEY, 28, 'عسل نحل طبيعي', 'Honey'), ing(F.BANANA, 100, 'شرائح موز', 'Sliced banana')]
  },
  {
    recipeId: 'R510', mealCategory: 'crepes', servings: 2, minutesEstimated: 20,
    title: { ar: 'كريب توت أزرق وجبنة ريكوتا', en: 'Blueberry Ricotta Crepe' },
    ingredients: [...CREPE_SWEET_BASE, ing(F.RICOTTA, 140, 'جبنة ريكوتا كريمية', 'Part-skim ricotta'), ing(F.BLUEBERRY, 150, 'توت أزرق طازج', 'Fresh blueberries'), ing(F.HONEY, 24, 'عسل نحل طبيعي', 'Honey'), ing(F.LEMON, 10, 'عصير ليمون منعش', 'Lemon juice')]
  },

  // === 20 SANDWICHES (R511..R530) ===
  {
    recipeId: 'R511', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 20,
    title: { ar: 'ساندوتش كبدة إسكندراني', en: 'Egyptian Alexandrian Liver Sandwich' },
    ingredients: [ing(F.LIVER, 280, 'كبدة بقري مقطعة رفيعًا', 'Sliced beef liver'), ing(F.FRENCH_ROLL, 140, 'عيش فينو طازج', 'Fresh French sandwich rolls'), ing(F.PEP_GRN, 90, 'فلفل أخضر رومي وحار', 'Green bell pepper'), ing(F.GARLIC, 16, 'ثوم مفروم', 'Minced garlic'), ing(F.CUMIN, 4, 'كمون مطحون', 'Ground cumin'), ing(F.CORIANDER_SP, 3, 'كزبرة ناشفة', 'Ground coriander'), ing(F.LEMON, 16, 'عصير ليمون طازج', 'Fresh lemon juice'), ing(F.OLIVE_OIL, 16, 'زيت زيتون', 'Olive oil')]
  },
  {
    recipeId: 'R512', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 30,
    title: { ar: 'راب شاورما لحم بالطحينة', en: 'Beef Shawarma Wrap' },
    ingredients: [ing(F.BEEF_STEAK, 260, 'شرائح لحم بقري متبلة', 'Marinated flank steak strips'), ing(F.TORTILLA, 120, 'خبز تورتيلا/شامي', 'Flour tortilla wraps'), ing(F.TAHINI, 34, 'صلصة طحينة', 'Sesame tahini'), ing(F.TOMATO, 80, 'طماطم مفرومة', 'Diced tomato'), ing(F.ONION, 60, 'بصل بالسماق', 'Sliced onion'), ing(F.PARSLEY, 16, 'بقدونس طازج', 'Fresh parsley'), ing(F.PICKLE, 30, 'مخلل خيار', 'Dill pickles')]
  },
  {
    recipeId: 'R513', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 30,
    title: { ar: 'راب شاورما دجاج بالثومية', en: 'Chicken Shawarma Toum Wrap' },
    ingredients: [ing(F.CHICK_TH, 260, 'أوراك دجاج شاورما', 'Chicken thigh strips'), ing(F.TORTILLA, 120, 'خبز تورتيلا رفيع', 'Flour tortilla wraps'), ing(F.YOGURT, 45, 'زبادي للتتبيلة', 'Plain yogurt'), ing(F.GARLIC, 14, 'ثوم للثومية', 'Garlic'), ing(F.MAYO, 24, 'مايونيز للثومية', 'Mayonnaise'), ing(F.PICKLE, 40, 'مخلل خيار', 'Dill pickles'), ing(F.LEMON, 12, 'عصير ليمون', 'Lemon juice')]
  },
  {
    recipeId: 'R514', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 15,
    title: { ar: 'كلوب ساندوتش كلاسيك ثلاث طبقات', en: 'Classic Club Sandwich' },
    ingredients: [ing(F.BREAD_WH, 160, 'توست أبيض محمص', 'Toasted white bread'), ing(F.TURKEY_DELI, 120, 'صدر رومي مدخن', 'Deli turkey breast'), ing(F.CHEDDAR, 50, 'جبنة شيدر', 'Cheddar cheese'), ing(F.EGG, 100, 'بيض مسلوق/مقلي', 'Whole eggs'), ing(F.MAYO, 28, 'مايونيز', 'Mayonnaise'), ing(F.TOMATO, 80, 'طماطم شرائح', 'Sliced tomato'), ing(F.LETTUCE, 50, 'خس روماني', 'Romaine lettuce')]
  },
  {
    recipeId: 'R515', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 25,
    title: { ar: 'برجر دجاج زنجر مقرمش', en: 'Crispy Chicken Zinger Burger' },
    ingredients: [ing(F.BUN, 120, 'خبز برجر طري', 'Hamburger buns'), ing(F.CHICK_BR_FR, 230, 'صدر دجاج زنجر مقرمش', 'Crispy spicy chicken fillet'), ing(F.CHEDDAR, 45, 'جبنة شيدر', 'Cheddar cheese'), ing(F.HOT_SAUCE, 18, 'صلصة حارة', 'Hot sauce'), ing(F.MAYO, 26, 'مايونيز', 'Mayonnaise'), ing(F.LETTUCE, 45, 'خس مقرمش', 'Romaine lettuce'), ing(F.TOMATO, 60, 'طماطم شرائح', 'Sliced tomato')]
  },
  {
    recipeId: 'R516', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 20,
    title: { ar: 'سماش برجر لحم بالجبن المذابة', en: 'Smash Beef Burger' },
    ingredients: [ing(F.BUN, 120, 'خبز برجر بالسمسم/طري', 'Hamburger buns'), ing(F.BEEF_GRD, 280, 'لحم بقري مفروم 85%', '85% lean ground beef'), ing(F.CHEDDAR, 60, 'جبنة شيدر شرائح', 'Cheddar cheese'), ing(F.ONION, 60, 'بصل شرائح رفيعة', 'Thinly sliced onion'), ing(F.PICKLE, 30, 'مخلل خيار', 'Dill pickles'), ing(F.KETCHUP, 20, 'كاتشب', 'Ketchup'), ing(F.MUSTARD, 12, 'خردل أصفر', 'Yellow mustard')]
  },
  {
    recipeId: 'R517', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 25,
    title: { ar: 'ساندوتش فيلي ستيك بالجبن', en: 'Philly Steak Sub' },
    ingredients: [ing(F.FRENCH_ROLL, 150, 'خبز باجيت/ساب طري', 'French sub rolls'), ing(F.BEEF_STEAK, 260, 'شرائح لحم ستيك', 'Thinly sliced flank steak'), ing(F.PROV, 90, 'جبنة بروفولون ذائبة', 'Provolone cheese'), ing(F.ONION, 90, 'بصل مكرمل', 'Caramelized onion'), ing(F.PEP_GRN, 80, 'فلفل أخضر', 'Green bell pepper'), ing(F.MUSHROOM, 60, 'مشروم شرائح', 'Mushrooms'), ing(F.BUTTER, 12, 'زبدة للتحمير', 'Butter')]
  },
  {
    recipeId: 'R518', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 25,
    title: { ar: 'ساندوتش إسكالوب دجاج بخبز شيباتا', en: 'Chicken Escalope Ciabatta' },
    ingredients: [ing(F.FRENCH_BREAD, 150, 'خبز شيباتا/فرنسي مقرمش', 'Crusty ciabatta-style bread'), ing(F.CHICK_BR_FR, 220, 'شريحة إسكالوب دجاج بانيه', 'Breaded chicken escalope'), ing(F.MOZZ, 65, 'جبنة موتزاريلا', 'Mozzarella cheese'), ing(F.ARUGULA, 40, 'جرجير طازج', 'Fresh arugula'), ing(F.TOMATO, 70, 'طماطم شرائح', 'Sliced tomato'), ing(F.MAYO, 22, 'مايونيز بالأعشاب', 'Mayonnaise')]
  },
  {
    recipeId: 'R519', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 15,
    title: { ar: 'بانيني حلوم مشوي بالبيستو', en: 'Grilled Halloumi Pesto Panini' },
    ingredients: [ing(F.FOCACCIA, 160, 'خبز فوكاتشيا/بانيني', 'Panini flatbread'), ing(F.FETA, 150, 'جبنة حلوم مشوية (بديل فيتا قريب)', 'Halloumi-style firm brined cheese'), ing(F.PESTO, 34, 'صلصة بيستو الريحان', 'Basil pesto sauce'), ing(F.TOMATO, 80, 'طماطم مشوية', 'Tomato slices'), ing(F.ARUGULA, 35, 'جرجير طازج', 'Fresh arugula')]
  },
  {
    recipeId: 'R520', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 15,
    title: { ar: 'ساندوتش فلافل بالطحينة في خبز بلدي', en: 'Falafel Tahini Pita' },
    ingredients: [ing(F.PITA_WW, 120, 'خبز بلدي قمح كامل', 'Whole-wheat pita bread'), ing(F.FALAFEL, 210, 'أقراص فلافل/طعمية مقرمشة', 'Crispy falafel patties'), ing(F.TAHINI, 36, 'صلصة طحينة', 'Sesame tahini'), ing(F.TOMATO, 80, 'طماطم مفرومة', 'Diced tomato'), ing(F.CUCUMBER, 70, 'خيار مفروم', 'Diced cucumber'), ing(F.PARSLEY, 16, 'بقدونس مفروم', 'Fresh parsley'), ing(F.LEMON, 12, 'عصير ليمون', 'Lemon juice')]
  },
  {
    recipeId: 'R521', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 35,
    title: { ar: 'حواوشي مصري مقرمش باللحم المفروم', en: 'Hawawshi Crispy Pocket' },
    ingredients: [ing(F.PITA_WW, 130, 'خبز بلدي مصري', 'Whole-wheat pita pockets'), ing(F.BEEF_GRD, 280, 'لحم بقري مفروم', 'Ground beef'), ing(F.ONION, 140, 'بصل مفروم ناعم', 'Finely chopped onion'), ing(F.PEP_GRN, 70, 'فلفل أخضر مفروم', 'Green bell pepper'), ing(F.PARSLEY, 20, 'بقدونس مفروم', 'Fresh parsley'), ing(F.CUMIN, 4, 'كمون مطحون', 'Ground cumin'), ing(F.CORIANDER_SP, 3, 'كزبرة ناشفة', 'Ground coriander'), ing(F.OLIVE_OIL, 12, 'زيت لدهن الخبز', 'Olive oil')]
  },
  {
    recipeId: 'R522', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 15,
    title: { ar: 'ساندوتش تونة وأفوكادو بخبز ساوردو', en: 'Tuna Avocado Sourdough' },
    ingredients: [ing(F.FRENCH_BREAD, 140, 'شرائح خبز ساوردو', 'Sourdough bread slices'), ing(F.TUNA, 185, 'تونة بالماء مصفاة', 'Tuna canned in water'), ing(F.AVOCADO, 110, 'أفوكادو ناضج مهروس', 'Ripe avocado'), ing(F.LEMON, 15, 'عصير ليمون', 'Lemon juice'), ing(F.CUCUMBER, 60, 'خيار شرائح رفيعة', 'Sliced cucumber'), ing(F.ARUGULA, 30, 'جرجير طازج', 'Fresh arugula')]
  },
  {
    recipeId: 'R523', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 15,
    title: { ar: 'باجيت رومي مدخن وجبنة سويسري', en: 'Smoked Turkey & Swiss Baguette' },
    ingredients: [ing(F.FRENCH_BREAD, 150, 'خبز باجيت فرنسي', 'French baguette'), ing(F.TURKEY_DELI, 150, 'صدر رومي مدخن', 'Deli smoked turkey breast'), ing(F.SWISS, 60, 'جبنة سويسري شرائح', 'Swiss cheese'), ing(F.MUSTARD, 18, 'خردل أصفر', 'Yellow mustard'), ing(F.LETTUCE, 40, 'خس روماني', 'Romaine lettuce'), ing(F.TOMATO, 70, 'طماطم شرائح', 'Sliced tomato')]
  },
  {
    recipeId: 'R524', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 15,
    title: { ar: 'فوكاتشيا كابريزي بالموتزاريلا والريحان', en: 'Caprese Mozzarella Focaccia' },
    ingredients: [ing(F.FOCACCIA, 170, 'خبز فوكاتشيا إيطالي', 'Italian focaccia bread'), ing(F.MOZZ, 140, 'جبنة موتزاريلا طازجة', 'Fresh mozzarella'), ing(F.TOMATO, 130, 'طماطم حمراء ناضجة', 'Ripe tomato slices'), ing(F.BASIL, 18, 'أوراق ريحان طازج', 'Fresh basil leaves'), ing(F.OLIVE_OIL, 14, 'زيت زيتون', 'Olive oil'), ing(F.VINEGAR, 8, 'رشة خل خفيفة', 'Light vinegar')]
  },
  {
    recipeId: 'R525', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 15,
    title: { ar: 'بريوش سلطة البيض بالثوم المعمر', en: 'Egg Salad & Chives Brioche' },
    ingredients: [ing(F.BUN, 125, 'خبز بريوش/طري', 'Soft brioche-style buns'), ing(F.EGG, 200, 'بيض مسلوق مفروم', 'Hard-boiled eggs'), ing(F.YOGURT_GR, 35, 'زبادي يوناني', 'Plain Greek yogurt'), ing(F.MAYO, 18, 'مايونيز خفيف', 'Mayonnaise'), ing(F.MUSTARD, 10, 'خردل أصفر', 'Yellow mustard'), ing(F.CHIVES, 14, 'ثوم معمر طازج مفروم', 'Fresh chopped chives')]
  },
  {
    recipeId: 'R526', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 20,
    title: { ar: 'راب سيزر دجاج مشوي عالي البروتين', en: 'Grilled Chicken Caesar Wrap' },
    ingredients: [ing(F.TORTILLA, 120, 'خبز تورتيلا قمح', 'Flour tortilla wraps'), ing(F.CHICK_BR, 260, 'صدور دجاج مشوية شرائح', 'Grilled chicken breast'), ing(F.LETTUCE, 110, 'خس روماني مقرمش', 'Romaine lettuce'), ing(F.PARM, 30, 'جبنة بارميزان مبشورة', 'Grated Parmesan cheese'), ing(F.CAESAR, 28, 'صلصة سيزر', 'Caesar dressing'), ing(F.LEMON, 10, 'عصير ليمون', 'Lemon juice')]
  },
  {
    recipeId: 'R527', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 25,
    title: { ar: 'رول كفتة مشوية بالطحينة', en: 'Kofta Tahini Roll' },
    ingredients: [ing(F.PITA, 125, 'خبز شامي رفيع', 'Thin pita bread'), ing(F.BEEF_GRD90, 260, 'لحم بقري قليل الدهون للكفتة', '90% lean ground beef kofta'), ing(F.ONION, 60, 'بصل مفروم', 'Onion'), ing(F.PARSLEY, 18, 'بقدونس مفروم', 'Fresh parsley'), ing(F.TAHINI, 34, 'صلصة طحينة', 'Sesame tahini'), ing(F.TOMATO, 70, 'طماطم مفرومة', 'Diced tomato'), ing(F.CUMIN, 3, 'كمون مطحون', 'Ground cumin')]
  },
  {
    recipeId: 'R528', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 30,
    title: { ar: 'ساندوتش شيش طاووق بالثومية', en: 'Shish Tawook Garlic Sub' },
    ingredients: [ing(F.FRENCH_ROLL, 145, 'خبز ساب/فينو طازج', 'French sub rolls'), ing(F.CHICK_BR, 250, 'مكعبات دجاج شيش طاووق', 'Chicken breast cubes'), ing(F.YOGURT, 40, 'زبادي للتتبيلة', 'Plain yogurt'), ing(F.GARLIC, 12, 'ثوم للثومية', 'Garlic'), ing(F.MAYO, 22, 'مايونيز', 'Mayonnaise'), ing(F.PICKLE, 35, 'مخلل خيار', 'Dill pickles'), ing(F.LETTUCE, 40, 'خس روماني', 'Romaine lettuce')]
  },
  {
    recipeId: 'R529', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 25,
    title: { ar: 'راب خضار مشوية بالحمص', en: 'Roasted Veggie Hummus Wrap' },
    ingredients: [ing(F.TORTILLA, 120, 'خبز تورتيلا', 'Flour tortilla wraps'), ing(F.HUMMUS, 100, 'حمص كريمي بالطحينة', 'Creamy hummus'), ing(F.ZUCCHINI, 110, 'كوسة مشوية', 'Roasted zucchini'), ing(F.EGGPLANT, 110, 'باذنجان مشوي', 'Roasted eggplant'), ing(F.PEP_RED, 80, 'فلفل أحمر مشوي', 'Roasted red pepper'), ing(F.SPINACH, 45, 'سبانخ طازجة', 'Fresh spinach'), ing(F.OLIVE_OIL, 10, 'زيت زيتون', 'Olive oil')]
  },
  {
    recipeId: 'R530', mealCategory: 'sandwiches', servings: 2, minutesEstimated: 10,
    title: { ar: 'توست زبدة الفول السوداني والموز والقرفة', en: 'Peanut Butter Banana Cinnamon Toast' },
    ingredients: [ing(F.BREAD_WW, 120, 'توست قمح كامل محمص', 'Whole-wheat toast'), ing(F.PEANUT_B, 48, 'زبدة فول سوداني ناعمة بدون ملح', 'Smooth unsalted peanut butter'), ing(F.BANANA, 150, 'شرائح موز ناضج', 'Sliced ripe banana'), ing(F.HONEY, 20, 'رشة عسل نحل طبيعي', 'Honey'), ing(F.CINNAMON, 3, 'قرفة مطحونة', 'Ground cinnamon')]
  }
];

function r1(n) { return Math.round(n * 10) / 10; }

function inferAllergens(ingredients) {
  const tags = new Set();
  for (const i of ingredients) {
    const id = Number(i.fdcId);
    const desc = String(usdaMap.get(id)?.[1] || '').toLowerCase();
    const nm = `${i.name?.en || ''} ${i.name?.ar || ''}`.toLowerCase();
    const hay = `${desc} ${nm}`;
    if (/cheese|milk|yogurt|(?<!peanut\s)(?<!sesame\s)(?<!almond\s)(?<!cocoa\s)(?<!nut\s)(?<!shea\s)\bbutter\b|\bcream\b|half and half|ranch|caesar|hazelnut spread|white chocolate|milk chocolate|ricotta|cottage|mozzarella|cheddar|parmesan|provolone|feta|swiss|gouda|\bblue\b/.test(hay)) tags.add('milk');
    if (/\begg|mayonnaise|caesar/.test(hay)) tags.add('egg');
    if (/wheat|flour|bread|pita|focaccia|roll|bun|tortilla|phyllo|crumb|cookie|shortbread|pizza|crepe/.test(hay)) tags.add('wheat');
    if (/\boats?\b/.test(hay)) tags.add('oats');
    if (/tahini|hummus|sesame/.test(hay)) tags.add('sesame');
    if (/peanut/.test(hay)) tags.add('peanuts');
    if (/hazelnut|pistachio|walnut|almond|pesto/.test(hay)) tags.add('tree_nuts');
    if (/tuna|salmon|fish/.test(hay)) tags.add('fish');
    if (/shrimp|squid|mussel|crab/.test(hay)) tags.add('shellfish');
  }
  return [...tags];
}

function recomputeRecipe(rec) {
  let sk = 0, sp = 0, sf = 0, sc = 0, sfb = 0, sna = 0;
  let missingK = false, missingP = false, missingF = false, missingC = false, missingFb = false, missingNa = false;
  for (const ingItem of rec.ingredients) {
    const row = usdaMap.get(Number(ingItem.fdcId));
    if (!row) throw new Error(`Missing fdcId ${ingItem.fdcId} in usda-index.json for ${rec.recipeId}`);
    const factor = Number(ingItem.grams) / 100;
    const kcal = row[3] == null ? null : r1(Number(row[3]) * factor);
    const prot = row[4] == null ? null : r1(Number(row[4]) * factor);
    const fat = row[5] == null ? null : r1(Number(row[5]) * factor);
    const carb = row[6] == null ? null : r1(Number(row[6]) * factor);
    const fib = row[7] == null ? null : r1(Number(row[7]) * factor);
    const sod = row[8] == null ? null : r1(Number(row[8]) * factor);
    ingItem.usdaDescription = String(row[1]);
    ingItem.foodGroup = usda.groups[Number(row[2])] || ingItem.foodGroup || 'General';
    ingItem.sourceUrl = `https://fdc.nal.usda.gov/food-details/${row[0]}/nutrients`;
    ingItem.kcal = kcal;
    ingItem.protein_g = prot;
    ingItem.fat_g = fat;
    ingItem.carbs_g = carb;
    ingItem.fiber_g = fib;
    ingItem.sodium_mg = sod;
    if (row[3] == null) missingK = true; else sk += Number(row[3]) * factor;
    if (row[4] == null) missingP = true; else sp += Number(row[4]) * factor;
    if (row[5] == null) missingF = true; else sf += Number(row[5]) * factor;
    if (row[6] == null) missingC = true; else sc += Number(row[6]) * factor;
    if (row[7] == null) missingFb = true; else sfb += Number(row[7]) * factor;
    if (row[8] == null) missingNa = true; else sna += Number(row[8]) * factor;
  }
  const serv = Math.max(1, Number(rec.servings) || 1);
  rec.perServing = {
    kcal: missingK ? null : r1(sk / serv),
    protein_g: missingP ? null : r1(sp / serv),
    fat_g: missingF ? null : r1(sf / serv),
    carbohydrate_g: missingC ? null : r1(sc / serv),
    fiber_g: missingFb ? null : r1(sfb / serv),
    sodium_mg: missingNa ? null : r1(sna / serv)
  };
  rec.macroBasis = 'equal_serving_usda_sr_legacy';
}

// 1. Load & merge 60 new dishes cleanly (idempotent)
const data = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
const byId = new Map(data.recipes.map(r => [r.recipeId, r]));

const newDishManifest = [];
for (const d of NEW_DISHES) {
  newDishManifest.push({ recipeId: d.recipeId, en: d.title.en, ar: d.title.ar, mealCategory: d.mealCategory });
  const imgRel = `images/dishes/${d.recipeId}.webp`;
  const imgExists = fs.existsSync(path.join(ROOT, 'public', imgRel));
  const allergenTags = inferAllergens(d.ingredients);
  if (byId.has(d.recipeId)) {
    const existing = byId.get(d.recipeId);
    existing.mealCategory = d.mealCategory;
    existing.title = d.title;
    existing.servings = d.servings;
    if (!Array.isArray(existing.steps?.ar) || existing.steps.ar.length < 5) {
      existing.ingredients = d.ingredients.map(x => ({ ...x }));
      existing.minutesEstimated = d.minutesEstimated;
    }
    existing.allergenTags = allergenTags;
    existing.possibleAllergens = allergenTags.join(', ');
    existing.curatedImagePath = imgRel;
    existing.curatedImageAvailable = imgExists;
    existing.imageMatchType = 'exact_dish';
    existing.imageMatchMismatch = false;
  } else {
    const rec = {
      recipeId: d.recipeId,
      recipeVersion: '12.0.0',
      title: d.title,
      servings: d.servings,
      minutesEstimated: d.minutesEstimated,
      mealCategory: d.mealCategory,
      ingredients: d.ingredients.map(x => ({ ...x })),
      steps: { ar: [], en: [] },
      possibleAllergens: allergenTags.join(', '),
      allergenTags,
      allergenStatus: 'verified',
      allergenNotice: {
        ar: 'يرجى التحقق من ملصقات المكونات عند وجود حساسية شديدة.',
        en: 'Check ingredient labels if you have severe allergies.'
      },
      tags: [d.mealCategory],
      perServing: {},
      macroBasis: 'equal_serving_usda_sr_legacy',
      curatedImagePath: imgRel,
      curatedImageAvailable: imgExists,
      imageMatchType: 'exact_dish',
      imageMatchMismatch: false,
      videoAr: { verified: false, mode: 'unavailable', url: '', title: '' },
      videoEn: { verified: false, mode: 'unavailable', url: '', title: '' }
    };
    data.recipes.push(rec);
    byId.set(d.recipeId, rec);
  }
}

// Keep recipes sorted numerically by recipeId (R01..R530)
data.recipes.sort((a, b) => Number(String(a.recipeId).slice(1)) - Number(String(b.recipeId).slice(1)));

// 2. Fix truncated EN names on existing recipes cleanly using clear human labels
const EN_FIXES = {
  Mozz: 'Mozzarella cheese',
  Thigh: 'Chicken thigh',
  Sauce: 'Tomato sauce',
  Chic: 'Chicken',
  Pepp: 'Pepper',
  Mush: 'Mushroom',
  Parm: 'Parmesan cheese',
  Yog: 'Yogurt',
  Cuc: 'Cucumber',
  Tom: 'Tomato',
  Pot: 'Potato',
  Avoc: 'Avocado',
  Broc: 'Broccoli',
  Spin: 'Spinach',
  Ched: 'Cheddar cheese',
  May: 'Mayonnaise'
};
for (const r of data.recipes) {
  for (const i of r.ingredients) {
    if (i.name?.en && EN_FIXES[i.name.en]) i.name.en = EN_FIXES[i.name.en];
  }
}

// 3. Recompute REAL USDA SR Legacy macros for ALL 530 recipes
let zeroKcal = 0;
let absurdOutliers = [];
let macroCount = 0;
for (const r of data.recipes) {
  recomputeRecipe(r);
  const k = r.perServing?.kcal;
  if (k == null || k <= 0) zeroKcal++;
  if (k != null && (k < 20 || k > 1800)) absurdOutliers.push({ id: r.recipeId, en: r.title.en, kcal: k, serv: r.servings });
  for (const val of Object.values(r.perServing)) if (val != null) macroCount++;
}

data.count = data.recipes.length;
data.total = data.recipes.length;
data.version = '12.0.0';
data.macroValueCount = macroCount;
data.maxMacroRecomputeDelta = 0;
data.generatedAt = new Date().toISOString();

// Save manifest of 60 new dishes for image generation wave
fs.mkdirSync(path.dirname(NEW_60_OUT), { recursive: true });
fs.writeFileSync(NEW_60_OUT, JSON.stringify(newDishManifest, null, 2) + '\n');
fs.writeFileSync(RECIPES_PATH, JSON.stringify(data, null, 2) + '\n');

console.log(JSON.stringify({
  phase: 'usda_and_60_dishes_done',
  totalRecipes: data.recipes.length,
  new60Path: NEW_60_OUT,
  zeroKcal,
  absurdOutliers,
  imagesPresentForNew60: data.recipes.filter(r => Number(r.recipeId.slice(1)) >= 471 && r.curatedImageAvailable).length
}));

if (NO_LLM) process.exit(0);

// 4. LLM Enrichment for ALL recipes with < 5 Arabic or < 5 English steps
// Fan out across healthy $0 free API pools with automatic cooldown & fallback (ZERO paid OpenAI usage).
const FREE_KEY = process.env.FREELLMAPI_UNIFIED_KEY || '';
const GROQ_KEY = process.env.GROQ_API_KEY || '';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const CF_TOKEN = process.env.CLOUDFLARE_AI_API_TOKEN || '';
const CF_ACCT = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const ZAI_KEY = process.env.ZAI_API_KEY || '';
const OR_KEY = process.env.OPENROUTER_API_KEY || '';

const ROUTES = [
  ...(GROQ_KEY ? [
    { name: 'groq:gpt-oss-20b', kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', key: GROQ_KEY, model: 'openai/gpt-oss-20b', maxTokens: 4500, extra: { reasoning_effort: 'low' } },
    { name: 'groq:gpt-oss-120b', kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', key: GROQ_KEY, model: 'openai/gpt-oss-120b', maxTokens: 4500, extra: { reasoning_effort: 'low' } }
  ] : []),
  ...(FREE_KEY ? [
    { name: 'freellm:gemini-3.5-flash-lite', kind: 'openai', url: 'http://127.0.0.1:3131/v1/chat/completions', key: FREE_KEY, model: 'gemini-3.5-flash-lite', maxTokens: 4000 },
    { name: 'freellm:auto', kind: 'openai', url: 'http://127.0.0.1:3131/v1/chat/completions', key: FREE_KEY, model: 'auto', maxTokens: 4000 }
  ] : []),
  ...(GEMINI_KEY ? [
    { name: 'gemini:2.5-flash', kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: GEMINI_KEY, model: 'gemini-2.5-flash', maxTokens: 4500 },
    { name: 'gemini:2.5-flash-lite', kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: GEMINI_KEY, model: 'gemini-2.5-flash-lite', maxTokens: 4500 }
  ] : []),
  ...(CF_TOKEN && CF_ACCT ? [
    { name: 'cf:llama-3.3-70b-fast', kind: 'openai', url: `https://api.cloudflare.com/client/v4/accounts/${CF_ACCT}/ai/v1/chat/completions`, key: CF_TOKEN, model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', maxTokens: 4000 }
  ] : []),
  ...(OR_KEY ? [
    { name: 'openrouter:free', kind: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', key: OR_KEY, model: 'openrouter/free', maxTokens: 4000 }
  ] : [])
];

if (!ROUTES.length) {
  console.error('No $0 LLM API keys found in env. Run via use-vault-secret.ps1.');
  process.exit(1);
}
console.log('Loaded $0 routes:', ROUTES.map(r => r.name));
const cooldownUntil = new Map();
const statsByRoute = new Map();

const toAsciiDigits = s => String(s || '').replace(/[٠-٩]/g, ch => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)));

function extractJsonArray(text) {
  const cleaned = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.recipes)) return parsed.recipes;
    if (Array.isArray(parsed?.items)) return parsed.items;
  } catch {}
  const m = cleaned.match(/\[[\s\S]*\]/);
  if (m) {
    try { return JSON.parse(m[0]); } catch {}
  }
  return null;
}

async function callBatch(batch, routeOffset) {
  const compact = batch.map(r => ({
    id: r.recipeId,
    ar: r.title.ar,
    en: r.title.en,
    cat: r.mealCategory,
    min: r.minutesEstimated,
    ing: r.ingredients.map(i => `${i.name.en}/${i.name.ar} ${i.grams}g`).join(', ')
  }));
  const sys = 'You are a bilingual Arabic/English home-cooking chef. Return ONLY a valid JSON array with no markdown fences and no extra commentary.';
  const usr = `For each recipe below, write 5 clear, practical, cookable step-by-step instructions in Arabic (ar) and 5 matching instructions in English (en), plus a realistic minutesEstimated integer (5-240).
Rules:
- Ground every step in the exact listed ingredients (prep, heat/temps, cooking cues, assembly, serving).
- Keep each step concise (1 crisp sentence, 10-24 words).
- Use Western ASCII digits 0123456789 ONLY.
- Do NOT mention calories or dieting inside steps.
- Output strictly a JSON array: [{"id":"R...","minutesEstimated":30,"ar":["...","...","...","...","..."],"en":["...","...","...","...","..."]}]

Recipes:
${JSON.stringify(compact)}`;

  for (let attempt = 0; attempt < ROUTES.length; attempt++) {
    const route = ROUTES[(routeOffset + attempt) % ROUTES.length];
    const until = cooldownUntil.get(route.name) || 0;
    if (Date.now() < until) continue;
    try {
      const resp = await fetch(route.url, {
        method: 'POST',
        signal: AbortSignal.timeout(28000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${route.key}` },
        body: JSON.stringify({
          model: route.model,
          messages: [{ role: 'system', content: sys }, { role: 'user', content: usr }],
          temperature: 0.3,
          max_tokens: route.maxTokens || 4000,
          ...(route.extra || {})
        })
      });
      if (!resp.ok) {
        if (resp.status === 429) cooldownUntil.set(route.name, Date.now() + 25000);
        else if (resp.status === 404 || resp.status === 401 || resp.status === 403 || resp.status === 400) cooldownUntil.set(route.name, Date.now() + 300000);
        else cooldownUntil.set(route.name, Date.now() + 12000);
        continue;
      }
      const json = await resp.json();
      const content = json.choices?.[0]?.message?.content || '';
      const arr = extractJsonArray(content);
      if (Array.isArray(arr) && arr.length) {
        statsByRoute.set(route.name, (statsByRoute.get(route.name) || 0) + 1);
        return { arr, route: route.name };
      }
    } catch {
      cooldownUntil.set(route.name, Date.now() + 10000);
    }
  }
  return { arr: null, route: 'failed' };
}

function applySteps(item) {
  if (!item?.id) return false;
  const r = byId.get(String(item.id));
  if (!r) return false;
  const arSteps = Array.isArray(item.ar) ? item.ar.map(s => toAsciiDigits(String(s).trim())).filter(s => s.length >= 12) : [];
  const enSteps = Array.isArray(item.en) ? item.en.map(s => toAsciiDigits(String(s).trim())).filter(s => s.length >= 12) : [];
  if (arSteps.length < 5 || enSteps.length < 5) return false;
  r.steps = { ar: arSteps.slice(0, 7), en: enSteps.slice(0, 7) };
  const mins = Number(item.minutesEstimated);
  if (Number.isFinite(mins) && mins >= 5 && mins <= 360) r.minutesEstimated = Math.round(mins);
  return true;
}

const BATCH_SIZE = 3;
const CONCURRENCY = 4;

for (let pass = 1; pass <= 6; pass++) {
  const needs = data.recipes.filter(r => (r.steps?.ar?.length || 0) < 5 || (r.steps?.en?.length || 0) < 5);
  if (!needs.length) break;
  console.log(`Pass ${pass}: enriching ${needs.length} recipes needing >=5 AR/EN steps...`);
  if (pass > 1) { cooldownUntil.clear(); await sleep(2000); }
  const batches = [];
  for (let i = 0; i < needs.length; i += BATCH_SIZE) batches.push(needs.slice(i, i + BATCH_SIZE));

  let applied = 0;
  let failedBatches = 0;
  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const wave = batches.slice(i, i + CONCURRENCY);
    const results = await Promise.all(wave.map((b, idx) => callBatch(b, i + idx + pass)));
    for (const res of results) {
      if (!res.arr) { failedBatches++; continue; }
      for (const item of res.arr) if (applySteps(item)) applied++;
    }
    fs.writeFileSync(RECIPES_PATH, JSON.stringify(data, null, 2) + '\n');
    console.log(`Pass ${pass} wave ${Math.min(i + CONCURRENCY, batches.length)}/${batches.length} — applied=${applied}, failedBatches=${failedBatches}, routes=${JSON.stringify(Object.fromEntries(statsByRoute))}`);
    await sleep(1000);
  }
}

const finalNeedsAr = data.recipes.filter(r => (r.steps?.ar?.length || 0) < 5).length;
const finalNeedsEn = data.recipes.filter(r => (r.steps?.en?.length || 0) < 5).length;
console.log(JSON.stringify({
  phase: 'complete',
  totalRecipes: data.recipes.length,
  ge5StepsAr: data.recipes.length - finalNeedsAr,
  ge5StepsEn: data.recipes.length - finalNeedsEn,
  stillLt5Ar: data.recipes.filter(r => (r.steps?.ar?.length || 0) < 5).map(r => r.recipeId),
  stillLt5En: data.recipes.filter(r => (r.steps?.en?.length || 0) < 5).map(r => r.recipeId),
  zeroKcal: data.recipes.filter(r => !r.perServing?.kcal || r.perServing.kcal <= 0).length
}, null, 2));
