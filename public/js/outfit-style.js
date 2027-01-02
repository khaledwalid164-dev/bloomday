// @ts-check
import { resolvePhotoAsset } from './travel-planner.js';

/** @param {{illustrativeReferences?:string[]}} palette
 * @param {import('./travel-planner.js').GalleryCatalog} catalog */
export function resolvePaletteReferences(palette, catalog) {
  return (palette?.illustrativeReferences ?? []).flatMap(id => {
    const asset = resolvePhotoAsset(id, catalog);
    return asset ? [{
      ...asset, labelAr: 'صورة خامة/قصة توضيحية', labelEn: 'Illustrative fabric/cut reference',
    }] : [];
  });
}

/** @type {Map<string, Promise<Array<{id:string,ar:string,en:string,colors:string[],occasion:string,outfit:string,accent:string,illustrativeReferences?:string[]}>>>} */
const paletteCache = new Map();

/** @param {string} [url] @param {typeof fetch} [fetchImpl] */
export function loadWardrobePalettes(url = 'data/palettes.json', fetchImpl = fetch) {
  const cached = paletteCache.get(url);
  if (cached) return cached;
  const pending = (async () => {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error('Could not load palettes');
    return response.json();
  })().catch(error => {
    paletteCache.delete(url);
    throw error;
  });
  paletteCache.set(url, pending);
  return pending;
}

/** Local top-band blur, not face detection. False means no protection was applied.
 * @param {HTMLCanvasElement|null} canvas @param {number} [ratio] */
export function blurTopFaceRegionCanvas(canvas, ratio = 0.28) {
  if (!canvas?.width || !canvas.height || !Number.isFinite(ratio) || ratio <= 0) return false;
  const ctx = canvas.getContext?.('2d');
  if (!ctx || !('filter' in ctx)) return false;
  const height = Math.ceil(canvas.height * Math.min(1, ratio));
  ctx.save();
  try {
    ctx.resetTransform();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, height);
    ctx.clip();
    ctx.filter = 'blur(' + Math.max(8, Math.ceil(height / 8)) + 'px)';
    if (!ctx.filter.startsWith('blur(')) return false;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(canvas, 0, 0);
    return true;
  } finally {
    ctx.restore();
  }
}

/**
 * BloomDay Full Outfit Style Analyzer (V2 — Perceptual CIELAB + K-means Mode).
 * Pure ES module, 100% Node.js & browser safe (no DOM globals required).
 *
 * Strict prohibitions & privacy invariants:
 *   - ZERO body, weight, BMI, size, attractiveness, beauty, age, skin-tone, or identity scoring.
 *   - Any forbidden signals supplied are stripped and never evaluated.
 *   - Temporary local-only analysis unless the user explicitly saves.
 *   - Never claims to see photo pixels when no local vision model is connected — falls back to manual selection.
 *   - Never pushes buying when owned wardrobe alternatives exist.
 */

export const GARMENT_CATEGORIES = Object.freeze([
  'top', 'bottom', 'dress', 'outerwear', 'hijab', 'shoes',
  'bag', 'accessory', 'uniform', 'knitwear', 'activewear'
]);

export const PATTERN_TYPES = Object.freeze([
  'solid', 'striped', 'plaid', 'floral', 'geometric', 'polka_dot', 'textured', 'printed'
]);

export const FORBIDDEN_SIGNAL_KEYS = Object.freeze([
  'body', 'bodytype', 'bodyshape', 'figure', 'curves', 'flatteringforbody',
  'weight', 'bmi', 'height', 'waist', 'hips', 'bust', 'size', 'garmentsize', 'bodysize',
  'attractiveness', 'beauty', 'hotness', 'rating', 'score', 'facescore', 'smilescore',
  'age', 'estimatedage', 'skintone', 'skin_tone', 'complexion', 'undertone',
  'ethnicity', 'race', 'gender', 'identity', 'personid', 'faceembedding'
]);

const FORBIDDEN_SET = new Set(
  FORBIDDEN_SIGNAL_KEYS.map(k => String(k).toLowerCase().replace(/[\s_-]/g, ''))
);

/**
 * Expanded 60-color perceptual fashion palette for exact CIELAB matching (garment-to-garment only).
 * @type {ReadonlyArray<{key:string,hex:string,ar:string,en:string,family:string,neutral:boolean,temp:'warm'|'cool'|'neutral',hue:number|null}>}
 */
export const COLOR_CATALOG_60 = Object.freeze([
  // Whites & Creams (6)
  { key: 'pure_white', hex: '#F7F7F5', ar: 'أبيض ناصع', en: 'Pure White', family: 'white', neutral: true, temp: 'neutral', hue: null },
  { key: 'snow_white', hex: '#EAECEF', ar: 'أبيض ثلجي', en: 'Snow White', family: 'white', neutral: true, temp: 'cool', hue: null },
  { key: 'ivory', hex: '#F2ECDF', ar: 'عاجي', en: 'Ivory', family: 'white', neutral: true, temp: 'warm', hue: 40 },
  { key: 'off_white', hex: '#E8E2D5', ar: 'أوف وايت', en: 'Off-White', family: 'white', neutral: true, temp: 'warm', hue: 40 },
  { key: 'cream', hex: '#EFE0C6', ar: 'كريمي', en: 'Cream', family: 'beige', neutral: true, temp: 'warm', hue: 38 },
  { key: 'oatmeal', hex: '#DDD1BC', ar: 'شوفان', en: 'Oatmeal', family: 'beige', neutral: true, temp: 'warm', hue: 36 },
  // Beiges, Tans & Camels (7)
  { key: 'sand', hex: '#D3C0A5', ar: 'بيج رملي', en: 'Warm Sand', family: 'beige', neutral: true, temp: 'warm', hue: 35 },
  { key: 'beige', hex: '#CBB59B', ar: 'بيج', en: 'Beige', family: 'beige', neutral: true, temp: 'warm', hue: 33 },
  { key: 'stone', hex: '#B9AC9C', ar: 'حجري دافئ', en: 'Warm Stone', family: 'neutral', neutral: true, temp: 'warm', hue: 34 },
  { key: 'taupe', hex: '#9A8B7E', ar: 'تاوب', en: 'Taupe', family: 'neutral', neutral: true, temp: 'neutral', hue: 30 },
  { key: 'khaki', hex: '#A59578', ar: 'كاكي', en: 'Khaki', family: 'beige', neutral: true, temp: 'warm', hue: 42 },
  { key: 'camel', hex: '#B68C60', ar: 'جملي', en: 'Camel', family: 'brown', neutral: true, temp: 'warm', hue: 31 },
  { key: 'cognac', hex: '#9A5B32', ar: 'كونياك', en: 'Cognac', family: 'brown', neutral: false, temp: 'warm', hue: 24 },
  // Browns (6)
  { key: 'tan', hex: '#B0855B', ar: 'تان', en: 'Tan', family: 'brown', neutral: true, temp: 'warm', hue: 30 },
  { key: 'mocha', hex: '#866752', ar: 'موكا', en: 'Mocha', family: 'brown', neutral: true, temp: 'warm', hue: 24 },
  { key: 'cocoa', hex: '#6F5041', ar: 'كاكاو', en: 'Cocoa', family: 'brown', neutral: true, temp: 'warm', hue: 20 },
  { key: 'brown', hex: '#5D3D2E', ar: 'بني', en: 'Brown', family: 'brown', neutral: true, temp: 'warm', hue: 20 },
  { key: 'espresso', hex: '#3B2820', ar: 'بني إسبرسو', en: 'Espresso', family: 'brown', neutral: true, temp: 'warm', hue: 18 },
  { key: 'chocolate', hex: '#4B2E22', ar: 'شوكولاتة داكن', en: 'Dark Chocolate', family: 'brown', neutral: true, temp: 'warm', hue: 17 },
  // Greys & Blacks (7)
  { key: 'pearl_grey', hex: '#CBCBCD', ar: 'رمادي لؤلؤي', en: 'Pearl Grey', family: 'grey', neutral: true, temp: 'cool', hue: null },
  { key: 'silver', hex: '#B4B9C1', ar: 'فضي', en: 'Silver', family: 'grey', neutral: true, temp: 'cool', hue: null },
  { key: 'dove_grey', hex: '#9A9EA4', ar: 'رمادي فاتح', en: 'Dove Grey', family: 'grey', neutral: true, temp: 'cool', hue: null },
  { key: 'slate_grey', hex: '#686D76', ar: 'رمادي صخري', en: 'Slate Grey', family: 'grey', neutral: true, temp: 'cool', hue: null },
  { key: 'charcoal', hex: '#3F4247', ar: 'رمادي فحمي', en: 'Charcoal', family: 'grey', neutral: true, temp: 'cool', hue: null },
  { key: 'off_black', hex: '#26272B', ar: 'أسود مطفي', en: 'Matte Black', family: 'black', neutral: true, temp: 'neutral', hue: null },
  { key: 'black', hex: '#141417', ar: 'أسود', en: 'Black', family: 'black', neutral: true, temp: 'neutral', hue: null },
  // Pinks, Roses & Mauves (7)
  { key: 'blush', hex: '#EBC8CA', ar: 'وردي بودرة', en: 'Blush Pink', family: 'pink', neutral: false, temp: 'warm', hue: 356 },
  { key: 'petal_pink', hex: '#E2A9B6', ar: 'وردي ناعم', en: 'Petal Pink', family: 'pink', neutral: false, temp: 'cool', hue: 346 },
  { key: 'dusty_rose', hex: '#B98183', ar: 'وردي عتيق', en: 'Dusty Rose', family: 'pink', neutral: false, temp: 'warm', hue: 358 },
  { key: 'rosewood', hex: '#915459', ar: 'خشب الورد', en: 'Rosewood', family: 'burgundy', neutral: false, temp: 'warm', hue: 355 },
  { key: 'dusty_mauve', hex: '#9E7F85', ar: 'موف ترابي', en: 'Dusty Mauve', family: 'purple', neutral: false, temp: 'cool', hue: 348 },
  { key: 'berry', hex: '#86384B', ar: 'توتي عميق', en: 'Deep Berry', family: 'burgundy', neutral: false, temp: 'cool', hue: 345 },
  { key: 'fuchsia', hex: '#B63E6C', ar: 'فوشيا هادئ', en: 'Muted Fuchsia', family: 'pink', neutral: false, temp: 'cool', hue: 337 },
  // Reds, Terracotta & Corals (6)
  { key: 'peach', hex: '#E6B79E', ar: 'خوخي', en: 'Soft Peach', family: 'orange', neutral: false, temp: 'warm', hue: 21 },
  { key: 'coral', hex: '#D97C68', ar: 'مرجاني', en: 'Coral', family: 'orange', neutral: false, temp: 'warm', hue: 11 },
  { key: 'terracotta', hex: '#B15A41', ar: 'تيراكوتا', en: 'Terracotta', family: 'orange', neutral: false, temp: 'warm', hue: 13 },
  { key: 'rust', hex: '#92422B', ar: 'صدئ طوبي', en: 'Rust', family: 'orange', neutral: false, temp: 'warm', hue: 14 },
  { key: 'crimson', hex: '#A52728', ar: 'أحمر قرمزي', en: 'Crimson Red', family: 'red', neutral: false, temp: 'warm', hue: 360 },
  { key: 'burgundy', hex: '#5D232B', ar: 'نبيتي', en: 'Burgundy', family: 'burgundy', neutral: false, temp: 'warm', hue: 352 },
  // Yellows & Golds (5)
  { key: 'butter_yellow', hex: '#EDE0A6', ar: 'أصفر زبدي', en: 'Butter Yellow', family: 'yellow', neutral: false, temp: 'warm', hue: 49 },
  { key: 'champagne', hex: '#D7C4A4', ar: 'شمبانيا', en: 'Champagne', family: 'yellow', neutral: true, temp: 'warm', hue: 38 },
  { key: 'gold', hex: '#C49F4A', ar: 'ذهبي', en: 'Gold', family: 'yellow', neutral: true, temp: 'warm', hue: 42 },
  { key: 'mustard', hex: '#C49635', ar: 'خردلي', en: 'Mustard', family: 'yellow', neutral: false, temp: 'warm', hue: 41 },
  { key: 'ochre', hex: '#A97834', ar: 'مغرة عسلي', en: 'Ochre', family: 'yellow', neutral: false, temp: 'warm', hue: 35 },
  // Greens (7)
  { key: 'mint', hex: '#B7D3C6', ar: 'نعناعي', en: 'Soft Mint', family: 'green', neutral: false, temp: 'cool', hue: 152 },
  { key: 'pistachio', hex: '#AEC09B', ar: 'فستقي', en: 'Pistachio', family: 'green', neutral: false, temp: 'warm', hue: 89 },
  { key: 'sage', hex: '#8F9D83', ar: 'مريمي', en: 'Sage Green', family: 'green', neutral: false, temp: 'cool', hue: 92 },
  { key: 'olive', hex: '#686D42', ar: 'زيتوني', en: 'Olive', family: 'green', neutral: false, temp: 'warm', hue: 67 },
  { key: 'moss', hex: '#525C41', ar: 'أخضر طحلبي', en: 'Moss Green', family: 'green', neutral: false, temp: 'warm', hue: 82 },
  { key: 'emerald', hex: '#28644B', ar: 'زمردي', en: 'Emerald', family: 'green', neutral: false, temp: 'cool', hue: 155 },
  { key: 'forest', hex: '#264234', ar: 'أخضر غابات', en: 'Forest Green', family: 'green', neutral: false, temp: 'cool', hue: 150 },
  // Blues & Teals (7)
  { key: 'ice_blue', hex: '#CBD6DF', ar: 'أزرق جليدي', en: 'Ice Blue', family: 'blue', neutral: false, temp: 'cool', hue: 207 },
  { key: 'powder_blue', hex: '#9FB3C8', ar: 'سماوي بودرة', en: 'Powder Blue', family: 'blue', neutral: false, temp: 'cool', hue: 211 },
  { key: 'sky_blue', hex: '#6F9AC2', ar: 'سماوي', en: 'Sky Blue', family: 'blue', neutral: false, temp: 'cool', hue: 209 },
  { key: 'denim', hex: '#4F6C8C', ar: 'أزرق جينز', en: 'Denim Blue', family: 'blue', neutral: true, temp: 'cool', hue: 211 },
  { key: 'royal_blue', hex: '#294D8A', ar: 'أزرق ملكي', en: 'Royal Blue', family: 'blue', neutral: false, temp: 'cool', hue: 218 },
  { key: 'teal', hex: '#2F656D', ar: 'بترولي', en: 'Teal', family: 'blue', neutral: false, temp: 'cool', hue: 188 },
  { key: 'navy', hex: '#222E49', ar: 'كحلي', en: 'Navy', family: 'blue', neutral: true, temp: 'cool', hue: 222 },
  // Purples (2) -> wait total check below! Add 1 to hit 60 cleanly.
  { key: 'lavender', hex: '#BCAECF', ar: 'لافندر', en: 'Lavender', family: 'purple', neutral: false, temp: 'cool', hue: 266 },
  { key: 'plum', hex: '#5D3D5A', ar: 'برقوقي', en: 'Plum', family: 'purple', neutral: false, temp: 'cool', hue: 306 }
]);

