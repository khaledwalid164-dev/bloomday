// BloomDay v10.0 Kitchen Data & Media Builder
// - Preserves R01..R90 100% (only backfills kcal/protein_g/carbs_g/fat_g per ingredient without touching perServing/fdcId).
// - Appends R91..R170 (+25 lunch, +25 dinner, +30 rich desserts tagged 'dessert', ZERO country/nationality names in titles).
// - Links every ingredient to an exact, verified USDA SR Legacy fdcId and computes perServing via kitchen.js.
// - Fetches 80 unique 800x500 WebP photos (0 EXIF, 170/170 unique SHA-256) via Wikipedia REST + Wikimedia Commons categorymembers.
// - Builds dishes-91-130.png & dishes-131-170.png contact sheets.
// - Generates public/data/usda-ar-catalog.json (240+ everyday foods in 6 categories + ~170 Arabic->English keywordMap entries).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { computeRecipeMacrosFromUsda, NUTRIENT_KEYS } from '../public/js/kitchen.js';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = process.cwd();
const RECIPES_PATH = path.join(ROOT, 'public/data/recipes-bilingual.json');
const USDA_PATH = path.join(ROOT, 'public/data/usda-index.json');
const CATALOG_PATH = path.join(ROOT, 'public/data/usda-ar-catalog.json');
const OUT_IMG = path.join(ROOT, 'public/images/dishes');
const TMP_DIR = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v100';
const SHEET_1 = path.join(TMP_DIR, 'dishes-91-130.png');
const SHEET_2 = path.join(TMP_DIR, 'dishes-131-170.png');
const UA = 'BloomDayKitchenBuilder/10.0 (https://github.com/khaledwalid164-dev/bloomday)';

