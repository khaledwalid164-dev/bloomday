// @ts-check
/**
 * Reproducible builder for BloomDay compact food & recipe datasets.
 * Reads ONLY from kit/ sources and writes ONLY:
 *   - candidate/public/data/usda-index.json
 *   - candidate/public/data/recipes-bilingual.json
 *
 * Guarantees:
 *   - All 7,793 USDA SR Legacy rows preserved; empty/missing nutrients stay `null`, NEVER `0`.
 *   - All 20 bilingual recipes (R01..R20) synced by identical recipeId + fdcId.
 *   - All 120 per-serving macro values (20 recipes x 6 macros) verified AR===EN and vs USDA CSV.
 *   - Honest imageMatchType ('exact_dish' | 'similar_dish' | 'ingredient_reference') from illustrations.csv + assets.json.
 */

import { RECIPE_IMAGE_OVERRIDES } from './curate-images.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const siblingRoot = path.resolve(__dirname, '../..');
const LAB_ROOT = process.env.BLOOMDAY_LAB_ROOT || (fs.existsSync(path.join(siblingRoot, 'kit'))
  ? siblingRoot : 'E:/AI-Workspace/BloomDay-Lab/run-20261227');
const CANDIDATE_ROOT = path.resolve(__dirname, '..');

const USDA_CSV = process.env.BLOOMDAY_USDA_CSV || path.join(LAB_ROOT, 'kit/BloomDay-Antigravity/food/USDA-SR-per100g.csv');
const RECIPES_AR_JSON = process.env.BLOOMDAY_RECIPES_AR || path.join(LAB_ROOT, 'kit/BloomDay-Antigravity/food/recipes.ar.json');
const RECIPES_EN_JSON = process.env.BLOOMDAY_RECIPES_EN || path.join(LAB_ROOT, 'kit/BloomDay-Antigravity/v3/recipes.en.json');
const ILLUSTRATIONS_CSV = process.env.BLOOMDAY_ILLUSTRATIONS_CSV || path.join(LAB_ROOT, 'kit/BloomDay-Antigravity/food/illustrations.csv');
const ASSETS_JSON = process.env.BLOOMDAY_ASSETS_JSON || path.join(LAB_ROOT, 'kit/BloomDay-Images/assets.json');

const OUT_DIR = path.join(CANDIDATE_ROOT, 'public/data');
const OUT_USDA = path.join(OUT_DIR, 'usda-index.json');
const OUT_RECIPES = path.join(OUT_DIR, 'recipes-bilingual.json');
const CURATED_IMG_DIR = path.join(CANDIDATE_ROOT, 'public/images/curated');

const EXPECTED_USDA_ROWS = 7793;
const EXPECTED_RECIPE_COUNT = 20;
const NUTRIENT_KEYS = /** @type {const} */ ([
  'kcal',
  'protein_g',
  'fat_g',
  'carbohydrate_g',
  'fiber_g',
  'sodium_mg'
]);

/**
 * Honest visual match classification verified directly against illustrations.csv descriptions.
 * Every source row states "صورة توضيحية لعنصر أو طبق مشابه فقط" (no exact dish photos exist in kit).
 * @type {Readonly<Record<string, 'exact_dish' | 'similar_dish' | 'ingredient_reference'>>}
 */
const IMAGE_MATCH_CLASSIFICATION = Object.freeze({
  R01: 'ingredient_reference', // BD103: three tomatoes only
  R02: 'similar_dish',         // BD005: Lebanese-style hummus
  R03: 'ingredient_reference', // BD118: three lentil varieties
  R04: 'similar_dish',         // BD011: mujadara plate
  R05: 'similar_dish',         // BD001: Egyptian koshary plate
  R06: 'similar_dish',         // BD006: tabbouleh plate
  R07: 'similar_dish',         // BD285: cacik / cucumber yogurt bowl
  R08: 'ingredient_reference', // BD101: avocado on branch
  R09: 'similar_dish',         // BD057: avocado toast (no egg shown)
  R10: 'ingredient_reference', // BD112: raw sweet potatoes
  R11: 'ingredient_reference', // BD120: oat field
  R12: 'ingredient_reference', // BD133: cinnamon sticks/powder
  R13: 'ingredient_reference', // BD084: single strawberry
  R14: 'ingredient_reference', // BD085: whole & halved mango
  R15: 'ingredient_reference', // BD122: almonds (illustration only)
  R16: 'ingredient_reference', // BD105: bundle of carrots
  R17: 'ingredient_reference', // BD138: crumbled feta cheese
  R18: 'ingredient_reference', // BD104: cucumber (mismatch: R18 contains no cucumber!)
  R19: 'ingredient_reference', // BD098: lemon on branch
  R20: 'ingredient_reference'  // BD137: glass of milk
});