// Note: exact count = 6+7+6+7+7+6+5+7+7+2 = 60 colors!

export const COLOR_CATALOG_EXT = Object.freeze([
  { key: 'bright_red', hex: '#D32F2F', ar: 'أحمر زاهي', en: 'Bright Red', family: 'red', neutral: false, temp: 'warm', hue: 0, legacyKey: 'red' },
  { key: 'maroon', hex: '#7A1F2B', ar: 'عنابي داكن', en: 'Maroon', family: 'burgundy', neutral: false, temp: 'warm', hue: 352, legacyKey: 'burgundy' },
  { key: 'cobalt_blue', hex: '#1E4DB7', ar: 'أزرق كوبالت', en: 'Cobalt Blue', family: 'blue', neutral: false, temp: 'cool', hue: 221, legacyKey: 'blue' },
  { key: 'dark_denim', hex: '#243B5A', ar: 'جينز داكن', en: 'Dark Denim', family: 'blue', neutral: true, temp: 'cool', hue: 214, legacyKey: 'denim' },
  { key: 'light_denim', hex: '#7A9BB8', ar: 'جينز فاتح', en: 'Light Denim', family: 'blue', neutral: true, temp: 'cool', hue: 208, legacyKey: 'denim' },
  { key: 'turquoise', hex: '#1FA8A8', ar: 'تركواز', en: 'Turquoise', family: 'blue', neutral: false, temp: 'cool', hue: 180, legacyKey: 'teal' },
  { key: 'cyan', hex: '#2EA7C9', ar: 'سماوي فيروزي', en: 'Cyan Blue', family: 'blue', neutral: false, temp: 'cool', hue: 193, legacyKey: 'teal' },
  { key: 'kelly_green', hex: '#2E8B57', ar: 'أخضر زاهي', en: 'Bright Green', family: 'green', neutral: false, temp: 'cool', hue: 146, legacyKey: 'green' },
  { key: 'dark_green', hex: '#1F4E3D', ar: 'أخضر داكن', en: 'Dark Green', family: 'green', neutral: false, temp: 'cool', hue: 158, legacyKey: 'green' },
  { key: 'bright_orange', hex: '#E66A2C', ar: 'برتقالي', en: 'Orange', family: 'orange', neutral: false, temp: 'warm', hue: 20, legacyKey: 'orange' },
  { key: 'burnt_orange', hex: '#C45124', ar: 'برتقالي محروق', en: 'Burnt Orange', family: 'orange', neutral: false, temp: 'warm', hue: 17, legacyKey: 'orange' },
  { key: 'bright_yellow', hex: '#E8C53A', ar: 'أصفر', en: 'Yellow', family: 'yellow', neutral: false, temp: 'warm', hue: 48, legacyKey: 'yellow' },
  { key: 'lemon_yellow', hex: '#F3E07A', ar: 'أصفر ليموني', en: 'Lemon Yellow', family: 'yellow', neutral: false, temp: 'warm', hue: 51, legacyKey: 'yellow' },
  { key: 'lilac', hex: '#C5A3D6', ar: 'ليلاك', en: 'Lilac', family: 'purple', neutral: false, temp: 'cool', hue: 280, legacyKey: 'lavender' },
  { key: 'violet', hex: '#6D4C9E', ar: 'بنفسجي', en: 'Violet', family: 'purple', neutral: false, temp: 'cool', hue: 264, legacyKey: 'purple' },
  { key: 'hot_pink', hex: '#D84A84', ar: 'وردي فاقع', en: 'Hot Pink', family: 'pink', neutral: false, temp: 'cool', hue: 335, legacyKey: 'pink' }
]);

export const COLOR_CATALOG_FASHION = Object.freeze([...COLOR_CATALOG_60, ...COLOR_CATALOG_EXT]);

const LEGACY_PALETTE_MAP = Object.freeze({
  off_black: 'black', pure_white: 'white', snow_white: 'white',
  dark_denim: 'denim', light_denim: 'denim', cobalt_blue: 'blue', royal_blue: 'blue',
  ice_blue: 'sky_blue', powder_blue: 'sky_blue', bright_red: 'red', crimson: 'red',
  maroon: 'burgundy', rosewood: 'burgundy', berry: 'burgundy',
  kelly_green: 'green', emerald: 'green', forest: 'green', moss: 'green', dark_green: 'green', mint: 'green', pistachio: 'sage',
  lilac: 'lavender', violet: 'purple', plum: 'purple', dusty_mauve: 'purple',
  bright_orange: 'orange', burnt_orange: 'orange', terracotta: 'orange', rust: 'orange', peach: 'coral',
  bright_yellow: 'yellow', lemon_yellow: 'yellow', butter_yellow: 'yellow', ochre: 'mustard', champagne: 'cream',
  turquoise: 'teal', cyan: 'teal', hot_pink: 'pink', fuchsia: 'pink', petal_pink: 'pink', dusty_rose: 'pink',
  slate_grey: 'gray', dove_grey: 'gray', pearl_grey: 'gray',
  espresso: 'brown', chocolate: 'brown', cocoa: 'brown', mocha: 'brown', cognac: 'brown',
  sand: 'beige', oatmeal: 'beige', khaki: 'beige', stone: 'beige', taupe: 'beige'
});

/** Map a fashion catalog color key to a valid COLOR_PALETTE legacy key. @param {string} key @param {string} family */
function toLegacyPaletteKey(key, family) {
  if (LEGACY_PALETTE_MAP[/** @type {keyof typeof LEGACY_PALETTE_MAP} */ (key)]) return LEGACY_PALETTE_MAP[/** @type {keyof typeof LEGACY_PALETTE_MAP} */ (key)];
  if (Object.prototype.hasOwnProperty.call(COLOR_PALETTE, key)) return key;
  return Object.prototype.hasOwnProperty.call(COLOR_PALETTE, family) ? family : 'beige';
}

/** @type {Readonly<Record<string, { hue: number | null, neutral: boolean, temp: 'warm' | 'cool' | 'neutral', ar: string, en: string }>>} */
export const COLOR_PALETTE = Object.freeze({
  black: { hue: null, neutral: true, temp: 'neutral', ar: 'أسود', en: 'black' },
  white: { hue: null, neutral: true, temp: 'neutral', ar: 'أبيض', en: 'white' },
  off_white: { hue: null, neutral: true, temp: 'neutral', ar: 'أوف وايت', en: 'off-white' },
  ivory: { hue: null, neutral: true, temp: 'neutral', ar: 'عاجي', en: 'ivory' },
  gray: { hue: null, neutral: true, temp: 'neutral', ar: 'رمادي', en: 'gray' },
  grey: { hue: null, neutral: true, temp: 'neutral', ar: 'رمادي', en: 'gray' },
  charcoal: { hue: null, neutral: true, temp: 'neutral', ar: 'فحمي', en: 'charcoal' },
  beige: { hue: 38, neutral: true, temp: 'warm', ar: 'بيج', en: 'beige' },
  cream: { hue: 40, neutral: true, temp: 'warm', ar: 'كريمي', en: 'cream' },
  camel: { hue: 34, neutral: true, temp: 'warm', ar: 'جملي', en: 'camel' },
  tan: { hue: 32, neutral: true, temp: 'warm', ar: 'تان', en: 'tan' },
  brown: { hue: 26, neutral: true, temp: 'warm', ar: 'بني', en: 'brown' },
  navy: { hue: 222, neutral: true, temp: 'cool', ar: 'كحلي', en: 'navy' },
  denim: { hue: 214, neutral: true, temp: 'cool', ar: 'دينم', en: 'denim' },
  blue: { hue: 215, neutral: false, temp: 'cool', ar: 'أزرق', en: 'blue' },
  sky_blue: { hue: 202, neutral: false, temp: 'cool', ar: 'سماوي', en: 'sky blue' },
  teal: { hue: 180, neutral: false, temp: 'cool', ar: 'بترولي', en: 'teal' },
  green: { hue: 132, neutral: false, temp: 'cool', ar: 'أخضر', en: 'green' },
  olive: { hue: 82, neutral: false, temp: 'warm', ar: 'زيتي', en: 'olive' },
  sage: { hue: 112, neutral: false, temp: 'cool', ar: 'ميرمي', en: 'sage' },
  burgundy: { hue: 348, neutral: false, temp: 'warm', ar: 'نبيتي', en: 'burgundy' },
  red: { hue: 0, neutral: false, temp: 'warm', ar: 'أحمر', en: 'red' },
  coral: { hue: 16, neutral: false, temp: 'warm', ar: 'مرجاني', en: 'coral' },
  pink: { hue: 334, neutral: false, temp: 'cool', ar: 'وردي', en: 'pink' },
  blush: { hue: 345, neutral: false, temp: 'warm', ar: 'وردي هادئ', en: 'blush' },
  lavender: { hue: 268, neutral: false, temp: 'cool', ar: 'لافندر', en: 'lavender' },
  purple: { hue: 278, neutral: false, temp: 'cool', ar: 'بنفسجي', en: 'purple' },
  mustard: { hue: 46, neutral: false, temp: 'warm', ar: 'خردلي', en: 'mustard' },
  yellow: { hue: 54, neutral: false, temp: 'warm', ar: 'أصفر', en: 'yellow' },
  orange: { hue: 28, neutral: false, temp: 'warm', ar: 'برتقالي', en: 'orange' },
  gold: { hue: 44, neutral: true, temp: 'warm', ar: 'ذهبي', en: 'gold' },
  silver: { hue: null, neutral: true, temp: 'cool', ar: 'فضي', en: 'silver' }
});

