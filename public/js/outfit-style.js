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
 * BloomDay Full Outfit Style Analyzer (V1).
 * Pure ES module, 100% Node.js & browser safe (no DOM globals required).
 *
 * Strict prohibitions & privacy invariants:
 *   - ZERO body, weight, BMI, size, attractiveness, beauty, age, skin-tone, or identity scoring.
 *   - Any forbidden signals supplied are stripped and never evaluated.
 *   - Temporary local-only analysis unless the user explicitly saves.
 *   - Never claims to see photo pixels when no local vision model is connected — falls back to manual selection.
 *   - Never pushes buying when owned wardrobe alternatives exist.
 *   - Returns descriptive styling feedback, 2 strengths, 1 gentle tweak, and up to 2 owned wardrobe alternatives.
 */

export const GARMENT_CATEGORIES = Object.freeze([
  'top',
  'bottom',
  'dress',
  'outerwear',
  'hijab',
  'shoes',
  'bag',
  'accessory',
  'uniform',
  'knitwear',
  'activewear'
]);

export const PATTERN_TYPES = Object.freeze([
  'solid',
  'striped',
  'plaid',
  'floral',
  'geometric',
  'polka_dot',
  'textured',
  'printed'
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
 * Color wheel metadata purely for garment-to-garment harmony (NEVER skin-tone matching).
 * @type {Readonly<Record<string, { hue: number | null, neutral: boolean, temp: 'warm' | 'cool' | 'neutral', ar: string, en: string }>>}
 */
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
  uni: { formality: 2, ar: 'الجامعة', en: 'university' },
  work: { formality: 4, requiresClosedShoes: true, ar: 'العمل', en: 'work' },
  formal: { formality: 5, requiresClosedShoes: true, ar: 'مناسبة رسمية', en: 'formal event' },
  casual: { formality: 1, ar: 'يومي مريح', en: 'casual day' },
  sport: { formality: 0, ar: 'رياضة أو مشي', en: 'sport or walking' },
  rainy_commute: { formality: 2, requiresClosedShoes: true, ar: 'تنقل في جو ممطر', en: 'rainy commute' },
  home: { formality: 0, ar: 'البيت', en: 'home comfort' }
});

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

/**
 * Normalize color key safely.
 * @param {string} raw
 * @returns {string}
 */