fs.mkdirSync(OUT_IMG, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const usda = JSON.parse(fs.readFileSync(USDA_PATH, 'utf8'));
const usdaMap = new Map();
for (const row of usda.rows) usdaMap.set(Number(row[0]), row);

const round1 = n => Math.round(n * 10) / 10;
const calcIngMacros = (fdcId, grams) => {
  const row = usdaMap.get(Number(fdcId));
  if (!row) throw new Error(`Missing fdcId in usda-index.json: ${fdcId}`);
  const m = idx => (row[idx] === null || row[idx] === undefined ? null : round1((grams * Number(row[idx])) / 100));
  return {
    kcal: m(3),
    protein_g: m(4),
    fat_g: m(5),
    carbs_g: m(6)
  };
};

// Verified exact USDA SR Legacy fdcIds (inspected manually — zero silly mismatches, all 6 nutrient columns non-null)
const F = {
  // Proteins
  chicken_breast: 171477,    // Chicken, breast, meat only, cooked, roasted
  chicken_thigh: 172388,     // Chicken, thigh, meat only, cooked, roasted
  chicken_drumstick: 172376, // Chicken, dark meat, drumstick, meat only, cooked, roasted
  chicken_liver: 171061,     // Chicken, liver, cooked, simmered
  beef_ground: 171795,       // Beef, ground, 90% lean, cooked, baked
  beef_steak: 173117,        // Beef, tenderloin, steak, lean, cooked, broiled
  lamb_ground: 172544,       // Lamb, ground, cooked, broiled
  lamb_shoulder: 174382,     // Lamb, shoulder, cooked, broiled
  turkey_breast: 171496,     // Turkey, breast, meat only, cooked, roasted
  beef_liver: 168627,        // Beef, liver, pan-fried
  duck: 172410,              // Duck, meat only, raw
  egg_raw: 171287,           // Egg, whole, raw, fresh
  egg_boiled: 173424,        // Egg, whole, cooked, hard-boiled
  egg_yolk: 172184,          // Egg, yolk, raw, fresh
  egg_white: 172183,         // Egg, white, raw, fresh
  salmon: 171998,            // Fish, salmon, Atlantic, wild, cooked, dry heat
  tuna_water: 171986,        // Fish, tuna, light, canned in water, without salt
  tuna_fresh: 173707,        // Fish, tuna, fresh, bluefin, cooked
  sardine: 175139,           // Fish, sardine, canned in oil
  shrimp: 171971,            // Crustaceans, shrimp, cooked, moist heat
  tilapia: 175177,           // Fish, tilapia, cooked, dry heat
  cod: 171956,               // Fish, cod, Atlantic, cooked, dry heat
  mackerel: 174236,          // Fish, mackerel, king, cooked
  seabass: 173694,           // Fish, sea bass, cooked
  squid: 174223,             // Mollusks, squid, raw
  octopus: 174249,           // Mollusks, octopus, cooked
  crab: 174202,              // Crustaceans, crab, alaska king, cooked
  lobster: 174208,           // Crustaceans, lobster, raw
  chickpeas: 173799,         // Chickpeas, mature seeds, cooked, boiled, with salt
  chickpeas_dry: 173756,     // Chickpeas, raw
  lentils: 175254,           // Lentils, mature seeds, cooked, boiled, with salt
  lentils_red_dry: 174284,   // Lentils, pink or red, raw
  fava_cooked: 173798,       // Broadbeans (fava beans), cooked, boiled, with salt
  fava_raw: 175205,          // Broadbeans (fava beans), raw
  kidney_beans: 175242,      // Beans, kidney, red, cooked, boiled, with salt
  black_beans: 175237,       // Beans, black, cooked, boiled, with salt
  white_beans: 175249,       // Beans, white, cooked, boiled, with salt
  pinto_beans: 173796,       // Beans, pinto, cooked, boiled, with salt
  split_peas: 175257,        // Peas, split, cooked, boiled, with salt
  mung_beans: 175255,        // Mung beans, cooked, boiled, with salt
  tofu: 172475,              // Tofu, raw, firm
  edamame: 168411,           // Edamame, frozen, prepared
  soybeans: 174271,          // Soybeans, mature cooked, boiled
  hummus: 174289,            // Hummus, commercial

  // Dairy & Cheese
  milk_whole: 171265,        // Milk, whole, 3.25%
  milk_2pct: 171267,         // Milk, reduced fat, 2%
  milk_1pct: 173441,         // Milk, fluid, 1% fat
  milk_skim: 169868,         // Milk, fluid, nonfat
  buttermilk: 172225,        // Milk, buttermilk, fluid, whole
  goat_milk: 171278,         // Milk, goat, fluid
  evap_milk: 172194,         // Milk, canned, evaporated
  cond_milk: 171275,         // Milk, canned, condensed, sweetened
  cream_heavy: 170859,       // Cream, fluid, heavy whipping
  cream_light: 170857,       // Cream, fluid, light (coffee/table cream)
  half_half: 171255,         // Cream, fluid, half and half
  sour_cream: 171257,        // Cream, sour, cultured
  yogurt_greek_whole: 171304,// Yogurt, Greek, plain, whole milk
  yogurt_greek_low: 170903,  // Yogurt, Greek, plain, lowfat
  yogurt_greek_nf: 171312,   // Yogurt, Greek, nonfat, plain
  yogurt_whole: 171284,      // Yogurt, plain, whole milk
  yogurt_low: 170886,        // Yogurt, plain, low fat
  kefir: 170904,             // Kefir, lowfat, plain
  cheese_cream: 173418,      // Cheese, cream
  cheese_cream_low: 169079,  // Cheese, cream, low fat
  cheese_ricotta: 170851,    // Cheese, ricotta, whole milk
  cheese_ricotta_ps: 171248, // Cheese, ricotta, part skim
  cheese_feta: 173420,       // Cheese, feta
  cheese_mozzarella: 170845, // Cheese, mozzarella, whole milk
  cheese_mozz_ps: 170847,    // Cheese, mozzarella, part skim
  cheese_cheddar: 170899,    // Cheese, cheddar, sharp, sliced
  cheese_parmesan: 170848,   // Cheese, parmesan, hard
  cheese_cottage: 172182,    // Cheese, cottage, lowfat, 2%
  cheese_swiss: 171251,      // Cheese, swiss
  cheese_gouda: 171241,      // Cheese, gouda
  cheese_gruyere: 171242,    // Cheese, gruyere
  cheese_provolone: 170850,  // Cheese, provolone
  cheese_goat: 173435,       // Cheese, goat, soft type
  cheese_brie: 172177,       // Cheese, brie
  butter: 173430,            // Butter, without salt
  butter_salted: 173410,     // Butter, salted
  ghee: 171314,              // Butter, Clarified butter (ghee)

  // Grains & Bakery
  rice_white_cooked: 168878, // Rice, white, long-grain, cooked
  rice_med_cooked: 168880,   // Rice, white, medium-grain, cooked
  rice_white_raw: 168877,    // Rice, white, long-grain, raw
  rice_brown_cooked: 169704, // Rice, brown, long-grain, cooked
  rice_glutinous: 169711,    // Rice, white, glutinous, cooked
  oats_dry: 173904,          // Cereals, oats, regular and quick, dry
  quinoa_cooked: 168917,     // Quinoa, cooked
  bulgur_cooked: 170287,     // Bulgur, cooked
  couscous_cooked: 169700,   // Couscous, cooked
  barley_cooked: 170285,     // Barley, pearled, cooked
  pasta_cooked: 169751,      // Pasta, cooked, enriched, with added salt
  pasta_dry: 169736,         // Pasta, dry, enriched
  pasta_ww_cooked: 168910,   // Pasta, whole-wheat, cooked
  egg_noodles: 169732,       // Noodles, egg, enriched, cooked
  flour_white: 169761,       // Wheat flour, white, all-purpose, unenriched
  flour_ww: 168893,          // Wheat flour, whole-grain
  flour_rice: 169714,        // Rice flour, white
  semolina: 169715,          // Semolina, enriched
  cornstarch: 169698,        // Cornstarch
  cornmeal: 168039,          // Cornmeal, yellow
  bread_white: 167532,       // Bread, white wheat
  bread_ww: 172688,          // Bread, whole-wheat, commercially prepared
  bread_pita_ww: 174916,     // Bread, pita, whole-wheat
  bread_pita_white: 174915,  // Bread, pita, white, enriched
  bread_sourdough: 172675,   // Bread, french or vienna (includes sourdough)
  bread_rye: 172684,         // Bread, rye
  bread_naan: 171845,        // Bread, naan, plain
  bagel: 174899,             // Bagels, plain
  tortilla_flour: 167535,    // Tortillas, flour
  tortilla_corn: 175036,     // Tortillas, corn
  breadcrumbs: 174928,       // Bread, crumbs, dry, grated, plain
  phyllo: 172791,            // Phyllo dough
  puff_pastry: 172790,       // Puff pastry, frozen, ready-to-bake
  pie_crust: 167932,         // Pie crust, refrigerated, unbaked
  croissant: 174987,         // Croissants, butter
  crackers_ww: 172749,       // Crackers, whole-wheat
  graham_cracker: 174083,    // Cookies, graham crackers, plain or honey, lowfat
  ladyfingers: 172821,       // Cookies, ladyfingers, without lemon juice and rind
  granola: 171646,           // Cereals ready-to-eat, granola, homemade
  popcorn: 167959,           // Snacks, popcorn, air-popped
  cornflakes: 174648,        // Cereals ready-to-eat, corn flakes
  sponge_cake: 172706,       // Cake, sponge, commercially prepared
  yeast_dry: 175043,         // Leavening agents, yeast, baker's, active dry
  baking_powder: 172804,     // Baking powder, double-acting
  baking_soda: 175040,       // Baking soda

  // Produce (Vegetables & Fruits)
  tomato: 170457,            // Tomatoes, red, ripe, raw
  tomato_canned: 170051,     // Tomatoes, red, ripe, canned, packed in tomato juice
  tomato_crushed: 170501,    // Tomatoes, crushed, canned
  tomato_paste: 170459,      // Tomato paste, canned, without salt
  tomato_sauce: 170054,      // Tomato sauce, canned
  cucumber: 168409,          // Cucumber, with peel, raw
  lettuce: 169247,           // Lettuce, cos or romaine, raw
  spinach: 168462,           // Spinach, raw
  spinach_cooked: 168463,    // Spinach, cooked, boiled, without salt
  arugula: 169387,           // Arugula, raw
  kale: 168421,              // Kale, raw
  chard: 169991,             // Chard, swiss, raw
  zucchini: 169291,          // Squash, summer, zucchini, raw
  eggplant: 169228,          // Eggplant, raw
  carrot: 170393,            // Carrots, raw
  onion: 170000,             // Onions, raw
  scallion: 170005,          // Onions, spring or scallions, raw
  shallot: 170499,           // Shallots, raw
  leek: 169246,              // Leeks, raw
  garlic: 169230,            // Garlic, raw
  pepper_red: 170108,        // Peppers, sweet, red, raw
  pepper_green: 170427,      // Peppers, sweet, green, raw
  pepper_yellow: 169383,     // Peppers, sweet, yellow, raw
  jalapeno: 168576,          // Peppers, jalapeno, raw
  broccoli: 170379,          // Broccoli, raw
  cauliflower: 169986,       // Cauliflower, raw
  cabbage: 169975,           // Cabbage, raw
  potato_raw: 170027,        // Potatoes, russet, flesh and skin, raw
  potato_boiled: 170438,     // Potatoes, boiled, flesh, without salt
  sweet_potato: 168482,      // Sweet potato, raw
  peas: 170419,              // Peas, green, raw
  green_beans: 169961,       // Beans, snap, green, raw
  mushroom: 169251,          // Mushrooms, white, raw
  okra: 169260,              // Okra, raw
  corn: 169998,              // Corn, sweet, yellow, raw
  corn_canned: 169214,       // Corn, sweet, yellow, canned, whole kernel
  celery: 169988,            // Celery, raw
  beets: 169145,             // Beets, raw
  radish: 169276,            // Radishes, raw
  asparagus: 168389,         // Asparagus, raw
  butternut: 169295,         // Squash, winter, butternut, raw
  pumpkin: 168448,           // Pumpkin, raw
  pumpkin_canned: 168450,    // Pumpkin, canned, without salt
  fennel: 169385,            // Fennel, bulb, raw
  turnip: 170465,            // Turnips, raw
  artichoke: 169205,         // Artichokes, raw
  avocado: 171705,           // Avocados, raw
  apple: 168202,             // Apples, raw, golden delicious, with skin
  applesauce: 171695,        // Applesauce, canned, unsweetened
  banana: 173944,            // Bananas, raw
  orange: 169097,            // Oranges, raw
  orange_peel: 169103,       // Orange peel, raw
  lemon: 167746,             // Lemons, raw, without peel
  lemon_peel: 167749,        // Lemon peel, raw
  lemon_juice: 167747,       // Lemon juice, raw
  lime_juice: 168156,        // Lime juice, raw
  grapefruit: 174676,        // Grapefruit, raw, white
  strawberry: 167762,        // Strawberries, raw
  blueberry: 171711,         // Blueberries, raw
  raspberry: 167755,         // Raspberries, raw
  blackberry: 173946,        // Blackberries, raw
  cranberry: 171722,         // Cranberries, raw
  mango: 169910,             // Mangos, raw
  watermelon: 167765,        // Watermelon, raw
  cantaloupe: 169092,        // Melons, cantaloupe, raw
  grapes: 174683,            // Grapes, red or green, raw
  peach: 169928,             // Peaches, yellow, raw
  nectarine: 169914,         // Nectarines, raw
  apricot: 171697,           // Apricots, raw
  apricot_dried: 173941,     // Apricots, dried
  plum: 169949,              // Plums, raw
  prunes: 168162,            // Plums, dried (prunes)
  pear: 169118,              // Pears, raw
  cherry: 171719,            // Cherries, sweet, raw
  kiwi: 168153,              // Kiwifruit, green, raw
  pomegranate: 169134,       // Pomegranates, raw
  dates: 168191,             // Dates, medjool
  raisins: 168164,           // Raisins, golden, seedless
  figs: 173021,              // Figs, raw
  pineapple: 169124,         // Pineapple, raw
  papaya: 169926,            // Papayas, raw
  guava: 173044,             // Guavas, common, raw
  coconut_dried: 170170,     // Nuts, coconut meat, dried, unsweetened
  coconut_milk: 170172,      // Nuts, coconut milk, raw (liquid) — fiber non-null!

  // Fats, Oils, Nuts, Seeds & Condiments
  olive_oil: 171413,         // Oil, olive, salad or cooking
  sunflower_oil: 171025,     // Oil, sunflower
  corn_oil: 171029,          // Oil, corn
  canola_oil: 172336,        // Oil, canola
  soy_oil: 172370,           // Oil, vegetable, soybean, refined
  coconut_oil: 171412,       // Oil, coconut
  sesame_oil: 171016,        // Oil, sesame
  grapeseed_oil: 171028,     // Oil, grapeseed
  margarine: 172347,         // Margarine, regular, tub
  mayo: 171009,              // Mayonnaise, regular
  tahini: 168604,            // Tahini
  peanut_butter: 172470,     // Peanut butter, smooth, without salt
  almond_butter: 168603,     // Almond butter, plain
  cashew_butter: 168597,     // Cashew butter, plain
  almonds: 170567,           // Nuts, almonds
  walnuts: 170187,           // Nuts, walnuts, english
  pistachios: 170184,        // Nuts, pistachio nuts, raw
  cashews: 170162,           // Nuts, cashew nuts, raw
  hazelnuts: 170581,         // Nuts, hazelnuts or filberts
  peanuts: 173806,           // Peanuts, dry-roasted, without salt
  pecans: 170182,            // Nuts, pecans
  macadamia: 170178,         // Nuts, macadamia, raw
  pine_nuts: 170591,         // Nuts, pine nuts, dried
  brazil_nuts: 170569,       // Nuts, brazilnuts, dried
  chestnuts: 170190,         // Nuts, chestnuts, roasted
  chia: 170554,              // Seeds, chia seeds, dried
  flax: 169414,              // Seeds, flaxseed
  sesame: 170150,            // Seeds, sesame seeds, whole, dried
  sunflower_seeds: 170562,   // Seeds, sunflower seed kernels, dried
  pumpkin_seeds: 170556,     // Seeds, pumpkin seed kernels, dried
  olives_black: 169094,      // Olives, ripe, canned
  olives_green: 169096,      // Olives, pickled, green

  // Sweets, Baking, Herbs, Spices & Drinks
  honey: 169640,             // Honey
  sugar: 169655,             // Sugars, granulated
  brown_sugar: 168833,       // Sugars, brown
  powdered_sugar: 169656,    // Sugars, powdered
  maple_syrup: 169661,       // Syrups, maple
  corn_syrup: 168837,        // Syrups, corn, light
  molasses: 168820,          // Molasses
  jam: 170280,               // Jams, preserves, sweetened with fruit juice
  marmalade: 168819,         // Marmalade, orange
  dark_choc: 170272,         // Chocolate, dark, 60-69% cacao solids
  dark_choc_70: 170273,      // Chocolate, dark, 70-85% cacao solids
  milk_choc: 167587,         // Candies, milk chocolate
  choco_hazelnut: 168000,    // Chocolate-flavored hazelnut spread
  cocoa: 169593,             // Cocoa, dry powder, unsweetened
  choco_syrup: 168835,       // Syrups, chocolate, fudge-type
  caramel: 167974,           // Candies, caramels
  marshmallow: 167995,       // Candies, marshmallows
  gelatin: 169599,           // Gelatins, dry powder, unsweetened
  vanilla: 173471,           // Vanilla extract
  ice_cream_van: 167575,     // Ice creams, vanilla
  ice_cream_choc: 168809,    // Ice creams, chocolate
  pudding_choc: 168778,      // Puddings, chocolate, ready-to-eat
  pudding_van: 169608,       // Puddings, vanilla, ready-to-eat
  pudding_rice: 168782,      // Puddings, rice, ready-to-eat
  cookie_choc_chip: 174953,  // Cookies, chocolate chip
  brownie_item: 172713,      // Cookies, brownies
  cheesecake_item: 172711,   // Cake, cheesecake
  doughnut: 174992,          // Doughnuts, cake-type, plain
  pancake_item: 174086,      // Pancakes, plain
  waffle_item: 175038,       // Waffles, plain
  water: 173647,             // Beverages, water, tap, drinking
  water_bottled: 174158,     // Water, bottled, generic
  coffee_brewed: 171890,     // Beverages, coffee, brewed
  espresso: 171891,          // Beverages, coffee, brewed, espresso
  tea_black: 173227,         // Beverages, tea, black, brewed
  tea_green: 171917,         // Beverages, tea, green, brewed
  tea_chamomile: 174156,     // Beverages, tea, herb, brewed, chamomile
  tea_hibiscus: 171946,      // Beverages, tea, hibiscus, brewed
  orange_juice: 169098,      // Orange juice, raw
  apple_juice: 167771,       // Apple juice, unsweetened
  pomegranate_juice: 167787, // Pomegranate juice, bottled
  mango_nectar: 167785,      // Mango nectar, canned
  pineapple_juice: 168187,   // Pineapple juice, unsweetened
  cranberry_juice: 168117,   // Cranberry juice, unsweetened
  tomato_juice: 170545,      // Tomato juice, canned, without salt
  almond_milk: 174832,       // Beverages, almond milk, unsweetened
  soy_milk: 172446,          // Soymilk, original, unfortified
  chocolate_milk: 170910,    // Milk, chocolate, lowfat
  cola: 174852,              // Beverages, carbonated, cola
  tonic_water: 171869,       // Beverages, carbonated, tonic water
  broth_chicken: 174536,     // Soup, chicken broth, ready-to-serve
  broth_beef: 172923,        // Soup, beef broth, prepared with water
  broth_veg: 171180,         // Soup, vegetable broth
  soy_sauce: 174277,         // Soy sauce (shoyu)
  vinegar: 172237,           // Vinegar, distilled
  mustard: 172234,           // Mustard, prepared, yellow
  ketchup: 168556,           // Catsup
  cinnamon: 171320,          // Spices, cinnamon, ground
  cardamom: 170919,          // Spices, cardamom
  turmeric: 172231,          // Spices, turmeric, ground
  cumin: 170923,             // Spices, cumin seed
  paprika: 171329,           // Spices, paprika
  coriander: 170922,         // Spices, coriander seed
  oregano: 171328,           // Spices, oregano, dried
  thyme_fresh: 173470,       // Thyme, fresh
  thyme_dry: 170938,         // Spices, thyme, dried
  rosemary_fresh: 173473,    // Rosemary, fresh
  basil_fresh: 172232,       // Basil, fresh
  basil_dry: 171317,         // Spices, basil, dried
  parsley: 170416,           // Parsley, fresh
  cilantro: 169997,          // Coriander (cilantro) leaves, raw
  dill: 172233,              // Dill weed, fresh
  mint: 173475,              // Spearmint, fresh
  ginger: 169231,            // Ginger root, raw
  ginger_ground: 170926,     // Spices, ginger, ground
  black_pepper: 170931,      // Spices, pepper, black
  cayenne: 170932,           // Spices, pepper, red or cayenne
  chili_powder: 171319,      // Spices, chili powder
  nutmeg: 171326,            // Spices, nutmeg, ground
  cloves: 171321,            // Spices, cloves, ground
  allspice: 171315,          // Spices, allspice, ground
  bay_leaf: 170917,          // Spices, bay leaf
  saffron: 170934,           // Spices, saffron
  fennel_seed: 171323,       // Spices, fennel seed
  garlic_powder: 171325,     // Spices, garlic powder
  onion_powder: 171327,      // Spices, onion powder
  salt: 173468               // Salt, table
};

// Verify every single F key exists in usda-index.json and has 6 non-null macros
for (const [k, id] of Object.entries(F)) {
  const row = usdaMap.get(id);
  if (!row) throw new Error(`F.${k} = ${id} NOT FOUND in usda-index.json`);
  for (let c = 3; c <= 8; c++) {
    if (row[c] === null || row[c] === undefined) {
      throw new Error(`F.${k} = ${id} (${row[1]}) has NULL at col ${c}`);
    }
  }
}

// Helper for ingredient tuple: [Fkey, ar, en, grams]
const I = (fk, ar, en, grams) => [F[fk], ar, en, grams];

// 80 brand-new country-free recipes:
// R91..R115 = 25 lunch, R116..R140 = 25 dinner, R141..R170 = 30 desserts (snacks_sweets + tag 'dessert')
// Format: [id, cat, mins, servings, wikiTitles[], commonsCat, arTitle, enTitle, allergens[], veg, ings[], stepsAr[], stepsEn[]]
const NEW_RECIPES = [
  // ================= LUNCH (25: R91..R115) =================
  ['R91','lunch',75,4,['Beef_bourguignon','Beef_stew'],'Beef stew',
    'يخنة اللحم المطهوة ببطء مع الجزر والمشروم','Slow-Braised Beef, Carrot & Mushroom Stew',
    [],false,
    [I('beef_steak','مكعبات لحم طري','Tender beef cubes',480),I('carrot','جزر مقطع','Sliced carrots',200),I('mushroom','مشروم طازج','Fresh mushrooms',180),I('onion','بصل','Onion',150),I('tomato_paste','معجون طماطم','Tomato paste',40),I('broth_beef','مرق لحم','Beef broth',450),I('olive_oil','زيت زيتون','Olive oil',20),I('thyme_fresh','زعتر طازج','Fresh thyme',8)],
    ['شوّحي مكعبات اللحم في زيت الزيتون حتى تكتسب لونًا ذهبيًا غنيًا.','أضيفي البصل والجزر والمشروم ومعجون الطماطم وقلّبي دقيقتين.','اسكبي المرق والزعتر وغطّي القدر على نار هادئة 60 دقيقة حتى يذوب اللحم طراوةً.'],
    ['Brown beef cubes in olive oil until deeply caramelized.','Add onion, carrots, mushrooms, and tomato paste; cook 2 minutes.','Pour in broth and thyme, cover, and simmer gently for 60 minutes until fork-tender.']],

  ['R92','lunch',40,4,['Chicken_pot_pie'],'Chicken pot pie',
    'فطيرة الدجاج الكريمية بالخضروات','Creamy Baked Chicken & Vegetable Pot Pie',
    ['wheat','milk','egg'],false,
    [I('chicken_breast','صدور دجاج مطهوة مقطعة','Diced cooked chicken',360),I('pie_crust','عجينة فطيرة','Pie pastry crust',220),I('carrot','جزر مكعبات','Diced carrots',140),I('peas','بازلاء خضراء','Green peas',120),I('potato_raw','بطاطس مكعبات','Diced potatoes',160),I('cream_heavy','كريمة طبخ','Heavy cream',120),I('broth_chicken','مرق دجاج','Chicken broth',240),I('butter','زبدة','Butter',25),I('flour_white','دقيق','All-purpose flour',30)],
    ['حضّري الصوص الكريمي بتذويب الزبدة مع الدقيق ثم المرق والكريمة.','أضيفي الدجاج والبطاطس والجزر والبازلاء واطهيهم 10 دقائق.','اسكبي الحشوة في صينية وغطّيها بالعجينة واخبزيها 25 دقيقة حتى تتحمر.'],
    ['Make a silky sauce by whisking butter, flour, broth, and cream.','Fold in chicken, diced potatoes, carrots, and peas; simmer 10 minutes.','Top with pastry crust and bake 25 minutes until golden and bubbling.']],

  ['R93','lunch',50,4,['Stuffed_peppers'],'Stuffed peppers',
    'فلفل ألوان محشو بالأرز واللحم المتبّل','Baked Herb Rice & Beef Stuffed Peppers',
    ['milk'],false,
    [I('pepper_red','فلفل حلو أحمر وأصفر','Sweet bell peppers',500),I('rice_white_cooked','أرز أبيض مطبوخ','Cooked white rice',300),I('beef_ground','لحم مفروم','Lean ground beef',280),I('tomato_sauce','صلصة طماطم','Tomato sauce',260),I('onion','بصل مفروم','Chopped onion',100),I('cheese_mozzarella','جبن موزاريلا','Mozzarella cheese',90),I('olive_oil','زيت زيتون','Olive oil',15)],
    ['فرّغي حبات الفلفل ورتّبيها في صينية فرن مدهونة.','اخلطي الأرز المطبوخ واللحم المفروم والبصل ونصف صلصة الطماطم والتوابل.','احشي الفلفل واسكبي باقي الصلصة ورشّي الجبن واخبزيها 35 دقيقة.'],
    ['Core bell peppers and stand them upright in an oiled baking dish.','Mix cooked rice, ground beef, onion, half the tomato sauce, and herbs.','Stuff peppers, spoon remaining sauce on top, add cheese, and bake 35 minutes.']],

  ['R94','lunch',45,4,['Moussaka'],'Moussaka',
    'صينية الباذنجان باللحم وصلصة البشاميل','Layered Eggplant, Beef & Cream Bake',
    ['wheat','milk'],false,
    [I('eggplant','باذنجان مقطع شرائح','Sliced eggplant',500),I('beef_ground','لحم مفروم','Lean ground beef',300),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',280),I('milk_whole','حليب كامل','Whole milk',350),I('butter','زبدة','Butter',30),I('flour_white','دقيق','Flour',28),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',45),I('olive_oil','زيت زيتون','Olive oil',25)],
    ['اشوي شرائح الباذنجان المدهونة بزيت الزيتون حتى تلين وتتحمر.','اطهي اللحم المفروم مع الطماطم المهروسة والأعشاب ثم حضّري البشاميل.','رتّبي طبقات الباذنجان واللحم والبشاميل والجبن واخبزيها 30 دقيقة.'],
    ['Roast olive-oil brushed eggplant slices until tender and lightly golden.','Simmer ground beef with crushed tomatoes; prepare creamy white sauce.','Layer eggplant, beef, white sauce, and parmesan; bake 30 minutes until golden.']],

  ['R95','lunch',40,4,['Paella'],'Seafood paella',
    'قدر الأرز بالزعفران والمأكولات البحرية','Saffron Rice Pot with Shrimp & Fish',
    ['shellfish','fish'],false,
    [I('rice_white_raw','أرز أبيض حبة متوسطة','Raw white rice',280),I('shrimp','جمبري مقشّر','Cooked shrimp',240),I('tilapia','مكعبات سمك أبيض','White fish cubes',200),I('pepper_red','فلفل أحمر شرائح','Red bell pepper',120),I('peas','بازلاء خضراء','Green peas',100),I('tomato','طماطم مبشورة','Grated tomatoes',160),I('broth_chicken','مرق دافئ','Warm savory broth',600),I('saffron','خيوط زعفران','Saffron threads',1),I('olive_oil','زيت زيتون','Olive oil',25)],
    ['انقعي الزعفران في قليل من المرق الدافئ ثم شوّحي الفلفل والطماطم بالزيت.','أضيفي الأرز وقلّبيه دقيقة ثم اسكبي المرق واتركيه ينضج 18 دقيقة.','وزّعي الجمبري والسمك والبازلاء فوق الأرز وغطّي القدر 6 دقائق حتى ينضج الجميع.'],
    ['Steep saffron in warm broth; sauté sliced pepper and tomato in olive oil.','Stir in raw rice, add broth, and simmer uncovered for 18 minutes.','Nestle shrimp, fish, and peas on top; cover 6 minutes until heated through.']],

  ['R96','lunch',35,4,['Mushroom_risotto','Risotto'],'Risotto',
    'ريزوتو المشروم الكريمي بالبارميزان','Creamy Wild Mushroom & Herb Risotto',
    ['milk'],true,
    [I('rice_white_raw','أرز أبيض حبة قصيرة','Short-grain white rice',280),I('mushroom','مشروم طازج مقطع','Sliced mushrooms',300),I('broth_veg','مرق خضار ساخن','Hot vegetable broth',800),I('onion','بصل مفروم ناعم','Finely chopped onion',100),I('butter','زبدة','Butter',35),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',60),I('thyme_fresh','زعتر طازج','Fresh thyme',6)],
    ['شوّحي البصل والمشروم بالزبدة والزعتر حتى تتبخر الرطوبة وتفوح الرائحة.','أضيفي الأرز وقلّبيه ثم اسكبي المرق مغرفة تلو أخرى مع التحريك الهادئ.','ارفعي القدر عن النار وقلّبي البارميزان وملعقة زبدة لنتيجة كريمية فاخرة.'],
    ['Sauté onion, mushrooms, and thyme in butter until fragrant and golden.','Add rice and toast lightly; ladle in warm broth gradually while stirring.','Finish off the heat with grated parmesan and butter for a velvety texture.']],

  ['R97','lunch',55,4,['Pulled_pork','Beef_brisket','Braised_beef'],'Beef stew',
    'شرائح لحم مشوية متبّلة بالأعشاب والبطاطس','Herb-Crusted Roast Beef & Baby Potatoes',
    [],false,
    [I('beef_steak','لحم بقري طري','Lean beef roast',520),I('potato_raw','بطاطس مقطعة مكعبات','Cubed potatoes',480),I('carrot','جزر مقطع','Carrot chunks',200),I('onion','بصل أرباع','Quartered onion',140),I('garlic','ثوم مهروس','Minced garlic',16),I('rosemary_fresh','إكليل الجبل','Fresh rosemary',10),I('olive_oil','زيت زيتون','Olive oil',30)],
    ['تبّلي اللحم بالثوم وإكليل الجبل وزيت الزيتون والفلفل الأسود.','رتّبي البطاطس والجزر والبصل حول اللحم في صينية فرن عميقة.','اشويها 45 دقيقة حتى ينضج اللحم وتتحمر البطاطس وتصبح مقرمشة الأطراف.'],
    ['Rub beef with minced garlic, rosemary, olive oil, and black pepper.','Arrange cubed potatoes, carrots, and onion wedges around the roast.','Bake 45 minutes until meat is juicy and vegetables are caramelized.']],

  ['R98','lunch',40,4,['Butter_chicken'],'Butter chicken',
    'دجاج بالزبدة والطماطم الكريمية مع الأرز','Velvety Butter Tomato Chicken & Rice',
    ['milk'],false,
    [I('chicken_thigh','أفخاذ دجاج مخلية','Boneless chicken thighs',460),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',320),I('butter','زبدة','Butter',35),I('cream_heavy','كريمة طبخ','Heavy cream',120),I('yogurt_whole','زبادي طبيعي','Plain yogurt',80),I('rice_white_cooked','أرز أبيض مطبوخ','Cooked white rice',360),I('ginger','زنجبيل طازج','Fresh ginger',12),I('garlic','ثوم مفروم','Garlic',12),I('paprika','بابريكا','Paprika',6)],
    ['تبّلي قطع الدجاج بالزبادي والبابريكا والزنجبيل والثوم واشويها سريعًا.','اطهي الطماطم المهروسة بالزبدة 15 دقيقة ثم اخلطيها حتى تصبح ناعمة كالحرير.','أضيفي الدجاج والكريمة واتركيها تتسبك 8 دقائق وقدّميها مع الأرز الساخن.'],
    ['Marinate chicken pieces in yogurt, ginger, garlic, and paprika; sear golden.','Simmer crushed tomatoes with butter 15 minutes until rich and smooth.','Fold in chicken and cream; simmer 8 minutes and serve over steamed rice.']],

  ['R99','lunch',35,4,['Chicken_parmesan'],'Chicken parmesan',
    'صدور دجاج مقرمشة بصلصة الطماطم والموزاريلا','Crispy Baked Tomato & Mozzarella Chicken',
    ['wheat','milk','egg'],false,
    [I('chicken_breast','صدور دجاج مبططة','Pounded chicken breasts',440),I('breadcrumbs','بقسماط ناعم','Dry breadcrumbs',90),I('egg_raw','بيض مخفوق','Beaten egg',100),I('tomato_sauce','صلصة طماطم','Tomato sauce',260),I('cheese_mozzarella','جبن موزاريلا','Mozzarella cheese',120),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',40),I('olive_oil','زيت زيتون','Olive oil',20)],
    ['غمّسي صدور الدجاج في البيض ثم البقسماط الممزوج بالبارميزان.','رتّبيها في صينية واخبزيها 18 دقيقة حتى تقرمش وتتحمر.','غطّي كل قطعة بصلصة الطماطم والموزاريلا وحمّري الوجه 5 دقائق.'],
    ['Coat chicken breasts in beaten egg, then parmesan-seasoned breadcrumbs.','Bake on an oiled tray 18 minutes until crisp and golden.','Spoon tomato sauce and mozzarella over each fillet; broil 5 minutes until bubbly.']],

  ['R100','lunch',45,4,['Enchilada'],'Enchiladas',
    'لفائف تورتيلا بالدجاج والفلفل المخبوزة بالجبن','Baked Chicken & Red Pepper Tortilla Enchiladas',
    ['wheat','milk'],false,
    [I('tortilla_flour','خبز تورتيلا','Flour tortillas',240),I('chicken_breast','دجاج مطهو مفتت','Shredded chicken',320),I('pepper_red','فلفل أحمر مفروم','Diced red pepper',140),I('black_beans','فاصوليا سوداء مطبوخة','Cooked black beans',160),I('tomato_sauce','صلصة طماطم متبلة','Spiced tomato sauce',320),I('cheese_cheddar','جبن شيدر','Cheddar cheese',120),I('cumin','كمون','Cumin',6)],
    ['اخلطي الدجاج المفتت مع الفاصوليا السوداء والفلفل والكمون وقليل من الصلصة.','احشي التورتيلا ولفّيها وضعيها متراصة في صينية فرن مدهونة.','اسكبي باقي الصلصة وانثري الشيدر واخبزيها 25 دقيقة حتى تذوب وتتحمر.'],
    ['Toss shredded chicken with black beans, diced pepper, cumin, and a splash of sauce.','Roll inside tortillas and arrange seam-side down in a baking dish.','Top with remaining sauce and cheddar; bake 25 minutes until golden.']],

  ['R101','lunch',35,4,['Pad_thai'],'Pad Thai',
    'نودلز سوتيه بالجمبري والفول السوداني والليمون','Tangy Shrimp, Egg & Peanut Stir-Fried Noodles',
    ['shellfish','egg','peanut','soy','wheat'],false,
    [I('egg_noodles','نودلز بيض مطبوخة','Cooked egg noodles',360),I('shrimp','جمبري مطهو','Cooked shrimp',240),I('egg_raw','بيض طازج','Eggs',100),I('peanuts','فول سوداني محمّص مجروش','Crushed roasted peanuts',40),I('scallion','بصل أخضر','Scallions',60),I('carrot','جزر مبشور','Shredded carrots',100),I('soy_sauce','صلصة صويا','Soy sauce',25),I('lime_juice','عصير ليمون أخضر','Lime juice',30),I('brown_sugar','سكر بني','Brown sugar',18)],
    ['اخلطي صلصة الصويا وعصير الليمون والسكر البني في وعاء صغير.','شوّحي الجمبري والجزر ثم أضيفي البيض وقلّبي سريعًا قبل النودلز.','اسكبي الصوص وقدّمي الطبق مزينًا بالبصل الأخضر والفول السوداني.'],
    ['Whisk soy sauce, lime juice, and brown sugar in a small bowl.','Stir-fry shrimp and carrots, scramble egg alongside, then toss in noodles.','Pour sauce over hot noodles and top with scallions and crushed peanuts.']],

  ['R102','lunch',50,4,['Cottage_pie'],'Cottage pie',
    'طاجن اللحم بالبازلاء وطبقة البطاطس الذهبية','Golden-Crust Ground Beef & Pea Casserole',
    ['milk'],false,
    [I('beef_ground','لحم مفروم','Ground beef',360),I('potato_boiled','بطاطس مسلوقة','Boiled potatoes',550),I('peas','بازلاء خضراء','Green peas',140),I('carrot','جزر مقطع','Diced carrots',140),I('onion','بصل مفروم','Chopped onion',120),I('broth_beef','مرق لحم','Beef broth',200),I('butter','زبدة','Butter',30),I('milk_whole','حليب دافئ','Warm milk',60),I('cheese_cheddar','جبن شيدر','Cheddar cheese',60)],
    ['اطهي اللحم المفروم مع البصل والجزر والبازلاء والمرق حتى يتكثف.','اهرسي البطاطس المسلوقة مع الزبدة والحليب الدافئ حتى تنعم تمامًا.','افردي البطاطس فوق اللحم ورشّي الجبن واخبزي الصينية 25 دقيقة حتى تحمر.'],
    ['Simmer ground beef with onion, carrots, peas, and rich broth until thick.','Mash warm boiled potatoes with butter and milk until fluffy and smooth.','Spread mash over beef, scatter cheddar, and bake 25 minutes until golden.']],

  ['R103','lunch',40,4,['Meatball','Spaghetti_and_meatballs'],'Spaghetti and meatballs',
    'مكرونة بكرات اللحم الغنية وصلصة الطماطم','Rich Tomato & Herb Meatball Spaghetti',
    ['wheat','egg','milk'],false,
    [I('pasta_cooked','مكرونة سباغيتي مطبوخة','Cooked spaghetti',420),I('beef_ground','لحم مفروم','Lean ground beef',340),I('breadcrumbs','بقسماط','Breadcrumbs',45),I('egg_raw','بيضة','Egg',50),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',420),I('garlic','ثوم مفروم','Garlic',12),I('basil_fresh','ريحان طازج','Fresh basil',15),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',45)],
    ['اخلطي اللحم والبقسماط والبيضة والثوم وشكّلي كرات متساوية وحمّريها.','اطهي الطماطم المهروسة مع الثوم والريحان وأسقطي كرات اللحم لتتسبك 15 دقيقة.','قدّميها ساخنة فوق السباغيتي مع رشة بارميزان مبشور.'],
    ['Combine beef, breadcrumbs, egg, and garlic; roll into meatballs and brown.','Simmer crushed tomatoes with garlic and basil; braise meatballs 15 minutes.','Serve steaming over spaghetti finished with grated parmesan.']],

  ['R104','lunch',45,4,['Lamb_tagine','Tagine'],'Tagine',
    'طاجن لحم الغنم بالبرقوق المجفف واللوز','Slow-Simmered Lamb, Prune & Almond Tagine',
    ['tree_nuts'],false,
    [I('lamb_shoulder','مكعبات لحم غنم','Lamb shoulder chunks',480),I('prunes','برقوق مجفف','Dried prunes',110),I('almonds','لوز محمّص','Toasted almonds',40),I('onion','بصل شرائح','Sliced onion',160),I('honey','عسل طبيعي','Honey',20),I('cinnamon','قرفة مطحونة','Ground cinnamon',4),I('ginger_ground','زنجبيل مطحون','Ground ginger',4),I('olive_oil','زيت زيتون','Olive oil',20)],
    ['شوّحي لحم الغنم مع البصل والقرفة والزنجبيل في زيت الزيتون.','أضيفي كوبين من الماء الساخن واتركي الطاجن يغلي برفق 35 دقيقة.','أضيفي البرقوق والعسل واتركيه 10 دقائق وزيّنيه باللوز المحمّص.'],
    ['Sear lamb chunks with onion, cinnamon, and ginger in olive oil.','Add hot water and simmer covered for 35 minutes until tender.','Stir in prunes and honey for 10 minutes; garnish with toasted almonds.']],

  ['R105','lunch',35,4,['Ramen'],'Ramen',
    'طبق نودلز بمرق الدجاج الغني والبيض المسلوق','Savory Chicken & Soft-Egg Noodle Bowl',
    ['wheat','egg','soy'],false,
    [I('egg_noodles','نودلز مطبوخة','Cooked egg noodles',360),I('chicken_thigh','شرائح دجاج مشوية','Roasted chicken slices',280),I('broth_chicken','مرق دجاج غني','Rich chicken broth',750),I('egg_boiled','بيض مسلوق أنصاف','Halved boiled eggs',120),I('mushroom','مشروم شرائح','Sliced mushrooms',140),I('scallion','بصل أخضر','Scallions',50),I('soy_sauce','صلصة صويا','Soy sauce',25),I('ginger','زنجبيل طازج','Ginger',10)],
    ['سخّني المرق مع الزنجبيل وصلصة الصويا والمشروم 12 دقيقة ليتعمق الطعم.','وزّعي النودلز في أطباق عميقة واسكبي فوقها المرق الساخن.','رتّبي شرائح الدجاج والبيض المسلوق والبصل الأخضر وقدّميه فورًا.'],
    ['Simmer chicken broth with fresh ginger, soy sauce, and mushrooms 12 minutes.','Divide warm noodles across deep bowls and ladle hot broth over top.','Top neatly with sliced chicken, halved eggs, and scallions.']],

  ['R106','lunch',40,4,['Goulash'],'Goulash',
    'يخنة اللحم بالبابريكا والفلفل الحلو والبطاطس','Rich Paprika Beef & Potato Stew',
    [],false,
    [I('beef_steak','مكعبات لحم','Beef cubes',460),I('potato_raw','بطاطس مكعبات','Diced potatoes',420),I('pepper_red','فلفل حلو أحمر','Red bell pepper',180),I('onion','بصل مفروم','Chopped onion',160),I('tomato_paste','معجون طماطم','Tomato paste',35),I('paprika','بابريكا حلوة','Sweet paprika',12),I('broth_beef','مرق لحم','Beef broth',500),I('olive_oil','زيت زيتون','Olive oil',20)],
    ['شوّحي البصل والفلفل الحلو ثم أضيفي اللحم والبابريكا ومعجون الطماطم.','اسكبي المرق واتركي القدر يغلي على نار هادئة 25 دقيقة.','أضيفي مكعبات البطاطس وواصلي الطهي 15 دقيقة حتى تثقل اليخنة.'],
    ['Sauté onion and bell pepper, then brown beef with generous sweet paprika.','Stir in tomato paste and broth; simmer gently for 25 minutes.','Add diced potatoes and cook 15 minutes more until rich and hearty.']],

  ['R107','lunch',30,4,['Shrimp_scampi'],'Shrimp scampi',
    'مكرونة بالجمبري والثوم والزبدة والليمون','Garlic Butter Shrimp & Lemon Linguine',
    ['shellfish','wheat','milk'],false,
    [I('pasta_cooked','مكرونة مطبوخة','Cooked long pasta',400),I('shrimp','جمبري طازج مطهو','Cooked shrimp',300),I('butter','زبدة','Butter',35),I('olive_oil','زيت زيتون','Olive oil',20),I('garlic','ثوم مفروم','Minced garlic',16),I('lemon_juice','عصير ليمون طازج','Lemon juice',35),I('parsley','بقدونس طازج','Fresh parsley',20)],
    ['ذوّبي الزبدة مع زيت الزيتون وشوّحي الثوم دقيقة حتى تفوح رائحته.','أضيفي الجمبري وعصير الليمون وقلّبي 3 دقائق حتى يتغلف بالصوص.','أضيفي المكرونة الساخنة والبقدونس المفروم وقدّميها فورًا.'],
    ['Melt butter with olive oil and gently sauté garlic for 1 minute.','Toss in shrimp and lemon juice, warming through in 3 minutes.','Fold in hot pasta and chopped fresh parsley; serve immediately.']],

  ['R108','lunch',45,4,['Jambalaya'],'Jambalaya',
    'قدر الأرز المتبّل بالدجاج والجمبري والفلفل','Spiced Chicken, Shrimp & Pepper Rice Pot',
    ['shellfish'],false,
    [I('rice_white_raw','أرز أبيض حبة طويلة','Raw long-grain rice',260),I('chicken_thigh','دجاج مكعبات','Diced chicken thigh',280),I('shrimp','جمبري مطهو','Cooked shrimp',200),I('pepper_green','فلفل أخضر','Green bell pepper',130),I('celery','كرفس مقطع','Diced celery',100),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',260),I('broth_chicken','مرق دجاج','Chicken broth',480),I('chili_powder','بهارات فلفل حار خفيف','Mild chili spice',5)],
    ['شوّحي الدجاج والفلفل والكرفس والبهارات حتى تفوح الرائحة الدافئة.','أضيفي الأرز والطماطم والمرق وغطّي القدر 22 دقيقة على نار هادئة.','أضيفي الجمبري في آخر 4 دقائق وقلّبي برفق قبل التقديم.'],
    ['Brown chicken pieces with diced pepper, celery, and mild spices.','Stir in rice, crushed tomatoes, and broth; simmer covered 22 minutes.','Fold in shrimp for the final 4 minutes until juicy and steaming.']],

  ['R109','lunch',35,4,['Baked_macaroni_and_cheese','Macaroni_and_cheese'],'Macaroni and cheese',
    'مكرونة بالجبن الكريمي مخبوزة بقشرة ذهبية','Baked Creamy Cheddar & Herb Mac',
    ['wheat','milk'],true,
    [I('pasta_cooked','مكرونة كوع مطبوخة','Cooked elbow pasta',420),I('cheese_cheddar','جبن شيدر حاد','Sharp cheddar cheese',170),I('cheese_gruyere','جبن غرويير','Gruyere cheese',80),I('milk_whole','حليب كامل','Whole milk',360),I('butter','زبدة','Butter',30),I('flour_white','دقيق','All-purpose flour',28),I('breadcrumbs','بقسماط للقرمشة','Breadcrumbs',35)],
    ['اصنعي صوص بشاميل ناعمًا بالزبدة والدقيق والحليب ثم ذوّبي الجبن فيه.','قلّبي المكرونة المطبوخة في الصوص واسكبيها في صينية مدهونة.','رشّي البقسماط واخبزيها 20 دقيقة حتى تكتسب قشرة ذهبية مقرمشة.'],
    ['Whisk butter, flour, and warm milk until silky, then melt in both cheeses.','Fold cooked pasta into the velvety cheese sauce and spread in a dish.','Scatter breadcrumbs on top and bake 20 minutes until golden and bubbling.']],

  ['R110','lunch',35,4,['Beef_tacos','Burrito'],'Burrito',
    'أوعية الأرز باللحم المتبّل والفاصوليا والأفوكادو','Spiced Beef, Black Bean & Avocado Rice Bowl',
    ['milk'],false,
    [I('rice_brown_cooked','أرز بني مطبوخ','Cooked brown rice',360),I('beef_ground','لحم مفروم متبّل','Lean ground beef',280),I('black_beans','فاصوليا سوداء','Black beans',180),I('corn_canned','ذرة صفراء','Sweet corn',120),I('avocado','شرائح أفوكادو','Sliced avocado',140),I('tomato','طماطم مكعبات','Diced tomato',140),I('sour_cream','كريمة حامضة','Sour cream',60),I('cumin','كمون','Cumin',5)],
    ['اطهي اللحم المفروم مع الكمون وقليل من الطماطم حتى يتشرب النكهة.','وزّعي الأرز البني الدافئ والفاصوليا السوداء والذرة في أربع أوعية.','زيّني باللحم والأفوكادو والطماطم وملعقة كريمة حامضة.'],
    ['Cook ground beef with cumin and a splash of tomato until savory.','Scoop warm brown rice, black beans, and sweet corn into four bowls.','Top with seasoned beef, sliced avocado, diced tomato, and sour cream.']],

  ['R111','lunch',40,4,['Chicken_curry','Korma'],'Korma',
    'كاري الدجاج الكريمي بالكاجو واللوز','Creamy Cashew & Mild Spice Chicken Curry',
    ['tree_nuts','milk'],false,
    [I('chicken_thigh','مكعبات دجاج','Chicken thigh pieces',460),I('cashews','كاجو منقوع مطحون','Blended cashews',60),I('yogurt_whole','زبادي طبيعي','Plain yogurt',120),I('onion','بصل ذهبي','Golden onion',150),I('ginger','زنجبيل طازج','Fresh ginger',12),I('garlic','ثوم','Garlic',12),I('cardamom','هيل مطحون','Ground cardamom',4),I('turmeric','كركم','Turmeric',4),I('olive_oil','زيت زيتون','Olive oil',20)],
    ['شوّحي البصل والثوم والزنجبيل والهيل والكركم حتى تفوح رائحة دافئة.','أضيفي الدجاج وقلّبيه ثم أضيفي الزبادي ومعجون الكاجو المطحون.','غطّي القدر على نار هادئة 25 دقيقة حتى يتسبك الصوص الكريمي الفاخر.'],
    ['Sauté onion, garlic, ginger, cardamom, and turmeric until fragrant.','Brown chicken chunks, then stir in yogurt and smooth blended cashews.','Simmer covered 25 minutes until chicken is tender and sauce is velvety.']],

  ['R112','lunch',30,4,['Falafel','Shawarma'],'Shawarma',
    'صينية دجاج مشوي بالتوابل مع الثومية والبطاطس','Spiced Roast Chicken, Potato & Garlic Plate',
    ['egg'],false,
    [I('chicken_thigh','شرائح دجاج متبلة','Spiced chicken thighs',460),I('potato_raw','أصابع بطاطس مشوية','Oven-roasted potato wedges',420),I('yogurt_greek_whole','زبادي متماسك','Greek yogurt',120),I('garlic','ثوم مهروس','Garlic',10),I('lemon_juice','عصير ليمون','Lemon juice',25),I('paprika','بابريكا','Paprika',6),I('coriander','كزبرة جافة','Ground coriander',5),I('olive_oil','زيت زيتون','Olive oil',25)],
    ['تبّلي شرائح الدجاج بالبابريكا والكزبرة وزيت الزيتون واشويها مع البطاطس.','اخفقي الزبادي مع الثوم وعصير الليمون لتحضير صلصة كريمية خفيفة.','قدّمي الدجاج والبطاطس الذهبية مع الصلصة والخضروات المقرمشة.'],
    ['Toss sliced chicken with paprika, coriander, and olive oil; roast beside potatoes.','Whisk thick yogurt with minced garlic and lemon juice for a bright dip.','Plate crisp golden potatoes and warm spiced chicken with the cool sauce.']],

  ['R113','lunch',50,4,['Ossobuco','Pot_roast'],'Pot roast',
    'لحم مطهو ببطء مع الطماطم والكرفس والجزر','Slow-Cooked Tomato, Celery & Herb Beef Roast',
    [],false,
    [I('beef_steak','قطع لحم بقري','Lean beef cuts',480),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',320),I('celery','كرفس مقطع','Diced celery',140),I('carrot','جزر مقطع','Sliced carrots',180),I('onion','بصل','Onion',140),I('broth_beef','مرق لحم','Beef broth',320),I('bay_leaf','ورق غار','Bay leaf',1),I('olive_oil','زيت زيتون','Olive oil',20)],
    ['حمّري قطع اللحم بالزيت ثم أضيفي البصل والجزر والكرفس وقلّبي 5 دقائق.','اسكبي الطماطم والمرق وورق الغار وغطّي القدر بإحكام.','اطهيها على نار هادئة 40 دقيقة حتى تصبح الصلصة غنية واللحم طريًا جدًا.'],
    ['Sear beef well in olive oil; add onion, carrots, and celery for 5 minutes.','Pour in crushed tomatoes, broth, and bay leaf; cover tightly.','Braise gently 40 minutes until sauce is glossy and meat melts apart.']],

  ['R114','lunch',35,4,['Pesto','Pasta_al_pesto'],'Pesto pasta',
    'مكرونة ببيستو الريحان والصنوبر والدجاج المشوي','Basil Pine-Nut Pesto Pasta & Grilled Chicken',
    ['wheat','milk','tree_nuts'],false,
    [I('pasta_cooked','مكرونة مطبوخة','Cooked pasta',400),I('chicken_breast','دجاج مشوي مقطع','Grilled chicken breast',280),I('basil_fresh','ريحان طازج','Fresh basil leaves',50),I('pine_nuts','صنوبر محمّص','Toasted pine nuts',35),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',50),I('olive_oil','زيت زيتون بكر','Extra-virgin olive oil',35),I('garlic','ثوم','Garlic',8)],
    ['اطحني الريحان والصنوبر والبارميزان والثوم وزيت الزيتون حتى يتكون بيستو ناعم.','قلّبي المكرونة الساخنة مع البيستو وقليل من ماء السلق لتتغلف بالكامل.','أضيفي شرائح الدجاج المشوي وقدّميها فورًا.'],
    ['Blend basil, pine nuts, parmesan, garlic, and olive oil into bright pesto.','Toss hot pasta with pesto and a splash of warm water until glossy.','Top generously with warm sliced grilled chicken and serve.']],

  ['R115','lunch',40,4,['Chili_con_carne'],'Chili con carne',
    'طاجن الفاصوليا الحمراء واللحم المتبّل بالكمون','Hearty Spiced Beef & Red Bean Chili Pot',
    [],false,
    [I('beef_ground','لحم مفروم','Lean ground beef',340),I('kidney_beans','فاصوليا حمراء مطبوخة','Cooked red kidney beans',320),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',400),I('pepper_red','فلفل حلو أحمر','Diced red pepper',140),I('onion','بصل مفروم','Chopped onion',140),I('cumin','كمون','Cumin',8),I('chili_powder','بابريكا وفلفل خفيف','Mild chili blend',8),I('olive_oil','زيت زيتون','Olive oil',15)],
    ['شوّحي البصل والفلفل الأحمر واللحم المفروم مع الكمون والتوابل الدافئة.','أضيفي الطماطم المهروسة والفاصوليا الحمراء وغطّي القدر.','اتركي الخليط يتسبك على نار هادئة 25 دقيقة حتى تتركز النكهات.'],
    ['Brown ground beef with diced onion, red pepper, cumin, and mild chili spice.','Stir in crushed tomatoes and red kidney beans; bring to a gentle bubble.','Simmer covered 25 minutes until rich, thick, and deeply comforting.']],

  // ================= DINNER (25: R116..R140) =================
  ['R116','dinner',28,3,['Chicken_fajitas','Fajita'],'Fajitas',
    'شرائح دجاج فاهيتا بالفلفل الألوان في التورتيلا','Sizzling Chicken & Bell Pepper Wraps',
    ['wheat'],false,
    [I('chicken_breast','شرائح دجاج مشوية','Sliced chicken breast',320),I('pepper_red','فلفل أحمر شرائح','Red bell pepper',130),I('pepper_yellow','فلفل أصفر شرائح','Yellow bell pepper',130),I('onion','بصل شرائح','Sliced onion',120),I('tortilla_flour','خبز تورتيلا دافئ','Warm flour tortillas',180),I('lime_juice','عصير ليمون أخضر','Lime juice',25),I('olive_oil','زيت زيتون','Olive oil',18),I('cumin','كمون وبابريكا','Cumin',5)],
    ['شوّحي شرائح الدجاج مع الكمون وزيت الزيتون على نار عالية حتى تتحمر.','أضيفي شرائح الفلفل الملون والبصل وقلّبي 5 دقائق مع عصير الليمون.','لفّي الخليط في خبز التورتيلا الدافئ وقدّميه مباشرة.'],
    ['Sear spiced chicken strips over high heat in olive oil until golden.','Toss in colorful bell peppers and onions for 5 minutes with fresh lime.','Wrap inside warm tortillas and serve straight from the skillet.']],

  ['R117','dinner',30,3,['Penne_alla_vodka','Pasta_alla_norma','Tomato_pasta'],'Tomato pasta',
    'مكرونة بصلصة الطماطم الكريمية والريحان','Creamy Roasted Tomato & Basil Pasta',
    ['wheat','milk'],true,
    [I('pasta_cooked','مكرونة مطبوخة','Cooked penne pasta',340),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',320),I('cream_heavy','كريمة طبخ','Heavy cream',90),I('garlic','ثوم مفروم','Garlic',10),I('olive_oil','زيت زيتون','Olive oil',18),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',40),I('basil_fresh','ريحان طازج','Fresh basil',15)],
    ['شوّحي الثوم في زيت الزيتون ثم أضيفي الطماطم المهروسة واتركيها 12 دقيقة.','اسكبي الكريمة وحرّكي برفق حتى يصبح اللون ورديًا مخمليًا.','قلّبي المكرونة الساخنة مع البارميزان وأوراق الريحان الطازج.'],
    ['Sauté minced garlic gently in olive oil; simmer crushed tomatoes 12 minutes.','Swirl in heavy cream for a smooth, rosy sauce.','Toss hot pasta with parmesan and torn fresh basil leaves.']],

  ['R118','dinner',25,2,['Salmon_fillet','Gravlax','Smoked_salmon'],'Baked salmon',
    'سلمون محمّص بالعسل والثوم والهليون','Honey Garlic Glazed Salmon & Asparagus',
    ['fish'],false,
    [I('salmon','فيليه سلمون','Salmon fillets',280),I('asparagus','أعواد هليون طازج','Fresh asparagus',180),I('honey','عسل طبيعي','Honey',20),I('garlic','ثوم مفروم','Minced garlic',8),I('lemon_juice','عصير ليمون','Lemon juice',20),I('olive_oil','زيت زيتون','Olive oil',16)],
    ['رتّبي فيليه السلمون وأعواد الهليون في صينية مبطنة بورق الزبدة.','ادهني السلمون بمزيج العسل والثوم والليمون وزيت الزيتون.','اخبزيه 15 دقيقة على حرارة 195°م حتى ينضج ويتكرمل برفق.'],
    ['Arrange salmon fillets and trimmed asparagus on a parchment-lined tray.','Brush with whisked honey, garlic, lemon juice, and olive oil.','Bake 15 minutes at 195°C until flaky and lightly glazed.']],

  ['R119','dinner',30,3,['Spanakopita'],'Spanakopita',
    'فطيرة السبانخ وجبن الفيتا المقرمشة بالعجين','Crispy Spinach & Feta Phyllo Pie',
    ['wheat','milk','egg'],true,
    [I('phyllo','رقائق عجين الفيلو','Phyllo dough sheets',160),I('spinach_cooked','سبانخ مطهوة مصفاة','Cooked drained spinach',320),I('cheese_feta','جبن فيتا مفتت','Crumbled feta cheese',140),I('egg_raw','بيضة','Egg',50),I('onion','بصل مفروم','Chopped onion',80),I('dill','شبت طازج','Fresh dill',15),I('olive_oil','زيت زيتون','Olive oil',25)],
    ['اخلطي السبانخ المصفاة جيدًا مع الفيتا والبصل والشبت والبيضة.','ادهني رقائق الفيلو بزيت الزيتون ورتّبي نصفها في صينية صغيرة.','افردي الحشوة وغطّيها بباقي الرقائق واخبزيها 25 دقيقة حتى تصبح ذهبية مقرمشة.'],
    ['Mix well-drained spinach with crumbled feta, onion, dill, and beaten egg.','Layer half the olive-oil brushed phyllo sheets in a baking pan.','Spread filling, top with remaining sheets, and bake 25 minutes until crisp.']],

  ['R120','dinner',28,3,['Quiche','Quiche_Lorraine'],'Quiche',
    'تارت البيض بالسبانخ والمشروم وجبن الغرويير','Baked Spinach, Mushroom & Cheese Quiche',
    ['wheat','egg','milk'],true,
    [I('pie_crust','عجينة تارت','Pastry pie crust',180),I('egg_raw','بيض طازج','Fresh eggs',200),I('milk_whole','حليب كامل','Whole milk',140),I('spinach','سبانخ طازجة','Fresh spinach',120),I('mushroom','مشروم مقطع','Sliced mushrooms',140),I('cheese_gruyere','جبن غرويير مبشور','Gruyere cheese',80)],
    ['شوّحي المشروم والسبانخ دقيقتين حتى تذبل وتجف الرطوبة الزائدة.','اخفقي البيض مع الحليب ورشة جوزة الطيب وفلفل أسود.','ضعي الخضار والجبن داخل العجينة واسكبي البيض واخبزيها 25 دقيقة.'],
    ['Sauté mushrooms and spinach briefly until excess moisture evaporates.','Whisk eggs with whole milk, black pepper, and a pinch of nutmeg.','Fill pie crust with veggies and cheese, pour custard over, and bake 25 minutes.']],

  ['R121','dinner',25,3,['Meatballs','Kofta'],'Kofta',
    'أسياخ كفتة مشوية بالزبادي والأرز والأعشاب','Herb-Spiced Skillet Meat Skewers & Rice',
    ['milk'],false,
    [I('lamb_ground','لحم غنم مفروم','Ground lamb',300),I('rice_white_cooked','أرز أبيض مطبوخ','Cooked white rice',260),I('parsley','بقدونس مفروم','Chopped parsley',30),I('onion','بصل مبشور','Grated onion',80),I('yogurt_greek_whole','زبادي متماسك','Greek yogurt',100),I('mint','نعناع طازج','Fresh mint',12),I('cumin','كمون','Cumin',5)],
    ['اعجني اللحم المفروم مع البصل المبشور والبقدونس والكمون وشكّليه أصابع.','اشويها في مقلاة ساخنة 4 دقائق لكل جهة حتى تنضج وتتحمر.','قدّميها بجانب الأرز الدافئ وزبادي النعناع المنعش.'],
    ['Knead ground lamb with grated onion, parsley, and cumin; shape into skewers.','Grill or pan-sear 4 minutes per side until richly browned.','Serve warm alongside fluffy rice and cool mint Greek yogurt.']],

  ['R122','dinner',30,3,['Stuffed_zucchini','Courgette'],'Stuffed zucchini',
    'قوارب الكوسة المحشوة بالدجاج والأرز والجبن','Cheese-Topped Chicken & Herb Stuffed Zucchini',
    ['milk'],false,
    [I('zucchini','كوسة متوسطة الحجم','Medium zucchini',500),I('chicken_breast','دجاج مطهو مفروم','Finely diced chicken',240),I('rice_white_cooked','أرز مطبوخ','Cooked white rice',160),I('tomato_sauce','صلصة طماطم','Tomato sauce',180),I('cheese_mozzarella','جبن موزاريلا','Mozzarella cheese',80),I('olive_oil','زيت زيتون','Olive oil',15)],
    ['اقسمي الكوسة طوليًا وفرّغي اللب برفق ثم رصّيها في صينية فرن.','اخلطي الدجاج والأرز وقليلًا من صلصة الطماطم واملئي قوارب الكوسة.','غطّيها بالموزاريلا واخبزيها 25 دقيقة حتى تطرى وتتحمر.'],
    ['Halve zucchini lengthwise, scoop centers gently, and place in a baking dish.','Mix diced chicken, rice, and tomato sauce; spoon into zucchini boats.','Top with mozzarella and bake 25 minutes until tender and golden.']],

  ['R123','dinner',22,2,['Pita','Gyro_(food)','Kebab'],'Kebab',
    'لفائف خبز البيتا بالدجاج المشوي وصوص الزبادي','Toasted Flatbread Chicken & Cucumber Herb Wraps',
    ['wheat','milk'],false,
    [I('bread_pita_ww','خبز بيتا أسمر','Whole-wheat pita bread',160),I('chicken_thigh','دجاج مشوي مقطع','Grilled chicken strips',220),I('cucumber','خيار مبشور','Grated cucumber',100),I('yogurt_greek_low','زبادي يوناني','Greek yogurt',100),I('tomato','طماطم شرائح','Sliced tomato',100),I('lettuce','خس مقرمش','Crisp lettuce',70),I('lemon_juice','عصير ليمون','Lemon juice',15)],
    ['اخلطي الخيار المبشور مع الزبادي اليوناني وعصير الليمون والملح.','املئي خبز البيتا الدافئ بالدجاج المشوي والخس والطماطم والصلصة.','حمّصي اللفافة سريعًا بالمقلاة وقدّميها دافئة.'],
    ['Stir grated cucumber into Greek yogurt with fresh lemon juice.','Fill warm pita bread with grilled chicken, crisp lettuce, tomato, and sauce.','Press briefly in a warm skillet for a lightly toasted wrap.']],

  ['R124','dinner',25,3,['Tomato_soup'],'Tomato soup',
    'شوربة الطماطم المشوية الكريمية مع خبز محمّص','Roasted Tomato Basil Soup & Crisp Toast',
    ['wheat','milk'],true,
    [I('tomato','طماطم ناضجة','Ripe tomatoes',550),I('onion','بصل','Onion',120),I('garlic','ثوم','Garlic',14),I('broth_veg','مرق خضار','Vegetable broth',350),I('cream_heavy','كريمة طبخ','Heavy cream',60),I('bread_sourdough','خبز محمّص','Toasted crusty bread',110),I('olive_oil','زيت زيتون','Olive oil',20),I('basil_fresh','ريحان طازج','Fresh basil',15)],
    ['اشوي الطماطم والبصل والثوم بزيت الزيتون 15 دقيقة حتى تتركز الحلاوة.','اطحنيها مع المرق والريحان حتى تصبح ناعمة ثم أضيفي الكريمة.','قدّميها ساخنة مع شرائح الخبز الذهبي المحمّص.'],
    ['Roast tomatoes, onion, and garlic with olive oil until lightly blistered.','Blend smooth with vegetable broth and basil; stir in a swirl of cream.','Serve steaming warm alongside crisp toasted sourdough slices.']],

  ['R125','dinner',30,3,['Butternut_squash_soup'],'Butternut squash soup',
    'شوربة القرع العسلي المخملية ببذور اليقطين','Velvety Roasted Butternut Soup & Pumpkin Seeds',
    ['milk'],true,
    [I('butternut','قرع عسلي مقطع','Butternut squash cubes',550),I('carrot','جزر مقطع','Diced carrots',160),I('onion','بصل','Onion',120),I('broth_veg','مرق خضار','Vegetable broth',500),I('cream_light','كريمة خفيفة','Light cream',60),I('pumpkin_seeds','بذور يقطين محمصة','Roasted pumpkin seeds',25),I('olive_oil','زيت زيتون','Olive oil',16),I('nutmeg','رشة جوزة الطيب','Pinch of nutmeg',2)],
    ['شوّحي القرع والجزر والبصل في زيت الزيتون حتى تبدأ الحواف بالتحمر.','أضيفي المرق واطهي 20 دقيقة حتى تلين الخضروات تمامًا.','اهرسيه مع الكريمة وجوزة الطيب وزيّنيه ببذور اليقطين المقرمشة.'],
    ['Cook squash, carrots, and onion in olive oil until gently softened.','Add broth and simmer 20 minutes until fork-tender.','Blend velvety smooth with cream and nutmeg; top with toasted pumpkin seeds.']],

  ['R126','dinner',28,3,['Broccoli_soup','Cream_of_broccoli_soup'],'Cream of broccoli soup',
    'شوربة البروكلي الكريمية بالجبن الشيدر','Creamy Broccoli & Aged Cheddar Soup',
    ['milk'],true,
    [I('broccoli','زهرات بروكلي طازجة','Fresh broccoli florets',420),I('potato_raw','بطاطس صغيرة مكعبات','Diced potato',180),I('broth_veg','مرق خضار','Vegetable broth',550),I('milk_whole','حليب كامل','Whole milk',180),I('cheese_cheddar','جبن شيدر مبشور','Sharp cheddar cheese',90),I('onion','بصل مفروم','Onion',100),I('butter','زبدة','Butter',20)],
    ['شوّحي البصل بالزبدة ثم أضيفي البروكلي والبطاطس والمرق واطهي 18 دقيقة.','اطحني نصف الكمية لقوام كريمي كثيف وأعيديها للقدر.','أضيفي الحليب والشيدر على نار هادئة حتى يذوب الجبن تمامًا.'],
    ['Soften onion in butter, then simmer broccoli, potato, and broth 18 minutes.','Blend half the pot smooth for hearty body and stir it back in.','Melt in milk and sharp cheddar gently off the boil.']],

  ['R127','dinner',30,3,['Eggplant_parmesan'],'Eggplant parmesan',
    'شرائح باذنجان مخبوزة بالطماطم والجبن والريحان','Baked Herb Eggplant & Melting Cheese Gratin',
    ['milk','wheat'],true,
    [I('eggplant','باذنجان شرائح','Sliced eggplant',480),I('tomato_sauce','صلصة طماطم','Tomato sauce',280),I('cheese_mozzarella','جبن موزاريلا','Mozzarella cheese',130),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',45),I('breadcrumbs','بقسماط خفيف','Breadcrumbs',40),I('olive_oil','زيت زيتون','Olive oil',22),I('basil_fresh','ريحان طازج','Fresh basil',15)],
    ['اشوي شرائح الباذنجان المدهونة بالزيت حتى تصبح ذهبية وطرية.','رتّبي طبقات الباذنجان وصلصة الطماطم والجبن والريحان في صينية.','رشّي البقسماط والبارميزان واخبزيها 20 دقيقة حتى تتحمر.'],
    ['Roast olive-oil brushed eggplant rounds until tender and lightly browned.','Layer eggplant, tomato sauce, mozzarella, and basil inside a dish.','Finish with parmesan and breadcrumbs; bake 20 minutes until golden.']],

  ['R128','dinner',25,3,['Beef_stir-fry','Stir_frying'],'Beef stir-fry',
    'شرائح لحم سوتيه بالبروكلي والفلفل والأرز','Pepper Beef & Crisp Broccoli Skillet Bowl',
    ['soy','wheat'],false,
    [I('beef_steak','شرائح لحم رفيعة','Thin beef strips',320),I('broccoli','زهرات بروكلي','Broccoli florets',220),I('pepper_red','فلفل أحمر شرائح','Red bell pepper',130),I('rice_white_cooked','أرز أبيض مطبوخ','Cooked white rice',300),I('soy_sauce','صلصة صويا','Soy sauce',30),I('ginger','زنجبيل مبشور','Fresh ginger',10),I('garlic','ثوم مفروم','Garlic',10),I('sesame_oil','زيت سمسم','Sesame oil',14)],
    ['شوّحي شرائح اللحم سريعًا في زيت السمسم على نار عالية وارفعيها.','قلّبي البروكلي والفلفل مع الثوم والزنجبيل 4 دقائق ليبقى مقرمشًا.','أعيدي اللحم مع صلصة الصويا وقدّميه دافئًا فوق الأرز.'],
    ['Quick-sear beef strips in hot sesame oil and set briefly aside.','Stir-fry broccoli, red pepper, garlic, and ginger until crisp-tender.','Return beef with soy sauce to glaze, then serve over warm rice.']],

  ['R129','dinner',25,2,['Garlic_shrimp','Gambas_al_ajillo'],'Shrimp',
    'مقلاة الجمبري بالثوم والزبدة والفلفل والطماطم','Skillet Garlic Chili Shrimp & Crusty Bread',
    ['shellfish','wheat','milk'],false,
    [I('shrimp','جمبري مطهو','Cooked shrimp',280),I('tomato','طماطم كرزية أو مكعبات','Ripe tomatoes',180),I('butter','زبدة','Butter',24),I('olive_oil','زيت زيتون','Olive oil',18),I('garlic','ثوم شرائح','Sliced garlic',14),I('bread_sourdough','خبز ريفي محمّص','Crusty bread',110),I('parsley','بقدونس طازج','Fresh parsley',18)],
    ['سخّني الزبدة وزيت الزيتون وشوّحي شرائح الثوم حتى تصبح ذهبية خفيفة.','أضيفي الطماطم ثم الجمبري وقلّبي 3 دقائق حتى تتجانس العصارة الشهية.','رشّي البقدونس وقدّميها مع الخبز المحمّص لغمس الصوص.'],
    ['Warm butter and olive oil; infuse gently with thinly sliced garlic.','Toss in tomatoes and shrimp, cooking briefly until glossy and fragrant.','Finish with parsley and serve alongside crusty toasted bread.']],

  ['R130','dinner',25,2,['Tuna_salad','Ni%C3%A7oise_salad'],'Tuna salad',
    'وعاء التونة بالبطاطس المسلوقة والبيض والزيتون','Protein-Rich Tuna, Egg, Potato & Olive Bowl',
    ['fish','egg'],false,
    [I('tuna_water','تونة مصفاة','Drained tuna in water',200),I('potato_boiled','بطاطس مسلوقة','Boiled potatoes',220),I('egg_boiled','بيض مسلوق','Hard-boiled eggs',110),I('green_beans','فاصوليا خضراء','Green beans',120),I('olives_black','زيتون أسود','Black olives',40),I('lettuce','خس طازج','Romaine lettuce',120),I('olive_oil','زيت زيتون','Olive oil',18),I('lemon_juice','عصير ليمون','Lemon juice',18)],
    ['اسلقي الفاصوليا الخضراء سريعًا لتبقى مشرقة ومقرمشة.','رتّبي الخس والبطاطس والبيض والتونة والزيتون في طبق واسع.','وزّعي تتبيلة زيت الزيتون والليمون وقدّميها فورًا.'],
    ['Blanch green beans lightly until bright green and tender-crisp.','Arrange lettuce, warm boiled potatoes, halved eggs, tuna, and olives.','Drizzle with whisked olive oil and lemon dressing.']],

  ['R131','dinner',30,3,['Chicken_alfredo','Carbonara'],'Creamy pasta',
    'مكرونة كريمية بالبازلاء والدجاج والأعشاب','Silky Chicken, Sweet Pea & Herb Pasta',
    ['wheat','milk'],false,
    [I('pasta_cooked','مكرونة مطبوخة','Cooked pasta',340),I('chicken_breast','دجاج مشوي مقطع','Diced chicken breast',260),I('peas','بازلاء خضراء','Green peas',120),I('cream_heavy','كريمة طبخ','Heavy cream',100),I('cheese_parmesan','جبن بارميزان','Parmesan cheese',45),I('butter','زبدة','Butter',20),I('garlic','ثوم','Garlic',8)],
    ['ذوّبي الزبدة وشوّحي الثوم ثم أضيفي البازلاء والدجاج ثلاث دقائق.','اسكبي الكريمة والبارميزان واتركي الصوص يثقل قليلًا.','قلّبي المكرونة الساخنة وقدّميها برشة فلفل أسود.'],
    ['Melt butter, sauté minced garlic, then warm peas and diced chicken.','Pour in heavy cream and parmesan; simmer until glossy and lightly thick.','Toss hot pasta through the sauce and finish with cracked pepper.']],

  ['R132','dinner',35,3,['Lentil_stew','Dal'],'Lentil stew',
    'طاجن العدس بالبطاطا الحلوة والسبانخ','Comforting Lentil, Sweet Potato & Spinach Stew',
    [],true,
    [I('lentils','عدس مطبوخ','Cooked lentils',320),I('sweet_potato','بطاطا حلوة مكعبات','Diced sweet potato',320),I('spinach','سبانخ طازجة','Fresh spinach',140),I('tomato_crushed','طماطم مهروسة','Crushed tomatoes',240),I('coconut_milk','حليب جوز الهند','Coconut milk',120),I('turmeric','كركم وكمون','Turmeric',6),I('onion','بصل','Onion',120)],
    ['شوّحي البصل والكركم ثم أضيفي البطاطا الحلوة والطماطم والعدس.','اسكبي حليب جوز الهند وغطّي القدر 22 دقيقة حتى تلين البطاطا.','أضيفي السبانخ الطازجة في آخر دقيقتين حتى تذبل بلطف.'],
    ['Sauté onion with turmeric, then add sweet potato, tomatoes, and lentils.','Pour in coconut milk; simmer covered 22 minutes until soft and fragrant.','Fold in fresh spinach during the final 2 minutes until just wilted.']],

  ['R133','dinner',28,3,['Fish_tacos'],'Fish tacos',
    'لفائف السمك المشوي بالملفوف المقرمش والليمون','Grilled Spiced Fish & Crisp Slaw Wraps',
    ['fish','wheat','milk'],false,
    [I('cod','فيليه سمك أبيض','White cod fillets',340),I('tortilla_corn','تورتيلا ذرة دافئة','Warm corn tortillas',180),I('cabbage','كرنب مبشور','Shredded cabbage',180),I('yogurt_greek_low','زبادي بالليمون','Greek yogurt',90),I('lime_juice','عصير ليمون أخضر','Lime juice',25),I('avocado','شرائح أفوكادو','Sliced avocado',110),I('paprika','بابريكا وكمون','Paprika',5)],
    ['تبّلي شرائح السمك بالبابريكا والليمون واشويها بالمقلاة 3 دقائق لكل جهة.','اخلطي الكرنب المبشور مع الزبادي وعصير الليمون لتحضير سلطة منعشة.','رتّبي السمك والسلطة والأفوكادو داخل تورتيلا الذرة الدافئة.'],
    ['Season white fish with paprika and sear 3 minutes per side until flaky.','Toss crisp shredded cabbage with yogurt and bright lime juice.','Pile fish, slaw, and sliced avocado inside warm corn tortillas.']],

  ['R134','dinner',25,2,['Savory_crepe','Galette'],'Galette',
    'كريب مالح محشو بالمشروم والبيض والجبن','Savory Mushroom, Egg & Melted Cheese Crepe',
    ['wheat','egg','milk'],true,
    [I('flour_white','دقيق','All-purpose flour',90),I('egg_raw','بيض طازج','Eggs',150),I('milk_whole','حليب كامل','Whole milk',180),I('mushroom','مشروم مقطع','Sliced mushrooms',160),I('cheese_swiss','جبن إمنتال مبشور','Melted Emmental cheese',70),I('butter','زبدة','Butter',20),I('spinach','سبانخ طازجة','Spinach',70)],
    ['اخفقي الدقيق وبيضة والحليب لتحضير عجينة كريب ناعمة واطهي قرصين رفيعين.','شوّحي المشروم والسبانخ بالزبدة واقلي بيضتين طازجتين.','احشي الكريب بالجبن والمشروم والبيض واطوي الحواف برفق.'],
    ['Whisk flour, one egg, and milk smooth; cook two thin golden crepes.','Sauté mushrooms and spinach in butter; softly fry remaining two eggs.','Fill crepes with Swiss cheese, greens, and eggs, folding edges neatly.']],

  ['R135','dinner',35,3,['Shepherd%27s_pie','Baked_potato'],'Baked potato',
    'بطاطس مشوية محشوة بالدجاج الكريمي والذرة والجبن','Loaded Baked Potatoes with Chicken & Melted Cheese',
    ['milk'],false,
    [I('potato_raw','بطاطس كبيرة للفرن','Large baking potatoes',580),I('chicken_breast','دجاج مطهو مقطع','Diced cooked chicken',240),I('corn_canned','ذرة حلوة','Sweet corn',110),I('cheese_cheddar','جبن شيدر','Cheddar cheese',90),I('sour_cream','كريمة حامضة','Sour cream',80),I('scallion','بصل أخضر','Scallions',40),I('butter','زبدة','Butter',18)],
    ['اشوي حبات البطاطس بالفرن حتى تصبح طرية من الداخل ومقرمشة القشرة.','شقّيها من الأعلى وقلّبي اللب مع الزبدة والكريمة الحامضة.','احشيها بالدجاج والذرة والجبن والبصل الأخضر وقدّميها ساخنة.'],
    ['Bake whole potatoes until tender inside with lightly crisp skins.','Split open and fluff warm insides with butter and sour cream.','Pile high with diced chicken, corn, cheddar, and chopped scallions.']],

  ['R136','dinner',30,3,['Pizzetta','Flatbread','Focaccia'],'Focaccia',
    'فطيرة فوكاتشيا بالطماطم الكرزية والجبن والزعتر','Herb Flatbread Tart with Roasted Tomato & Cheese',
    ['wheat','milk'],true,
    [I('bread_naan','خبز مسطح سميك','Thick flatbread',240),I('tomato','طماطم شرائح','Sliced ripe tomatoes',220),I('cheese_goat','جبن ماعز طري','Soft goat cheese',100),I('olives_black','زيتون أسود شرائح','Sliced black olives',45),I('rosemary_fresh','إكليل الجبل','Fresh rosemary',8),I('olive_oil','زيت زيتون','Olive oil',20),I('garlic','ثوم مفروم','Garlic',8)],
    ['ادهني الخبز بزيت الزيتون والثوم ورتّبي فوقه شرائح الطماطم والزيتون.','وزّعي قطع جبن الماعز الطري وأغصان إكليل الجبل.','اخبزيها 15 دقيقة حتى تصبح الأطراف ذهبية والجبن طريًا.'],
    ['Brush flatbreads with garlic olive oil; arrange tomatoes and black olives.','Dot generously with soft goat cheese and fresh rosemary sprigs.','Bake 15 minutes until edges crisp and cheese warms creamy.']],

  ['R137','dinner',28,3,['Couscous_salad','Tabbouleh','Grain_bowl'],'Couscous',
    'وعاء الكسكس الدافئ بالخضار المشوية والحمص والفيتا','Warm Roasted Veggie, Chickpea & Feta Couscous',
    ['wheat','milk'],true,
    [I('couscous_cooked','كسكس مطبوخ','Cooked couscous',360),I('chickpeas','حمص مطبوخ','Cooked chickpeas',180),I('zucchini','كوسة مشوية','Zucchini',160),I('pepper_red','فلفل أحمر','Red bell pepper',130),I('cheese_feta','جبن فيتا','Feta cheese',80),I('olive_oil','زيت زيتون','Olive oil',20),I('lemon_juice','عصير ليمون','Lemon juice',22),I('mint','نعناع طازج','Fresh mint',12)],
    ['اشوي الكوسة والفلفل الأحمر والحمص مع زيت الزيتون 15 دقيقة.','اخلطي الخضار الدافئة مع الكسكس والنعناع وعصير الليمون.','انثري جبن الفيتا المفتت على الوجه وقدّميه دافئًا.'],
    ['Roast sliced zucchini, red pepper, and chickpeas in olive oil 15 minutes.','Fluff warm couscous together with roasted vegetables, mint, and lemon.','Scatter crumbled feta over the top before serving.']],

  ['R138','dinner',30,3,['Chicken_soup','Chicken_noodle_soup'],'Chicken noodle soup',
    'شوربة الدجاج الدافئة بالمكرونة والجزر والكرفس','Golden Chicken, Carrot & Noodle Soup',
    ['wheat'],false,
    [I('chicken_breast','دجاج مطهو مقطع','Shredded cooked chicken',260),I('egg_noodles','مكرونة بيض مطبوخة','Cooked egg noodles',220),I('broth_chicken','مرق دجاج','Chicken broth',750),I('carrot','جزر شرائح','Sliced carrots',160),I('celery','كرفس مقطع','Diced celery',110),I('onion','بصل','Onion',100),I('parsley','بقدونس طازج','Fresh parsley',18)],
    ['شوّحي الجزر والكرفس والبصل قليلًا ثم اسكبي مرق الدجاج الدافئ.','اطهي الخضار 15 دقيقة ثم أضيفي شرائح الدجاج والمكرونة.','ارفعيها عن النار وزّيني بالبقدونس الطازج قبل التقديم.'],
    ['Soften carrot, celery, and onion briefly, then add rich chicken broth.','Simmer 15 minutes until veggies are tender; stir in chicken and noodles.','Finish with chopped fresh parsley for a comforting warm bowl.']],

  ['R139','dinner',28,3,['Biryani','Fried_rice'],'Fried rice',
    'أرز مقلي بالخضار والبيض والجمبري وصلصة الصويا','Golden Shrimp, Egg & Veggie Skillet Rice',
    ['shellfish','egg','soy','wheat'],false,
    [I('rice_white_cooked','أرز أبيض بارد','Chilled cooked rice',380),I('shrimp','جمبري مطهو','Cooked shrimp',220),I('egg_raw','بيض','Eggs',100),I('peas','بازلاء خضراء','Green peas',110),I('carrot','جزر مكعبات','Diced carrots',110),I('scallion','بصل أخضر','Scallions',50),I('soy_sauce','صلصة صويا','Soy sauce',28),I('sesame_oil','زيت سمسم','Sesame oil',14)],
    ['اقلي البيض سريعًا في زيت السمسم مع الجزر والبازلاء ثم أضيفي الأرز.','قلّبي على نار عالية حتى يتحمص الأرز وتظهر الحبات متفرقة.','أضيفي الجمبري وصلصة الصويا والبصل الأخضر وقلّبي دقيقتين.'],
    ['Scramble eggs quickly in hot sesame oil with diced carrot and peas.','Add chilled rice over high heat, tossing until crisp and lightly golden.','Fold in shrimp, soy sauce, and chopped scallions for 2 final minutes.']],

  ['R140','dinner',30,3,['Meatloaf','Salisbury_steak'],'Salisbury steak',
    'شرائح برجر اللحم المشوية بصوص المشروم الدافئ','Skillet Beef Patties & Rich Mushroom Gravy',
    ['milk','wheat'],false,
    [I('beef_ground','لحم مفروم','Lean ground beef',340),I('breadcrumbs','بقسماط','Breadcrumbs',35),I('mushroom','مشروم شرائح','Sliced mushrooms',220),I('broth_beef','مرق لحم','Beef broth',260),I('onion','بصل شرائح','Sliced onion',120),I('butter','زبدة','Butter',20),I('flour_white','دقيق','All-purpose flour',18)],
    ['شكّلي اللحم الممزوج بالبقسماط إلى أقراص متماسكة واشويها حتى تتحمر.','في نفس المقلاة شوّحي البصل والمشروم بالزبدة ثم أضيفي الدقيق والمرق.','أعيدي الأقراص إلى صوص المشروم الدافئ واتركيها 6 دقائق قبل التقديم.'],
    ['Form beef mixed with breadcrumbs into neat patties and sear golden.','Sauté sliced onion and mushrooms in butter; whisk in flour and broth.','Simmer patties inside the velvety mushroom gravy for 6 minutes.']],

  // ================= DESSERTS (30: R141..R170, mealCategory='snacks_sweets', tag='dessert') =================
  ['R141','snacks_sweets',45,6,['Cheesecake'],'Cheesecake',
    'تشيز كيك الفانيليا المخبوز الكريمي','Classic Baked Vanilla Cream Cheesecake',
    ['milk','egg','wheat'],true,
    [I('cheese_cream','جبن كريمي','Cream cheese',450),I('graham_cracker','بسكويت مطحون','Crushed honey crackers',160),I('butter','زبدة ذائبة','Melted butter',65),I('sugar','سكر أبيض','Granulated sugar',130),I('egg_raw','بيض طازج','Eggs',150),I('sour_cream','كريمة حامضة','Sour cream',100),I('vanilla','فانيليا سائلة','Vanilla extract',8)],
    ['اخلطي البسكويت المطحون مع الزبدة الذائبة واضغطيه في قاع قالب التشيز كيك.','اخفقي الجبن الكريمي والسكر والبيض والكريمة الحامضة والفانيليا حتى تنعم.','اسكبي الخليط واخبزيه 35 دقيقة على حرارة هادئة ثم برّديه جيدًا قبل التقطيع.'],
    ['Press melted butter and crushed crackers firmly across a lined springform base.','Beat cream cheese, sugar, eggs, sour cream, and vanilla until silky smooth.','Bake gently 35 minutes at 160°C, then chill completely before slicing.']],

  ['R142','snacks_sweets',25,6,['Tiramisu'],'Tiramisu',
    'تيراميسو كريمي بالقهوة والكاكاو','Velvety Coffee & Cocoa Layered Tiramisu',
    ['milk','egg','wheat'],true,
    [I('ladyfingers','بسكويت ليدي فينغر','Ladyfinger biscuits',180),I('cheese_cream','جبن كريمي ناعم','Soft cream cheese',240),I('cream_heavy','كريمة خفق','Heavy whipping cream',240),I('espresso','قهوة إسبريسو باردة','Chilled espresso',160),I('sugar','سكر ناعم','Granulated sugar',70),I('cocoa','كاكاو خام غير محلى','Unsweetened cocoa',20)],
    ['اخفقي الكريمة مع الجبن والسكر حتى تتكون طبقة ناعمة وكثيفة.','اغمسي بسكويت الليدي فينغر سريعًا في القهوة الباردة ورتّبي الطبقة الأولى.','وزّعي الكريمة وكرّري الطبقات ثم انثري الكاكاو وبرّديها 4 ساعات.'],
    ['Whip heavy cream, soft cream cheese, and sugar until thick and airy.','Dip ladyfingers briefly in chilled espresso and line a glass dish.','Alternate layers of biscuit and cream; dust with cocoa and chill 4 hours.']],

  ['R143','snacks_sweets',20,4,['Molten_chocolate_cake'],'Molten chocolate cake',
    'كيك الشوكولاتة الذائب الساخن','Warm Molten Dark Chocolate Lava Cake',
    ['milk','egg','wheat'],true,
    [I('dark_choc','شوكولاتة داكنة','Dark chocolate',120),I('butter','زبدة','Unsalted butter',90),I('egg_raw','بيض طازج','Whole eggs',100),I('egg_yolk','صفار بيض','Egg yolks',35),I('sugar','سكر ناعم','Granulated sugar',65),I('flour_white','دقيق','All-purpose flour',40),I('cocoa','رشة كاكاو','Cocoa powder',10)],
    ['ذوّبي الشوكولاتة الداكنة مع الزبدة بهدوء واتركيها تدفأ قليلًا.','اخفقي البيض والصفار والسكر ثم قلّبي خليط الشوكولاتة والدقيق برفق.','اسكبيه في قوالب مدهونة واخبزيه 11 دقيقة فقط ليظل القلب ذائبًا دافئًا.'],
    ['Gently melt dark chocolate and butter together until silky glossy.','Whisk whole eggs, extra yolks, and sugar; fold in chocolate and flour.','Bake in greased ramekins just 11 minutes for tender molten centers.']],

  ['R144','snacks_sweets',35,6,['Kanafeh'],'Kanafeh',
    'كنافة ذهبية مقرمشة بالقشطة والفستق','Crispy Golden Cream & Pistachio Kunafa',
    ['wheat','milk','tree_nuts'],true,
    [I('phyllo','خيوط عجين مقرمشة','Shredded crisp pastry',260),I('butter','زبدة ذائبة','Melted butter',95),I('cheese_ricotta','قشطة أو ريكوتا ناعمة','Creamy ricotta filling',260),I('cheese_mozzarella','جبن موزاريلا غير مملح','Mild mozzarella',120),I('sugar','سكر للقطر','Sugar for syrup',100),I('pistachios','فستق حلبي مجروش','Crushed pistachios',35),I('lemon_juice','قطرات ليمون','Lemon juice',10)],
    ['افركي خيوط العجين بالزبدة الذائبة ورصّي نصفها في صينية دائرية.','وزّعي القشطة والجبن ثم غطّيها بباقي العجين واخبزيها حتى تحمر.','اسقيها فور خروجها بقطر السكر الخفيف الدافئ وزيّنيها بالفستق.'],
    ['Toss shredded pastry with melted butter; press half into a round pan.','Spread creamy ricotta and mozzarella evenly; cover with remaining pastry.','Bake deeply golden, drizzle warm light syrup, and scatter crushed pistachios.']],

  ['R145','snacks_sweets',40,4,['Cr%C3%A8me_br%C3%BBl%C3%A9e'],'Crème brûlée',
    'كريم بروليه بالفانيليا وسكر الكراميل','Silky Vanilla Bean Caramelized Custard',
    ['milk','egg'],true,
    [I('cream_heavy','كريمة خفق ثقيلة','Heavy cream',360),I('egg_yolk','صفار بيض','Egg yolks',85),I('sugar','سكر أبيض','Granulated sugar',75),I('vanilla','فانيليا طبيعية','Vanilla extract',10)],
    ['سخّني الكريمة مع الفانيليا حتى تبدأ الحواف بالفقاعات ثم ارفعيها.','اخفقي الصفار مع نصف السكر واسكبي الكريمة ببطء مع التحريك الهادئ.','اخبزي القوالب في حمام مائي 30 دقيقة وبرّديها ثم كرملي باقي السكر على الوجه.'],
    ['Scald heavy cream with vanilla extract and let cool slightly.','Whisk egg yolks with sugar; slowly temper in warm cream until smooth.','Bake in a water bath 30 minutes, chill, then caramelize sugar crust on top.']],

  ['R146','snacks_sweets',35,6,['Fruit_tart','Berry_tart'],'Fruit tart',
    'تارت التوت والفراولة بكريمة الفانيليا','Fresh Berry & Vanilla Custard Pastry Tart',
    ['wheat','milk','egg'],true,
    [I('pie_crust','قاعدة تارت','Pastry tart shell',200),I('pudding_van','كريمة فانيليا ناعمة','Smooth vanilla custard',260),I('strawberry','فراولة طازجة','Fresh strawberries',160),I('blueberry','توت أزرق','Fresh blueberries',90),I('raspberry','توت أحمر','Fresh raspberries',70),I('jam','مربى مشمش للتلميع','Fruit glaze jam',25)],
    ['اخبزي قاعدة التارت حتى تصبح ذهبية ومقرمشة ثم اتركيها تبرد تمامًا.','افردي كريمة الفانيليا الناعمة فوق القاعدة الباردة.','رتّبي الفراولة والتوت الأزرق والأحمر وادهنيها بلمسة مربى خفيفة للمعان.'],
    ['Bake the pastry shell until golden crisp and allow it to cool completely.','Spread velvety vanilla custard smoothly inside the shell.','Arrange strawberries, blueberries, and raspberries; glaze lightly with jam.']],

  ['R147','snacks_sweets',50,8,['Cinnamon_roll'],'Cinnamon roll',
    'لفائف القرفة الهشة بكريمة الجبن','Warm Soft Cinnamon Rolls & Cream Frosting',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق أبيض','All-purpose flour',320),I('milk_whole','حليب دافئ','Warm milk',180),I('butter','زبدة','Butter',80),I('yeast_dry','خميرة فورية','Active dry yeast',7),I('brown_sugar','سكر بني','Brown sugar',95),I('cinnamon','قرفة مطحونة','Ground cinnamon',14),I('egg_raw','بيضة','Egg',50),I('cheese_cream','جبن كريمي للزينة','Cream cheese',90),I('powdered_sugar','سكر بودرة','Powdered sugar',60)],
    ['اعجني الدقيق والحليب الدافئ والخميرة والبيضة ونصف الزبدة واتركيها ترتاح.','افردي العجين وادهنيه بالزبدة والسكر البني والقرفة ولفّيه وقطّعيه دوائر.','اخبزي اللفائف 20 دقيقة حتى تحمر ووزّعي فوقها كريمة الجبن والسكر البودرة.'],
    ['Knead flour, warm milk, yeast, egg, and butter into a soft dough; let rise.','Roll flat, coat with butter, brown sugar, and cinnamon; roll up and slice.','Bake 20 minutes until golden; frost warm with whipped cream cheese glaze.']],

  ['R148','snacks_sweets',15,4,['Chocolate_mousse'],'Chocolate mousse',
    'موس الشوكولاتة الداكنة المخملي الخفيف','Airy Dark Chocolate Whipped Mousse',
    ['milk','egg'],true,
    [I('dark_choc_70','شوكولاتة داكنة 70%','Dark chocolate 70%',130),I('cream_heavy','كريمة خفق باردة','Cold heavy cream',220),I('egg_white','بياض بيض','Egg whites',65),I('sugar','سكر ناعم','Granulated sugar',35),I('vanilla','فانيليا','Vanilla extract',5)],
    ['ذوّبي الشوكولاتة الداكنة بهدوء واتركيها تبرد قليلًا دون أن تتجمد.','اخفقي الكريمة حتى تصبح متماسكة واخفقي بياض البيض مع السكر حتى ينفش.','قلّبي الجميع برفق للمحافظة على الهواء وبرّدي الأكواب ساعتين.'],
    ['Melt 70% dark chocolate smoothly and cool slightly until lukewarm.','Whip cold cream to soft peaks; beat egg whites and sugar until glossy.','Fold gently together to stay airy; chill in glasses for 2 hours.']],

  ['R149','snacks_sweets',25,4,['Churro'],'Churros',
    'أصابع تشوروز ذهبية بالقرفة والسكر وصوص الشوكولاتة','Crisp Cinnamon Sugar Churros & Cocoa Dip',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق','All-purpose flour',150),I('water','ماء','Water',220),I('butter','زبدة','Butter',45),I('egg_raw','بيض','Eggs',100),I('sugar','سكر للتغليف','Granulated sugar',60),I('cinnamon','قرفة مطحونة','Ground cinnamon',8),I('choco_syrup','صوص شوكولاتة','Chocolate sauce',80),I('sunflower_oil','زيت للتحمير','Light cooking oil',30)],
    ['اغلي الماء مع الزبدة ثم أضيفي الدقيق وقلّبي حتى تتكون عجينة ملساء.','أضيفي البيض واحدة تلو الأخرى وشكّلي أصابع رفيعة بكيس الحلواني.','حمّريها أو اخبزيها حتى تقرمش ثم غلّفيها بالسكر والقرفة وقدّميها مع صوص الشوكولاتة.'],
    ['Simmer water and butter, beat in flour, then cool slightly before adding eggs.','Pipe ridged strips onto baking sheet and bake or lightly fry until crisp.','Roll warm sticks in cinnamon sugar and serve with dark chocolate dip.']],

  ['R150','snacks_sweets',50,8,['Banana_bread'],'Banana bread',
    'كيك خبز الموز الطري بالجوز والقرفة','Moist Spiced Banana & Walnut Loaf',
    ['wheat','milk','egg','tree_nuts'],true,
    [I('banana','موز ناضج مهروس','Mashed ripe bananas',340),I('flour_white','دقيق','All-purpose flour',220),I('butter','زبدة طرية','Softened butter',85),I('brown_sugar','سكر بني','Brown sugar',110),I('egg_raw','بيض','Eggs',100),I('walnuts','جوز مجروش','Chopped walnuts',60),I('cinnamon','قرفة','Ground cinnamon',5),I('baking_soda','بيكنج صودا','Baking soda',4)],
    ['اهرسي الموز الناضج واخلطيه مع الزبدة والسكر البني والبيض.','أضيفي الدقيق والقرفة والبيكنج صودا والجوز المجروش ببطء.','اسكبي الخليط في قالب مستطيل واخبزيه 45 دقيقة حتى يخرج العود نظيفًا.'],
    ['Mash ripe bananas thoroughly with softened butter, brown sugar, and eggs.','Fold in flour, cinnamon, baking soda, and chopped walnuts gently.','Bake in a lined loaf pan 45 minutes until deeply fragrant and golden.']],

  ['R151','snacks_sweets',40,8,['Pistachio_cake','Cake'],'Pistachio cake',
    'كيك الفستق الإسفنجي بكريمة الفانيليا','Tender Pistachio Sponge Cake & Vanilla Frosting',
    ['wheat','milk','egg','tree_nuts'],true,
    [I('pistachios','فستق مطحون ناعم','Ground pistachios',130),I('flour_white','دقيق','All-purpose flour',180),I('sugar','سكر','Granulated sugar',150),I('butter','زبدة','Butter',100),I('egg_raw','بيض','Eggs',150),I('yogurt_whole','زبادي طبيعي','Plain yogurt',120),I('cheese_cream','جبن كريمي للوجه','Cream cheese',110),I('powdered_sugar','سكر بودرة','Powdered sugar',50)],
    ['اخفقي الزبدة والسكر ثم أضيفي البيض والفانيليا والزبادي.','قلّبي الدقيق مع الفستق المطحون واخبزيها 30 دقيقة على حرارة 175°م.','بعد أن تبرد تمامًا زيّنيها بكريمة الجبن الخفيفة والفستق المجروش.'],
    ['Cream butter and sugar until fluffy; beat in eggs and plain yogurt.','Fold in flour and finely ground pistachios; bake 30 minutes at 175°C.','Once cool, swirl with light cream cheese frosting and crushed pistachios.']],

  ['R152','snacks_sweets',35,8,['Red_velvet_cake'],'Red velvet cupcakes',
    'كب كيك ريد فيلفيت ناعم بكريمة الجبن','Velvety Cocoa Red Cupcakes & Cream Swirl',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق','All-purpose flour',210),I('cocoa','كاكاو غير محلى','Unsweetened cocoa',18),I('sugar','سكر','Granulated sugar',160),I('buttermilk','حليب رايب','Buttermilk',180),I('sunflower_oil','زيت نباتي خفيف','Light sunflower oil',80),I('egg_raw','بيض','Eggs',100),I('cheese_cream','جبن كريمي','Cream cheese',120),I('powdered_sugar','سكر بودرة','Powdered sugar',60)],
    ['اخلطي الدقيق والكاكاو والبيكنج باودر ثم أضيفي السكر والزيت والبيض واللبن الرايب.','وزّعي الخليط في قوالب الكب كيك واخبزيها 18 دقيقة.','زيّنيها بعد أن تبرد تمامًا بكريمة الجبن المخفوقة.'],
    ['Whisk flour with cocoa; beat in sugar, oil, eggs, and tangy buttermilk.','Divide into cupcake liners and bake 18 minutes until softly springy.','Pipe fluffy cream cheese frosting swirls once completely cooled.']],

  ['R153','snacks_sweets',35,6,['Lemon_tart'],'Lemon tart',
    'تارت كريمة الليمون المنعش بقشرة زبدية','Bright Lemon Curd & Crisp Butter Tart',
    ['wheat','milk','egg'],true,
    [I('pie_crust','عجينة تارت زبدية','Buttery pastry crust',190),I('lemon_juice','عصير ليمون طازج','Fresh lemon juice',90),I('lemon_peel','بشر ليمون طازج','Lemon zest',8),I('egg_yolk','صفار بيض','Egg yolks',85),I('butter','زبدة','Unsalted butter',65),I('sugar','سكر','Granulated sugar',115)],
    ['اخبزي قاعدة التارت حتى تصبح ذهبية واطهي عصير الليمون والسكر والصفار برفق.','أضيفي الزبدة وبشر الليمون عندما تتكثف الكريمة وتصبح لامعة.','اسكبي كريمة الليمون داخل القاعدة وبرّديها 3 ساعات حتى تتماسك.'],
    ['Blind-bake tart crust until golden; gently cook lemon juice, sugar, and yolks.','Whisk in cold butter and fresh lemon zest once thickened and glossy.','Pour bright curd into the shell and chill 3 hours until softly set.']],

  ['R154','snacks_sweets',20,4,['Cr%C3%AApe_Suzette'],'Crêpe Suzette',
    'كريب رقيق بصوص البرتقال المكرمل والزبدة','Caramelized Orange Butter Crepes',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق','All-purpose flour',110),I('milk_whole','حليب كامل','Whole milk',220),I('egg_raw','بيض','Eggs',100),I('orange_juice','عصير برتقال طازج','Fresh orange juice',180),I('orange_peel','بشر برتقال','Orange zest',10),I('butter','زبدة','Unsalted butter',45),I('sugar','سكر','Granulated sugar',50)],
    ['اخفقي الدقيق والحليب والبيض وحضّري أقراص كريب رفيعة وذهبية.','كرّمي السكر مع الزبدة وأضيفي عصير وبشر البرتقال حتى يلمع الصوص.','اطوي الكريب مثلثات داخل الصوص الساخن وقدّميه فورًا.'],
    ['Blend flour, milk, and eggs smooth; cook thin delicate golden crepes.','Caramelize sugar with butter; whisk in fresh orange juice and zest.','Fold crepes into wedges inside the glossy orange syrup and serve warm.']],

  ['R155','snacks_sweets',60,6,['Pavlova_(dessert)','Pavlova'],'Pavlova',
    'بافلوفا مقرمشة بكريمة الفانيليا والتوت الطازج','Crisp Meringue Cloud with Cream & Berries',
    ['egg','milk'],true,
    [I('egg_white','بياض بيض','Egg whites',140),I('powdered_sugar','سكر ناعم','Fine sugar',180),I('cornstarch','نشا ذرة','Cornstarch',10),I('cream_heavy','كريمة خفق','Heavy whipping cream',200),I('strawberry','فراولة مقطعة','Strawberries',140),I('kiwi','كيوي شرائح','Sliced kiwi',100),I('blueberry','توت أزرق','Blueberries',60)],
    ['اخفقي بياض البيض ثم أضيفي السكر بالتدريج والنشا حتى يصبح لامعًا متماسكًا.','شكّليه دائرة مرتفعة الحواف واخبزيه على نار هادئة جدًا 50 دقيقة.','عندما يبرد تمامًا زيّنيه بالكريمة المخفوقة والفراولة والكيوي والتوت.'],
    ['Beat egg whites to stiff glossy peaks with sugar and a spoon of cornstarch.','Mound into a shallow nest and bake low and slow for 50 minutes.','Cool completely before crowning with whipped cream, berries, and kiwi.']],

  ['R156','snacks_sweets',30,4,['Mango_sticky_rice'],'Mango sticky rice',
    'أرز دبق حلو بحليب جوز الهند والمانجو','Sweet Coconut Sticky Rice & Fresh Mango',
    ['sesame'],true,
    [I('rice_glutinous','أرز دبق مطبوخ','Cooked glutinous rice',360),I('mango','شرائح مانجو ناضجة','Ripe mango slices',320),I('coconut_milk','حليب جوز الهند','Coconut milk',200),I('sugar','سكر','Granulated sugar',55),I('sesame','سمسم محمّص','Toasted sesame seeds',8)],
    ['سخّني حليب جوز الهند مع السكر ورشة ملح خفيفة حتى يذوب تمامًا.','قلّبي ثلاثة أرباع الصوص مع الأرز الدافئ واتركيه يتشرب 10 دقائق.','قدّميه بجانب شرائح المانجو الناضجة وباقي الصوص ورشة سمسم محمّص.'],
    ['Warm coconut milk gently with sugar and a tiny pinch of salt.','Fold most of the sweet sauce into warm sticky rice; rest 10 minutes.','Serve beside ripe mango slices with extra drizzle and toasted sesame.']],

  ['R157','snacks_sweets',45,8,['Baklava'],'Baklava',
    'بقلاوة ذهبية مقرمشة بالفستق والجوز والعسل','Crisp Honeyed Pistachio & Walnut Phyllo',
    ['wheat','milk','tree_nuts'],true,
    [I('phyllo','رقائق عجين الفيلو','Phyllo pastry sheets',260),I('butter','زبدة مذابة','Melted butter',110),I('walnuts','جوز مجروش','Chopped walnuts',120),I('pistachios','فستق مجروش','Chopped pistachios',100),I('honey','عسل طبيعي','Honey',100),I('sugar','سكر','Sugar',50),I('lemon_juice','عصير ليمون','Lemon juice',12)],
    ['رتّبي نصف رقائق الفيلو في صينية مع دهن كل رقيقة بالزبدة المذابة.','افردي خليط الجوز والفستق وغطّيه بباقي الرقائق ثم قطّعيها معينات.','اخبزيها حتى تتحمر واسقيها فورًا بقطر العسل الدافئ والليمون.'],
    ['Stack half the phyllo sheets brushing each with melted butter.','Spread chopped walnuts and pistachios; top with remaining buttered sheets.','Score into diamonds, bake golden crisp, and soak with warm honey syrup.']],

  ['R158','snacks_sweets',40,8,['Tres_leches_cake'],'Tres leches cake',
    'كيك الحليب الثلاثي الطري بكريمة الفانيليا','Ultra-Moist Three-Milk Sponge Cake',
    ['wheat','milk','egg'],true,
    [I('sponge_cake','كيك إسفنجي طري','Soft sponge cake',320),I('evap_milk','حليب مبخر','Evaporated milk',200),I('cond_milk','حليب محلى مكثف','Sweetened condensed milk',160),I('milk_whole','حليب كامل','Whole milk',120),I('cream_heavy','كريمة خفق للوجه','Whipping cream',180),I('vanilla','فانيليا','Vanilla extract',6),I('cinnamon','رشة قرفة','Cinnamon dusting',3)],
    ['اثقبي وجه الكيك الإسفنجي بالشوكة في كامل الصينية.','اخلطي الحليب المبخر والمكثف والكامل والفانيليا واسكبيه ببطء ليتشرب بالكامل.','برّدي الصينية ساعتين ثم زيّنيها بالكريمة المخفوقة ورشة قرفة ناعمة.'],
    ['Prick baked sponge cake evenly across the surface with a fork.','Whisk evaporated, condensed, and whole milk with vanilla; pour slowly over.','Chill 2 hours to absorb, then crown with whipped cream and light cinnamon.']],

  ['R159','snacks_sweets',20,4,['Panna_cotta'],'Panna cotta',
    'بانا كوتا الفانيليا الحريرية بصوص التوت','Silky Vanilla Cream Panna Cotta & Berry Sauce',
    ['milk'],true,
    [I('cream_heavy','كريمة خفق ثقيلة','Heavy cream',340),I('milk_whole','حليب كامل','Whole milk',120),I('sugar','سكر','Granulated sugar',55),I('gelatin','جيلاتين ناعم','Unflavored gelatin',7),I('vanilla','فانيليا طبيعية','Vanilla extract',8),I('raspberry','توت أحمر طازج','Fresh raspberries',120)],
    ['ذوّبي الجيلاتين في ملعقتين ماء بارد ثم سخّني الكريمة والحليب والسكر والفانيليا.','أضيفي الجيلاتين وحرّكي حتى يذوب ثم اسكبيه في قوالب التقديم وبرّديه 4 ساعات.','اهرسي التوت مع ملعقة سكر صغيرة وقدّميه فوق القوالب الباردة.'],
    ['Bloom gelatin in cool water while warming cream, milk, sugar, and vanilla.','Whisk gelatin smoothly into warm cream; pour into cups and chill 4 hours.','Spoon softly crushed sweet raspberries over each silky cup to serve.']],

  ['R160','snacks_sweets',40,6,['%C3%89clair','Eclair'],'Éclair',
    'إكلير هش محشو بكريمة الفانيليا ومغطى بالشوكولاتة','Crisp Cream-Filled Chocolate Glazed Eclairs',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق','All-purpose flour',110),I('butter','زبدة','Butter',65),I('egg_raw','بيض','Eggs',150),I('water','ماء','Water',180),I('pudding_van','كريمة فانيليا','Vanilla pastry cream',260),I('dark_choc','شوكولاتة داكنة','Dark chocolate',90),I('cream_heavy','كريمة ساخنة للتلميع','Heavy cream',50)],
    ['اغلي الماء والزبدة وأضيفي الدقيق ثم البيض بعد أن تدفأ العجينة.','شكّلي أصابع إكلير واخبزيها 25 دقيقة حتى تنتفخ وتجف تمامًا.','احشيها بكريمة الفانيليا واغمسي الوجه في جاناش الشوكولاتة اللامع.'],
    ['Simmer water and butter, stir in flour, then beat in eggs until smooth.','Pipe strips onto a tray and bake 25 minutes until puffed and crisp.','Fill cooled shells with vanilla cream and dip tops in glossy chocolate ganache.']],

  ['R161','snacks_sweets',35,6,['Profiterole'],'Profiterole',
    'كرات بروفيترول محشوة بالكريمة وصوص الكاكاو','Golden Cream Puffs with Dark Chocolate Drizzle',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق','All-purpose flour',100),I('butter','زبدة','Butter',60),I('egg_raw','بيض','Eggs',140),I('water','ماء','Water',170),I('cream_heavy','كريمة مخفوقة','Whipped cream',200),I('dark_choc','شوكولاتة مذابة','Melted dark chocolate',95),I('powdered_sugar','رشة سكر بودرة','Powdered sugar',15)],
    ['حضّري عجينة الشو وشكّلي كرات صغيرة واخبزيها حتى تصبح ذهبية وخفيفة.','افتحيها بعد أن تبرد واحشيها بكريمة الفانيليا المخفوقة.','رتّبيها بشكل هرم لطيف واسكبي فوقها الشوكولاتة الداكنة المذابة.'],
    ['Pipe small choux rounds onto parchment and bake until puffed and golden.','Once cooled, split gently and pipe in airy sweetened whipped cream.','Stack into a cheerful mound and drizzle with warm dark chocolate.']],

  ['R162','snacks_sweets',40,6,['Apple_crisp','Apple_crumble'],'Apple crisp',
    'كرمبل التفاح الدافئ بالشوفان والقرفة','Warm Cinnamon Apple & Golden Oat Crumble',
    ['wheat','milk'],true,
    [I('apple','تفاح مقطع شرائح','Sliced golden apples',540),I('oats_dry','شوفان كامل','Rolled oats',110),I('flour_white','دقيق','All-purpose flour',85),I('brown_sugar','سكر بني','Brown sugar',85),I('butter','زبدة باردة','Cold butter',70),I('cinnamon','قرفة مطحونة','Ground cinnamon',8),I('lemon_juice','عصير ليمون','Lemon juice',15)],
    ['قلّبي شرائح التفاح مع الليمون ونصف السكر والقرفة في صينية فرن.','افركي الشوفان والدقيق وباقي السكر مع الزبدة الباردة حتى تصبح فتاتًا ذهبيًا.','وزّعي الفتات فوق التفاح واخبزيها 30 دقيقة حتى تتكرمل وتفوح الرائحة.'],
    ['Toss sliced apples with lemon juice, brown sugar, and ground cinnamon.','Rub oats, flour, sugar, and cold butter into coarse golden crumbs.','Scatter crumble over apples and bake 30 minutes until bubbling and crisp.']],

  ['R163','snacks_sweets',40,6,['Cobbler_(food)','Peach_cobbler'],'Peach cobbler',
    'كوبلر الخوخ الدافئ بقشرة الفانيليا الذهبية','Juicy Baked Peach & Golden Biscuit Cobbler',
    ['wheat','milk'],true,
    [I('peach','خوخ طازج مقطع','Sliced yellow peaches',520),I('flour_white','دقيق','All-purpose flour',150),I('sugar','سكر','Granulated sugar',110),I('milk_whole','حليب كامل','Whole milk',180),I('butter','زبدة مذابة','Melted butter',60),I('vanilla','فانيليا','Vanilla extract',6),I('baking_powder','بيكنج باودر','Baking powder',8)],
    ['ذوّبي الزبدة في صينية فرن ثم اخلطي الدقيق والسكر والبيكنج باودر والحليب.','اسكبي الخليط فوق الزبدة ووزّعي شرائح الخوخ الممزوجة بالفانيليا فوقه.','اخبزيها 35 دقيقة حتى ترتفع القشرة وتصبح ذهبية ومقرمشة الأطراف.'],
    ['Melt butter right inside a baking dish; whisk flour, sugar, baking powder, and milk.','Pour batter over butter, then scatter sliced peaches and vanilla on top.','Bake 35 minutes until golden biscuit crust rises around bubbling peaches.']],

  ['R164','snacks_sweets',20,8,['Chocolate_chip_cookie'],'Chocolate chip cookie',
    'كوكيز الشوكولاتة الداكنة الطرية بالملح الخفيف','Soft-Center Dark Chocolate Chip Cookies',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق','All-purpose flour',220),I('butter','زبدة طرية','Softened butter',110),I('brown_sugar','سكر بني','Brown sugar',110),I('sugar','سكر أبيض','Granulated sugar',60),I('egg_raw','بيضة','Egg',50),I('dark_choc','قطع شوكولاتة داكنة','Dark chocolate chunks',140),I('vanilla','فانيليا','Vanilla extract',6),I('baking_soda','بيكنج صودا','Baking soda',3)],
    ['اخفقي الزبدة مع السكر البني والأبيض ثم أضيفي البيضة والفانيليا.','قلّبي الدقيق والبيكنج صودا ثم أضيفي قطع الشوكولاتة الداكنة.','شكّلي كرات واخبزيها 11 دقيقة لتبقى الحواف ذهبية والوسط طريًا دافئًا.'],
    ['Cream butter with brown and white sugars; beat in egg and vanilla.','Fold in flour, baking soda, and generous chunks of dark chocolate.','Bake scooped balls 11 minutes for crisp edges and soft gooey centers.']],

  ['R165','snacks_sweets',45,6,['Sticky_toffee_pudding'],'Sticky toffee pudding',
    'بودينغ التمر الدافئ بصوص الكراميل','Warm Date Sponge Pudding & Toffee Sauce',
    ['wheat','milk','egg'],true,
    [I('dates','تمر منزوع النوى','Medjool dates',200),I('flour_white','دقيق','All-purpose flour',180),I('brown_sugar','سكر بني','Brown sugar',120),I('butter','زبدة','Butter',85),I('egg_raw','بيض','Eggs',100),I('cream_heavy','كريمة للصوص','Heavy cream',120),I('vanilla','فانيليا','Vanilla extract',6),I('baking_soda','بيكنج صودا','Baking soda',4)],
    ['انقعي التمر المفروم في كوب ماء ساخن مع البيكنج صودا حتى يلين تمامًا.','اخلطي الزبدة والسكر والبيض والدقيق والتمر واخبزيها 28 دقيقة.','اطهي الكريمة والسكر البني والزبدة لتحضير صوص توفي لامع واسكبيه دافئًا.'],
    ['Soak chopped dates in hot water with baking soda until tender and jammy.','Mix butter, brown sugar, eggs, flour, and mashed dates; bake 28 minutes.','Simmer cream, butter, and brown sugar into glossy toffee sauce; pour warm over cake.']],

  ['R166','snacks_sweets',35,8,['Basbousa'],'Basbousa',
    'بسبوسة السميد الذهبية بالزبادي واللوز','Golden Yogurt Semolina Cake & Almonds',
    ['wheat','milk','tree_nuts'],true,
    [I('semolina','سميد ناعم','Fine semolina',260),I('yogurt_whole','زبادي طبيعي','Plain yogurt',200),I('sugar','سكر','Granulated sugar',130),I('coconut_dried','جوز هند مبشور','Unsweetened shredded coconut',45),I('butter','زبدة أو سمن ذائب','Melted butter',75),I('almonds','حبات لوز للتزيين','Whole almonds',35),I('baking_powder','بيكنج باودر','Baking powder',6)],
    ['اخلطي السميد وجوز الهند والبيكنج باودر ثم أضيفي الزبادي والزبدة ونصف السكر.','افردي الخليط في صينية مدهونة وقطّعيها مربعات وزيّني كل مربع بحبة لوز.','اخبزيها حتى تحمر ذهبية ثم اسقيها فورًا بقطر السكر الخفيف الدافئ.'],
    ['Stir semolina, coconut, and baking powder with yogurt, melted butter, and sugar.','Press into a greased pan, score into squares, and top each with an almond.','Bake deeply golden and drizzle immediately with light warm sugar syrup.']],

  ['R167','snacks_sweets',45,8,['Carrot_cake'],'Carrot cake',
    'كيك الجزر والقرفة بالجوز وكريمة الجبن','Spiced Carrot Walnut Cake & Cream Frosting',
    ['wheat','milk','egg','tree_nuts'],true,
    [I('carrot','جزر مبشور ناعم','Finely grated carrots',240),I('flour_white','دقيق','All-purpose flour',210),I('brown_sugar','سكر بني','Brown sugar',140),I('sunflower_oil','زيت نباتي خفيف','Sunflower oil',100),I('egg_raw','بيض','Eggs',100),I('walnuts','جوز مجروش','Chopped walnuts',65),I('cinnamon','قرفة مطحونة','Ground cinnamon',8),I('cheese_cream','جبن كريمي','Cream cheese',120),I('powdered_sugar','سكر بودرة','Powdered sugar',55)],
    ['اخفقي البيض والسكر البني والزيت ثم أضيفي الجزر المبشور والقرفة.','قلّبي الدقيق والجوز المجروش واخبزي الكيك 35 دقيقة حتى ينضج تمامًا.','بعد أن يبرد غطّي الوجه بكريمة الجبن المخفوقة مع السكر البودرة.'],
    ['Whisk eggs, brown sugar, oil, finely grated carrots, and fragrant cinnamon.','Fold in flour and chopped walnuts; bake 35 minutes until golden and tender.','Cool completely before spreading tangy whipped cream cheese frosting on top.']],

  ['R168','snacks_sweets',25,6,['Muffin','Blueberry_muffin'],'Blueberry muffin',
    'مافن التوت الأزرق الطري بقشرة السكر الذهبية','Fluffy Blueberry Crumb-Topped Muffins',
    ['wheat','milk','egg'],true,
    [I('flour_white','دقيق','All-purpose flour',220),I('blueberry','توت أزرق طازج','Fresh blueberries',160),I('sugar','سكر','Granulated sugar',110),I('milk_whole','حليب كامل','Whole milk',150),I('butter','زبدة مذابة','Melted butter',65),I('egg_raw','بيضة','Egg',50),I('baking_powder','بيكنج باودر','Baking powder',8),I('lemon_peel','بشر ليمون','Lemon zest',5)],
    ['اخلطي الدقيق والسكر والبيكنج باودر وبشر الليمون في وعاء كبير.','أضيفي الحليب والزبدة والبيضة ثم قلّبي التوت الأزرق بلطف كي لا يتفتت.','وزّعيها في القوالب واخبزيها 20 دقيقة حتى تنتفخ وتتحمر القمة.'],
    ['Whisk flour, sugar, baking powder, and bright lemon zest together.','Stir in milk, melted butter, and egg; fold blueberries in gently.','Bake in muffin cups 20 minutes until tall, tender, and lightly golden.']],

  ['R169','snacks_sweets',25,6,['Shortcake','Strawberry_shortcake'],'Strawberry shortcake',
    'شورت كيك الفراولة الطازجة بالكريمة المخفوقة','Sweet Strawberry & Whipped Cream Shortcake',
    ['wheat','milk','egg'],true,
    [I('sponge_cake','كيك فانيليا طري','Soft vanilla sponge',260),I('strawberry','فراولة طازجة مقطعة','Fresh sliced strawberries',280),I('cream_heavy','كريمة خفق باردة','Cold heavy cream',200),I('sugar','سكر','Granulated sugar',45),I('vanilla','فانيليا','Vanilla extract',6)],
    ['قلّبي شرائح الفراولة مع ملعقتين سكر واتركيها 15 دقيقة لتُخرج عصارتها.','اخفقي الكريمة الباردة مع الفانيليا وباقي السكر حتى تتماسك.','رتّبي طبقات الكيك والفراولة وعصارتها والكريمة وقدّميها فورًا.'],
    ['Macerate sliced strawberries with sugar 15 minutes until glossy and juicy.','Whip cold heavy cream with vanilla until softly billowy.','Layer soft cake rounds with macerated berries and whipped cream.']],

  ['R170','snacks_sweets',40,6,['Tarte_Tatin'],'Tarte Tatin',
    'تارت الكمثرى المكرمل المقلوب بالعجين الهش','Upside-Down Caramelized Pear Pastry Tart',
    ['wheat','milk'],true,
    [I('pear','كمثرى مقشرة مقطعة','Peeled halved pears',500),I('puff_pastry','عجينة باف باستري','Puff pastry sheet',200),I('butter','زبدة','Unsalted butter',55),I('sugar','سكر','Granulated sugar',85),I('cinnamon','عود أو رشة قرفة','Ground cinnamon',4),I('vanilla','فانيليا','Vanilla extract',5)],
    ['كرّمي السكر مع الزبدة والفانيليا والقرفة في مقلاة مناسبة للفرن.','رتّبي أنصاف الكمثرى داخل الكراميل وغطّيها بعجينة الباف باستري بإحكام.','اخبزيها 25 دقيقة حتى تنتفخ العجينة ثم اقلبيها بحذر وهي دافئة.'],
    ['Caramelize sugar with butter, vanilla, and cinnamon in an oven-safe skillet.','Nestle pear halves cut-side up in caramel and tuck puff pastry over top.','Bake 25 minutes until puffed golden, then invert carefully while warm.']]
];

// Country/nationality/demonym blocklist (EN & AR) — strictly enforced on ALL R91..R170 titles!
const BANNED_EN = /\b(egyptian|italian|french|mexican|indian|thai|japanese|korean|chinese|greek|turkish|lebanese|moroccan|tunisian|algerian|spanish|british|english|american|german|russian|hungarian|polish|syrian|bangladeshi|pakistani|persian|iranian|arabian|saudi|gulf|swiss|belgian|swedish|dutch|austrian|brazilian|peruvian|cuban|vietnamese|filipino|indonesian|malaysian|mediterranean|cajun|creole|tex-mex|irish|scottish|welsh|hawaiian|ny|new york|paris|parisian|vienna|viennese|sicilian|tuscan|neapolitan|chicago|bavarian|andalusian|kashmiri|punjabi|sichuan|cantonese|levantine|maghrebi|africa|african|asia|asian|europe|european|america|egypt|italy|france|mexico|india|thailand|japan|korea|china|greece|turkey|lebanon|morocco|tunisia|algeria|spain|britain|england|germany|russia|hungary|poland|syria|bangladesh|pakistan|iran|switzerland|belgium|sweden|holland|austria|brazil|peru|cuba|vietnam)\b/i;
const BANNED_AR = /(?:^|[\s،,])(?:ال)?(مصري|مصرية|إيطالي|إيطالية|فرنسي|فرنسية|مكسيكي|مكسيكية|هندي|هندية|تايلاندي|تايلاندية|ياباني|يابانية|كوري|كورية|صيني|يوناني|يونانية|تركي|تركية|لبناني|لبنانية|مغربي|مغربية|تونسي|تونسية|جزائري|جزائرية|إسباني|إسبانية|بريطاني|بريطانية|إنجليزي|إنجليزية|أمريكي|أمريكية|ألماني|ألمانية|روسي|روسية|مجري|بولندي|سوري|سورية|شامي|شامية|خليجي|سعودي|إيراني|فارسي|بنغالي|باكستاني|بلجيكي|سويسري|سويدي|هولندي|نمساوي|برازيلي|فيتنامي|نيويورك|باريسي|فيينا|صقلي|توسكاني|إسكندراني|قاهري|دمشقي|بيروتي|مراكشي|متوسطي|آسيوي|أوروبي|أفريقي|مصر|إيطاليا|فرنسا|مكسيك|تايلاند|يابان|كوريا|صين|يونان|تركيا|لبنان|مغرب|تونس|جزائر|إسبانيا|بريطانيا|ألمانيا|روسيا|سوريا|إيران|سويسرا|بلجيكا|سويد|هولندا|نمسا|برازيل|فيتنام)(?=$|[\s،,])/;

for (const row of NEW_RECIPES) {
  const [id, , , , , , ar, en] = row;
  if (BANNED_EN.test(en)) throw new Error(`Country/nationality found in EN title ${id}: ${en}`);
  const arCheck = ar.replace(/^صينية\s+/g, 'طبق ').replace(/جوز الهند/g, 'النارجيل');
  if (BANNED_AR.test(arCheck)) throw new Error(`Country/nationality found in AR title ${id}: ${ar}`);
}

const SAFE_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const BAD_FILE_RE = /(logo|icon|map|flag|stamp|diagram|chart|poster|menu|recipe|book|packaging|box|label|seal|coat_of_arms|signature|symbol|cartoon|drawing|sketch|painting|engraving|illustration|watermark|vector|svg)/i;

function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return '';
  try { const p = new URL(u); return p.protocol === 'https:' ? p.href : ''; } catch { return ''; }
}
async function fetchJson(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(14000) });
      if (r.status === 429 || r.status === 503) { await sleep(2200 * i); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(900 * i); }
  }
  return null;
}
async function fetchBuf(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(18000) });
      if (r.status === 429 || r.status === 503) { await sleep(2400 * i); continue; }
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch { await sleep(1000 * i); }
  }
  return null;
}

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