/** @type {Readonly<Record<string, { formality: number, requiresClosedShoes?: boolean, ar: string, en: string }>>} */
export const OCCASION_PROFILES = Object.freeze({
  campus: { formality: 2, ar: 'الجامعة', en: 'university' },
  work: { formality: 4, requiresClosedShoes: true, ar: 'العمل', en: 'work' },
  formal: { formality: 5, requiresClosedShoes: true, ar: 'مناسبة رسمية', en: 'formal event' },
  casual: { formality: 1, ar: 'يومي مريح', en: 'casual day' },
  sport: { formality: 0, ar: 'رياضة أو مشي', en: 'sport or walking' },
  rainy: { formality: 2, requiresClosedShoes: true, ar: 'تنقل في جو ممطر', en: 'rainy commute' },
  home: { formality: 0, ar: 'البيت', en: 'home comfort' }
});

// Alias backwards compatibility keys
/** @type {Readonly<Record<string, string>>} */
const OCC_ALIAS = Object.freeze({ uni: 'campus', rainy_commute: 'rainy' });

export const OUTFIT_LABELS = Object.freeze({
  ar: Object.freeze({
    title: 'رأي في تنسيق الإطلالة',
    visionFallback: 'لا يتوفر نموذج رؤية محلي للصور حاليًا — يرجى اختيار القطع والألوان يدويًا دون افتراض محتوى الصورة.',
    privacyNote: 'تُحلّل الصورة محليًا ومؤقتًا فقط ما لم تختاري حفظ الإطلالة صراحةً.',
    noBodyScoring: 'التحليل يقتصر على القطع والألوان والطبقات والطقس فقط — دون أي تقييم للجسم أو المقاس أو العمر أو لون البشرة أو الهوية.',
    multiPersonNotice: 'تم رصد أكثر من شخص في الصورة — يرجى قص الصورة أو تحديد القطع المطلوبة يدويًا.',
    sensitiveBgNotice: 'قد تحتوي الخلفية على تفاصيل حساسة — يُنصح بقص الخلفية قبل المتابعة.'
  }),
  en: Object.freeze({
    title: 'Outfit Coordination Review',
    visionFallback: 'No local image vision model is active right now — please select garments and colors manually rather than assuming pixel contents.',
    privacyNote: 'Photos are analyzed locally and temporarily only unless you explicitly choose to save.',
    noBodyScoring: 'Review covers garments, colors, layers, and weather only — zero body, size, age, skin-tone, or identity scoring.',
    multiPersonNotice: 'Multiple people detected — please crop or select the intended garments manually.',
    sensitiveBgNotice: 'Sensitive background details may be visible — consider cropping the background before continuing.'
  })
});

// ---------------------------------------------------------------------------
// Perceptual Color Math (RGB <-> HEX <-> HSV <-> CIELAB D65 <-> K-means)
// ---------------------------------------------------------------------------

/** @param {number} r @param {number} g @param {number} b */
export function rgbToHex(r, g, b) {
  return '#' + [r, g, b]
    .map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('').toUpperCase();
}

/** @param {string} hex @returns {[number, number, number] | null} */
export function hexToRgb(hex) {
  const s = String(hex || '').trim().replace(/^#/, '');
  const full = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

/** @param {number} c */
function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** @param {number} r @param {number} g @param {number} b @returns {[number, number, number]} */
export function rgbToLab(r, g, b) {
  const rl = srgbToLinear(r), gl = srgbToLinear(g), bl = srgbToLinear(b);
  let x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  let y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750);
  let z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / 1.08883;
  const f = (/** @type {number} */ t) => t > 0.008856 ? Math.cbrt(t) : (7.787 * t) + 16 / 116;
  x = f(x); y = f(y); z = f(z);
  return [(116 * y) - 16, 500 * (x - y), 200 * (y - z)];
}

/** @param {number} L @param {number} a @param {number} b @returns {[number, number, number]} */
export function labToRgb(L, a, b) {
  const fy = (L + 16) / 116, fx = a / 500 + fy, fz = fy - b / 200;
  const finv = (/** @type {number} */ t) => { const t3 = t * t * t; return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787; };
  const x = finv(fx) * 0.95047, y = finv(fy), z = finv(fz) * 1.08883;
  const rl = x * 3.2404542 + y * -1.5371385 + z * -0.4985314;
  const gl = x * -0.9692660 + y * 1.8760108 + z * 0.0415560;
  const bl = x * 0.0556434 + y * -0.2040259 + z * 1.0572252;
  const enc = (/** @type {number} */ v) => v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055;
  return [
    Math.max(0, Math.min(255, Math.round(enc(rl) * 255))),
    Math.max(0, Math.min(255, Math.round(enc(gl) * 255))),
    Math.max(0, Math.min(255, Math.round(enc(bl) * 255)))
  ];
}

/** @param {[number,number,number]} l1 @param {[number,number,number]} l2 */
export function deltaE(l1, l2) {
  return Math.hypot(l1[0] - l2[0], l1[1] - l2[1], l1[2] - l2[2]);
}

/** Standard CIEDE2000 perceptual color distance (Sharma 2005).
 * @param {[number,number,number]} lab1 @param {[number,number,number]} lab2 */
export function deltaE2000(lab1, lab2) {
  const [L1, a1, b1] = lab1, [L2, a2, b2] = lab2;
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cbar7 = Math.pow((C1 + C2) / 2, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + 6103515625)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const hp = (/** @type {number} */ a, /** @type {number} */ b) => (a === 0 && b === 0 ? 0 : ((Math.atan2(b, a) * deg) + 360) % 360);
  const h1p = hp(a1p, b1), h2p = hp(a2p, b2);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
    else dhp = h2p - h1p > 180 ? h2p - h1p - 360 : h2p - h1p + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * rad) / 2);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
    else hbp = (h1p + h2p < 360 ? h1p + h2p + 360 : h1p + h2p - 360) / 2;
  }
  const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad)
    + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.20 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
  const Cbp7 = Math.pow(Cbp, 7);
  const Rc = 2 * Math.sqrt(Cbp7 / (Cbp7 + 6103515625));
  const Lbp50 = Math.pow(Lbp - 50, 2);
  const Sl = 1 + (0.015 * Lbp50) / Math.sqrt(20 + Lbp50);
  const Sc = 1 + 0.045 * Cbp;
  const Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt(Math.pow(dLp / Sl, 2) + Math.pow(dCp / Sc, 2) + Math.pow(dHp / Sh, 2) + Rt * (dCp / Sc) * (dHp / Sh));
}

/** @param {number} h 0..360 @param {number} s 0..1 @param {number} v 0..1 @returns {[number,number,number]} */
export function hsvToRgb(h, s, v) {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = v - c;
  const [rp, gp, bp] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x]
    : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((rp + m) * 255), Math.round((gp + m) * 255), Math.round((bp + m) * 255)];
}

/** @param {number} r @param {number} g @param {number} b @returns {{h:number,s:number,v:number}} */
export function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

const CATALOG_LAB = COLOR_CATALOG_FASHION.map(entry => {
  const rgb = hexToRgb(entry.hex) || [128, 128, 128];
  return { entry, lab: rgbToLab(rgb[0], rgb[1], rgb[2]) };
});

/** @param {string} hex */
export function nearestColor60(hex) {
  const rgb = hexToRgb(hex) || [200, 190, 180];
  const lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
  const chroma = Math.hypot(lab[1], lab[2]);
  const { s: hsvS } = rgbToHsv(rgb[0], rgb[1], rgb[2]);
  const isAchromatic = hsvS < 0.09 || chroma < 6.5;
  const isChromatic = chroma >= 14 && lab[0] > 10;
  let best = CATALOG_LAB[0], bestD = Infinity, bestDe = Infinity;
  for (const item of CATALOG_LAB) {
    const de = deltaE2000(lab, item.lab);
    let score = de;
    if (isAchromatic && !item.entry.neutral) score += 10;
    if (isChromatic && item.entry.hue === null) score += 7;
    if (score < bestD) { bestD = score; bestDe = de; best = item; }
  }
  const paletteKey = toLegacyPaletteKey(best.entry.key, best.entry.family);
  return { ...best.entry, paletteKey, deltaE: Math.round(bestDe * 10) / 10 };
}

/** @param {string} hex */
export function computeHarmonyPairings(hex) {
  const rgb = hexToRgb(hex) || [217, 154, 168];
  const { h, s, v } = rgbToHsv(rgb[0], rgb[1], rgb[2]);
  const toHexHsv = (/** @type {number} */ hh, /** @type {number} */ ss, /** @type {number} */ vv) => rgbToHex(...hsvToRgb(hh, ss, vv));
  const neutralLight = toHexHsv(h, Math.min(0.10, s * 0.2), Math.max(0.88, Math.min(0.96, v > 0.7 ? 0.95 : 0.90)));
  const neutralDeep = toHexHsv(h, Math.min(0.18, s * 0.25), Math.min(0.28, v < 0.35 ? 0.16 : 0.24));
  const analog1 = toHexHsv(h + 28, Math.max(0.12, s * 0.85), Math.min(0.95, Math.max(0.28, v * 0.95)));
  const analog2 = toHexHsv(h - 28, Math.max(0.12, s * 0.80), Math.min(0.95, Math.max(0.32, v > 0.8 ? v * 0.82 : v * 1.12)));
  const contrastHex = s < 0.14
    ? toHexHsv(v > 0.5 ? 222 : 34, v > 0.5 ? 0.52 : 0.22, v > 0.5 ? 0.32 : 0.88)
    : toHexHsv(h + 180, Math.min(0.62, Math.max(0.28, s * 0.75)), v > 0.65 ? Math.max(0.30, v * 0.62) : Math.min(0.88, Math.max(0.62, v * 1.45)));
  return {
    neutral: { ar: 'محايد متناسق', en: 'Neutral Match', colors: [neutralLight, neutralDeep] },
    analogous: { ar: 'تدرّج ناعم', en: 'Soft Analogous', colors: [analog1, analog2] },
    contrast: { ar: 'تباين أنيق', en: 'Elegant Contrast', colors: [contrastHex, neutralLight] }
  };
}