function normalizeColorKey(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/**
 * Circular hue distance in degrees (0..180).
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function hueDistance(a, b) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Recursively strip forbidden body/weight/attractiveness/age/skin-tone/size/identity fields.
 * @param {any} value
 * @param {string[]} stripped
 * @param {string} prefix
 * @returns {any}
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

/**
 * Sanitize outfit request payload and enforce privacy/image metadata invariants.
 * @param {any} rawInput
 */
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

/**
 * Analyze garment-to-garment color harmony (neutral/monochrome/analogous/complementary/accent_pop/balanced_mix).
 * @param {Array<{ category: string, color: string, pattern?: string }>} garments
 */
export function analyzeColorHarmony(garments) {
  const paletteEntries = [];
  const uniqueColors = new Set();
  for (const g of garments) {
    const key = normalizeColorKey(g.color);
    if (!key) continue;
    uniqueColors.add(key);
    const meta = COLOR_PALETTE[/** @type {keyof typeof COLOR_PALETTE} */ (key)];
    if (meta) paletteEntries.push({ key, ...meta });
  }

  const nonNeutrals = paletteEntries.filter(p => !p.neutral && p.hue !== null);
  /** @type {number[]} */
  const uniqueHues = [];
  for (const p of nonNeutrals) {
    if (!uniqueHues.some(h => hueDistance(h, /** @type {number} */ (p.hue)) < 18)) {
      uniqueHues.push(/** @type {number} */ (p.hue));
    }
  }

  const patternedCount = garments.filter(g => g.pattern && g.pattern !== 'solid' && g.pattern !== 'textured').length;
  /** @type {'monochrome' | 'neutral_base' | 'accent_pop' | 'analogous' | 'complementary' | 'balanced_mix'} */
  let scheme = 'balanced_mix';
  if (uniqueColors.size <= 1) scheme = 'monochrome';
  else if (uniqueHues.length === 0) scheme = 'neutral_base';
  else if (uniqueHues.length === 1) scheme = 'accent_pop';
  else if (uniqueHues.length === 2) {
    const dist = hueDistance(uniqueHues[0], uniqueHues[1]);
    if (dist <= 65) scheme = 'analogous';
    else if (dist >= 135) scheme = 'complementary';
    else scheme = 'balanced_mix';
  }

  return {
    scheme,
    colorCount: uniqueColors.size,
    accentHueCount: uniqueHues.length,
    neutralCount: paletteEntries.filter(p => p.neutral).length,
    patternedCount,
    patternBusy: patternedCount >= 3
  };
}

/**
 * Evaluate warmth layers, rain readiness, and occasion alignment purely from garment attributes.
 * @param {{ garments: any[], weatherTempC?: number | null, isRainy?: boolean, occasion?: string | null }} params
 */
export function checkWeatherAndLayers({ garments, weatherTempC = null, isRainy = false, occasion = null }) {
  const cats = new Set(garments.map(g => String(g.category || '').toLowerCase()));
  const hasOuterwear = cats.has('outerwear') || cats.has('knitwear');
  const hasClosedShoes = garments.some(g => g.category === 'shoes' && (g.closedToe !== false && g.style !== 'sandal' && g.style !== 'slipper'));
  const hasWaterResistant = garments.some(g => (g.category === 'outerwear' || g.category === 'shoes') && g.waterResistant === true);
  const hasHijab = cats.has('hijab');
  const hasUniform = cats.has('uniform');

  /** @type {'aligned' | 'needs_warm_layer' | 'may_feel_warm' | 'rain_layer_suggested' | 'unknown_weather'} */
  let weatherStatus = 'unknown_weather';
  if (typeof weatherTempC === 'number' && Number.isFinite(weatherTempC)) {
    if (weatherTempC < 16 && !hasOuterwear) weatherStatus = 'needs_warm_layer';
    else if (weatherTempC >= 28 && cats.has('outerwear')) weatherStatus = 'may_feel_warm';
    else if (isRainy && !hasWaterResistant && !hasOuterwear) weatherStatus = 'rain_layer_suggested';
    else weatherStatus = 'aligned';
  } else if (isRainy) {
    weatherStatus = hasOuterwear || hasWaterResistant ? 'aligned' : 'rain_layer_suggested';
  }

  const occKey = occasion ? String(occasion).toLowerCase() : null;
  const occProfile = occKey ? OCCASION_PROFILES[/** @type {keyof typeof OCCASION_PROFILES} */ (occKey)] : null;
  let occasionStatus = 'unspecified';
  if (occProfile) {
    const needsClosed = Boolean(occProfile.requiresClosedShoes);
    const hasShoes = cats.has('shoes');
    if (hasShoes && needsClosed && !hasClosedShoes) occasionStatus = 'swap_shoes_for_occasion';
    else if (occKey === 'work' && !hasUniform && garments.every(g => g.style === 'activewear')) occasionStatus = 'elevate_layer_for_work';
    else occasionStatus = 'aligned';
  }

  return {
    weatherStatus,
    occasionStatus,
    hasOuterwear,
    hasHijab,
    hasUniform,
    hasClosedShoes,
    hasWaterResistant
  };
}

/**
 * Find up to 2 OWNED wardrobe alternatives to support the gentle tweak (never pushes buying).
 * @param {{ garments: any[], wardrobe: any[], tweakTarget: string, colorHarmony: ReturnType<typeof analyzeColorHarmony>, weatherTempC?: number | null, isRainy?: boolean, occasion?: string | null }} params
 */
export function findOwnedAlternatives({ garments, wardrobe, tweakTarget, colorHarmony, weatherTempC, isRainy, occasion }) {
  if (!Array.isArray(wardrobe) || wardrobe.length === 0) return [];
  const wornIds = new Set(garments.map(g => g.id).filter(Boolean));
  const wornColors = new Set(garments.map(g => normalizeColorKey(g.color)));

  const scored = [];
  for (const item of wardrobe) {
    if (!item || !item.category || (item.id && wornIds.has(item.id))) continue;
    const cat = String(item.category).toLowerCase();
    const colorKey = normalizeColorKey(item.color);
    const colorMeta = COLOR_PALETTE[/** @type {keyof typeof COLOR_PALETTE} */ (colorKey)];
    let score = 0;
    let reasonAr = 'قطعة مملوكة تنسّق الإطلالة بشكل هادئ.';
    let reasonEn = 'Owned piece that keeps the outfit coordinated.';

    if (tweakTarget === 'outerwear' && (cat === 'outerwear' || cat === 'knitwear')) {
      score += 40;
      if (isRainy && item.waterResistant) {
        score += 20;
        reasonAr = 'طبقة خارجية مملوكة ومناسبة للمطر تحافظ على الراحة وتناسق الألوان.';
        reasonEn = 'Owned rain-ready layer that adds weather comfort and keeps color balance.';
      } else if (typeof weatherTempC === 'number' && weatherTempC < 16) {
        score += 15;
        reasonAr = 'طبقة مملوكة مناسبة لانخفاض الحرارة دون الحاجة لشراء قطعة جديدة.';
        reasonEn = 'Owned layering piece for cooler weather with no purchase needed.';
      }
    } else if (tweakTarget === 'shoes' && cat === 'shoes') {
      score += 35;
      if (occasion === 'work' || occasion === 'formal' || isRainy) {
        if (item.closedToe !== false && item.style !== 'sandal') score += 20;
        reasonAr = 'حذاء مغلق مملوك يلائم المناسبة ويضيف اتزانًا عمليًا.';
        reasonEn = 'Owned closed-toe pair suited to the occasion for practical balance.';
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
        item,
        score,
        source: /** @type {const} */ ('owned_wardrobe'),
        purchaseSuggested: /** @type {const} */ (false),
        reason: { ar: reasonAr, en: reasonEn }
      });
    }
  }

  // Fallback: pick top owned neutral/versatile pieces if tweak-category match returned <2
  if (scored.length < 2) {
    for (const item of wardrobe) {
      if (!item || !item.category || (item.id && wornIds.has(item.id))) continue;
      if (scored.some(s => s.item === item)) continue;
      const colorMeta = COLOR_PALETTE[/** @type {keyof typeof COLOR_PALETTE} */ (normalizeColorKey(item.color))];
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

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ item, source, purchaseSuggested, reason }) => ({ item, source, purchaseSuggested, reason }));
}