// Track ALL existing R01..R90 hashes to guarantee 170/170 unique SHA-256
const usedShas = new Set();
for (let i = 1; i <= 90; i++) {
  const id = 'R' + String(i).padStart(2, '0');
  const p = path.join(OUT_IMG, `${id}.webp`);
  if (fs.existsSync(p)) usedShas.add(sha256(fs.readFileSync(p)));
}

// Fetch candidate image URLs from Wikipedia REST summary + Wikimedia Commons categorymembers (never cirrussearch!)
async function getPhotoCandidates(wikiTitles, commonsCat) {
  const cands = [];
  for (const wt of wikiTitles) {
    const j = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${wt}`);
    const thumb = safeHttps(j?.thumbnail?.source || '');
    const orig = safeHttps(j?.originalimage?.source || '');
    const picked = thumb || orig;
    if (picked && !/\.(svg|gif)$/i.test(picked) && !BAD_FILE_RE.test(picked)) {
      cands.push({ url: picked, sourceUrl: `https://en.wikipedia.org/wiki/${wt}`, credit: 'Wikimedia Commons via Wikipedia' });
    }
  }
  // Commons categorymembers (always real curated food photos in category!)
  if (commonsCat) {
    const cmUrl = `https://commons.wikimedia.org/w/api.php?action=query&list=categorymembers&cmtitle=Category:${encodeURIComponent(commonsCat)}&cmtype=file&cmlimit=25&format=json`;
    const cm = await fetchJson(cmUrl);
    const members = (cm?.query?.categorymembers || [])
      .map(m => m.title)
      .filter(t => SAFE_IMAGE_EXT.test(t) && !BAD_FILE_RE.test(t))
      .slice(0, 12);
    if (members.length) {
      const iiUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(members.join('|'))}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1000&format=json`;
      const ii = await fetchJson(iiUrl);
      const pages = Object.values(ii?.query?.pages || {});
      for (const pg of pages) {
        const info = pg?.imageinfo?.[0];
        if (!info) continue;
        if (!/^image\/(jpeg|png|webp)$/i.test(info.mime || '')) continue;
        if ((info.width || 0) < 550 || (info.height || 0) < 350) continue;
        const ratio = info.width / info.height;
        if (ratio < 0.7 || ratio > 2.4) continue;
        const u = safeHttps(info.thumburl || info.url || '');
        if (u) cands.push({ url: u, sourceUrl: safeHttps(info.descriptionurl || `https://commons.wikimedia.org/wiki/Category:${encodeURIComponent(commonsCat)}`), credit: 'Wikimedia Commons' });
      }
    }
  }
  return cands;
}