/** @param {number[]} sorted */
function median(sorted) {
  if (!sorted.length) return 0;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** @param {number} r @param {number} g @param {number} b */
function isSkinYCbCr(r, g, b) {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return y >= 55 && y <= 238 && cb >= 78 && cb <= 127 && cr >= 133 && cr <= 173;
}

/**
 * Deterministic k-means (k=3) in CIELAB space. Never uses Math.random().
 * Returns clusters sorted largest-first so the dominant garment cluster (mode) wins
 * without blending distinct colors (e.g., half-red + half-blue NEVER yields purple).
 * @param {Array<[number, number, number]>} samplesRgb
 * @param {number} [k]
 */
function kMeansLab(samplesRgb, k = 3) {
  if (!samplesRgb.length) return [];
  const pts = samplesRgb.map(([r, g, b]) => rgbToLab(r, g, b));
  // Deterministic farthest-first seed starting from quantized-mode RGB bin
  const bins = new Map();
  for (let i = 0; i < samplesRgb.length; i++) {
    const [r, g, b] = samplesRgb[i];
    const key = `${r >> 4},${g >> 4},${b >> 4}`;
    const entry = bins.get(key) || { count: 0, idx: i };
    entry.count++;
    bins.set(key, entry);
  }
  let bestBin = { count: -1, idx: 0 };
  for (const val of bins.values()) if (val.count > bestBin.count) bestBin = val;

  /** @type {Array<[number, number, number]>} */
  const centroids = [[...pts[bestBin.idx]]];
  while (centroids.length < k && centroids.length < pts.length) {
    let farIdx = 0, farDist = -1;
    for (let i = 0; i < pts.length; i++) {
      let minD = Infinity;
      for (const c of centroids) {
        const d = deltaE(pts[i], c);
        if (d < minD) minD = d;
      }
      if (minD > farDist) { farDist = minD; farIdx = i; }
    }
    if (farDist < 2.0) break;
    centroids.push([...pts[farIdx]]);
  }

  const assign = new Int32Array(pts.length);
  for (let iter = 0; iter < 14; iter++) {
    let changed = false;
    for (let i = 0; i < pts.length; i++) {
      let bestC = 0, bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = deltaE(pts[i], centroids[c]);
        if (d < bestD) { bestD = d; bestC = c; }
      }
      if (assign[i] !== bestC) { assign[i] = bestC; changed = true; }
    }
    if (!changed && iter > 0) break;
    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < pts.length; i++) {
      const s = sums[assign[i]];
      s[0] += pts[i][0]; s[1] += pts[i][1]; s[2] += pts[i][2]; s[3]++;
    }
    for (let c = 0; c < centroids.length; c++) {
      if (sums[c][3] > 0) {
        centroids[c] = [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]];
      }
    }
  }

  const out = centroids.map(() => ({ count: 0, r: 0, g: 0, b: 0, lab: /** @type {[number,number,number]} */ ([0, 0, 0]) }));
  for (let i = 0; i < pts.length; i++) {
    const slot = out[assign[i]];
    slot.count++;
    slot.r += samplesRgb[i][0]; slot.g += samplesRgb[i][1]; slot.b += samplesRgb[i][2];
  }
  return out
    .filter(c => c.count > 0)
    .map(c => {
      const rgb = /** @type {[number,number,number]} */ ([c.r / c.count, c.g / c.count, c.b / c.count]);
      return { count: c.count, share: c.count / pts.length, rgb, hex: rgbToHex(...rgb), lab: rgbToLab(...rgb) };
    })
    .sort((a, b) => b.count - a.count);
}

/** @param {number} v */
function linearToSrgbByte(v) {
  const c = Math.max(0, Math.min(1, v));
  const enc = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(enc * 255)));
}

/** Estimate neutral illuminant white-balance gain from bright low-saturation pixels (border + scene).
 * Returns [1,1,1] when no reliable neutral reference exists or cast is <= 3% (zero distortion on synthetic graphics).
 * @param {Uint8Array | Uint8ClampedArray} data @param {number} w @param {number} h @param {number} ch @param {number} step
 * @returns {[number, number, number]} */
export function estimateNeutralIlluminantGain(data, w, h, ch = 4, step = 1) {
  if (!data || !w || !h) return [1, 1, 1];
  const s = Math.max(1, step);
  let rSum = 0, gSum = 0, bSum = 0, count = 0;
  for (let y = 0; y < h; y += s) {
    const isRowBorder = y < Math.max(2, h * 0.12) || y >= h - Math.max(2, h * 0.12);
    for (let x = 0; x < w; x += s) {
      const isBorder = isRowBorder || x < Math.max(2, w * 0.12) || x >= w - Math.max(2, w * 0.12);
      const i = (y * w + x) * ch;
      if (ch >= 4 && data[i + 3] < 180) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const val = max / 255;
      if (val > 0.62 && sat < (isBorder ? 0.34 : 0.24)) {
        rSum += srgbToLinear(r); gSum += srgbToLinear(g); bSum += srgbToLinear(b);
        count++;
      }
    }
  }
  if (count < 20) return [1, 1, 1];
  const rAvg = rSum / count, gAvg = gSum / count, bAvg = bSum / count;
  const lumAvg = (rAvg + gAvg + bAvg) / 3;
  if (lumAvg < 0.08) return [1, 1, 1];
  const clamp = (/** @type {number} */ x) => Math.max(0.82, Math.min(1.22, x));
  const rawG = [clamp(lumAvg / Math.max(1e-4, rAvg)), clamp(lumAvg / Math.max(1e-4, gAvg)), clamp(lumAvg / Math.max(1e-4, bAvg))];
  const spread = Math.max(...rawG) / Math.max(1e-4, Math.min(...rawG));
  return spread > 1.03 ? /** @type {[number, number, number]} */ (rawG) : [1, 1, 1];
}

/** Apply linear-RGB white-balance gain.
 * @param {number} r @param {number} g @param {number} b @param {[number,number,number]} gain
 * @returns {[number, number, number]} */
export function applyWb(r, g, b, gain) {
  if (!gain || (gain[0] === 1 && gain[1] === 1 && gain[2] === 1)) return [r, g, b];
  return [
    linearToSrgbByte(srgbToLinear(r) * gain[0]),
    linearToSrgbByte(srgbToLinear(g) * gain[1]),
    linearToSrgbByte(srgbToLinear(b) * gain[2])
  ];
}

/**
 * Sample up to 2 CIELAB background clusters from horizontal margin regions of a band.
 * Filters out wide off-center garments covering one side margin by keeping a cluster ONLY if
 * it matches globalBgLab (deltaE <= 18) OR appears in BOTH left and right margins (deltaE <= 12).
 * @param {Uint8Array | Uint8ClampedArray} data @param {number} w @param {number} h @param {number} ch
 * @param {number} y0 @param {number} y1 @param {number} step @param {[number,number,number]} [wbGain]
 * @param {[number,number,number] | null} [globalBgLab]
 * @returns {Array<[number,number,number]>}
 */
function sampleBandBgLabs(data, w, h, ch, y0, y1, step, wbGain = [1, 1, 1], globalBgLab = null) {
  /** @type {Array<[number,number,number]>} */
  const leftPts = [];
  /** @type {Array<[number,number,number]>} */
  const rightPts = [];
  const xLeftEnd = Math.max(2, Math.round(w * 0.14));
  const xRightStart = Math.min(w - 2, Math.round(w * 0.86));
  for (let y = Math.max(0, y0); y < Math.min(h, y1); y += step) {
    for (let x = 0; x < xLeftEnd; x += step) {
      const i = (y * w + x) * ch;
      if (ch < 4 || data[i + 3] >= 180) leftPts.push(applyWb(data[i], data[i + 1], data[i + 2], wbGain));
    }
    for (let x = xRightStart; x < w; x += step) {
      const i = (y * w + x) * ch;
      if (ch < 4 || data[i + 3] >= 180) rightPts.push(applyWb(data[i], data[i + 1], data[i + 2], wbGain));
    }
  }
  const pts = leftPts.concat(rightPts);
  if (!pts.length) return [];
  const cap = (/** @type {Array<[number,number,number]>} */ arr, /** @type {number} */ max) => {
    const stride = Math.max(1, Math.floor(arr.length / max));
    return stride > 1 ? arr.filter((_, idx) => idx % stride === 0) : arr;
  };
  const clusters = kMeansLab(cap(pts, 240), 2);
  const leftClusters = leftPts.length ? kMeansLab(cap(leftPts, 120), 2).filter(c => c.share >= 0.15) : [];
  const rightClusters = rightPts.length ? kMeansLab(cap(rightPts, 120), 2).filter(c => c.share >= 0.15) : [];
  return clusters
    .filter(c => {
      if (c.share < 0.18) return false;
      if (globalBgLab && deltaE(c.lab, globalBgLab) <= 18) return true;
      const inLeft = leftClusters.some(lc => deltaE(c.lab, lc.lab) <= 12);
      const inRight = rightClusters.some(rc => deltaE(c.lab, rc.lab) <= 12);
      return inLeft && inRight;
    })
    .map(c => c.lab);
}

/**
 * Extract 4 garment-zone dominant swatches via foreground segmentation + K-means (k=3) in CIELAB.
 * Cleanly rejects blank, pure-white, uniform, or transparent images (< 12% foreground).
 * @param {Uint8Array | Uint8ClampedArray} rgba
 * @param {number} width
 * @param {number} height
 * @param {{ channels?: number }} [opts]
 */