/**
 * Evaluate a full outfit locally (flat-lay or worn, structured or manual selection).
 * Always returns descriptive feedback, 2 strengths, 1 gentle tweak, and up to 2 owned alternatives.
 * @param {{
 *   garments?: Array<{ id?: string, category: string, color: string, pattern?: string, style?: string, waterResistant?: boolean, closedToe?: boolean, label?: string }>,
 *   occasion?: string | null,
 *   weatherTempC?: number | null,
 *   isRainy?: boolean,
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
  const weatherTempC = typeof cleaned.weatherTempC === 'number' && Number.isFinite(cleaned.weatherTempC) ? cleaned.weatherTempC : null;
  const isRainy = Boolean(cleaned.isRainy);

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

  // Build exactly 2 descriptive strengths (strictly about garments/colors/coordination — NEVER body!).
  /** @type {Array<{ key: string, ar: string, en: string }>} */
  const strengths = [];
  if (colorHarmony.scheme === 'monochrome' || colorHarmony.scheme === 'neutral_base') {
    strengths.push({
      key: 'calm_palette',
      ar: 'لوحة ألوان هادئة ومتماسكة تمنح القطع ترابطًا سهل التنسيق.',
      en: 'Calm, cohesive color palette keeps the pieces seamlessly connected.'
    });
  } else if (colorHarmony.scheme === 'accent_pop') {
    strengths.push({
      key: 'focused_accent',
      ar: 'لون واحد بارز مع قاعدة محايدة يخلق نقطة تركيز متوازنة.',
      en: 'A single accent hue paired with neutrals creates a clear focal point.'
    });
  } else if (colorHarmony.scheme === 'complementary' || colorHarmony.scheme === 'analogous') {
    strengths.push({
      key: 'intentional_harmony',
      ar: `تناغم لوني مدروس (${colorHarmony.scheme === 'complementary' ? 'تباين متوازن' : 'تدرجات متجاورة'}) بين القطع.`,
      en: `Intentional ${colorHarmony.scheme} color relationship between the garments.`
    });
  } else {
    strengths.push({
      key: 'versatile_mix',
      ar: 'تشكيلة قطع عملية قابلة للتبديل بسهولة مع إضافات مختلفة.',
      en: 'Versatile garment combination that adapts easily with simple swaps.'
    });
  }

  if (layerCheck.hasHijab) {
    strengths.push({
      key: 'coordinated_hijab',
      ar: 'الحجاب مدمج ضمن تدرج ألوان الإطلالة ويحفظ تناسق الخط العلوي.',
      en: 'The hijab integrates neatly into the palette and anchors the upper layer.'
    });
  } else if (layerCheck.hasUniform) {
    strengths.push({
      key: 'clean_uniform_base',
      ar: 'زي العمل واضح ومرتب ويعطي أساسًا عمليًا ثابتًا.',
      en: 'Clean work uniform provides a reliable, structured base.'
    });
  } else if (layerCheck.hasOuterwear && layerCheck.weatherStatus === 'aligned') {
    strengths.push({
      key: 'layering_balance',
      ar: 'الطبقات متوازنة ومناسبة لدرجة الحرارة الحالية.',
      en: 'Layering feels well balanced for the current weather.'
    });
  } else if (!colorHarmony.patternBusy) {
    strengths.push({
      key: 'clean_pattern_ratio',
      ar: 'توزيع النقوش هادئ ومريح للعين دون ازدحام بصري.',
      en: 'Pattern distribution stays clean and visually uncluttered.'
    });
  } else {
    strengths.push({
      key: 'expressive_layers',
      ar: 'التنوع في النقوش يعطي القطع حضورًا لافتًا وشخصية واضحة.',
      en: 'Mixing textures and patterns gives the pieces distinctive visual interest.'
    });
  }

  // Keeping an outfit is a valid choice when no change is needed.
  let tweakTarget = 'accessory';
  let gentleTweak = {
    key: 'keep_as_is',
    targetCategory: '',
    ar: 'احتفظي بالتنسيق زي ما هو',
    en: 'Keep this outfit as is'
  };
  if (layerCheck.weatherStatus === 'needs_warm_layer' || layerCheck.weatherStatus === 'rain_layer_suggested') {
    tweakTarget = 'outerwear';
    gentleTweak = {
      key: 'weather_layer',
      targetCategory: 'outerwear',
      ar: isRainy
        ? 'أضيفي طبقة خارجية مقاومة للماء أو مظلة مريحة للمطر.'
        : 'أضيفي طبقة خفيفة إضافية (سترة أو جاكيت من خزانتك) لمواجهة البرودة.',
      en: isRainy
        ? 'Add a water-resistant outer layer from your wardrobe or carry an umbrella.'
        : 'Add one light outer layer from your wardrobe for cooler comfort.'
    };
  } else if (layerCheck.occasionStatus === 'swap_shoes_for_occasion') {
    tweakTarget = 'shoes';
    gentleTweak = {
      key: 'occasion_shoes',
      targetCategory: 'shoes',
      ar: 'قد يكون حذاء مغلق ومريح من خزانتك أنسب لهذه المناسبة أو للجو الممطر.',
      en: 'A comfortable closed-toe pair from your wardrobe would suit this occasion or weather nicely.'
    };
  } else if (colorHarmony.patternBusy) {
    tweakTarget = layerCheck.hasHijab ? 'hijab' : 'top';
    gentleTweak = {
      key: 'calm_pattern',
      targetCategory: tweakTarget,
      ar: 'بدّلي قطعة منقوشة واحدة بأخرى سادة محايدة من خزانتك لإبراز باقي القطع.',
      en: 'Try swapping one patterned piece for a solid neutral from your wardrobe so the other pieces stand out.'
    };
  } else if (layerCheck.weatherStatus === 'may_feel_warm') {
    tweakTarget = 'outerwear';
    gentleTweak = {
      key: 'lighter_layer',
      targetCategory: 'outerwear',
      ar: 'يمكنكِ التخلي عن الطبقة الخارجية الثقيلة أثناء التنقل للراحة في الجو الدافئ.',
      en: 'Consider skipping the heavier outer layer for warmer-weather comfort.'
    };
  }

  const alternatives = gentleTweak.key === 'keep_as_is' ? [] : findOwnedAlternatives({
    garments,
    wardrobe: cleaned.wardrobe,
    tweakTarget,
    colorHarmony,
    weatherTempC,
    isRainy,
    occasion
  });

  const summary = {
    ar: garments.length === 0
      ? OUTFIT_LABELS.ar.visionFallback
      : `تنسيق متماسك من ${garments.length} قطع بتناغم لوني (${colorHarmony.scheme})؛ ركّزنا على الراحة والطقس والألوان دون أي تقييم للشكل أو الجسم.`,
    en: garments.length === 0
      ? OUTFIT_LABELS.en.visionFallback
      : `Coordinated ${garments.length}-piece outfit with ${colorHarmony.scheme.replace('_', ' ')} palette harmony; focused strictly on garments, comfort, and weather.`
  };

  return {
    title: labels.title,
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