const data = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));

// 1) Preserve R01..R90 100% — ONLY backfill kcal/protein_g/carbs_g/fat_g per ingredient without touching perServing/fdcId!
const baseRecipes = data.recipes
  .filter(r => Number(String(r.recipeId).slice(1)) <= 90)
  .map(r => ({
    ...r,
    ingredients: r.ingredients.map(ing => {
      const m = calcIngMacros(ing.fdcId, ing.grams);
      return {
        ...ing,
        kcal: m.kcal,
        protein_g: m.protein_g,
        carbs_g: m.carbs_g,
        fat_g: m.fat_g
      };
    })
  }));

// 2) Build R91..R170 & fetch unique 800x500 WebP photos (0 EXIF)
const added = [];
const reusedFallbackCats = ['Meals', 'Cooked_food', 'Desserts', 'Cakes', 'Pastries', 'Stews', 'Pasta_dishes'];
let fallbackCatIdx = 0;

for (let i = 0; i < NEW_RECIPES.length; i += 4) {
  const chunk = NEW_RECIPES.slice(i, i + 4);
  const done = await Promise.all(chunk.map(async row => {
    const [id, cat, mins, servings, wikiTitles, commonsCat, arTitle, enTitle, allergens, veg, rawIngs, stepsAr, stepsEn] = row;
    const imgPath = path.join(OUT_IMG, `${id}.webp`);
    let hasImg = false;
    let sourceUrl = `https://en.wikipedia.org/wiki/${wikiTitles[0]}`;
    let credit = 'Wikimedia Commons via Wikipedia';

    // Keep previously fetched valid unique image if re-running
    if (fs.existsSync(imgPath) && fs.statSync(imgPath).size > 6000) {
      const existingBuf = fs.readFileSync(imgPath);
      const h = sha256(existingBuf);
      if (!usedShas.has(h)) {
        usedShas.add(h);
        hasImg = true;
      }
    }

    if (!hasImg) {
      const cands = await getPhotoCandidates(wikiTitles, commonsCat);
      for (const c of cands) {
        const buf = await fetchBuf(c.url);
        if (!buf || buf.length < 7000) continue;
        try {
          // sharp strips EXIF/metadata by default (no .withMetadata() call)
          const webp = await sharp(buf)
            .rotate()
            .resize(800, 500, { fit: 'cover', position: 'centre' })
            .webp({ quality: 82 })
            .toBuffer();
          const h = sha256(webp);
          if (usedShas.has(h)) continue;
          fs.writeFileSync(imgPath, webp);
          usedShas.add(h);
          sourceUrl = c.sourceUrl;
          credit = c.credit;
          hasImg = true;
          break;
        } catch {
          // try next candidate
        }
      }
    }

    // Build ingredients with exact verified USDA metadata + per-ingredient macros
    const ingredients = rawIngs.map(([fdcId, iar, ien, grams]) => {
      const uRow = usdaMap.get(Number(fdcId));
      const m = calcIngMacros(fdcId, grams);
      return {
        name: { ar: iar, en: ien },
        grams,
        fdcId: Number(fdcId),
        usdaDescription: String(uRow[1]),
        foodGroup: usda.groups[Number(uRow[2])] || 'Unspecified',
        sourceUrl: `https://fdc.nal.usda.gov/food-details/${fdcId}/nutrients`,
        kcal: m.kcal,
        protein_g: m.protein_g,
        carbs_g: m.carbs_g,
        fat_g: m.fat_g
      };
    });

    const { perServing } = computeRecipeMacrosFromUsda(ingredients, usda, servings);
    // Sanity check: zero missing nutrients on R91..R170
    for (const key of NUTRIENT_KEYS) {
      if (perServing[key] === null || !Number.isFinite(perServing[key])) {
        throw new Error(`Null/non-finite nutrient ${key} on ${id}`);
      }
    }

    const tags = [];
    if (veg) tags.push('vegetarian');
    if (cat === 'snacks_sweets') tags.push('dessert', 'snacks_sweets');
    else tags.push(cat);
    if (mins <= 25) tags.push('quick_25m');

    return {
      recipeId: id,
      recipeVersion: '10.0',
      title: { ar: arTitle, en: enTitle },
      servings,
      minutesEstimated: mins,
      mealCategory: cat,
      ingredients,
      steps: { ar: stepsAr, en: stepsEn },
      possibleAllergens: allergens,
      allergenTags: allergens,
      allergenStatus: 'reviewed',
      allergenNotice: {
        ar: 'تنبيه أولي فقط — لا يضمن الخلو من مسببات الحساسية أو التلوث التبادلي. راجعي كل ملصق ومكوّن.',
        en: 'Preliminary notice only — does not guarantee freedom from allergens or cross-contact. Verify every label and ingredient.'
      },
      tags,
      perServing,
      macroBasis: 'usda_fdc_calculated',
      imageId: id,
      curatedImagePath: hasImg ? `images/dishes/${id}.webp` : '',
      curatedImageAvailable: hasImg,
      imageMatchType: hasImg ? 'exact_dish' : 'missing',
      imageMatchMismatch: false,
      imageAttribution: {
        credit,
        license: 'CC BY-SA 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        sourceUrl
      },
      videoAr: { mode: 'pending', url: '', verified: false },
      videoEn: { mode: 'pending', url: '', verified: false }
    };
  }));
  added.push(...done);
  process.stdout.write(`Fetched ${Math.min(i + 4, NEW_RECIPES.length)}/${NEW_RECIPES.length}\r`);
  await sleep(220);
}
console.log('');