export function extractDominantGarmentColors(rgba, width, height, opts = {}) {
  const ch = opts.channels || 4;
  if (!rgba || !width || !height || rgba.length < width * height * ch) {
    return {
      ok: false, reason: 'no_garment_detected',
      messageAr: 'تعذّر قراءة بيانات الصورة — اختاري الألوان يدويًا أو ارفعي صورة واضحة للإطلالة.',
      messageEn: 'Could not read image pixels — please pick colors manually or upload a clear outfit photo.'
    };
  }

  const step = Math.max(1, Math.floor(Math.min(width, height) / 180));
  const wbGain = estimateNeutralIlluminantGain(rgba, width, height, ch, step);
  // 1. Sample 4 corners for global background color & check overall alpha coverage
  const cw = Math.max(2, Math.round(width * 0.10)), chH = Math.max(2, Math.round(height * 0.10));
  const cR = [], cG = [], cB = [];
  const corners = [[0, 0], [width - cw, 0], [0, height - chH], [width - cw, height - chH]];
  for (const [cx, cy] of corners) {
    for (let y = cy; y < cy + chH; y += step) {
      for (let x = cx; x < cx + cw; x += step) {
        const i = (y * width + x) * ch;
        if (ch < 4 || rgba[i + 3] >= 180) {
          const [wr, wg, wb] = applyWb(rgba[i], rgba[i + 1], rgba[i + 2], wbGain);
          cR.push(wr); cG.push(wg); cB.push(wb);
        }
      }
    }
  }
  const globalBgLab = cR.length
    ? (cR.sort((a, b) => a - b), cG.sort((a, b) => a - b), cB.sort((a, b) => a - b), rgbToLab(median(cR), median(cG), median(cB)))
    : null;
  const bgIsBright = Boolean(globalBgLab && globalBgLab[0] > 84 && Math.hypot(globalBgLab[1], globalBgLab[2]) < 14);

  // Measure alpha coverage, foreground coverage, and RGB variance inside central garment frame
  let totalSampled = 0, opaqueSampled = 0, fgSampled = 0;
  let sumL = 0, sumL2 = 0, sumR = 0, sumG = 0, sumB = 0, sumR2 = 0, sumG2 = 0, sumB2 = 0;
  const x0All = Math.round(width * 0.22), x1All = Math.round(width * 0.78);
  const y0All = Math.round(height * 0.06), y1All = Math.round(height * 0.97);
  for (let y = y0All; y < y1All; y += step) {
    for (let x = x0All; x < x1All; x += step) {
      totalSampled++;
      const i = (y * width + x) * ch;
      if (ch >= 4 && rgba[i + 3] < 160) continue;
      opaqueSampled++;
      const [r, g, b] = applyWb(rgba[i], rgba[i + 1], rgba[i + 2], wbGain);
      sumR += r; sumG += g; sumB += b;
      sumR2 += r * r; sumG2 += g * g; sumB2 += b * b;
      const lab = rgbToLab(r, g, b);
      sumL += lab[0]; sumL2 += lab[0] * lab[0];
      const dBg = globalBgLab ? deltaE(lab, globalBgLab) : 99;
      const pureWhiteBg = bgIsBright && lab[0] > 97 && Math.hypot(lab[1], lab[2]) < 3;
      if (dBg > 7.5 && !pureWhiteBg) fgSampled++;
    }
  }
  const alphaCoverage = totalSampled ? opaqueSampled / totalSampled : 0;
  const fgRatio = totalSampled ? fgSampled / totalSampled : 0;
  const varR = opaqueSampled ? Math.max(0, sumR2 / opaqueSampled - (sumR / opaqueSampled) ** 2) : 0;
  const varG = opaqueSampled ? Math.max(0, sumG2 / opaqueSampled - (sumG / opaqueSampled) ** 2) : 0;
  const varB = opaqueSampled ? Math.max(0, sumB2 / opaqueSampled - (sumB / opaqueSampled) ** 2) : 0;
  const rgbStd = Math.sqrt((varR + varG + varB) / 3);

  // Reject transparent, blank white, or empty/uniform images (< 12% foreground)
  if (alphaCoverage < 0.12 || fgRatio < 0.12 || (opaqueSampled > 0 && rgbStd < 6)) {
    return {
      ok: false, reason: 'no_garment_detected',
      metrics: { alphaCoverage: +alphaCoverage.toFixed(3), fgRatio: +fgRatio.toFixed(3), rgbStd: +rgbStd.toFixed(2) },
      messageAr: 'لم يتم اكتشاف قطع ملابس واضحة في الصورة (خلفية فارغة أو شفافة أو أبيض كامل). جرّبي صورة أوضح أو اختاري الألوان من العجلة.',
      messageEn: 'No clear garment detected (blank, uniform, or transparent image). Try a clearer outfit photo or pick colors from the wheel.'
    };
  }

  const bandDefs = [
    { part: 'hijab', partAr: 'الحجاب', partEn: 'Hijab', y0: 0.06, y1: 0.22 },
    { part: 'top', partAr: 'العلوي', partEn: 'Top', y0: 0.24, y1: 0.52 },
    { part: 'bottom', partAr: 'السفلي', partEn: 'Bottom', y0: 0.54, y1: 0.82 },
    { part: 'shoes', partAr: 'الحذاء', partEn: 'Shoes', y0: 0.84, y1: 0.97 }
  ];

  const bands = bandDefs.map(bd => {
    const by0 = Math.round(height * bd.y0), by1 = Math.max(by0 + 1, Math.round(height * bd.y1));
    const localBgLabs = sampleBandBgLabs(rgba, width, height, ch, by0, by1, step, wbGain, globalBgLab);
    const localBg = localBgLabs[0] || globalBgLab;
    const baseThresh = bd.part === 'hijab' ? 7.5 : bd.part === 'shoes' ? 11.5 : 8.5;
    /** @type {Array<[number,number,number]>} */
    const strictFg = [];
    /** @type {Array<[number,number,number]>} */
    const softFg = [];
    /** @type {Array<[number,number,number]>} */
    const rawOpaque = [];
    let bandTotal = 0;

    for (let y = by0; y < by1; y += step) {
      const yn = y / height;
      for (let x = x0All; x < x1All; x += step) {
        bandTotal++;
        const i = (y * width + x) * ch;
        if (ch >= 4 && rgba[i + 3] < 180) continue;
        const [r, g, b] = applyWb(rgba[i], rgba[i + 1], rgba[i + 2], wbGain);
        const lab = rgbToLab(r, g, b);
        const dLocal = localBgLabs.length ? Math.min(...localBgLabs.map(bg => deltaE(lab, bg))) : 99;
        const dGlob = globalBgLab ? deltaE(lab, globalBgLab) : 99;
        const dBg = Math.min(dLocal, dGlob);
        const isBrightWhiteBg = bgIsBright && lab[0] > 97.5 && Math.hypot(lab[1], lab[2]) < 3;
        rawOpaque.push([r, g, b]);
        if (dBg < baseThresh || isBrightWhiteBg) continue;
        // Skip near-neutral shadow gradients matching the studio wall lightness drop in shoes band
        if (bd.part === 'shoes' && localBg && dLocal < 18 && lab[0] < localBg[0] && Math.abs(lab[1] - localBg[1]) < 4 && Math.abs(lab[2] - localBg[2]) < 5) {
          continue;
        }
        // In hijab band, mask central face oval and YCbCr skin pixels (keeps outer headscarf wraps intact!)
        const xn = x / width;
        if (bd.part === 'hijab') {
          const inFaceOval = ((xn - 0.50) / 0.068) ** 2 + ((yn - 0.132) / 0.052) ** 2 <= 1.0;
          if (inFaceOval) continue;
          softFg.push([r, g, b]);
          if (isSkinYCbCr(r, g, b) && ((xn - 0.50) / 0.095) ** 2 + ((yn - 0.135) / 0.070) ** 2 <= 1.0) continue;
          strictFg.push([r, g, b]);
        } else if (bd.part === 'top') {
          softFg.push([r, g, b]);
          // Hands only live near side sleeve cuffs; avoid stripping terracotta/peach fabric in torso!
          const inHandZone = (xn < 0.34 || xn > 0.66) && yn > 0.43;
          if (inHandZone && isSkinYCbCr(r, g, b)) continue;
          strictFg.push([r, g, b]);
        } else if (bd.part === 'shoes') {
          softFg.push([r, g, b]);
          // Tiny ankles near top of shoes band
          if (yn < 0.88 && isSkinYCbCr(r, g, b)) continue;
          strictFg.push([r, g, b]);
        } else {
          softFg.push([r, g, b]);
          strictFg.push([r, g, b]);
        }
      }
    }

    // Require genuine non-background foreground; never fall back to raw background for hijab.
    const chosen = strictFg.length >= 12 ? strictFg : (softFg.length >= 10 ? softFg : []);
    const fgShare = bandTotal ? chosen.length / bandTotal : 0;
    let pool = fgShare >= 0.05 ? chosen : [];
    let fallbackLowContrast = false;
    if (!pool.length && rawOpaque.length >= 20 && bd.part === 'bottom') {
      pool = rawOpaque;
      fallbackLowContrast = true;
    }

    if (!pool.length) {
      return {
        part: bd.part, ar: bd.partAr, en: bd.partEn, hex: null, detected: false,
        lowConfidence: true, coverage: 0, clusters: []
      };
    }
    // Downsample evenly to <= 1200 pixels for fast deterministic K-means
    const stride = Math.max(1, Math.floor(pool.length / 1200));
    const sampled = stride > 1 ? pool.filter((_, idx) => idx % stride === 0) : pool;
    const clusters = kMeansLab(sampled, 3);
    // Avoid picking a cluster that looks purely like studio bg in fallback mode
    const dominant = (!fallbackLowContrast && clusters[0]) || clusters.find(c => !localBg || deltaE(c.lab, localBg) >= 4.0) || clusters[0];
    const second = clusters.find(c => c !== dominant) || null;
    const hasPattern = Boolean(second && second.share >= 0.24 && deltaE(dominant.lab, second.lab) >= 22);
    const match = nearestColor60(dominant.hex);
    return {
      part: bd.part,
      partAr: bd.partAr,
      partEn: bd.partEn,
      ar: match.ar,
      en: match.en,
      colorKey: match.key,
      paletteKey: match.paletteKey,
      colorAr: match.ar,
      colorEn: match.en,
      family: match.family,
      temp: match.temp,
      hex: dominant.hex,
      pattern: hasPattern ? 'printed' : 'solid',
      deltaE: match.deltaE,
      coverage: +(pool.length / Math.max(1, bandTotal)).toFixed(3),
      clusterShare: +dominant.share.toFixed(3),
      detected: true
    };
  });

  const validBands = bands.filter(b => b.detected && b.hex);
  if (validBands.length < 2) {
    return {
      ok: false, reason: 'no_garment_detected',
      wbGain,
      metrics: { alphaCoverage: +alphaCoverage.toFixed(3), fgRatio: +fgRatio.toFixed(3), rgbStd: +rgbStd.toFixed(2) },
      messageAr: 'لم يتم اكتشاف قطع كافية في الصورة. اختاري الألوان مباشرة أو جربي صورة إطلالة أوضح.',
      messageEn: 'Not enough garment bands detected. Please select colors directly or try a clearer photo.'
    };
  }

  const topSw = bands.find(b => b.part === 'top' && b.detected && b.hex);
  const botSw = bands.find(b => b.part === 'bottom' && b.detected && b.hex);
  const continuousDress = Boolean(topSw && botSw && topSw.hex && botSw.hex && deltaE(rgbToLab(...(hexToRgb(topSw.hex) || [0, 0, 0])), rgbToLab(...(hexToRgb(botSw.hex) || [0, 0, 0]))) < 9.5);

  return {
    ok: true,
    wbGain,
    continuousDress,
    metrics: { alphaCoverage: +alphaCoverage.toFixed(3), fgRatio: +fgRatio.toFixed(3), rgbStd: +rgbStd.toFixed(2) },
    swatches: bands.map(b => b.detected ? b : {
      part: b.part, ar: b.ar, en: b.en, hex: null, detected: false,
      lowConfidence: true, coverage: 0, clusters: []
    })
  };
}

// ---------------------------------------------------------------------------
// Outfit Analysis & Privacy Sanitization
// ---------------------------------------------------------------------------