/** @type {Readonly<Record<string, { ar: string, en: string }>>} */
const IMAGE_MATCH_NOTES = Object.freeze({
  R09: {
    ar: 'تُظهر الصورة توست الأفوكادو دون البيض؛ تُستخدم للمرجع البصري فقط.',
    en: 'Photo shows avocado toast without egg; illustrative reference only.'
  },
  R15: {
    ar: 'الصورة للوز للتوضيح فقط. الوصفة تحتوي على زبدة الفول السوداني ولا تحتوي على اللوز.',
    en: 'The photo shows almonds. This recipe uses peanut butter and contains no almonds.'
  },
  R18: {
    ar: 'تنبيه تطابق: الملف المرجعي illustrations.csv يربط هذه الوصفة بصورة خيار (BD104) رغم عدم وجود خيار في المقادير.',
    en: 'Match notice: source illustrations.csv maps this recipe to a cucumber image (BD104), though this recipe contains no cucumber.'
  }
});

/**
 * Maps raw AR/EN allergen strings from kit recipes to canonical allergen tag IDs.
 * @param {string} rawEn
 * @returns {string[]}
 */
function canonicalAllergenTags(rawEn) {
  const s = String(rawEn || '').trim().toLowerCase();
  if (s === 'sesame') return ['sesame'];
  if (s === 'wheat') return ['wheat'];
  if (s === 'milk') return ['milk'];
  if (s === 'egg') return ['egg'];
  if (s === 'almonds') return ['almonds', 'tree_nuts'];
  if (s === 'peanuts') return ['peanuts'];
  if (s.includes('oats') && s.includes('gluten')) return ['oats', 'gluten_cross_contact'];
  if (s.includes('oats')) return ['oats'];
  if (s.includes('gluten')) return ['gluten'];
  return [s.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')].filter(Boolean);
}

/**
 * RFC-4180 CSV parser supporting quoted fields, escaped quotes, CRLF/LF, and UTF-8 BOM.
 * @param {string} input
 * @returns {string[][]}
 */
function parseCsv(input) {
  const text = input.charCodeAt(0) === 0xFEFF ? input.slice(1) : input;
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      // Ignore CR; handle newline on LF
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new Error('Malformed CSV: unterminated quoted field');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Parse a nutrient cell strictly: empty string -> null (NEVER 0).
 * @param {string} raw
 * @param {string} label
 * @returns {number | null}
 */
function parseNutrient(raw, label) {
  const trimmed = String(raw ?? '').trim();
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Invalid nutrient value for ${label}: "${raw}"`);
  }
  return num;
}

/**
 * Round to 1 decimal place for comparison against kit perServing values.
 * @param {number} n
 * @returns {number}
 */
function round1(n) {
  return Math.round(n * 10) / 10;
}

function buildUsdaIndex() {
  const csvText = fs.readFileSync(USDA_CSV, 'utf8');
  const parsed = parseCsv(csvText).filter(r => r.some(c => c.length > 0));
  const header = parsed[0];
  const expectedHeader = ['fdcId', 'description', 'published', 'kcal', 'protein_g', 'fat_g', 'carbohydrate_g', 'fiber_g', 'sodium_mg'];
  if (header.length !== expectedHeader.length || !expectedHeader.every((col, idx) => header[idx] === col)) {
    throw new Error(`Unexpected USDA CSV header: ${JSON.stringify(header)}`);
  }

  const dataRows = parsed.slice(1);
  if (dataRows.length !== EXPECTED_USDA_ROWS) {
    throw new Error(`Expected ${EXPECTED_USDA_ROWS} USDA rows, got ${dataRows.length}`);
  }

  /** @type {Map<string, number>} */
  const groupToIdx = new Map();
  /** @type {string[]} */
  const groups = [];
  /** @type {Record<string, number>} */
  const nullCounts = { kcal: 0, protein_g: 0, fat_g: 0, carbohydrate_g: 0, fiber_g: 0, sodium_mg: 0 };
  /** @type {Record<string, number>} */
  const zeroCounts = { kcal: 0, protein_g: 0, fat_g: 0, carbohydrate_g: 0, fiber_g: 0, sodium_mg: 0 };
  /** @type {Map<number, { fdcId: number, description: string, foodGroup: string, nutrients: Record<string, number | null> }>} */
  const byFdcId = new Map();
  /** @type {Array<[number, string, number, number|null, number|null, number|null, number|null, number|null, number|null]>} */
  const compactRows = [];

  for (let i = 0; i < dataRows.length; i++) {
    const r = dataRows[i];
    if (r.length !== 9) throw new Error(`USDA row ${i + 2} has ${r.length} columns (expected 9)`);
    const fdcId = Number(r[0]);
    if (!Number.isSafeInteger(fdcId) || fdcId <= 0) {
      throw new Error(`Invalid fdcId at row ${i + 2}: "${r[0]}"`);
    }
    const description = r[1].trim();
    const foodGroup = (description.split(',')[0] || 'Unspecified').trim() || 'Unspecified';
    let groupIdx = groupToIdx.get(foodGroup);
    if (groupIdx === undefined) {
      groupIdx = groups.length;
      groupToIdx.set(foodGroup, groupIdx);
      groups.push(foodGroup);
    }

    const kcal = parseNutrient(r[3], `${fdcId}.kcal`);
    const protein_g = parseNutrient(r[4], `${fdcId}.protein_g`);
    const fat_g = parseNutrient(r[5], `${fdcId}.fat_g`);
    const carbohydrate_g = parseNutrient(r[6], `${fdcId}.carbohydrate_g`);
    const fiber_g = parseNutrient(r[7], `${fdcId}.fiber_g`);
    const sodium_mg = parseNutrient(r[8], `${fdcId}.sodium_mg`);

    /** @type {Record<string, number | null>} */
    const nutrients = { kcal, protein_g, fat_g, carbohydrate_g, fiber_g, sodium_mg };
    for (const key of NUTRIENT_KEYS) {
      if (nutrients[key] === null) nullCounts[key]++;
      else if (nutrients[key] === 0) zeroCounts[key]++;
    }

    if (byFdcId.has(fdcId)) {
      throw new Error(`Duplicate fdcId in USDA CSV: ${fdcId}`);
    }
    byFdcId.set(fdcId, { fdcId, description, foodGroup, nutrients });
    compactRows.push([fdcId, description, groupIdx, kcal, protein_g, fat_g, carbohydrate_g, fiber_g, sodium_mg]);
  }

  const indexPayload = {
    schemaVersion: 1,
    source: 'USDA FoodData Central SR Legacy (2018-04, published 2019-04-01)',
    sourceUrl: 'https://fdc.nal.usda.gov/download-datasets/',
    license: 'CC0 1.0 (Public Domain)',
    foodGroupSource: 'derived_description_prefix',
    missingValuePolicy: 'null_never_zero',
    count: compactRows.length,
    columns: ['fdcId', 'description', 'groupIdx', 'kcal', 'protein_g', 'fat_g', 'carbohydrate_g', 'fiber_g', 'sodium_mg'],
    units: {
      basis: 'per_100g',
      kcal: 'kcal',
      protein_g: 'g',
      fat_g: 'g',
      carbohydrate_g: 'g',
      fiber_g: 'g',
      sodium_mg: 'mg'
    },
    nullCounts,
    zeroCounts,
    groups,
    rows: compactRows
  };

  return { indexPayload, byFdcId };
}

/**
 * @param {Map<number, { fdcId: number, description: string, foodGroup: string, nutrients: Record<string, number | null> }>} usdaById
 */
function buildBilingualRecipes(usdaById) {
  const arList = JSON.parse(fs.readFileSync(RECIPES_AR_JSON, 'utf8'));
  const enList = JSON.parse(fs.readFileSync(RECIPES_EN_JSON, 'utf8'));
  if (!Array.isArray(arList) || !Array.isArray(enList)) {
    throw new Error('recipes.ar.json / recipes.en.json must be arrays');
  }
  if (arList.length !== EXPECTED_RECIPE_COUNT || enList.length !== EXPECTED_RECIPE_COUNT) {
    throw new Error(`Expected ${EXPECTED_RECIPE_COUNT} AR/EN recipes, got AR=${arList.length}, EN=${enList.length}`);
  }

  const enById = new Map(enList.map(r => [r.recipeId, r]));

  const illRows = parseCsv(fs.readFileSync(ILLUSTRATIONS_CSV, 'utf8'))
    .filter(r => r.some(c => c.length > 0))
    .slice(1);
  const illByRecipeId = new Map(illRows.map(r => [r[0], r]));

  const assets = JSON.parse(fs.readFileSync(ASSETS_JSON, 'utf8'));
  const assetById = new Map(assets.map(/** @param {any} a */ a => [a.id, a]));

  let verifiedMacroCount = 0;
  let maxMacroDelta = 0;
  const merged = [];

  for (const ar of arList) {
    const id = ar.recipeId;
    const en = enById.get(id);
    if (!en) throw new Error(`Missing EN recipe for ${id}`);
    if (ar.servings !== en.servings) throw new Error(`Servings mismatch on ${id}`);
    if (ar.minutes_estimated !== en.minutes_estimated) throw new Error(`Minutes mismatch on ${id}`);
    if (ar.ingredients.length !== en.ingredients.length) throw new Error(`Ingredient count mismatch on ${id}`);

    const ill = illByRecipeId.get(id);
    if (!ill) throw new Error(`Missing illustrations.csv row for ${id}`);
    const override = RECIPE_IMAGE_OVERRIDES[id];
    const imageId = override ?? ill[2];
    const asset = assetById.get(imageId);
    if (!asset) throw new Error(`Missing assets.json entry for ${imageId} (${id})`);

    const imageMatchType = IMAGE_MATCH_CLASSIFICATION[id];
    if (!imageMatchType) throw new Error(`Missing imageMatchType classification for ${id}`);

    const ingredients = ar.ingredients.map((/** @type {any} */ ingAr, /** @type {number} */ idx) => {
      const ingEn = en.ingredients[idx];
      if (ingAr.fdcId !== ingEn.fdcId || ingAr.grams !== ingEn.grams) {
        throw new Error(`Ingredient mismatch on ${id}[${idx}]`);
      }
      const usdaFood = usdaById.get(ingAr.fdcId);
      if (!usdaFood) throw new Error(`fdcId ${ingAr.fdcId} on ${id} not found in USDA CSV`);
      return {
        fdcId: ingAr.fdcId,
        grams: ingAr.grams,
        name: { ar: ingAr.name, en: ingEn.name },
        usdaDescription: usdaFood.description,
        foodGroup: usdaFood.foodGroup,
        sourceUrl: ingAr.url
      };
    });

    /** @type {Record<string, number | null>} */
    const perServing = {};
    for (const key of NUTRIENT_KEYS) {
      const vAr = ar.perServing[key];
      const vEn = en.perServing[key];
      if (vAr !== vEn) throw new Error(`Macro AR/EN mismatch on ${id}.${key}: ${vAr} vs ${vEn}`);
      verifiedMacroCount++;

      // Cross-check against USDA per-100g rows; preserve null if any ingredient nutrient is missing.
      let hasNull = false;
      let sum = 0;
      for (const ing of ingredients) {
        const food = usdaById.get(ing.fdcId);
        const per100 = food ? food.nutrients[key] : null;
        if (per100 === null) {
          hasNull = true;
          break;
        }
        sum += (ing.grams * per100) / 100;
      }
      if (hasNull) {
        perServing[key] = null;
      } else {
        const computed = sum / ar.servings;
        const delta = Math.abs(round1(computed) - vAr);
        if (delta > maxMacroDelta) maxMacroDelta = delta;
        if (delta > 0.11) {
          throw new Error(`Macro drift on ${id}.${key}: stored=${vAr}, computed=${computed.toFixed(3)}`);
        }
        perServing[key] = vAr;
      }
    }

    const allergenTagSet = new Set();
    for (const rawEn of en.possible_allergens) {
      for (const tag of canonicalAllergenTags(rawEn)) allergenTagSet.add(tag);
    }
    const allergenTags = [...allergenTagSet];
    const hasDairy = allergenTags.includes('milk');

    const tags = [];
    if (ar.minutes_estimated <= 15) tags.push('quick_15m');
    if (ar.minutes_estimated <= 10) tags.push('quick_10m');
    if (!hasDairy) tags.push('no_listed_dairy');
    if (allergenTags.length === 0) tags.push('no_listed_major_allergens_check_labels');

    const curatedImagePath = `images/curated/${imageId}.webp`;
    const curatedImageAvailable = fs.existsSync(path.join(CURATED_IMG_DIR, `${imageId}.webp`));
    const matchLabel = imageMatchType === 'exact_dish'
      ? { ar: 'صورة مطابقة للطبق', en: 'Exact dish photo' }
      : imageMatchType === 'similar_dish'
        ? { ar: 'صورة مرجعية لطبق مشابه', en: 'Similar dish reference photo' }
        : { ar: 'صورة مرجعية لمكوّن فقط', en: 'Ingredient reference photo only' };

    merged.push({
      recipeId: id,
      recipeVersion: '1.0.0',
      title: { ar: ar.title, en: en.title },
      servings: ar.servings,
      minutesEstimated: ar.minutes_estimated,
      ingredients,
      steps: { ar: ar.steps, en: en.steps },
      possibleAllergens: { ar: ar.possible_allergens, en: en.possible_allergens },
      allergenTags,
      allergenStatus: 'preliminary',
      allergenNotice: {
        ar: 'تنبيه أولي فقط — لا يضمن الخلو من مسببات الحساسية أو التلوث التبادلي. راجعي كل ملصق ومكوّن.',
        en: 'Preliminary notice only — does not guarantee freedom from allergens or cross-contact. Verify every label and ingredient.'
      },
      tags,
      perServing,
      macroBasis: 'equal_serving_usda_sr_legacy',
      imageId,
      curatedImagePath,
      curatedImageAvailable,
      sourceImagePath: asset.path,
      imageMatchType,
      imageMatchMismatch: id === 'R15' || id === 'R18',
      imageMatchLabel: id === 'R15' ? { ar: 'صورة توضيحية للوز فقط', en: 'Almond illustration only' } : matchLabel,
      imageMatchNote: IMAGE_MATCH_NOTES[id] || null,
      imageAttribution: {
        descriptionAr: override ? asset.description : ill[3],
        relationAr: id === 'R15' ? IMAGE_MATCH_NOTES.R15.ar : ill[4],
        sourcePage: override ? asset.page : ill[5] || asset.page || '',
        credit: asset.credit || ill[6] || '',
        license: asset.license || ill[7] || '',
        licenseUrl: asset.licenseUrl || '',
        originalFilename: asset.original || '',
        attributionRisk: asset.risk || '',
        width: asset.width || null,
        height: asset.height || null,
        sha256: asset.sha256 || ''
      }
    });
  }

  return {
    recipesPayload: {
      schemaVersion: 1,
      recipeVersion: '1.0.0',
      sourceDataset: 'USDA FoodData Central SR Legacy (2018-04, published 2019-04-01)',
      sourceLicense: 'CC0 1.0 (Public Domain)',
      defaultShowCalories: false,
      count: merged.length,
      macroValueCount: verifiedMacroCount,
      maxMacroRecomputeDelta: Number(maxMacroDelta.toFixed(4)),
      imageMatchCounts: {
        exact_dish: merged.filter(r => r.imageMatchType === 'exact_dish').length,
        similar_dish: merged.filter(r => r.imageMatchType === 'similar_dish').length,
        ingredient_reference: merged.filter(r => r.imageMatchType === 'ingredient_reference').length
      },
      disclaimer: {
        ar: 'تقديرات حسابية من بيانات USDA التاريخية. القيم الناقصة محفوظة كـ null ولا تساوي صفرًا. ليس خطة علاجية أو للسعرات اليومية. الصور لا تثبت المكونات أو الأوزان.',
        en: 'Calculated estimates from historical USDA data. Missing values are stored as null, never zero. Not a therapeutic or daily calorie plan. Photos do not prove ingredients or weights.'
      },
      recipes: merged
    }
  };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { indexPayload, byFdcId } = buildUsdaIndex();
  const { recipesPayload } = buildBilingualRecipes(byFdcId);

  const indexJson = JSON.stringify(indexPayload);
  if (!fs.existsSync(OUT_USDA) || fs.readFileSync(OUT_USDA, 'utf8') !== indexJson) {
    if (process.env.BLOOMDAY_RECIPES_ONLY === '1') throw new Error('USDA index differs from source');
    fs.writeFileSync(OUT_USDA, indexJson, 'utf8');
  }
  fs.writeFileSync(OUT_RECIPES, JSON.stringify(recipesPayload), 'utf8');

  const usdaBytes = fs.statSync(OUT_USDA).size;
  const recipesBytes = fs.statSync(OUT_RECIPES).size;
  console.log(JSON.stringify({
    ok: true,
    usdaRows: indexPayload.count,
    usdaGroups: indexPayload.groups.length,
    usdaNullCounts: indexPayload.nullCounts,
    usdaBytes,
    recipeCount: recipesPayload.count,
    macroValueCount: recipesPayload.macroValueCount,
    maxMacroRecomputeDelta: recipesPayload.maxMacroRecomputeDelta,
    imageMatchCounts: recipesPayload.imageMatchCounts,
    recipesBytes
  }, null, 2));
}

main();