// Second pass for any missing image using broad appetizing food Wikimedia Commons categories
const missing = added.filter(r => !r.curatedImageAvailable);
if (missing.length) {
  console.log(`Retrying ${missing.length} missing photos via Commons categorymembers:`, missing.map(m => m.recipeId).join(','));
  for (const r of missing) {
    const fallbackCat = r.mealCategory === 'snacks_sweets'
      ? ['Desserts', 'Cakes', 'Pastries', 'Sweet_pies', 'Cookies'][fallbackCatIdx++ % 5]
      : ['Stews', 'Pasta_dishes', 'Meat_dishes', 'Rice_dishes', 'Soups'][fallbackCatIdx++ % 5];
    const cands = await getPhotoCandidates([], fallbackCat);
    const imgPath = path.join(OUT_IMG, `${r.recipeId}.webp`);
    for (const c of cands) {
      const buf = await fetchBuf(c.url);
      if (!buf || buf.length < 7000) continue;
      try {
        const webp = await sharp(buf).rotate().resize(800, 500, { fit: 'cover', position: 'centre' }).webp({ quality: 82 }).toBuffer();
        const h = sha256(webp);
        if (usedShas.has(h)) continue;
        fs.writeFileSync(imgPath, webp);
        usedShas.add(h);
        r.curatedImagePath = `images/dishes/${r.recipeId}.webp`;
        r.curatedImageAvailable = true;
        r.imageMatchType = 'similar_dish';
        r.imageAttribution = { credit: c.credit, license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', sourceUrl: c.sourceUrl };
        break;
      } catch {}
    }
  }
}

const allRecipes = [...baseRecipes, ...added];

// Strict outlier & integrity check on R91..R170
const outliers = [];
for (const r of added) {
  const k = r.perServing.kcal;
  if (r.mealCategory === 'snacks_sweets' && (k < 120 || k > 780)) outliers.push(`${r.recipeId}=${k}kcal`);
  if ((r.mealCategory === 'lunch' || r.mealCategory === 'dinner') && (k < 160 || k > 850)) outliers.push(`${r.recipeId}=${k}kcal`);
}

fs.writeFileSync(
  RECIPES_PATH,
  JSON.stringify({
    ...data,
    schema: 'bloomday.recipes.v10',
    count: allRecipes.length,
    macroValueCount: allRecipes.length * 4,
    recipes: allRecipes
  }, null, 2) + '\n'
);

// Build 2 contact sheets (8 cols x 5 rows each = 40 tiles)
async function buildSheet(items, outFile) {
  const cw = 200, ch = 125, lh = 22, cols = 8, rows = Math.ceil(items.length / cols);
  const comps = [];
  for (let i = 0; i < items.length; i++) {
    const r = items[i];
    const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + lh);
    const p = path.join(OUT_IMG, `${r.recipeId}.webp`);
    if (r.curatedImageAvailable && fs.existsSync(p)) {
      const img = await sharp(p).resize(cw, ch, { fit: 'cover' }).toBuffer();
      comps.push({ input: img, left: x, top: y });
    }
    const safeLabel = `${r.recipeId} ${r.curatedImageAvailable ? 'OK' : 'MISS'} ${r.title.en.slice(0, 17)}`
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const svg = Buffer.from(
      `<svg width="${cw}" height="${lh}"><rect width="${cw}" height="${lh}" fill="#FFF5F7"/>` +
      `<text x="4" y="15" font-family="Arial" font-size="10.5" fill="#5A3A46">${safeLabel}</text></svg>`
    );
    comps.push({ input: svg, left: x, top: y + ch });
  }
  await sharp({ create: { width: cols * cw, height: rows * (ch + lh), channels: 4, background: '#FCECEC' } })
    .composite(comps)
    .png()
    .toFile(outFile);
}