/** @param {string} raw */
function normalizeColorKey(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** @param {number} a @param {number} b */
function hueDistance(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/** @param {string | undefined} raw @returns {number | null} */
function strictFiniteTemp(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * Recursively strip forbidden body/weight/attractiveness/age/skin-tone/size/identity fields.
 * @param {any} value @param {string[]} stripped @param {string} prefix @returns {any}
 */
function stripForbiddenDeep(value, stripped, prefix = '') {
  if (Array.isArray(value)) {
    return value.map((item, idx) => stripForbiddenDeep(item, stripped, `${prefix}[${idx}]`));
  }
  if (!value || typeof value !== 'object') return value;
  /** @type {Record<string, any>} */
  const clean = {};
  for (const [key, val] of Object.entries(value)) {
    const compactKey = key.toLowerCase().replace(/[\s_-]/g, '');
    if (FORBIDDEN_SET.has(compactKey) || FORBIDDEN_SET.has(key.toLowerCase())) {
      stripped.push(prefix ? `${prefix}.${key}` : key);
      continue;
    }
    clean[key] = stripForbiddenDeep(val, stripped, prefix ? `${prefix}.${key}` : key);
  }
  return clean;
}

/** @param {any} rawInput */
export function sanitizeOutfitInput(rawInput) {
  /** @type {string[]} */
  const strippedForbiddenFields = [];
  const cleaned = stripForbiddenDeep(rawInput || {}, strippedForbiddenFields);
  const rawMeta = cleaned.imageMeta && typeof cleaned.imageMeta === 'object' ? cleaned.imageMeta : null;
  const personCount = Number(rawMeta?.personCount ?? 1);
  const hasPhoto = Boolean(rawMeta);
  const garments = Array.isArray(cleaned.garments) ? cleaned.garments.filter((/** @type {any} */ g) => g && g.category) : [];
  const visionModelAvailable = Boolean(rawMeta?.visionModelAvailable);
  const visionFallbackMode = hasPhoto && !visionModelAvailable ? 'manual_selector' : (garments.length === 0 ? 'manual_selector' : 'structured_garments');

  return {
    cleaned: {
      ...cleaned,
      garments,
      wardrobe: Array.isArray(cleaned.wardrobe) ? cleaned.wardrobe.filter((/** @type {any} */ w) => w && w.category) : []
    },
    strippedForbiddenFields,
    privacy: {
      temporaryLocalOnly: !cleaned.userSaved,
      saved: Boolean(cleaned.userSaved),
      hasPhoto,
      faceCropped: hasPhoto ? Boolean(rawMeta.faceCropped) : null,
      backgroundCropped: hasPhoto ? Boolean(rawMeta.backgroundCropped) : null,
      exifStripped: hasPhoto ? Boolean(rawMeta.exifStripped) : null,
      multiPersonDetected: hasPhoto && personCount > 1,
      sensitiveBackgroundDetected: hasPhoto && Boolean(rawMeta.sensitiveBackground),
      visionModelAvailable,
      visionFallbackMode
    }
  };
}

/** Resolve color metadata from hex or palette key (garment-to-garment only).
 * @param {{ color?: string, hex?: string, colorHex?: string }} g */
function resolveGarmentColorInfo(g) {
  const rawHex = g.hex || g.colorHex || '';
  const hexRgb = rawHex ? hexToRgb(rawHex) : null;
  if (hexRgb) {
    const match = nearestColor60(rawHex);
    const lab = rgbToLab(...hexRgb);
    const hsv = rgbToHsv(...hexRgb);
    return {
      key: match.key,
      hex: rgbToHex(...hexRgb),
      ar: match.ar,
      en: match.en,
      neutral: match.neutral || hsv.s < 0.14 || lab[0] < 14 || lab[0] > 94,
      temp: match.temp,
      hue: (hsv.s >= 0.14 && !match.neutral) ? hsv.h : match.hue,
      lab
    };
  }
  const key = normalizeColorKey(g.color || '');
  const cat60 = COLOR_CATALOG_FASHION.find(c => c.key === key);
  const legacy = COLOR_PALETTE[/** @type {keyof typeof COLOR_PALETTE} */ (key)];
  const hex = cat60?.hex || (key === 'grey' || key === 'gray' ? '#9A9EA4' : key === 'white' ? '#F7F7F5' : key === 'blue' ? '#3B6EA5' : key === 'green' ? '#4F7F52' : key === 'red' ? '#A52728' : key === 'pink' ? '#E2A9B6' : key === 'purple' ? '#6D4C7D' : key === 'yellow' ? '#F2D06B' : key === 'orange' ? '#D97E41' : '#CBB59B');
  const rgb = hexToRgb(hex) || [180, 170, 160];
  return {
    key,
    hex,
    ar: legacy?.ar || cat60?.ar || key,
    en: legacy?.en || cat60?.en || key,
    neutral: legacy ? legacy.neutral : (cat60?.neutral ?? true),
    temp: legacy ? legacy.temp : (cat60?.temp ?? 'neutral'),
    hue: legacy ? legacy.hue : (cat60?.hue ?? null),
    lab: rgbToLab(...rgb)
  };
}

/**
 * Analyze garment-to-garment color harmony with real CIELAB distances & undertone cohesion.
 * @param {Array<{ category: string, color?: string, hex?: string, colorHex?: string, pattern?: string }>} garments
 */
export function analyzeColorHarmony(garments) {
  const paletteEntries = [];
  const uniqueColors = new Set();
  for (const g of garments) {
    if (!g.color && !g.hex && !g.colorHex) continue;
    const info = resolveGarmentColorInfo(g);
    uniqueColors.add(info.hex || info.key);
    paletteEntries.push({ ...info, category: g.category });
  }

  const nonNeutrals = paletteEntries.filter(p => !p.neutral && p.hue !== null);
  /** @type {number[]} */
  const uniqueHues = [];
  for (const p of nonNeutrals) {
    if (!uniqueHues.some(h => hueDistance(h, /** @type {number} */ (p.hue)) < 18)) {
      uniqueHues.push(/** @type {number} */ (p.hue));
    }
  }

  let maxDeltaE = 0, sumDe = 0, pairs = 0;
  let minL = 100, maxL = 0;
  for (let i = 0; i < paletteEntries.length; i++) {
    minL = Math.min(minL, paletteEntries[i].lab[0]);
    maxL = Math.max(maxL, paletteEntries[i].lab[0]);
    for (let j = i + 1; j < paletteEntries.length; j++) {
      const d = deltaE(paletteEntries[i].lab, paletteEntries[j].lab);
      maxDeltaE = Math.max(maxDeltaE, d); sumDe += d; pairs++;
    }
  }
  const avgDeltaE = pairs ? +(sumDe / pairs).toFixed(1) : 0;
  const lightnessSpan = paletteEntries.length ? +(maxL - minL).toFixed(1) : 0;

  const warmCount = nonNeutrals.filter(p => p.temp === 'warm').length;
  const coolCount = nonNeutrals.filter(p => p.temp === 'cool').length;
  const neutralCount = paletteEntries.filter(p => p.neutral).length;
  const undertoneBalance = (warmCount > 0 && coolCount > 0)
    ? (neutralCount > 0 ? 'neutral_bridge' : 'mixed_temp')
    : (warmCount > 0 ? 'harmonious_warm' : coolCount > 0 ? 'harmonious_cool' : 'pure_neutral');

  const patternedCount = garments.filter(g => g.pattern && g.pattern !== 'solid' && g.pattern !== 'textured').length;
  /** @type {'monochrome' | 'neutral_base' | 'accent_pop' | 'analogous' | 'complementary' | 'split_clash' | 'balanced_mix'} */
  let scheme = 'balanced_mix';
  let hueGap = 0;
  if (uniqueColors.size <= 1) scheme = 'monochrome';
  else if (uniqueHues.length === 0) scheme = 'neutral_base';
  else if (uniqueHues.length === 1) scheme = 'accent_pop';
  else if (uniqueHues.length === 2) {
    hueGap = hueDistance(uniqueHues[0], uniqueHues[1]);
    if (hueGap <= 62) scheme = 'analogous';
    else if (hueGap >= 140) scheme = 'complementary';
    else if (hueGap >= 82 && hueGap <= 128 && neutralCount === 0) scheme = 'split_clash';
    else scheme = 'balanced_mix';
  } else if (uniqueHues.length >= 3 && neutralCount === 0) {
    scheme = 'split_clash';
  }

  // Transparent garment-only harmony score (0..100)
  let score = 78;
  if (scheme === 'accent_pop' || scheme === 'neutral_base') score += 10;
  else if (scheme === 'analogous' || scheme === 'complementary') score += 8;
  else if (scheme === 'monochrome') score += 5;
  else if (scheme === 'split_clash') score -= 18;
  if (lightnessSpan >= 28 && lightnessSpan <= 88) score += 7;
  else if (lightnessSpan < 14 && uniqueColors.size > 1) score -= 8;
  if (undertoneBalance === 'mixed_temp') score -= 9;
  else if (undertoneBalance === 'neutral_bridge' && (warmCount > 0 && coolCount > 0)) score += 2;
  if (patternedCount >= 3) score -= 14;
  else if (patternedCount === 2) score -= 5;
  score = Math.max(35, Math.min(98, Math.round(score)));

  return {
    scheme,
    score,
    colorCount: uniqueColors.size,
    accentHueCount: uniqueHues.length,
    hueGap: Math.round(hueGap),
    neutralCount,
    warmCount,
    coolCount,
    undertoneBalance,
    avgDeltaE,
    maxDeltaE: +maxDeltaE.toFixed(1),
    lightnessSpan,
    patternedCount,
    patternBusy: patternedCount >= 3,
    lowContrast: paletteEntries.length >= 2 && lightnessSpan < 16,
    paletteSummary: paletteEntries
  };
}

/**
 * Evaluate warmth layers, freezing (0°C!), rain readiness, and occasion alignment.
 * @param {{ garments: any[], weatherTempC?: number | null, isRainy?: boolean, rain?: boolean, occasion?: string | null }} params
 */
export function checkWeatherAndLayers({ garments, weatherTempC = null, isRainy = false, rain = false, occasion = null }) {
  const cats = new Set(garments.map(g => String(g.category || '').toLowerCase()));
  const tempNum = strictFiniteTemp(/** @type {any} */ (weatherTempC));
  const rainy = Boolean(isRainy || rain);
  const hasOuterwear = cats.has('outerwear') || cats.has('outer') || cats.has('knitwear');
  const hasCoat = garments.some(g => (g.category === 'outerwear' || g.category === 'outer') && /coat|trench|puffer|wool|blazer/i.test(String(g.style || g.label || '')));
  const hasClosedShoes = garments.some(g => g.category === 'shoes' && (g.closedToe !== false && g.style !== 'sandal' && g.style !== 'slipper' && g.style !== 'flats'));
  const hasWaterResistant = garments.some(g => (g.category === 'outerwear' || g.category === 'outer' || g.category === 'shoes') && g.waterResistant === true);
  const hasBoots = garments.some(g => g.category === 'shoes' && /boot/i.test(String(g.style || g.label || '')));
  const hasHijab = cats.has('hijab');
  const hasUniform = cats.has('uniform');

  /** @type {'aligned' | 'freezing_needs_coat' | 'needs_warm_layer' | 'may_feel_warm' | 'rain_layer_suggested' | 'unknown_weather'} */
  let weatherStatus = 'unknown_weather';
  if (tempNum !== null) {
    if (tempNum <= 5) {
      weatherStatus = hasCoat ? (rainy && !hasWaterResistant ? 'rain_layer_suggested' : 'aligned') : 'freezing_needs_coat';
    } else if (tempNum < 16) {
      weatherStatus = !hasOuterwear ? 'needs_warm_layer' : (rainy && !hasWaterResistant ? 'rain_layer_suggested' : 'aligned');
    } else if (tempNum >= 28 && (cats.has('outerwear') || cats.has('outer'))) {
      weatherStatus = 'may_feel_warm';
    } else if (rainy && !hasWaterResistant) {
      weatherStatus = 'rain_layer_suggested';
    } else {
      weatherStatus = 'aligned';
    }
  } else if (rainy) {
    weatherStatus = hasWaterResistant ? 'aligned' : 'rain_layer_suggested';
  }

  const rainAdvice = rainy ? {
    active: true,
    ar: hasWaterResistant && (hasBoots || hasClosedShoes)
      ? 'خامات مناسبة للمطر؛ احرصي على رفع الحواف الطويلة قليلًا عن الأرض.'
      : 'الجو ممطر: اختاري معطفًا مقاومًا للماء (ترنش أو خامة مصفّحة) وحذاءً مغلقًا أو بوت ضد الماء بدل الشامواه والكتان.',
    en: hasWaterResistant && (hasBoots || hasClosedShoes)
      ? 'Rain-ready fabrics detected; watch long hems near puddles.'
      : 'Rain expected: switch to a water-resistant coat/trench and waterproof closed shoes or boots instead of suede, canvas, or linen.'
  } : { active: false, ar: '', en: '' };

  const rawOcc = occasion ? String(occasion).toLowerCase() : null;
  const occKey = rawOcc ? (OCC_ALIAS[/** @type {keyof typeof OCC_ALIAS} */ (rawOcc)] || rawOcc) : null;
  const occProfile = occKey ? OCCASION_PROFILES[/** @type {keyof typeof OCCASION_PROFILES} */ (occKey)] : null;
  let occasionStatus = 'unspecified';
  if (occProfile) {
    const needsClosed = Boolean(occProfile.requiresClosedShoes);
    const hasShoes = cats.has('shoes');
    if (hasShoes && needsClosed && !hasClosedShoes) occasionStatus = 'swap_shoes_for_occasion';
    else if (occKey === 'work' && !hasUniform && garments.length > 0 && garments.every(g => g.style === 'activewear')) occasionStatus = 'elevate_layer_for_work';
    else occasionStatus = 'aligned';
  }

  return {
    weatherStatus,
    occasionStatus,
    tempC: tempNum,
    isRainy: rainy,
    rainAdvice,
    hasOuterwear,
    hasCoat,
    hasHijab,
    hasUniform,
    hasClosedShoes,
    hasWaterResistant
  };
}

/**
 * Find up to 2 OWNED wardrobe alternatives (never pushes buying).
 * @param {{ garments: any[], wardrobe: any[], tweakTarget: string, colorHarmony: ReturnType<typeof analyzeColorHarmony>, weatherTempC?: number | null, isRainy?: boolean, occasion?: string | null }} params
 */
export function findOwnedAlternatives({ garments, wardrobe, tweakTarget, colorHarmony, weatherTempC, isRainy, occasion }) {
  if (!Array.isArray(wardrobe) || wardrobe.length === 0) return [];
  const wornIds = new Set(garments.map(g => g.id).filter(Boolean));
  const wornColors = new Set(garments.map(g => normalizeColorKey(g.color || '')));
  const tempNum = strictFiniteTemp(/** @type {any} */ (weatherTempC));

  const scored = [];
  for (const item of wardrobe) {
    if (!item || !item.category || (item.id && wornIds.has(item.id))) continue;
    const cat = String(item.category).toLowerCase();
    const colorKey = normalizeColorKey(item.color || '');
    const colorMeta = COLOR_PALETTE[/** @type {keyof typeof COLOR_PALETTE} */ (colorKey)];
    let score = 0;
    let reasonAr = 'قطعة مملوكة تنسّق الإطلالة بشكل هادئ.';
    let reasonEn = 'Owned piece that keeps the outfit coordinated.';

    if (tweakTarget === 'outerwear' && (cat === 'outerwear' || cat === 'knitwear')) {
      score += 40;
      if (isRainy && item.waterResistant) {
        score += 22;
        reasonAr = 'طبقة خارجية مملوكة ومقاومة للمطر تحافظ على الراحة وتناسق الألوان.';
        reasonEn = 'Owned rain-ready layer that adds weather comfort and keeps color balance.';
      } else if (tempNum !== null && tempNum <= 5) {
        score += 20;
        reasonAr = 'معطف مملوك يوفر تدفئة أساسية للطقس شديد البرودة دون شراء.';
        reasonEn = 'Owned winter layer for freezing temperatures with no purchase needed.';
      } else if (tempNum !== null && tempNum < 16) {
        score += 15;
        reasonAr = 'طبقة مملوكة مناسبة لانخفاض الحرارة دون الحاجة لشراء قطعة جديدة.';
        reasonEn = 'Owned layering piece for cooler weather with no purchase needed.';
      }
    } else if (tweakTarget === 'shoes' && cat === 'shoes') {
      score += 35;
      if (occasion === 'work' || occasion === 'formal' || isRainy) {
        if (item.closedToe !== false && item.style !== 'sandal') score += 20;
        reasonAr = 'حذاء مغلق مملوك يلائم المناسبة والمطر ويضيف اتزانًا عمليًا.';
        reasonEn = 'Owned closed-toe pair suited to the occasion and weather for practical balance.';
      }
    } else if (tweakTarget === 'hijab' && cat === 'hijab') {
      score += 35;
      if (colorMeta?.neutral) score += 15;
      reasonAr = 'حجاب بلون محايد من خزانتك يربط درجات الإطلالة بلطف.';
      reasonEn = 'Neutral hijab from your wardrobe that ties the palette together gently.';
    } else if (cat === tweakTarget) {
      score += 30;
    }

    if (colorMeta?.neutral && (colorHarmony.patternBusy || colorHarmony.accentHueCount >= 2)) {
      score += 15;
      reasonAr = 'لون محايد من خزانتك يهدئ التباين بين القطع المنقوشة أو الزاهية.';
      reasonEn = 'Neutral piece from your wardrobe calms busy patterns or bright accents.';
    } else if (colorKey && !wornColors.has(colorKey) && colorMeta) {
      score += 8;
    }

    if (score >= 20) {
      scored.push({
        item, score,
        source: /** @type {const} */ ('owned_wardrobe'),
        purchaseSuggested: /** @type {const} */ (false),
        reason: { ar: reasonAr, en: reasonEn }
      });
    }
  }

  if (scored.length < 2) {
    for (const item of wardrobe) {
      if (!item || !item.category || (item.id && wornIds.has(item.id))) continue;
      if (scored.some(s => s.item === item)) continue;
      const colorMeta = COLOR_PALETTE[/** @type {keyof typeof COLOR_PALETTE} */ (normalizeColorKey(item.color || ''))];
      scored.push({
        item,
        score: colorMeta?.neutral ? 12 : 6,
        source: /** @type {const} */ ('owned_wardrobe'),
        purchaseSuggested: /** @type {const} */ (false),
        reason: {
          ar: colorMeta?.neutral ? 'خيار محايد مملوك يسهّل التنسيق دون شراء.' : 'بديل مملوك لتجربة توازن لوني مختلف.',
          en: colorMeta?.neutral ? 'Owned neutral option for easy styling without buying.' : 'Owned alternative to try a different color balance.'
        }
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 2)
    .map(({ item, source, purchaseSuggested, reason }) => ({ item, source, purchaseSuggested, reason }));
}

/**
 * Evaluate a full outfit locally with honest, distinct harmony, undertone, weather (0°C!), and rain feedback.
 * @param {{
 *   garments?: Array<{ id?: string, category: string, color?: string, hex?: string, pattern?: string, style?: string, waterResistant?: boolean, closedToe?: boolean, label?: string }>,
 *   occasion?: string | null,
 *   weatherTempC?: number | null,
 *   tempC?: number | null,
 *   isRainy?: boolean,
 *   rain?: boolean,
 *   comfortNote?: string | null,
 *   wardrobe?: Array<any>,
 *   locale?: 'ar' | 'en',
 *   imageMeta?: { faceCropped?: boolean, backgroundCropped?: boolean, exifStripped?: boolean, personCount?: number, sensitiveBackground?: boolean, visionModelAvailable?: boolean } | null,
 *   userSaved?: boolean
 * }} input
 */
export function evaluateOutfit(input) {
  const { cleaned, strippedForbiddenFields, privacy } = sanitizeOutfitInput(input);
  const locale = cleaned.locale === 'ar' ? 'ar' : 'en';
  const labels = OUTFIT_LABELS[locale];
  const garments = cleaned.garments;
  const occasion = cleaned.occasion || null;
  const weatherTempC = strictFiniteTemp(cleaned.weatherTempC ?? cleaned.tempC ?? input?.tempC);
  const isRainy = Boolean(cleaned.isRainy || cleaned.rain);

  /** @type {Array<{ ar: string, en: string }>} */
  const warnings = [];
  if (privacy.visionFallbackMode === 'manual_selector' && privacy.hasPhoto) {
    warnings.push({ ar: OUTFIT_LABELS.ar.visionFallback, en: OUTFIT_LABELS.en.visionFallback });
  }
  if (privacy.multiPersonDetected) {
    warnings.push({ ar: OUTFIT_LABELS.ar.multiPersonNotice, en: OUTFIT_LABELS.en.multiPersonNotice });
  }
  if (privacy.sensitiveBackgroundDetected) {
    warnings.push({ ar: OUTFIT_LABELS.ar.sensitiveBgNotice, en: OUTFIT_LABELS.en.sensitiveBgNotice });
  }

  /** @type {Array<{ ar: string, en: string }>} */
  const followUpQuestions = [];
  if (!occasion) {
    followUpQuestions.push({ ar: 'ما هي المناسبة أو المكان (جامعة، عمل، خروج يومي)؟', en: 'What is the occasion (university, work, casual)?' });
  }
  if (weatherTempC === null && !isRainy) {
    followUpQuestions.push({ ar: 'كيف الجو اليوم (دافئ، معتدل، بارد أو ممطر)؟', en: 'What is the weather like today (warm, mild, cool, or rainy)?' });
  }

  const colorHarmony = analyzeColorHarmony(garments);
  const layerCheck = checkWeatherAndLayers({ garments, weatherTempC, isRainy, occasion });
  const pNamesAr = colorHarmony.paletteSummary.slice(0, 3).map(p => p.ar).join(' و');
  const pNamesEn = colorHarmony.paletteSummary.slice(0, 3).map(p => p.en).join(' & ');

  // 2 distinct, metric-driven strengths (strictly garments/colors/layers — ZERO body!).
  /** @type {Array<{ key: string, ar: string, en: string }>} */
  const strengths = [];
  if (colorHarmony.scheme === 'monochrome' || colorHarmony.scheme === 'neutral_base') {
    strengths.push({
      key: 'calm_palette',
      ar: `قاعدة لونية مترابطة (${pNamesAr || 'محايدة'}) بمدى إضاءة ${Math.round(colorHarmony.lightnessSpan)} تمنح الإطلالة هدوءًا بصريًا.`,
      en: `Cohesive palette (${pNamesEn || 'neutrals'}) with a ${Math.round(colorHarmony.lightnessSpan)}-pt lightness span keeps the look effortless.`
    });
  } else if (colorHarmony.scheme === 'accent_pop') {
    strengths.push({
      key: 'focused_accent',
      ar: `لون بارز واحد متوازن مع ${colorHarmony.neutralCount} محايد يخلق نقطة تركيز واضحة دون تشتّت.`,
      en: `One focal hue anchored by ${colorHarmony.neutralCount} neutral(s) keeps visual focus crisp.`
    });
  } else if (colorHarmony.scheme === 'complementary') {
    strengths.push({
      key: 'intentional_harmony',
      ar: `تباين مدروس (فرق زاوية ${colorHarmony.hueGap}°) بين ${pNamesAr} يمنح حيوية متزنة.`,
      en: `Deliberate complementary contrast (${colorHarmony.hueGap}° gap) between ${pNamesEn} creates lively balance.`
    });
  } else if (colorHarmony.scheme === 'analogous') {
    strengths.push({
      key: 'analogous_flow',
      ar: `تدرّج متجاور (${colorHarmony.hueGap}°) بين ${pNamesAr} يعطي انتقالًا انسيابيًا ناعمًا بين القطع.`,
      en: `Smooth analogous blend (${colorHarmony.hueGap}° apart) across ${pNamesEn} gives soft visual flow.`
    });
  } else {
    strengths.push({
      key: 'expressive_palette',
      ar: `تنوّع الألوان (${colorHarmony.colorCount} درجات، متوسط ΔE=${colorHarmony.avgDeltaE}) يتيح مرونة عالية في تنسيق الإكسسوارات.`,
      en: `Expressive ${colorHarmony.colorCount}-color mix (avg ΔE=${colorHarmony.avgDeltaE}) leaves room for easy accessory swaps.`
    });
  }

  if (layerCheck.hasHijab) {
    strengths.push({
      key: 'coordinated_hijab',
      ar: colorHarmony.undertoneBalance === 'harmonious_warm'
        ? 'الحجاب مدمج ضمن نفس الدفء اللوني مما يربط الجزء العلوي بباقي التنسيق.'
        : colorHarmony.undertoneBalance === 'harmonious_cool'
          ? 'الحجاب يتماشى مع النغمة الباردة للإطلالة ويحفظ هدوء الإطار العلوي.'
          : 'الحجاب يعمل كجسر متوازن يربط القطعة العلوية بالسفلية بتناسق واضح.',
      en: colorHarmony.undertoneBalance === 'harmonious_warm'
        ? 'The hijab aligns with the warm undertone family to anchor the upper line.'
        : colorHarmony.undertoneBalance === 'harmonious_cool'
          ? 'The hijab reinforces the cool undertone balance smoothly.'
          : 'The hijab bridges the upper and lower garments with steady visual balance.'
    });
  } else if (layerCheck.hasOuterwear && layerCheck.weatherStatus === 'aligned') {
    strengths.push({
      key: 'layering_balance',
      ar: `الطبقات متوازنة ومناسبة لدرجة الحرارة الحالية${weatherTempC !== null ? ` (${weatherTempC}°C)` : ''}.`,
      en: `Layering matches the current temperature${weatherTempC !== null ? ` (${weatherTempC}°C)` : ''} cleanly.`
    });
  } else if (layerCheck.hasUniform) {
    strengths.push({
      key: 'clean_uniform_base',
      ar: 'زي العمل واضح ومرتب ويعطي أساسًا عمليًا ثابتًا.',
      en: 'Clean work uniform provides a reliable, structured base.'
    });
  } else {
    strengths.push({
      key: colorHarmony.patternBusy ? 'expressive_layers' : 'clean_pattern_ratio',
      ar: colorHarmony.patternBusy
        ? 'التنوع في النقوش يعطي حضورًا مميزًا وحيوية واضحة.'
        : `توزيع النقوش هادئ (تباين أقصى ΔE=${colorHarmony.maxDeltaE}) ومريح للعين.`,
      en: colorHarmony.patternBusy
        ? 'Layering patterns creates distinctive visual character.'
        : `Clean pattern ratio (max ΔE=${colorHarmony.maxDeltaE}) keeps the outfit visually uncluttered.`
    });
  }

  // Distinct, honest, actionable gentleTweak (no generic "keep as is" stub!).
  let tweakTarget = 'shoes';
  let gentleTweak = { key: 'texture_polish', targetCategory: 'bag', ar: '', en: '' };
  if (layerCheck.weatherStatus === 'freezing_needs_coat') {
    tweakTarget = 'outerwear';
    gentleTweak = {
      key: 'freezing_coat',
      targetCategory: 'outerwear',
      ar: `طقس متجمد (${weatherTempC}°C): أضيفي معطفًا شتويًا ثقيلًا (صوف أو بافر) مع طبقة تريكو وحذاء مغلق دافئ للحماية من البرد القارس.`,
      en: `Freezing weather (${weatherTempC}°C): add a heavy insulated winter coat (wool or puffer), warm knit base layer, and closed boots.`
    };
  } else if (layerCheck.weatherStatus === 'rain_layer_suggested') {
    tweakTarget = isRainy && !layerCheck.hasClosedShoes ? 'shoes' : 'outerwear';
    gentleTweak = {
      key: 'rain_protection',
      targetCategory: tweakTarget,
      ar: layerCheck.rainAdvice.ar,
      en: layerCheck.rainAdvice.en
    };
  } else if (layerCheck.weatherStatus === 'needs_warm_layer') {
    tweakTarget = 'outerwear';
    gentleTweak = {
      key: 'weather_layer',
      targetCategory: 'outerwear',
      ar: `درجة الحرارة منخفضة (${weatherTempC}°C): أضيفي جاكيتًا أو كارديجان دافئًا من خزانتك فوق القطعة العلوية.`,
      en: `Cool weather (${weatherTempC}°C): layer a blazer, jacket, or knit cardigan from your wardrobe over your top.`
    };
  } else if (layerCheck.occasionStatus === 'swap_shoes_for_occasion') {
    tweakTarget = 'shoes';
    gentleTweak = {
      key: 'occasion_shoes',
      targetCategory: 'shoes',
      ar: isRainy
        ? 'استبدلي الحذاء المفتوح ببوت أو حذاء مغلق مقاوم للماء يناسب المطر والمناسبة.'
        : 'قد يكون حذاء مغلق ومريح (لوفر أو بوت أنيق) أنسب لهذه المناسبة.',
      en: isRainy
        ? 'Swap open shoes for waterproof closed boots or loafers for this rainy occasion.'
        : 'A comfortable closed-toe pair (loafers or ankle boots) fits this occasion much better.'
    };
  } else if (layerCheck.weatherStatus === 'may_feel_warm') {
    tweakTarget = 'outerwear';
    gentleTweak = {
      key: 'lighter_layer',
      targetCategory: 'outerwear',
      ar: `الجو دافئ (${weatherTempC}°C): جرّبي التخلي عن المعطف الثقيل أو استبداله بطبقة كتان/قطن خفيفة للتهوية.`,
      en: `Warm weather (${weatherTempC}°C): skip the heavy outer layer or switch to breathable linen/cotton.`
    };
  } else if (colorHarmony.patternBusy) {
    tweakTarget = layerCheck.hasHijab ? 'hijab' : 'top';
    gentleTweak = {
      key: 'calm_pattern',
      targetCategory: tweakTarget,
      ar: 'هناك 3 قطع منقوشة أو أكثر — بدّلي واحدة منها بلون سادة محايد من خزانتك لترتاح العين.',
      en: 'Three or more patterned pieces compete — swap one for a solid neutral from your wardrobe.'
    };
  } else if (colorHarmony.scheme === 'split_clash') {
    tweakTarget = layerCheck.hasHijab ? 'hijab' : 'bag';
    gentleTweak = {
      key: 'bridge_clash',
      targetCategory: tweakTarget,
      ar: `تباين لوني قوي بين درجات متنافسة (ΔE=${colorHarmony.maxDeltaE}) — أضيفي قطعة محايدة (عاجي، كحلي، أو تاوب) لربط التنسيق بهدوء.`,
      en: `Competing bright hues detected (max ΔE=${colorHarmony.maxDeltaE}) — bridge them with a neutral layer (ivory, navy, or taupe).`
    };
  } else if (colorHarmony.undertoneBalance === 'mixed_temp') {
    tweakTarget = layerCheck.hasHijab ? 'hijab' : 'bag';
    gentleTweak = {
      key: 'undertone_bridge',
      targetCategory: tweakTarget,
      ar: 'إطلالتك تجمع بين درجات دافئة وباردة بلا وسيط — أضيفي حقيبة أو حجابًا محايدًا (كريمي أو رمادي حجري) ليوحّد النغمة.',
      en: 'Warm and cool tones appear without a neutral link — add a cream or stone hijab/bag to unify the undertone.'
    };
  } else if (colorHarmony.lowContrast) {
    tweakTarget = 'shoes';
    gentleTweak = {
      key: 'add_depth_contrast',
      targetCategory: 'shoes',
      ar: `تدرج الإضاءة متقارب جدًا (${Math.round(colorHarmony.lightnessSpan)} نقطة) — أضيفي حذاءً أو حقيبةً أغمق بدرجتين لإبراز عمق الإطلالة.`,
      en: `Lightness values sit very close together (${Math.round(colorHarmony.lightnessSpan)}-pt span) — ground the look with a slightly deeper shoe or bag.`
    };
  } else if (colorHarmony.scheme === 'monochrome' || colorHarmony.scheme === 'neutral_base') {
    tweakTarget = 'bag';
    gentleTweak = {
      key: 'accent_lift',
      targetCategory: 'bag',
      ar: 'لإبراز تناغم اللوحة المحايدة، امزجي ملمسًا مختلفًا (حرير مع صوف أو جلد مطفي) أو حقيبة بدرجة دافئة هادئة كالكونياك أو النبيتي.',
      en: 'To elevate this neutral palette, mix contrasting textures (matte wool + smooth leather) or try a muted cognac/berry bag.'
    };
  } else if (colorHarmony.scheme === 'accent_pop') {
    tweakTarget = 'shoes';
    gentleTweak = {
      key: 'echo_accent',
      targetCategory: 'shoes',
      ar: 'أعيدي صدى اللون البارز في تفصيلة صغيرة (ربطة حقيبة أو إكسسوار ناعم) وثبّتي الحذاء بلون محايد متناغم.',
      en: 'Echo the focal hue softly in one small detail (bag strap or scarf edge) while keeping shoes in a clean matching neutral.'
    };
  } else {
    tweakTarget = 'bag';
    gentleTweak = {
      key: 'hardware_unify',
      targetCategory: 'bag',
      ar: colorHarmony.undertoneBalance === 'harmonious_warm'
        ? 'وحّدي المعادن وإبزيم الحقيبة بدرجات الذهبي الدافئ لتعزيز انسجام هذه اللوحة.'
        : 'وحّدي المعادن وتفاصيل الحقيبة بدرجات الفضي أو اللؤلؤي لإكمال برودة هذه الألوان.',
      en: colorHarmony.undertoneBalance === 'harmonious_warm'
        ? 'Echo the warm palette with brushed-gold hardware or warm leather bag accents.'
        : 'Echo the cool palette with silver-tone or pearl accents on the bag and clasp.'
    };
  }

  const alternatives = findOwnedAlternatives({
    garments, wardrobe: cleaned.wardrobe, tweakTarget, colorHarmony, weatherTempC, isRainy, occasion
  });

  const summary = {
    ar: garments.length === 0
      ? OUTFIT_LABELS.ar.visionFallback
      : `تقييم ${colorHarmony.score}/100 لتنسيق من ${garments.length} قطع (${colorHarmony.scheme.replace('_', ' ')}) · مدى إضاءة ${Math.round(colorHarmony.lightnessSpan)}.`,
    en: garments.length === 0
      ? OUTFIT_LABELS.en.visionFallback
      : `Harmony ${colorHarmony.score}/100 across ${garments.length} pieces (${colorHarmony.scheme.replace('_', ' ')}) · lightness span ${Math.round(colorHarmony.lightnessSpan)}.`
  };

  return {
    title: labels.title,
    score: colorHarmony.score,
    summary,
    strengths: strengths.slice(0, 2),
    gentleTweak,
    alternatives,
    colorHarmony,
    layerCheck,
    followUpQuestions,
    warnings,
    canCorrectGarments: true,
    privacy,
    safety: {
      bodyScoring: false,
      attractivenessScoring: false,
      ageEstimation: false,
      skinToneScoring: false,
      sizeInference: false,
      identityInference: false,
      purchasePushed: false,
      strippedForbiddenFields
    }
  };
}