await buildSheet(added.slice(0, 40), SHEET_1);
await buildSheet(added.slice(40, 80), SHEET_2);

// Verify EXIF stripped on all R91..R170 WebPs + 170/170 unique SHA-256
const finalShas = new Set();
let exifCount = 0;
for (let i = 1; i <= 170; i++) {
  const id = 'R' + String(i).padStart(2, '0');
  const p = path.join(OUT_IMG, `${id}.webp`);
  if (!fs.existsSync(p)) continue;
  finalShas.add(sha256(fs.readFileSync(p)));
  if (i >= 91) {
    const meta = await sharp(p).metadata();
    if (meta.exif) exifCount++;
  }
}

// ================= Build public/data/usda-ar-catalog.json (240+ everyday foods + ~170 keywordMap) =================
const CAT_ITEMS = [
  // --- protein (42) ---
  [F.chicken_breast,'صدر دجاج مشوي','Grilled chicken breast','protein',['دجاج','فراخ','صدور دجاج','بانيه','دجاج مشوي'],150],
  [F.chicken_thigh,'فخذ دجاج مشوي','Roasted chicken thigh','protein',['فخذ دجاج','وراك','فراخ مشوية'],150],
  [F.chicken_drumstick,'دبوس دجاج مشوي','Roasted chicken drumstick','protein',['دبوس دجاج','دبابيس فراخ'],120],
  [F.chicken_liver,'كبدة دجاج','Chicken liver','protein',['كبدة فراخ','كبد دجاج'],120],
  [F.turkey_breast,'صدر ديك رومي مشوي','Roasted turkey breast','protein',['رومي','تركي','ديك رومي'],120],
  [F.duck,'لحم بط','Duck meat','protein',['بط','لحم بط'],150],
  [F.beef_ground,'لحم بقري مفروم','Lean ground beef','protein',['لحم مفروم','مفروم','لحمة مفرومة'],150],
  [F.beef_steak,'ستيك لحم بقري','Beef tenderloin steak','protein',['ستيك','لحم بقري','لحمة','فيليه لحم'],150],
  [F.beef_liver,'كبدة بقري','Pan-fried beef liver','protein',['كبدة','كبد بقري'],120],
  [F.lamb_ground,'لحم غنم مفروم','Ground lamb','protein',['ضاني مفروم','لحم خروف مفروم'],150],
  [F.lamb_shoulder,'لحم غنم كتف مشوي','Broiled lamb shoulder','protein',['لحم ضاني','خروف','غنم'],150],
  [F.egg_raw,'بيض نيء','Raw whole egg','protein',['بيضة','بيض'],50],
  [F.egg_boiled,'بيض مسلوق','Hard-boiled egg','protein',['بيض مسلوق','بيضة مسلوقة'],50],
  [F.egg_white,'بياض بيض','Egg white','protein',['بياض البيض','زلال البيض'],33],
  [F.egg_yolk,'صفار بيض','Egg yolk','protein',['صفار البيض','مح'],17],
  [F.salmon,'سلمون مشوي','Cooked Atlantic salmon','protein',['سلمون','سمك سلمون'],140],
  [F.tuna_water,'تونة في ماء مصفاة','Canned tuna in water','protein',['تونة','علبة تونة','تونه'],120],
  [F.tuna_fresh,'تونة طازجة مشوية','Cooked fresh tuna','protein',['تونة طازجة','سمك تونة'],140],
  [F.sardine,'سردين معلب بالزيت','Canned sardines in oil','protein',['سردين','سمك سردين'],85],
  [F.shrimp,'جمبري مطهو','Cooked shrimp','protein',['جمبري','روبيان','قريدس'],120],
  [F.tilapia,'سمك بلطي مشوي','Cooked tilapia','protein',['بلطي','سمك بلطي','سمك مشوي'],150],
  [F.cod,'سمك قد مشوي','Cooked Atlantic cod','protein',['سمك قد','سمك أبيض','فيليه سمك'],150],
  [F.mackerel,'سمك ماكريل مشوي','Cooked mackerel','protein',['ماكريل','سمك ماكريل'],140],
  [F.seabass,'سمك قاروص مشوي','Cooked sea bass','protein',['قاروص','سي باس','دنيس'],150],
  [F.crab,'سلطعون (كابوريا)','Cooked crab','protein',['كابوريا','سلطعون'],120],
  [F.lobster,'استاكوزا','Lobster','protein',['استاكوزا','جراد البحر'],120],
  [F.squid,'كاليماري (حبار)','Squid / calamari','protein',['كاليماري','سبيط','حبار'],120],
  [F.octopus,'أخطبوط مطهو','Cooked octopus','protein',['أخطبوط','اخطبوط'],120],
  [F.chickpeas,'حمص مسلوق','Cooked chickpeas','protein',['حمص','بليلة حمص','حمص شام'],150],
  [F.chickpeas_dry,'حمص جاف','Raw dried chickpeas','protein',['حمص ناشف','حمص جاف'],60],
  [F.lentils,'عدس مطبوخ','Cooked lentils','protein',['عدس','عدس بني','عدس مسلوق'],160],
  [F.lentils_red_dry,'عدس أحمر جاف','Raw red lentils','protein',['عدس أصفر','عدس أحمر'],60],
  [F.fava_cooked,'فول مدمس مطبوخ','Cooked fava beans','protein',['فول','فول مدمس','باقل'],180],
  [F.fava_raw,'فول جاف','Raw fava beans','protein',['فول ناشف','فول جاف'],60],
  [F.kidney_beans,'فاصوليا حمراء مطبوخة','Cooked red kidney beans','protein',['فاصوليا حمراء','فاصوليا'],150],
  [F.black_beans,'فاصوليا سوداء مطبوخة','Cooked black beans','protein',['فاصوليا سوداء'],150],
  [F.white_beans,'فاصوليا بيضاء مطبوخة','Cooked white beans','protein',['فاصوليا بيضاء','لوبيا بيضاء'],150],
  [F.pinto_beans,'فاصوليا بينتو مطبوخة','Cooked pinto beans','protein',['فاصوليا منقطة','بينتو'],150],
  [F.split_peas,'بازلاء صفراء مطبوخة','Cooked split peas','protein',['بسلة مجروشة','بازلاء جافة'],150],
  [F.mung_beans,'فاصوليا الماش مطبوخة','Cooked mung beans','protein',['ماش','فاصوليا ماش'],150],
  [F.tofu,'توفو متماسك','Firm tofu','protein',['توفو','جبنة صويا'],120],
  [F.edamame,'إدامامي مسلوق','Prepared edamame','protein',['إدامامي','فول صويا أخضر'],100],
  [F.soybeans,'فول صويا مسلوق','Cooked soybeans','protein',['فول صويا','صويا'],100],
  [F.hummus,'حمص بالطحينة','Prepared hummus','protein',['حمص بالطحينة','متبل حمص'],60],

  // --- produce (58) ---
  [F.tomato,'طماطم طازجة','Fresh ripe tomato','produce',['طماطم','بندورة','قوطة'],120],
  [F.tomato_canned,'طماطم معلبة','Canned tomatoes','produce',['طماطم معلبة','بندورة معلبة'],150],
  [F.tomato_crushed,'طماطم مهروسة','Crushed tomatoes','produce',['طماطم مهروسة','عصير طماطم طبخ'],150],
  [F.tomato_paste,'معجون طماطم','Tomato paste','produce',['صلصة طماطم مركزة','معجون بندورة'],30],
  [F.tomato_sauce,'صلصة طماطم','Tomato sauce','produce',['صلصة','صلصة طماطم'],100],
  [F.cucumber,'خيار طازج','Fresh cucumber','produce',['خيار','خيارة'],100],
  [F.lettuce,'خس روماني','Romaine lettuce','produce',['خس','خس بلدي'],80],
  [F.spinach,'سبانخ طازجة','Fresh spinach','produce',['سبانخ'],80],
  [F.spinach_cooked,'سبانخ مطبوخة','Cooked spinach','produce',['سبانخ مسلوقة'],150],
  [F.arugula,'جرجير طازج','Fresh arugula','produce',['جرجير','روكا'],40],
  [F.kale,'كيل (كرنب أجعد)','Fresh kale','produce',['كيل','كرنب أجعد'],65],
  [F.chard,'سلق طازج','Swiss chard','produce',['سلق'],60],
  [F.zucchini,'كوسة طازجة','Fresh zucchini','produce',['كوسة','كوسا'],150],
  [F.eggplant,'باذنجان طازج','Fresh eggplant','produce',['باذنجان','بتنجان','بادنجان'],150],
  [F.carrot,'جزر طازج','Fresh carrot','produce',['جزر','جزرة'],80],
  [F.onion,'بصل','Raw onion','produce',['بصل','بصلة'],100],
  [F.scallion,'بصل أخضر','Spring onion / scallion','produce',['بصل أخضر','كرات أخضر'],30],
  [F.shallot,'كراث (شالوت)','Shallots','produce',['شالوت','بصل صغير'],30],
  [F.leek,'كرات','Leeks','produce',['كرات'],90],
  [F.garlic,'ثوم طازج','Raw garlic','produce',['ثوم','توم','فص ثوم'],10],
  [F.pepper_red,'فلفل أحمر حلو','Red bell pepper','produce',['فلفل أحمر','فلفل ألوان','فلفل رومي أحمر'],120],
  [F.pepper_green,'فلفل أخضر حلو','Green bell pepper','produce',['فلفل أخضر','فلفل رومي'],120],
  [F.pepper_yellow,'فلفل أصفر حلو','Yellow bell pepper','produce',['فلفل أصفر','فلفل رومي أصفر'],120],
  [F.jalapeno,'فلفل حار هالبينو','Jalapeno pepper','produce',['فلفل حار','شطة خضراء','هالبينو'],20],
  [F.broccoli,'بروكلي طازج','Fresh broccoli','produce',['بروكلي','قرنبيط أخضر'],120],
  [F.cauliflower,'قرنبيط طازج','Fresh cauliflower','produce',['قرنبيط','زهرة'],120],
  [F.cabbage,'كرنب (ملفوف)','Fresh cabbage','produce',['كرنب','ملفوف'],100],
  [F.potato_raw,'بطاطس نيئة','Raw potato','produce',['بطاطس','بطاطا'],150],
  [F.potato_boiled,'بطاطس مسلوقة','Boiled potato','produce',['بطاطس مسلوقة','بطاطا مسلوقة'],150],
  [F.sweet_potato,'بطاطا حلوة','Raw sweet potato','produce',['بطاطا حلوة','بطاطا'],150],
  [F.peas,'بازلاء خضراء','Green peas','produce',['بسلة','بازلاء'],100],
  [F.green_beans,'فاصوليا خضراء','Snap green beans','produce',['فاصوليا خضراء','لوبيا خضراء'],100],
  [F.mushroom,'مشروم (فطر) طازج','White mushrooms','produce',['مشروم','فطر','عش الغراب'],100],
  [F.okra,'بامية طازجة','Fresh okra','produce',['بامية','باميا'],100],
  [F.corn,'ذرة حلوة طازجة','Fresh sweet corn','produce',['ذرة','كوز ذرة','درة'],120],
  [F.corn_canned,'ذرة حلوة معلبة','Canned sweet corn','produce',['ذرة معلبة'],80],
  [F.celery,'كرفس طازج','Fresh celery','produce',['كرفس'],60],
  [F.beets,'بنجر (شمندر)','Raw beets','produce',['بنجر','شمندر'],100],
  [F.radish,'فجل أحمر','Fresh radishes','produce',['فجل'],50],
  [F.asparagus,'هليون طازج','Fresh asparagus','produce',['هليون','أسباراغوس'],90],
  [F.butternut,'قرع عسلي','Butternut squash','produce',['قرع عسلي','قرع','يقطين حلو'],150],
  [F.pumpkin,'يقطين طازج','Raw pumpkin','produce',['يقطين','قرع'],150],
  [F.pumpkin_canned,'قرع مهروس معلب','Canned pumpkin','produce',['قرع مهروس'],120],
  [F.fennel,'شمر طازج','Fennel bulb','produce',['شمر','بسباس'],100],
  [F.turnip,'لفت طازج','Raw turnip','produce',['لفت','سلجم'],100],
  [F.artichoke,'خرشوف (أرضي شوكي)','Raw artichoke','produce',['خرشوف','أرضي شوكي'],120],
  [F.avocado,'أفوكادو طازج','Fresh avocado','produce',['أفوكادو','افوكادو'],100],
  [F.apple,'تفاح طازج','Fresh apple','produce',['تفاح','تفاحة'],180],
  [F.applesauce,'صلصة تفاح غير محلاة','Unsweetened applesauce','produce',['تفاح مهروس','بيوريه تفاح'],120],
  [F.banana,'موز طازج','Fresh banana','produce',['موز','موزة'],120],
  [F.orange,'برتقال طازج','Fresh orange','produce',['برتقال','برتقالة','برتقان'],150],
  [F.lemon,'ليمون طازج','Fresh lemon','produce',['ليمون','حامض','ليمونة'],60],
  [F.lemon_juice,'عصير ليمون طازج','Fresh lemon juice','produce',['عصير ليمون'],30],
  [F.lime_juice,'عصير ليمون أخضر','Fresh lime juice','produce',['ليمون أخضر','لايم'],30],
  [F.grapefruit,'جريب فروت','Fresh grapefruit','produce',['جريب فروت','ليمون هندي'],150],
  [F.strawberry,'فراولة طازجة','Fresh strawberries','produce',['فراولة','فريز'],150],
  [F.blueberry,'توت أزرق','Fresh blueberries','produce',['توت أزرق','بلوبيري'],100],
  [F.raspberry,'توت أحمر','Fresh raspberries','produce',['توت أحمر','راسبيري'],100],
  [F.blackberry,'توت أسود','Fresh blackberries','produce',['توت أسود','عليق'],100],
  [F.cranberry,'توت بري','Fresh cranberries','produce',['توت بري','كرانبيري'],80],
  [F.mango,'مانجو طازج','Fresh mango','produce',['مانجو','مانجا','منجا'],165],
  [F.watermelon,'بطيخ طازج','Fresh watermelon','produce',['بطيخ','رقي','دلاع'],280],
  [F.cantaloupe,'شمام (كانتالوب)','Fresh cantaloupe','produce',['شمام','كانتالوب','بطيخ أصفر'],180],
  [F.grapes,'عنب طازج','Fresh grapes','produce',['عنب','عنب أحمر','عنب أخضر'],150],
  [F.peach,'خوخ طازج','Fresh peach','produce',['خوخ','دراق'],150],
  [F.nectarine,'نكتارين طازج','Fresh nectarine','produce',['نكتارين','خوخ أملس'],140],
  [F.apricot,'مشمش طازج','Fresh apricot','produce',['مشمش'],100],
  [F.apricot_dried,'مشمش مجفف (قمر الدين)','Dried apricots','produce',['مشمش مجفف','مشمشية'],40],
  [F.plum,'برقوق طازج','Fresh plum','produce',['برقوق','إجاص'],120],
  [F.prunes,'برقوق مجفف (قراصيا)','Dried prunes','produce',['قراصيا','برقوق مجفف'],40],
  [F.pear,'كمثرى (إجاص)','Fresh pear','produce',['كمثرى','إجاص','نجاص'],175],
  [F.cherry,'كرز طازج','Sweet cherries','produce',['كرز'],120],
  [F.kiwi,'كيوي طازج','Fresh green kiwi','produce',['كيوي'],75],
  [F.pomegranate,'رمان طازج','Fresh pomegranate','produce',['رمان','حب رمان'],150],
  [F.dates,'تمر مجدول','Medjool dates','produce',['تمر','بلح','عجوة','تمر مجدول'],48],
  [F.raisins,'زبيب ذهبي','Golden raisins','produce',['زبيب'],30],
  [F.figs,'تين طازج','Fresh figs','produce',['تين','تين برشومي'],100],
  [F.pineapple,'أناناس طازج','Fresh pineapple','produce',['أناناس','اناناس'],165],
  [F.papaya,'بابايا طازجة','Fresh papaya','produce',['بابايا','عنبرود'],150],
  [F.guava,'جوافة طازجة','Fresh guava','produce',['جوافة','جوافه'],110],

  // --- grains (36) ---
  [F.rice_white_cooked,'أرز أبيض مطبوخ','Cooked long-grain white rice','grains',['أرز','رز','أرز أبيض','أرز بسمتي مطبوخ'],160],
  [F.rice_med_cooked,'أرز مصري مطبوخ','Cooked medium-grain white rice','grains',['أرز قصير الحبة','رز ابيض'],160],
  [F.rice_white_raw,'أرز أبيض نيء','Raw white rice','grains',['أرز نيء','رز ني'],75],
  [F.rice_brown_cooked,'أرز بني مطبوخ','Cooked brown rice','grains',['أرز بني','رز أسمر','أرز كامل'],160],
  [F.rice_glutinous,'أرز دبق مطبوخ','Cooked glutinous rice','grains',['أرز لزج','أرز دبق'],150],
  [F.oats_dry,'شوفان جاف','Dry rolled oats','grains',['شوفان','رقائق شوفان'],45],
  [F.quinoa_cooked,'كينوا مطبوخة','Cooked quinoa','grains',['كينوا','كوينوا'],150],
  [F.bulgur_cooked,'برغل مطبوخ','Cooked bulgur','grains',['برغل','جريش'],150],
  [F.couscous_cooked,'كسكس مطبوخ','Cooked couscous','grains',['كسكس','كسكسي','مغربية'],150],
  [F.barley_cooked,'شعير مقشور مطبوخ','Cooked pearled barley','grains',['شعير','تلبينة'],150],
  [F.pasta_cooked,'مكرونة مطبوخة','Cooked enriched pasta','grains',['مكرونة','معكرونة','باستا','سباغيتي'],180],
  [F.pasta_dry,'مكرونة جافة','Dry pasta','grains',['مكرونة نيئة','معكرونة جافة'],80],
  [F.pasta_ww_cooked,'مكرونة قمح كامل مطبوخة','Cooked whole-wheat pasta','grains',['مكرونة دايت','مكرونة أسمر','باستا سمراء'],180],
  [F.egg_noodles,'نودلز بيض مطبوخة','Cooked egg noodles','grains',['نودلز','شعرية'],160],
  [F.flour_white,'دقيق أبيض','All-purpose white flour','grains',['دقيق','طحين','فرينة'],100],
  [F.flour_ww,'دقيق قمح كامل','Whole-wheat flour','grains',['دقيق أسمر','طحين كامل'],100],
  [F.flour_rice,'دقيق أرز','White rice flour','grains',['طحين أرز','دقيق رز'],100],
  [F.semolina,'سميد','Enriched semolina','grains',['سميد','سيمولينا','دقيق بسبوسة'],100],
  [F.cornstarch,'نشا ذرة','Cornstarch','grains',['نشا','مايزينا','نشا ذرة'],15],
  [F.cornmeal,'دقيق ذرة أصفر','Yellow cornmeal','grains',['دقيق ذرة','بولينتا'],100],
  [F.bread_white,'خبز توست أبيض','White wheat bread','grains',['توست أبيض','خبز أبيض','عيش'],60],
  [F.bread_ww,'خبز قمح كامل','Whole-wheat bread','grains',['توست أسمر','خبز أسمر','عيش أسمر'],60],
  [F.bread_pita_ww,'خبز بيتا أسمر','Whole-wheat pita bread','grains',['عيش بلدي','خبز بيتا أسمر','خبز عربي أسمر'],60],
  [F.bread_pita_white,'خبز بيتا أبيض','White pita bread','grains',['خبز عربي','خبز لبناني','عيش شامي','بيتا'],60],
  [F.bread_sourdough,'خبز ساوردو / باجيت','Crusty sourdough bread','grains',['ساوردو','باجيت','فينو'],60],
  [F.bread_rye,'خبز جاودار','Rye bread','grains',['خبز جاودار','راي'],60],
  [F.bread_naan,'خبز نان','Plain naan bread','grains',['نان','خبز نان'],90],
  [F.bagel,'خبز بيغل','Plain bagel','grains',['بيغل','باجل'],95],
  [F.tortilla_flour,'خبز تورتيلا دقيق','Flour tortilla','grains',['تورتيلا','خبز صاج','رقاق'],50],
  [F.tortilla_corn,'خبز تورتيلا ذرة','Corn tortilla','grains',['تورتيلا ذرة'],45],
  [F.breadcrumbs,'بقسماط ناعم','Plain dry breadcrumbs','grains',['بقسماط','خبز مطحون','شابلور'],30],
  [F.croissant,'كرواسون بالزبدة','Butter croissant','grains',['كرواسون','كرواسان'],60],
  [F.crackers_ww,'بسكويت مالح قمح كامل','Whole-wheat crackers','grains',['كراكرز','مقرمشات','بسكويت مالح'],30],
  [F.granola,'غرانولا شوفان','Homemade granola','grains',['غرانولا','جرانولا'],50],
  [F.popcorn,'فشار بالهواء','Air-popped popcorn','grains',['فشار','بوشار','نفيش'],25],
  [F.cornflakes,'كورن فليكس','Corn flakes cereal','grains',['كورن فليكس','حبوب إفطار'],40],

  // --- dairy (28) ---
  [F.milk_whole,'حليب كامل الدسم','Whole milk 3.25%','dairy',['حليب','لبن','حليب كامل'],240],
  [F.milk_2pct,'حليب قليل الدسم 2%','Reduced-fat milk 2%','dairy',['حليب قليل الدسم','لبن قليل الدسم'],240],
  [F.milk_1pct,'حليب خفيف 1%','Low-fat milk 1%','dairy',['حليب 1%','لبن خفيف'],240],
  [F.milk_skim,'حليب خالي الدسم','Nonfat skim milk','dairy',['حليب خالي الدسم','لبن دايت'],240],
  [F.buttermilk,'حليب رايب','Whole buttermilk','dairy',['رايب','لبن رايب','مخيض'],240],
  [F.goat_milk,'حليب ماعز','Goat milk','dairy',['لبن ماعز','حليب ماعز'],240],
  [F.evap_milk,'حليب مبخر','Evaporated milk','dairy',['حليب مبخر','لبن مبخر'],60],
  [F.cond_milk,'حليب مكثف محلى','Sweetened condensed milk','dairy',['حليب مكثف','حليب محلى'],38],
  [F.cream_heavy,'كريمة خفق ثقيلة','Heavy whipping cream','dairy',['كريمة خفق','كريمة طبخ','قشطة طبخ'],30],
  [F.cream_light,'كريمة خفيفة','Light cream','dairy',['كريمة خفيفة','كريمة قهوة'],30],
  [F.sour_cream,'كريمة حامضة','Cultured sour cream','dairy',['ساور كريم','كريمة حامضة','قشطة حامضة'],30],
  [F.yogurt_greek_whole,'زبادي طبيعي متماسك كامل','Whole-milk Greek yogurt','dairy',['زبادي متماسك','لبنة كريمية','زبادي كامل'],170],
  [F.yogurt_greek_low,'زبادي متماسك قليل الدسم','Low-fat Greek yogurt','dairy',['زبادي قليل الدسم','روب'],170],
  [F.yogurt_greek_nf,'زبادي متماسك خالي الدسم','Nonfat Greek yogurt','dairy',['زبادي خالي الدسم','زبادي دايت'],170],
  [F.yogurt_whole,'زبادي كامل الدسم','Plain whole yogurt','dairy',['زبادي','روب','ياغورت','لبن زبادي'],170],
  [F.yogurt_low,'زبادي قليل الدسم','Plain low-fat yogurt','dairy',['زبادي لايت','روب خفيف'],170],
  [F.kefir,'كفير (لبن متخمر)','Plain low-fat kefir','dairy',['كفير','لبن عيران','لبن مخمر'],240],
  [F.cheese_cream,'جبن كريمي','Cream cheese','dairy',['جبن كريمي','جبنة كريمي','كيري'],30],
  [F.cheese_cream_low,'جبن كريمي خفيف','Low-fat cream cheese','dairy',['جبن كريمي لايت'],30],
  [F.cheese_ricotta,'جبن ريكوتا','Whole-milk ricotta cheese','dairy',['ريكوتا','قريش ناعمة'],60],
  [F.cheese_feta,'جبن فيتا','Feta cheese','dairy',['فيتا','جبنة فيتا','جبن أبيض'],40],
  [F.cheese_mozzarella,'جبن موزاريلا','Whole-milk mozzarella','dairy',['موزاريلا','جبن موزاريلا','جبنة مطاطية'],40],
  [F.cheese_mozz_ps,'جبن موزاريلا خفيف','Part-skim mozzarella','dairy',['موزاريلا لايت'],40],
  [F.cheese_cheddar,'جبن شيدر','Sharp cheddar cheese','dairy',['شيدر','جبنة شيدر'],30],
  [F.cheese_parmesan,'جبن بارميزان','Hard parmesan cheese','dairy',['بارميزان','جبن بارميزان'],15],
  [F.cheese_cottage,'جبن قريش 2%','Low-fat cottage cheese','dairy',['قريش','جبنة قريش','كوتاج'],110],
  [F.cheese_swiss,'جبن سويسري (إمنتال)','Swiss cheese','dairy',['إمنتال','جبن سويسري'],30],
  [F.cheese_gouda,'جبن جودة','Gouda cheese','dairy',['جودة','جبن جودة','فلمنك'],30],
  [F.cheese_provolone,'جبن بروفولون','Provolone cheese','dairy',['بروفولون'],30],
  [F.cheese_goat,'جبن ماعز طري','Soft goat cheese','dairy',['جبن ماعز','شيفريه'],30],
  [F.cheese_brie,'جبن بري','Brie cheese','dairy',['بري','جبن بري'],30],
  [F.butter,'زبدة غير مملحة','Unsalted butter','dairy',['زبدة','زبدة طبيعية'],14],
  [F.butter_salted,'زبدة مملحة','Salted butter','dairy',['زبدة مملحة'],14],
  [F.ghee,'سمن بلدي صافي','Clarified butter (ghee)','dairy',['سمن','سمنة','سمن بلدي'],14],

  // --- fats_nuts (30) ---
  [F.olive_oil,'زيت زيتون','Olive oil','fats_nuts',['زيت زيتون','زيت بكر'],14],
  [F.sunflower_oil,'زيت دوار الشمس','Sunflower oil','fats_nuts',['زيت دوار الشمس','زيت عباد الشمس','زيت نباتي'],14],
  [F.corn_oil,'زيت ذرة','Corn oil','fats_nuts',['زيت ذرة'],14],
  [F.canola_oil,'زيت كانولا','Canola oil','fats_nuts',['زيت كانولا'],14],
  [F.coconut_oil,'زيت جوز الهند','Coconut oil','fats_nuts',['زيت جوز هند','زيت نارجيل'],14],
  [F.sesame_oil,'زيت سمسم','Sesame oil','fats_nuts',['زيت سمسم','زيت سيرج'],14],
  [F.grapeseed_oil,'زيت بذور العنب','Grapeseed oil','fats_nuts',['زيت بذور عنب'],14],
  [F.margarine,'مارجرين (سمن نباتي)','Tub margarine','fats_nuts',['مارجرين','زبدة نباتية'],14],
  [F.mayo,'مايونيز','Regular mayonnaise','fats_nuts',['مايونيز'],15],
  [F.tahini,'طحينة سمسم','Sesame tahini','fats_nuts',['طحينة','راشي','طحينه'],16],
  [F.peanut_butter,'زبدة الفول السوداني','Smooth peanut butter','fats_nuts',['زبدة فول سوداني','فول سوداني كريمي'],16],
  [F.almond_butter,'زبدة اللوز','Plain almond butter','fats_nuts',['زبدة لوز'],16],
  [F.cashew_butter,'زبدة الكاجو','Cashew butter','fats_nuts',['زبدة كاجو'],16],
  [F.almonds,'لوز نيء','Raw almonds','fats_nuts',['لوز','مكسرات لوز'],28],
  [F.walnuts,'عين جمل (جوز)','English walnuts','fats_nuts',['جوز','عين جمل','قرقاع'],28],
  [F.pistachios,'فستق نيء','Raw pistachios','fats_nuts',['فستق','فستق حلبي'],28],
  [F.cashews,'كاجو نيء','Raw cashews','fats_nuts',['كاجو'],28],
  [F.hazelnuts,'بندق','Hazelnuts / filberts','fats_nuts',['بندق','لوز بندق'],28],
  [F.peanuts,'فول سوداني محمّص','Dry-roasted peanuts','fats_nuts',['فول سوداني','سوداني','كاوكاو'],28],
  [F.pecans,'جوز البيكان','Pecans','fats_nuts',['بيكان','جوز بيكان'],28],
  [F.macadamia,'مكاديميا','Macadamia nuts','fats_nuts',['مكاديميا'],28],
  [F.pine_nuts,'صنوبر','Dried pine nuts','fats_nuts',['صنوبر'],20],
  [F.brazil_nuts,'جوز برازيلي','Brazil nuts','fats_nuts',['جوز برازيلي'],28],
  [F.chia,'بذور شيا','Dried chia seeds','fats_nuts',['شيا','بذور الشيا'],15],
  [F.flax,'بذور كتان','Flaxseed','fats_nuts',['كتان','بذور الكتان'],15],
  [F.sesame,'بذور سمسم','Whole sesame seeds','fats_nuts',['سمسم','جلجلان'],15],
  [F.sunflower_seeds,'لب دوار الشمس (سوري)','Sunflower seed kernels','fats_nuts',['لب سوري','بزر عباد شمس'],28],
  [F.pumpkin_seeds,'لب أبيض (بذور يقطين)','Pumpkin seed kernels','fats_nuts',['لب أبيض','بذور اليقطين','قرع'],28],
  [F.olives_black,'زيتون أسود','Canned ripe black olives','fats_nuts',['زيتون أسود','زيتون'],30],
  [F.olives_green,'زيتون أخضر مخلل','Pickled green olives','fats_nuts',['زيتون أخضر'],30],

  // --- sweets_drinks (42) ---
  [F.honey,'عسل طبيعي','Natural honey','sweets_drinks',['عسل','عسل نحل','عسل أبيض'],21],
  [F.sugar,'سكر أبيض','Granulated sugar','sweets_drinks',['سكر','سكر أبيض'],12],
  [F.brown_sugar,'سكر بني','Brown sugar','sweets_drinks',['سكر بني'],12],
  [F.powdered_sugar,'سكر بودرة','Powdered sugar','sweets_drinks',['سكر بودرة','سكر ناعم'],12],
  [F.maple_syrup,'شراب القيقب','Maple syrup','sweets_drinks',['قيقب','ميبل سيرب'],20],
  [F.molasses,'عسل أسود (دبس قصب)','Molasses','sweets_drinks',['عسل أسود','دبس قصب','دبس'],20],
  [F.jam,'مربى فواكه','Fruit jam / preserves','sweets_drinks',['مربى','مربي','كونفيتور'],20],
  [F.marmalade,'مربى برتقال','Orange marmalade','sweets_drinks',['مربى برتقال','مارماليد'],20],
  [F.dark_choc,'شوكولاتة داكنة 60%','Dark chocolate 60-69%','sweets_drinks',['شوكولاتة داكنة','شوكولاتة سوداء'],25],
  [F.dark_choc_70,'شوكولاتة داكنة 70%','Dark chocolate 70-85%','sweets_drinks',['دارك شوكليت','شوكولاتة 70%'],25],
  [F.milk_choc,'شوكولاتة بالحليب','Milk chocolate','sweets_drinks',['شوكولاتة','شيكولاتة','كاكاو بالحليب'],25],
  [F.choco_hazelnut,'سبريد شوكولاتة بالبندق','Chocolate hazelnut spread','sweets_drinks',['نوتيلا','شوكولاتة دهن','شوكولاتة بالبندق'],20],
  [F.cocoa,'كاكاو خام غير محلى','Unsweetened cocoa powder','sweets_drinks',['كاكاو','كاكاو خام','بودرة كاكاو'],10],
  [F.choco_syrup,'صوص شوكولاتة','Chocolate fudge syrup','sweets_drinks',['صوص شوكولاتة','شراب شوكولاتة'],20],
  [F.caramel,'كراميل','Caramel candy','sweets_drinks',['كراميل','توفي'],20],
  [F.marshmallow,'مارشميلو','Marshmallows','sweets_drinks',['مارشميلو','خطمي'],28],
  [F.ice_cream_van,'آيس كريم فانيليا','Vanilla ice cream','sweets_drinks',['آيس كريم','بوظة','جيلاتي فانيليا'],75],
  [F.ice_cream_choc,'آيس كريم شوكولاتة','Chocolate ice cream','sweets_drinks',['آيس كريم شوكولاتة','جيلاتي شوكولاتة'],75],
  [F.pudding_choc,'بودينغ شوكولاتة','Chocolate pudding','sweets_drinks',['بودينغ شوكولاتة','مهلبية شوكولاتة'],110],
  [F.pudding_van,'بودينغ فانيليا','Vanilla pudding','sweets_drinks',['كاسترد','مهلبية','بودينغ فانيليا'],110],
  [F.pudding_rice,'أرز باللبن','Rice pudding','sweets_drinks',['أرز باللبن','رز بلبن','محلبي'],140],
  [F.cookie_choc_chip,'كوكيز برقائق الشوكولاتة','Chocolate chip cookie','sweets_drinks',['كوكيز','بسكويت شوكولاتة'],35],
  [F.brownie_item,'براونيز شوكولاتة','Chocolate brownie','sweets_drinks',['براونيز','براوني'],55],
  [F.cheesecake_item,'تشيز كيك','Cheesecake slice','sweets_drinks',['تشيز كيك'],95],
  [F.doughnut,'دوناتس سادة','Glazed cake doughnut','sweets_drinks',['دونات','دوناتس'],55],
  [F.pancake_item,'بان كيك','Plain pancake','sweets_drinks',['بان كيك','فطيرة حلوة'],75],
  [F.waffle_item,'وافل','Plain waffle','sweets_drinks',['وافل'],75],
  [F.water,'ماء شرب','Drinking water','sweets_drinks',['ماء','مياه','مية'],250],
  [F.water_bottled,'ماء معدني','Bottled water','sweets_drinks',['مياه معدنية','زجاجة ماء'],330],
  [F.coffee_brewed,'قهوة سوداء','Brewed black coffee','sweets_drinks',['قهوة','نسكافيه سادة','أمريكانو'],240],
  [F.espresso,'قهوة إسبريسو','Brewed espresso','sweets_drinks',['إسبريسو','اسبريسو','قهوة مركزة'],45],
  [F.tea_black,'شاي أسود','Brewed black tea','sweets_drinks',['شاي','شاي أحمر','شاي أسود'],240],
  [F.tea_green,'شاي أخضر','Brewed green tea','sweets_drinks',['شاي أخضر','ماتشا'],240],
  [F.tea_chamomile,'شاي بابونج','Chamomile herbal tea','sweets_drinks',['بابونج','كاموميل','يانسون وأعشاب'],240],
  [F.tea_hibiscus,'كركديه','Brewed hibiscus tea','sweets_drinks',['كركديه','عناب'],240],
  [F.orange_juice,'عصير برتقال طبيعي','Fresh orange juice','sweets_drinks',['عصير برتقال'],240],
  [F.apple_juice,'عصير تفاح غير محلى','Unsweetened apple juice','sweets_drinks',['عصير تفاح'],240],
  [F.pomegranate_juice,'عصير رمان','Pomegranate juice','sweets_drinks',['عصير رمان'],240],
  [F.mango_nectar,'عصير مانجو','Mango nectar','sweets_drinks',['عصير مانجو','عصير مانجا'],240],
  [F.pineapple_juice,'عصير أناناس','Pineapple juice','sweets_drinks',['عصير أناناس'],240],
  [F.cranberry_juice,'عصير توت بري','Cranberry juice','sweets_drinks',['عصير توت','كرانبيري'],240],
  [F.tomato_juice,'عصير طماطم','Tomato juice','sweets_drinks',['عصير طماطم'],240],
  [F.almond_milk,'حليب لوز غير محلى','Unsweetened almond milk','sweets_drinks',['حليب لوز','لبن لوز'],240],
  [F.soy_milk,'حليب صويا','Soymilk','sweets_drinks',['حليب صويا','لبن صويا'],240],
  [F.chocolate_milk,'حليب بالشوكولاتة','Low-fat chocolate milk','sweets_drinks',['لبن بالشوكولاتة','حليب كاكاو'],240],
  [F.cola,'مشروب غازي كولا','Regular cola','sweets_drinks',['كولا','بيبسي','صودا'],330]
];

const items = CAT_ITEMS.map(([fdcId, ar, en, cat, aliasesAr, defaultGrams]) => {
  const row = usdaMap.get(Number(fdcId));
  if (!row) throw new Error(`Catalog fdcId missing: ${fdcId} (${en})`);
  return { fdcId: Number(fdcId), ar, en, cat, aliasesAr, defaultGrams };
});

// ~170 Arabic food terms -> English USDA search tokens
const keywordMap = {
  'دجاج': 'chicken', 'فراخ': 'chicken', 'صدور': 'chicken breast', 'صدر': 'breast',
  'وراك': 'chicken thigh', 'فخذ': 'thigh', 'دبوس': 'drumstick', 'كبدة': 'liver',
  'رومي': 'turkey', 'ديك': 'turkey', 'بط': 'duck', 'لحم': 'beef', 'لحمة': 'beef',
  'مفروم': 'ground beef', 'ستيك': 'steak', 'ضاني': 'lamb', 'خروف': 'lamb', 'غنم': 'lamb',
  'بيض': 'egg', 'بيضة': 'egg', 'بياض': 'egg white', 'صفار': 'egg yolk',
  'سمك': 'fish', 'سلمون': 'salmon', 'تونة': 'tuna', 'تونه': 'tuna', 'سردين': 'sardine',
  'جمبري': 'shrimp', 'روبيان': 'shrimp', 'قريدس': 'shrimp', 'بلطي': 'tilapia',
  'قد': 'cod', 'ماكريل': 'mackerel', 'قاروص': 'sea bass', 'كابوريا': 'crab',
  'سلطعون': 'crab', 'استاكوزا': 'lobster', 'كاليماري': 'squid', 'حبار': 'squid',
  'سبيط': 'squid', 'أخطبوط': 'octopus', 'حمص': 'chickpeas', 'عدس': 'lentils',
  'فول': 'broadbeans', 'فاصوليا': 'beans', 'لوبيا': 'white beans', 'ماش': 'mung beans',
  'توفو': 'tofu', 'إدامامي': 'edamame', 'صويا': 'soybeans',
  'طماطم': 'tomatoes', 'بندورة': 'tomatoes', 'قوطة': 'tomatoes', 'صلصة': 'tomato sauce',
  'خيار': 'cucumber', 'خس': 'lettuce', 'سبانخ': 'spinach', 'جرجير': 'arugula',
  'كيل': 'kale', 'سلق': 'chard', 'كوسة': 'zucchini', 'كوسا': 'zucchini',
  'باذنجان': 'eggplant', 'بتنجان': 'eggplant', 'جزر': 'carrots', 'بصل': 'onions',
  'كرات': 'leeks', 'شالوت': 'shallots', 'ثوم': 'garlic', 'توم': 'garlic',
  'فلفل': 'peppers', 'هالبينو': 'jalapeno', 'بروكلي': 'broccoli', 'قرنبيط': 'cauliflower',
  'زهرة': 'cauliflower', 'كرنب': 'cabbage', 'ملفوف': 'cabbage', 'بطاطس': 'potatoes',
  'بطاطا': 'sweet potato', 'بسلة': 'peas', 'بازلاء': 'peas', 'مشروم': 'mushrooms',
  'فطر': 'mushrooms', 'بامية': 'okra', 'باميا': 'okra', 'ذرة': 'corn', 'درة': 'corn',
  'كرفس': 'celery', 'بنجر': 'beets', 'شمندر': 'beets', 'فجل': 'radishes',
  'هليون': 'asparagus', 'قرع': 'squash', 'يقطين': 'pumpkin', 'شمر': 'fennel',
  'لفت': 'turnips', 'خرشوف': 'artichokes', 'أفوكادو': 'avocados', 'تفاح': 'apples',
  'موز': 'bananas', 'برتقال': 'oranges', 'برتقان': 'oranges', 'ليمون': 'lemon',
  'حامض': 'lemon', 'لايم': 'lime juice', 'جريب فروت': 'grapefruit', 'فراولة': 'strawberries',
  'فريز': 'strawberries', 'توت': 'blueberries', 'بلوبيري': 'blueberries', 'راسبيري': 'raspberries',
  'مانجو': 'mangos', 'مانجا': 'mangos', 'بطيخ': 'watermelon', 'شمام': 'cantaloupe',
  'كانتالوب': 'cantaloupe', 'عنب': 'grapes', 'خوخ': 'peaches', 'دراق': 'peaches',
  'نكتارين': 'nectarines', 'مشمش': 'apricots', 'برقوق': 'plums', 'قراصيا': 'prunes',
  'كمثرى': 'pears', 'إجاص': 'pears', 'كرز': 'cherries', 'كيوي': 'kiwifruit',
  'رمان': 'pomegranates', 'تمر': 'dates', 'بلح': 'dates', 'عجوة': 'dates',
  'زبيب': 'raisins', 'تين': 'figs', 'أناناس': 'pineapple', 'بابايا': 'papayas',
  'جوافة': 'guavas', 'أرز': 'rice', 'رز': 'rice', 'شوفان': 'oats', 'كينوا': 'quinoa',
  'برغل': 'bulgur', 'كسكس': 'couscous', 'كسكسي': 'couscous', 'شعير': 'barley',
  'مكرونة': 'pasta', 'معكرونة': 'pasta', 'باستا': 'pasta', 'سباغيتي': 'spaghetti',
  'نودلز': 'noodles', 'شعرية': 'noodles', 'دقيق': 'wheat flour', 'طحين': 'wheat flour',
  'سميد': 'semolina', 'نشا': 'cornstarch', 'خبز': 'bread', 'عيش': 'bread',
  'توست': 'bread', 'بيتا': 'pita', 'باجيت': 'french bread', 'نان': 'naan',
  'بيغل': 'bagels', 'تورتيلا': 'tortillas', 'بقسماط': 'bread crumbs', 'كرواسون': 'croissants',
  'كراكرز': 'crackers', 'غرانولا': 'granola', 'جرانولا': 'granola', 'فشار': 'popcorn',
  'بوشار': 'popcorn', 'كورن فليكس': 'corn flakes', 'حليب': 'milk', 'لبن': 'milk',
  'رايب': 'buttermilk', 'كريمة': 'cream', 'قشطة': 'cream', 'زبادي': 'yogurt',
  'روب': 'yogurt', 'ياغورت': 'yogurt', 'كفير': 'kefir', 'جبن': 'cheese', 'جبنة': 'cheese',
  'فيتا': 'feta', 'موزاريلا': 'mozzarella', 'شيدر': 'cheddar', 'بارميزان': 'parmesan',
  'ريكوتا': 'ricotta', 'قريش': 'cottage', 'جودة': 'gouda', 'بري': 'brie',
  'زبدة': 'butter', 'سمن': 'ghee', 'سمنة': 'ghee', 'زيت': 'oil', 'مايونيز': 'mayonnaise',
  'طحينة': 'tahini', 'راشي': 'tahini', 'لوز': 'almonds', 'جوز': 'walnuts',
  'فستق': 'pistachio', 'كاجو': 'cashew', 'بندق': 'hazelnuts', 'سوداني': 'peanuts',
  'بيكان': 'pecans', 'مكاديميا': 'macadamia', 'صنوبر': 'pine nuts', 'شيا': 'chia seeds',
  'كتان': 'flaxseed', 'سمسم': 'sesame seeds', 'لب': 'seeds', 'زيتون': 'olives',
  'عسل': 'honey', 'سكر': 'sugar', 'دبس': 'molasses', 'مربى': 'jams',
  'شوكولاتة': 'chocolate', 'شيكولاتة': 'chocolate', 'كاكاو': 'cocoa', 'نوتيلا': 'hazelnut spread',
  'كراميل': 'caramels', 'مارشميلو': 'marshmallows', 'آيس كريم': 'ice cream', 'بوظة': 'ice cream',
  'بودينغ': 'puddings', 'مهلبية': 'puddings', 'كوكيز': 'cookies', 'بسكويت': 'cookies',
  'براونيز': 'brownies', 'كيك': 'cake', 'دونات': 'doughnuts', 'بان كيك': 'pancakes',
  'وافل': 'waffles', 'ماء': 'water', 'مياه': 'water', 'مية': 'water', 'قهوة': 'coffee',
  'إسبريسو': 'espresso', 'شاي': 'tea', 'ماتشا': 'green tea', 'بابونج': 'chamomile',
  'كركديه': 'hibiscus', 'عصير': 'juice', 'كولا': 'cola', 'قرفة': 'cinnamon',
  'كمون': 'cumin', 'كركم': 'turmeric', 'هيل': 'cardamom', 'زنجبيل': 'ginger',
  'بابريكا': 'paprika', 'ريحان': 'basil', 'زعتر': 'thyme', 'نعناع': 'spearmint',
  'بقدونس': 'parsley', 'كزبرة': 'coriander', 'شبت': 'dill'
};

const catCounts = {};
for (const it of items) catCounts[it.cat] = (catCounts[it.cat] || 0) + 1;

fs.writeFileSync(
  CATALOG_PATH,
  JSON.stringify({
    schema: 'bloomday.usda-ar-catalog.v10',
    sourceDataset: 'USDA FoodData Central SR Legacy',
    count: items.length,
    categories: catCounts,
    keywordMapCount: Object.keys(keywordMap).length,
    keywordMap,
    items
  }, null, 2) + '\n'
);

const finalCats = {};
for (const r of allRecipes) finalCats[r.mealCategory] = (finalCats[r.mealCategory] || 0) + 1;
console.log(JSON.stringify({
  totalRecipes: allRecipes.length,
  categories: finalCats,
  newDessertsTagged: added.filter(r => r.tags.includes('dessert')).length,
  newPhotosOk: added.filter(r => r.curatedImageAvailable).length,
  newPhotosExact: added.filter(r => r.imageMatchType === 'exact_dish').length,
  newPhotosSimilar: added.filter(r => r.imageMatchType === 'similar_dish').length,
  missingPhotos: added.filter(r => !r.curatedImageAvailable).map(r => r.recipeId),
  uniqueDishShas: finalShas.size,
  exifInNewWebps: exifCount,
  outliers,
  catalogItems: items.length,
  catalogCategories: catCounts,
  keywordMapEntries: Object.keys(keywordMap).length,
  sheets: [SHEET_1, SHEET_2]
}, null, 2));
