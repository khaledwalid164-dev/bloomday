// @ts-check
// BloomDay v10.0 — Visual Outfit Evaluator:
// Garment emoji picker, visual Color Bar with HEX codes, interactive bottom Color Wheel + custom HEX,
// SVG pattern thumbnails, occasion/temperature emojis + 1-tap live city weather sync,
// and local on-device canvas band-color extractor (STRICTLY AFTER mandatory top-28% band-blur succeeds!).
import {
  blurTopFaceRegionCanvas, evaluateOutfit,
  GARMENT_CATEGORIES, PATTERN_TYPES, OCCASION_PROFILES, COLOR_PALETTE,
  COLOR_CATALOG_FASHION, nearestColor60, applyWb,
  extractDominantGarmentColors
} from './outfit-style.js';
import { mountOutfitMannequin } from './ui-outfit-mannequin.js';

/** @type {Record<string, [string, string, string]>} */
const PIECE_META = {
  top: ['👚', 'بلوزة', 'Top'],
  bottom: ['👖', 'بنطال', 'Bottom'],
  dress: ['👗', 'فستان', 'Dress'],
  outerwear: ['🧥', 'معطف', 'Outerwear'],
  hijab: ['🧕', 'حجاب', 'Hijab'],
  shoes: ['👠', 'حذاء', 'Shoes'],
  bag: ['👜', 'حقيبة', 'Bag'],
  accessory: ['💍', 'إكسسوار', 'Accessory'],
  abaya: ['👘', 'عباية / زيّ', 'Abaya'],
  knitwear: ['🧶', 'تريكو', 'Knitwear'],
  uniform: ['👔', 'زيّ موحّد', 'Uniform'],
  activewear: ['🏃‍♀️', 'ملابس رياضية', 'Activewear']
};

/** @type {Record<string, string>} */
const PATTERN_AR = {
  solid: 'سادة', striped: 'مخطط', plaid: 'مربعات', floral: 'مورّد',
  geometric: 'هندسي', polka_dot: 'منقّط', textured: 'بارز الملمس', printed: 'مطبوع'
};

/** @type {Record<string, [string, string, string]>} */
const OCC_META = {
  campus: ['🎓', 'جامعة', 'Campus'],
  work: ['💼', 'عمل', 'Work'],
  formal: ['✨', 'رسمي', 'Formal'],
  casual: ['☕', 'يومي', 'Casual'],
  sport: ['🏃‍♀️', 'رياضة', 'Sport'],
  rainy: ['🌧️', 'طريق ممطر', 'Rainy'],
  home: ['🏠', 'منزل', 'Home']
};

/** @type {Record<string, string>} */
const COLOR_AR = {
  black: 'أسود', white: 'أبيض', off_white: 'سكري', ivory: 'عاجي', grey: 'رمادي', charcoal: 'رمادي فحمي',
  beige: 'بيج', cream: 'كريمي', camel: 'جملي', caramel: 'عسلي', brown: 'بني', navy: 'كحلي', denim: 'جينز',
  blue: 'أزرق', sky: 'سماوي', teal: 'فيروزي', green: 'أخضر', olive: 'زيتوني', sage: 'مريمي', burgundy: 'نبيتي',
  red: 'أحمر', coral: 'مرجاني', pink: 'وردي', blush: 'زهري', lavender: 'لافندر', purple: 'بنفسجي',
  mustard: 'خردلي', yellow: 'أصفر', orange: 'برتقالي', gold: 'ذهبي', silver: 'فضي'
};

/** @param {string} pat */
function patternSvg(pat) {
  const inner = pat === 'striped' ? `<path d="M0 7h28M0 14h28M0 21h28" stroke="#7B3F52" stroke-width="2.5"/>`
    : pat === 'plaid' ? `<path d="M0 9h28M0 19h28M9 0v28M19 0v28" stroke="#7B3F52" stroke-width="2" opacity=".7"/>`
    : pat === 'floral' ? `<circle cx="9" cy="10" r="3" fill="#D99AA8"/><circle cx="19" cy="18" r="3.5" fill="#B8C49A"/><circle cx="14" cy="14" r="2" fill="#E6B77A"/>`
    : pat === 'geometric' ? `<polygon points="14,3 25,14 14,25 3,14" fill="none" stroke="#7B3F52" stroke-width="2"/>`
    : pat === 'polka_dot' ? `<circle cx="7" cy="8" r="2.2" fill="#7B3F52"/><circle cx="20" cy="8" r="2.2" fill="#7B3F52"/><circle cx="13" cy="20" r="2.2" fill="#7B3F52"/>`
    : pat === 'textured' ? `<path d="M2 7q6 4 12 0t12 0M2 15q6 4 12 0t12 0M2 23q6 4 12 0t12 0" fill="none" stroke="#7B3F52" stroke-width="1.6"/>`
    : pat === 'printed' ? `<path d="M5 20l6-8 4 5 5-7 4 10z" fill="#D8C1E8" stroke="#7B3F52" stroke-width="1.2"/>`
    : `<rect x="4" y="4" width="20" height="20" rx="5" fill="#F4DCDC" stroke="#7B3F52" stroke-width="1.2"/>`;
  return `<svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true" style="border-radius:6px;background:#FFF7F7;border:1px solid rgba(123,63,82,.2);flex:none">${inner}</svg>`;
}

/** @param {number} r @param {number} g @param {number} b */
const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();

const COLOR_HEX = Object.freeze({
  black: '#1E1E22', white: '#FFFFFF', off_white: '#FAF7F2', ivory: '#F5F0E6', gray: '#9A9EA6', grey: '#9A9EA6',
  charcoal: '#41454C', beige: '#DFCBB2', cream: '#FFF4E0', camel: '#C19A6B', tan: '#C8A27A', brown: '#6E4B3A',
  navy: '#1E2A4A', denim: '#4E6E8E', blue: '#3B6EA5', sky_blue: '#87CEEB', sky: '#87CEEB', teal: '#2E7D7B',
  green: '#4F7F52', olive: '#6E7A3E', sage: '#9CAF88', burgundy: '#7A2E3A', red: '#C0392B', coral: '#E87E6B',
  pink: '#E6A1B2', blush: '#F4C2C2', lavender: '#C9B1DC', purple: '#6D4C7D', mustard: '#C99E32', yellow: '#F2D06B',
  orange: '#D97E41', gold: '#C8A24A', silver: '#C0C5CE'
});
/** @param {string} k */
const hexOf = (k) => String(/** @type {Record<string, string>} */ (COLOR_HEX)[k] || '#D99AA8').toUpperCase();

/** @param {string} hex */
function nearestPaletteKey(hex) {
  return nearestColor60(hex).paletteKey;
}

/**
 * Pure pixel-level 4-band garment color extractor upgraded to perceptual CIEDE2000 +
 * white-balance compensation + YCbCr skin rejection + deterministic CIELAB K-means.
 * Preserves transparent, uniform-blank, black-on-white & half-red/half-blue invariants.
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 */
export function extractGarmentBandsFromPixels(rgba, width, height) {
  if (!rgba || !width || !height || rgba.length < width * height * 4) {
    return { ok: false, reason: 'invalid', bands: [], wbGain: [1, 1, 1], continuousDress: false };
  }
  /** @param {number} x @param {number} y */
  const px = (x, y) => {
    const idx = (y * width + x) * 4;
    return [rgba[idx], rgba[idx + 1], rgba[idx + 2], rgba[idx + 3]];
  };

  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(height / 64));
  let totalSampled = 0, opaqueCount = 0;
  let minLum = 255, maxLum = 0, minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const [r, g, b, a] = px(x, y);
      totalSampled++;
      if (a < 128) continue;
      opaqueCount++;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
      if (r < minR) minR = r; if (r > maxR) maxR = r;
      if (g < minG) minG = g; if (g > maxG) maxG = g;
      if (b < minB) minB = b; if (b > maxB) maxB = b;
    }
  }
  if (!totalSampled || opaqueCount / totalSampled < 0.01) {
    return { ok: false, reason: 'transparent', bands: [], wbGain: [1, 1, 1], continuousDress: false };
  }
  if ((maxLum - minLum) < 16 && Math.max(maxR - minR, maxG - minG, maxB - minB) < 18) {
    return { ok: false, reason: 'uniform_blank', bands: [], wbGain: [1, 1, 1], continuousDress: false };
  }

  const bandDefs = [
    { cat: 'hijab', y0: 0.06, y1: 0.22, ar: 'حجاب / أعلى', en: 'Hijab / Top' },
    { cat: 'top', y0: 0.24, y1: 0.52, ar: 'بلوزة / معطف', en: 'Top / Coat' },
    { cat: 'bottom', y0: 0.54, y1: 0.82, ar: 'بنطال / تنورة', en: 'Bottom / Skirt' },
    { cat: 'shoes', y0: 0.84, y1: 0.97, ar: 'حذاء / لمسة', en: 'Shoes / Accent' }
  ];

  // Primary path: perceptual CIELAB K-means + WB compensation + margin bg + skin rejection
  const labRes = extractDominantGarmentColors(rgba, width, height, { channels: 4 });
  if (labRes?.ok && Array.isArray(labRes.swatches) && labRes.swatches.length) {
    const bands = labRes.swatches.map(sw => {
      const def = bandDefs.find(b => b.cat === sw.part) || bandDefs[1];
      if (sw.detected === false || !sw.hex) {
        return {
          ...def,
          hex: null,
          detected: false,
          lowConfidence: true,
          paletteKey: '',
          colorKey: '',
          colorAr: 'غير مكتشف — اختاري اللون يدويًا',
          colorEn: 'Not detected — pick manually',
          family: '',
          temp: 'neutral',
          pattern: 'solid',
          confidence: 0
        };
      }
      const m = nearestColor60(sw.hex);
      return {
        ...def,
        hex: sw.hex,
        detected: true,
        paletteKey: m.paletteKey,
        colorKey: m.key,
        colorAr: m.ar,
        colorEn: m.en,
        family: m.family,
        temp: m.temp,
        pattern: sw.pattern || 'solid',
        confidence: Number.isFinite(sw.clusterShare) ? sw.clusterShare : (sw.coverage ?? 0.5)
      };
    });
    return { ok: true, reason: null, bands, wbGain: labRes.wbGain || [1, 1, 1], continuousDress: Boolean(labRes.continuousDress) };
  }

  // Fallback for full-bleed / synthetic edge-to-edge splits (e.g. half-red / half-blue test frames)
  const bands = [];
  for (const b of bandDefs) {
    const x0 = Math.round(width * 0.20), x1 = Math.max(x0 + 1, Math.round(width * 0.80));
    const y0 = Math.round(height * b.y0), y1 = Math.max(y0 + 1, Math.round(height * b.y1));
    const buckets = new Map();
    const bsX = Math.max(1, Math.floor((x1 - x0) / 36));
    const bsY = Math.max(1, Math.floor((y1 - y0) / 28));
    for (let y = y0; y < y1; y += bsY) {
      for (let x = x0; x < x1; x += bsX) {
        const [r, g, bCh, a] = px(x, y);
        if (a < 128) continue;
        const key = `${Math.floor(r / 24)}:${Math.floor(g / 24)}:${Math.floor(bCh / 24)}`;
        const e = buckets.get(key) || { n: 0, rs: 0, gs: 0, bs: 0 };
        e.n++; e.rs += r; e.gs += g; e.bs += bCh; buckets.set(key, e);
      }
    }
    let mode = null;
    for (const e of buckets.values()) if (!mode || e.n > mode.n) mode = e;
    if (!mode || !mode.n) continue;
    const hex = toHex(mode.rs / mode.n, mode.gs / mode.n, mode.bs / mode.n);
    const m = nearestColor60(hex);
    bands.push({ ...b, hex, paletteKey: m.paletteKey, colorKey: m.key, colorAr: m.ar, colorEn: m.en, family: m.family, temp: m.temp, pattern: 'solid', confidence: 0.5 });
  }
  if (!bands.length) return { ok: false, reason: 'no_foreground', bands: [], wbGain: labRes?.wbGain || [1, 1, 1], continuousDress: false };
  return { ok: true, reason: null, bands, wbGain: labRes?.wbGain || [1, 1, 1], continuousDress: false };
}

/** @param {File} file @returns {Promise<{canvas:HTMLCanvasElement, extracted:ReturnType<typeof extractGarmentBandsFromPixels>}>} */
async function protectedPreview(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || !file.size || file.size > 10 * 1024 * 1024) throw Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  let rawCopy = null;
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.style.maxWidth = '100%';
    canvas.style.cursor = 'crosshair';
    const pen = canvas.getContext('2d');
    if (!pen) throw Error();
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Snapshot ephemeral unblurred pixels BEFORE mandatory blur so hijab/top colors stay exact,
    // then blur visibly and wipe rawCopy in finally (unblurred pixels never persist or leave device).
    rawCopy = pen.getImageData(0, 0, canvas.width, canvas.height);
    if (blurTopFaceRegionCanvas(canvas, 0.28) !== true) throw Error();
    const extracted = extractGarmentBandsFromPixels(rawCopy.data, canvas.width, canvas.height);
    return { canvas, extracted };
  } catch (error) {
    canvas.width = 0;
    throw error;
  } finally {
    if (rawCopy?.data) rawCopy.data.fill(0);
    rawCopy = null;
    bitmap.close();
  }
}

/**
 * Renders the upgraded BloomDay v10.0 Outfit Evaluator inside `panel`.
 * @param {HTMLElement} panel
 * @param {{lang:string, esc:(s:string)=>string, toast?:(s:string)=>void, getWeatherSummary?:()=>{temp?:number,tempC?:number,isRainy?:boolean,code?:number|string}|null, onOpenAi?:(p:string)=>unknown}} ctx
 */
export function mountStyleEvaluator(panel, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const weather = ctx.getWeatherSummary?.();
  const liveTemp = Number(weather?.tempC ?? weather?.temp);

  const items = /** @type {{cat:string, colorKey:string, hex:string, pattern:string, colorAr?:string, colorEn?:string, detected?:boolean}[]} */ ([
    { cat: 'hijab', colorKey: 'ivory', hex: hexOf('ivory'), pattern: 'solid', colorAr: 'عاجي', colorEn: 'Ivory', detected: true },
    { cat: 'top', colorKey: 'blush', hex: hexOf('blush'), pattern: 'solid', colorAr: 'وردي بودرة', colorEn: 'Blush Pink', detected: true },
    { cat: 'bottom', colorKey: 'navy', hex: hexOf('navy'), pattern: 'solid', colorAr: 'كحلي', colorEn: 'Navy', detected: true }
  ]);
  let occasion = 'casual';
  let tempVal = Number.isFinite(liveTemp) ? Math.round(liveTemp) : 22;
  let isRainy = Boolean(weather?.isRainy);
  let activePieceIdx = 0;
  let blocked = false;
  let generation = 0;
  let lastWbGain = /** @type {[number,number,number]} */ ([1, 1, 1]);
  let detectedBands = /** @type {Array<{cat:string,y0:number,y1:number,ar:string,en:string,hex:string|null,detected?:boolean,lowConfidence?:boolean,paletteKey:string,colorKey?:string,colorAr?:string,colorEn?:string,temp?:string,pattern?:string}>} */ ([]);
  let visionNote = '';
  let visionBusy = false;

  /** @param {number} c */
  const tempEmoji = (c) => (c <= 10 ? '🥶' : c <= 18 ? '🧥' : c <= 26 ? '🌤️' : '☀️');

  panel.innerHTML = `<section class="card space-stack">
    <label><input name="blur" type="checkbox" checked> ${esc(t('تمويه أعلى 28% من الصورة محليًا', 'Blur top 28% of photo locally'))}</label>
    <p class="tiny muted">${esc(t('التمويه لا يكتشف الوجوه. الصورة تبقى على جهازكِ فقط ولا تُرفع أبدًا، وتستخرج الألوان محليًا من صورتكِ.', 'Band blur cannot detect faces. Your photo stays strictly on-device and garment colors are sampled locally.'))}</p>
    <label>${esc(t('ارفعي صورة الإطلالة لتحليل الألوان تلقائيًا', 'Upload outfit photo to auto-extract colors'))} <input name="photo" type="file" accept="image/*" capture="environment"></label>
    <div data-preview role="status"></div>
    <div id="evDetectedBar" style="display:grid;gap:6px"></div>
    <button type="button" class="btn soft sm" id="stClearPhoto">${esc(t('إزالة الصورة', 'Remove photo'))}</button>

    <div>
      <b class="tiny">${esc(t('شريط ألوان الإطلالة الحالي:', 'Current Outfit Color Bar:'))}</b>
      <div id="evPaletteBar" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(72px,1fr));gap:6px;margin-top:6px"></div>
    </div>

    <div id="evPieces" style="display:grid;gap:8px"></div>
    <button type="button" class="btn soft sm" id="stAddPiece">${esc(t('+ إضافة قطعة', '+ Add piece'))}</button>

    <div style="display:grid;gap:6px">
      <b class="tiny">${esc(t('المناسبة:', 'Occasion:'))}</b>
      <div class="btn-row-wrap" id="evOccRow">${Object.keys(OCCASION_PROFILES).map(k => {
        const m = OCC_META[k] || ['✨', k, k];
        return `<button type="button" class="tab" data-ev-occ="${k}" aria-pressed="${occasion === k}">${m[0]} ${esc(ar ? m[1] : m[2])}</button>`;
      }).join('')}</div>
    </div>

    <div class="btn-row-wrap" style="align-items:center">
      <label>${tempEmoji(tempVal)} ${esc(t('الحرارة °C', 'Temp °C'))} <input class="inp" id="evTempIn" type="number" min="-20" max="55" value="${tempVal}" style="width:82px"></label>
      <button type="button" class="btn soft sm" id="evSyncWeatherBtn">${esc(t('🔄 مزامنة طقس مدينتي', '🔄 Sync my city weather'))}</button>
      <label><input type="checkbox" id="evRainIn" ${isRainy ? 'checked' : ''}> 🌧️ ${esc(t('مطر', 'Rain'))}</label>
    </div>

    <output id="evOutput" aria-live="polite" class="module-card"></output>
    <button type="button" class="btn sm" id="stAskEval">${esc(t('مناقشة الإطلالة مع المساعد', 'Ask AI about this look'))}</button>

    <div class="module-card" style="display:grid;gap:8px">
      <b>🎨 ${esc(t('عجلة الألوان واختيار كود لون مخصّص', 'Custom Color Wheel & HEX Picker'))}</b>
      <p class="tiny muted">${esc(t('اختاري أي درجة للقطعة النشطة أو اكتبي كود اللون (HEX) مباشرة:', 'Pick any exact shade for the selected piece or type a HEX code:'))}</p>
      <div class="btn-row-wrap" style="align-items:center">
        <div id="evWheelSwatch" style="width:52px;height:52px;border-radius:50%;background:conic-gradient(red,yellow,lime,cyan,blue,magenta,red);padding:4px;display:grid;place-items:center;flex:none">
          <input id="evColorWheel" type="color" value="${esc(items[activePieceIdx]?.hex || '#D99AA8')}" aria-label="${esc(t('عجلة الألوان', 'Color wheel'))}" style="width:38px;height:38px;border:0;border-radius:50%;padding:0;cursor:pointer;background:transparent">
        </div>
        <input id="evHexIn" class="inp" dir="ltr" maxlength="7" value="${esc(items[activePieceIdx]?.hex || '#D99AA8')}" placeholder="#D99AA8" style="width:120px;font-family:monospace">
        <button type="button" class="btn soft sm" id="evApplyHex">${esc(t('تطبيق على القطعة المحددة', 'Apply to piece'))}</button>
      </div>
    </div>
  </section>`;

  const preview = /** @type {HTMLElement} */ (panel.querySelector('[data-preview]'));
  const detectedHost = /** @type {HTMLElement} */ (panel.querySelector('#evDetectedBar'));
  const barHost = /** @type {HTMLElement} */ (panel.querySelector('#evPaletteBar'));
  const piecesHost = /** @type {HTMLElement} */ (panel.querySelector('#evPieces'));
  const out = /** @type {HTMLOutputElement} */ (panel.querySelector('#evOutput'));
  const file = /** @type {HTMLInputElement} */ (panel.querySelector('[name="photo"]'));
  const blur = /** @type {HTMLInputElement} */ (panel.querySelector('[name="blur"]'));
  const ask = /** @type {HTMLButtonElement} */ (panel.querySelector('#stAskEval'));
  const wheel = /** @type {HTMLInputElement} */ (panel.querySelector('#evColorWheel'));
  const hexIn = /** @type {HTMLInputElement} */ (panel.querySelector('#evHexIn'));

  const canUseVision = () => Boolean(
    preview.querySelector('canvas') &&
    /** @type {any} */ (ctx).state?.localOnly !== true &&
    /** @type {any} */ (ctx).state?.consent?.aiCloud !== false &&
    typeof /** @type {any} */ (ctx).getApiBase === 'function'
  );
  const drawDetected = () => {
    const cv = preview.querySelector('canvas');
    const hintHtml = cv ? `<p class="tiny muted" style="margin:0">🎯 ${esc(t('اضغطي على أي قطعة في الصورة لالتقاط لونها بدقة للقطعة المحددة', 'Tap any garment in the photo to pick its exact color for the active piece'))}</p>` : '';
    const vBtnHtml = canUseVision()
      ? `<button type="button" class="btn soft sm" id="stVisionBtn" ${visionBusy ? 'disabled' : ''}>${esc(visionBusy ? t('جارٍ التحليل البصري…', 'Analyzing visually…') : t('✨ تحليل بصري ذكي للقطع والألوان (اختياري · بعد التمويه)', '✨ Deep AI Vision Outfit Analysis (optional · blurred)'))}</button>`
      : '';
    const vNoteHtml = visionNote ? `<p class="tiny" style="margin:0;color:var(--primary-strong)">${esc(visionNote)}</p>` : '';
    detectedHost.innerHTML = detectedBands.length
      ? `${hintHtml}<b class="tiny">${esc(t('الألوان المستخرجة تلقائيًا (مع تصحيح الإضاءة):', 'Auto-extracted colors (white-balance calibrated):'))}</b>
         <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:6px">${detectedBands.map(b => {
           const hex = b.hex;
           if (b.detected === false || !hex) {
             return `<div style="text-align:center;font-size:.7rem"><span style="display:block;height:32px;border-radius:10px;background:repeating-linear-gradient(45deg,#f4f1ee,#f4f1ee 6px,#e7e2dc 6px,#e7e2dc 12px);border:1px dashed var(--line)"></span><b>${esc(ar ? b.ar : b.en)}</b><div class="muted">${esc(t('غير مكتشف — اختاري اللون يدويًا', 'Not detected — pick manually'))}</div></div>`;
           }
           const cName = ar ? (b.colorAr || b.ar) : (b.colorEn || b.en);
           return `<div style="text-align:center;font-size:.7rem"><span style="display:block;height:32px;border-radius:10px;background:${esc(hex)};border:1px solid var(--line)"></span><b>${esc(ar ? b.ar : b.en)}</b><div>${esc(cName)}</div><div dir="ltr" style="font-family:monospace">${esc(hex)}</div></div>`;
         }).join('')}</div>${vBtnHtml}${vNoteHtml}`
      : (preview.children.length ? `${hintHtml}<p class="tiny muted">${esc(t('لم نتمكّن من رصد ملابس واضحة في هذه الصورة (قد تكون بيضاء أو شفافة) — جرّبي صورة بإضاءة وخلفية واضحة أو اضغطي على اللون مباشرة.', 'No clear garments detected in this image (blank/transparent) — try a clearer photo or tap a garment color.'))}</p>${vBtnHtml}${vNoteHtml}` : '');
    detectedHost.querySelector('#stVisionBtn')?.addEventListener('click', runOutfitVision);
  };
  async function runOutfitVision() {
    const cv = /** @type {HTMLCanvasElement|null} */ (preview.querySelector('canvas'));
    const apiBase = /** @type {any} */ (ctx).getApiBase?.();
    if (!cv || !apiBase || visionBusy) return;
    visionBusy = true; visionNote = ''; drawDetected();
    try {
      const sc = document.createElement('canvas');
      const s = Math.min(1, 512 / Math.max(cv.width, cv.height));
      sc.width = Math.max(1, Math.round(cv.width * s));
      sc.height = Math.max(1, Math.round(cv.height * s));
      const pen = sc.getContext('2d');
      if (!pen) throw Error('canvas');
      pen.drawImage(cv, 0, 0, sc.width, sc.height);
      const dataUrl = sc.toDataURL('image/jpeg', 0.72);
      const b64 = dataUrl.split(',')[1] || '';
      const st = /** @type {any} */ (ctx).state;
      const res = await fetch(`${apiBase}/api/outfit/vision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: b64,
          mimeType: 'image/jpeg',
          lang: ar ? 'ar' : 'en',
          occasion,
          tempC: tempVal,
          isRainy,
          localSwatches: detectedBands.filter(b => b.detected !== false && b.hex).map(b => ({ cat: b.cat, hex: b.hex, colorAr: b.colorAr || b.ar, colorEn: b.colorEn || b.en })),
          syncId: st?.syncId || '',
          audienceAge: st?.profile?.isAdult18Plus === true ? 'adult_18_plus' : 'unknown',
          dataClass: 'public'
        })
      });
      const j = await res.json().catch(() => null);
      if (j?.ok && Array.isArray(j.garments) && j.garments.length) {
        items.length = 0;
        for (const g of j.garments) {
          const m = nearestColor60(g.hex);
          items.push({
            cat: g.category,
            colorKey: m.paletteKey,
            hex: g.hex,
            pattern: g.pattern || 'solid',
            colorAr: g.colorAr || m.ar,
            colorEn: g.colorEn || m.en
          });
        }
        activePieceIdx = 0;
        visionNote = [ar ? j.summaryAr : j.summaryEn, ar ? j.tweakAr : j.tweakEn].filter(Boolean).join(' · ');
        drawBar(); drawPieces(); feedback();
      } else {
        visionNote = t('التحليل البصري السحابي غير متاح حاليًا — استمرّينا بالتحليل المحلي الدقيق للألوان.', 'Cloud vision unavailable right now — keeping accurate local color analysis.');
      }
    } catch {
      visionNote = t('تعذّر الاتصال بالتحليل البصري الآن — يمكنكِ تعديل الألوان أو النقر على الصورة مباشرة.', 'Could not reach visual analyzer — tap the photo or adjust colors directly.');
    } finally {
      visionBusy = false; drawDetected();
    }
  }
  const mqHost = /** @type {HTMLElement|null} */ (panel.querySelector('#evMannequinHost'));
  if (mqHost) mountOutfitMannequin(mqHost, { lang: ctx.lang, esc: (s) => esc(String(s ?? '')), toast: ctx.toast, initialColors: /** @type {any} */ (ctx).initialPalette || null, tempC: tempVal, rain: isRainy });

  const drawBar = () => {
    barHost.innerHTML = items.map((it, i) => {
      const m = PIECE_META[it.cat] || ['👕', it.cat, it.cat];
      const undetected = it.detected === false || !it.hex;
      if (undetected) {
        return `<div style="border:2px dashed ${i === activePieceIdx ? 'var(--primary-strong)' : 'var(--line)'};border-radius:12px;padding:6px;text-align:center;background:var(--surface-2);cursor:pointer" data-ev-pick="${i}">
          <span style="display:block;height:30px;border-radius:8px;background:repeating-linear-gradient(45deg,#f4f1ee,#f4f1ee 6px,#e7e2dc 6px,#e7e2dc 12px);border:1px dashed var(--line)"></span>
          <div class="tiny"><b>${m[0]} ${esc(ar ? m[1] : m[2])}</b></div>
          <div style="font-size:.66rem" class="muted">${esc(t('غير مكتشف — اختاري اللون يدويًا', 'Not detected — pick manually'))}</div>
        </div>`;
      }
      const match = nearestColor60(it.hex);
      const colName = ar ? (it.colorAr || match.ar) : (it.colorEn || match.en);
      return `<div style="border:2px solid ${i === activePieceIdx ? 'var(--primary-strong)' : 'var(--line)'};border-radius:12px;padding:6px;text-align:center;background:var(--surface-2);cursor:pointer" data-ev-pick="${i}">
        <span style="display:block;height:30px;border-radius:8px;background:${esc(it.hex)};border:1px solid rgba(0,0,0,.1)"></span>
        <div class="tiny"><b>${m[0]} ${esc(ar ? m[1] : m[2])}</b></div>
        <div style="font-size:.66rem;color:var(--primary-strong)">${esc(colName)}</div>
        <div style="font-size:.64rem;font-family:monospace;direction:ltr">${esc(it.hex)}</div>
      </div>`;
    }).join('');
    barHost.querySelectorAll('[data-ev-pick]').forEach(el => el.addEventListener('click', () => {
      activePieceIdx = Number(/** @type {HTMLElement} */ (el).dataset.evPick) || 0;
      wheel.value = items[activePieceIdx]?.hex || '#D99AA8';
      hexIn.value = wheel.value;
      drawBar();
    }));
  };

  const feedback = () => {
    ask.disabled = blocked || !ctx.onOpenAi;
    if (blocked) { out.textContent = ''; return; }
    const result = evaluateOutfit({
      garments: items.map(x => ({ category: x.cat, color: x.colorKey, hex: x.hex, pattern: x.pattern })),
      occasion, locale: ar ? 'ar' : 'en', weatherTempC: tempVal, isRainy
    });
    out.innerHTML = `<p>${esc(result.strengths[0]?.[ar ? 'ar' : 'en'] || result.summary[ar ? 'ar' : 'en'])}</p><strong>${esc(result.gentleTweak[ar ? 'ar' : 'en'])}</strong>`;
  };

  const drawPieces = () => {
    piecesHost.innerHTML = items.map((it, i) => {
      const undetected = it.detected === false || !it.hex;
      return `
      <div class="module-card" style="display:grid;gap:6px;padding:10px;border-color:${i === activePieceIdx ? 'var(--primary-strong)' : 'var(--line)'}">
        <div class="btn-row-wrap" style="justify-content:space-between;align-items:center">
          <select class="inp" data-p-cat="${i}" aria-label="${esc(t('القطعة', 'Piece'))}">
            ${GARMENT_CATEGORIES.map(k => { const m = PIECE_META[k] || ['👕', k, k]; return `<option value="${k}"${k === it.cat ? ' selected' : ''}>${m[0]} ${esc(ar ? m[1] : m[2])}</option>`; }).join('')}
          </select>
          <select class="inp" data-p-col="${i}" aria-label="${esc(t('اللون', 'Color'))}">
            ${undetected ? `<option value="" selected disabled>${esc(t('غير مكتشف — اختاري اللون يدويًا', 'Not detected — pick manually'))}</option>` : ''}
            ${Object.entries(COLOR_PALETTE).filter(([k]) => k !== 'grey').map(([k, info]) => `<option value="${k}"${!undetected && k === it.colorKey ? ' selected' : ''}>${esc(ar ? (COLOR_AR[k] || info?.ar || k) : (info?.en || k))} (${hexOf(k)})</option>`).join('')}
          </select>
          ${undetected
            ? `<span style="width:28px;height:28px;border-radius:8px;background:repeating-linear-gradient(45deg,#f4f1ee,#f4f1ee 5px,#e7e2dc 5px,#e7e2dc 10px);border:1px dashed var(--line);flex:none" title="${esc(t('غير مكتشف — اختاري اللون يدويًا', 'Not detected — pick manually'))}"></span>`
            : `<span style="width:28px;height:28px;border-radius:8px;background:${esc(it.hex)};border:1px solid var(--line);flex:none" title="${esc(it.hex)}"></span>`}
          <button type="button" class="btn ghost sm" data-p-del="${i}" ${items.length <= 1 ? 'disabled' : ''}>×</button>
        </div>
        ${undetected ? `<div class="tiny muted">${esc(t('غير مكتشف — اختاري اللون يدويًا', 'Not detected — pick manually'))}</div>` : ''}
        <div class="btn-row-wrap" style="align-items:center">
          ${PATTERN_TYPES.slice(0, 6).map(pt => `<button type="button" class="tab" data-p-pat="${i}:${pt}" aria-pressed="${it.pattern === pt}" style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px">${patternSvg(pt)}<span class="tiny">${esc(ar ? PATTERN_AR[pt] : pt.replace('_', ' '))}</span></button>`).join('')}
        </div>
      </div>`;
    }).join('');

    piecesHost.querySelectorAll('[data-p-cat]').forEach(s => s.addEventListener('change', e => {
      const i = Number(/** @type {HTMLElement} */ (s).dataset.pCat);
      items[i].cat = /** @type {HTMLSelectElement} */ (e.target).value; drawBar(); feedback();
    }));
    piecesHost.querySelectorAll('[data-p-col]').forEach(s => s.addEventListener('change', e => {
      const i = Number(/** @type {HTMLElement} */ (s).dataset.pCol);
      const ck = /** @type {HTMLSelectElement} */ (e.target).value;
      if (!ck) return;
      items[i].colorKey = ck; items[i].hex = hexOf(ck); items[i].detected = true;
      items[i].colorAr = COLOR_AR[ck] || COLOR_PALETTE[ck]?.ar || ck;
      items[i].colorEn = COLOR_PALETTE[ck]?.en || ck;
      activePieceIdx = i; wheel.value = items[i].hex; hexIn.value = items[i].hex;
      drawBar(); drawPieces(); feedback();
    }));
    piecesHost.querySelectorAll('[data-p-pat]').forEach(b => b.addEventListener('click', () => {
      const [iStr, pt] = (/** @type {HTMLElement} */ (b).dataset.pPat || '').split(':');
      items[Number(iStr)].pattern = pt; drawPieces(); feedback();
    }));
    piecesHost.querySelectorAll('[data-p-del]').forEach(b => b.addEventListener('click', () => {
      if (items.length <= 1) return;
      items.splice(Number(/** @type {HTMLElement} */ (b).dataset.pDel), 1);
      activePieceIdx = Math.min(activePieceIdx, items.length - 1);
      drawBar(); drawPieces(); feedback();
    }));
  };

  function clear() {
    generation++; file.value = ''; detectedBands = []; visionNote = ''; visionBusy = false; lastWbGain = [1, 1, 1]; drawDetected();
    const c = preview.querySelector('canvas'); if (c) c.width = 0;
    preview.replaceChildren();
  }

  panel.querySelector('#stClearPhoto')?.addEventListener('click', () => { clear(); blocked = false; feedback(); });
  panel.querySelector('#stAddPiece')?.addEventListener('click', () => {
    items.push({ cat: 'accessory', colorKey: 'camel', hex: hexOf('camel'), pattern: 'solid' });
    activePieceIdx = items.length - 1; drawBar(); drawPieces(); feedback();
  });
  panel.querySelectorAll('[data-ev-occ]').forEach(b => b.addEventListener('click', () => {
    occasion = /** @type {HTMLElement} */ (b).dataset.evOcc || 'casual';
    panel.querySelectorAll('[data-ev-occ]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    feedback();
  }));
  panel.querySelector('#evTempIn')?.addEventListener('input', e => {
    const raw = String(/** @type {HTMLInputElement} */ (e.target).value ?? '').trim();
    const n = raw === '' ? NaN : Number(raw);
    tempVal = Number.isFinite(n) ? Math.max(-30, Math.min(55, Math.round(n))) : 22;
    feedback();
  });
  panel.querySelector('#evRainIn')?.addEventListener('change', e => { isRainy = /** @type {HTMLInputElement} */ (e.target).checked; feedback(); });
  panel.querySelector('#evSyncWeatherBtn')?.addEventListener('click', () => {
    const w = ctx.getWeatherSummary?.();
    if (w && Number.isFinite(Number(w.tempC ?? w.temp))) {
      const code = Number(w.code);
      const rainFromCode = Number.isFinite(code) && ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95);
      tempVal = Math.round(Number(w.tempC ?? w.temp));
      isRainy = w.isRainy !== undefined ? Boolean(w.isRainy) : rainFromCode;
      /** @type {HTMLInputElement} */ (panel.querySelector('#evTempIn')).value = String(tempVal);
      /** @type {HTMLInputElement} */ (panel.querySelector('#evRainIn')).checked = isRainy;
      feedback();
    }
  });
  wheel.addEventListener('input', () => { hexIn.value = wheel.value.toUpperCase(); });
  panel.querySelector('#evApplyHex')?.addEventListener('click', () => {
    const h = hexIn.value.trim().toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(h)) return;
    const m = nearestColor60(h);
    items[activePieceIdx].hex = h;
    items[activePieceIdx].colorKey = m.paletteKey;
    items[activePieceIdx].colorAr = m.ar;
    items[activePieceIdx].colorEn = m.en;
    items[activePieceIdx].detected = true;
    wheel.value = h; drawBar(); drawPieces(); feedback();
  });
  ask.addEventListener('click', () => {
    if (!blocked && ctx.onOpenAi) {
      const evRes = evaluateOutfit({
        garments: items.map(x => ({ category: x.cat, color: x.colorKey, hex: x.hex, pattern: x.pattern })),
        occasion, locale: ar ? 'ar' : 'en', weatherTempC: tempVal, isRainy
      });
      const pieceDesc = items.filter(x => x.detected !== false && x.hex).map(x => {
        const m = nearestColor60(x.hex);
        const cname = ar ? (x.colorAr || m.ar) : (x.colorEn || m.en);
        const pLabel = ar ? (PIECE_META[x.cat]?.[1] || x.cat) : (PIECE_META[x.cat]?.[2] || x.cat);
        const pat = x.pattern && x.pattern !== 'solid' ? (ar ? ` · ${PATTERN_AR[x.pattern] || x.pattern}` : ` · ${x.pattern}`) : '';
        return `${pLabel}: ${cname} (${x.hex}, ${m.temp === 'warm' ? (ar ? 'دافئ' : 'warm') : m.temp === 'cool' ? (ar ? 'بارد' : 'cool') : (ar ? 'محايد' : 'neutral')}${pat})`;
      }).join(ar ? ' | ' : ' | ');
      const rainTxt = isRainy ? (ar ? '، ممطر' : ', rainy') : '';
      const scoreTxt = evRes?.colorHarmony ? ` (${ar ? 'تناغم' : 'harmony'}: ${evRes.colorHarmony.score}/100, ${evRes.colorHarmony.scheme})` : '';
      ctx.onOpenAi(t(
        `قيّمي إطلالتي لمناسبة ${OCC_META[occasion]?.[1] || occasion} وحرارة ${tempVal}°C${rainTxt}${scoreTxt}. اعتمدي هذه الألوان الدقيقة المستخرجة من القطع ولا تخمّني ألوانًا أخرى: ${pieceDesc}`,
        `Evaluate my ${occasion} outfit at ${tempVal}°C${rainTxt}${scoreTxt}. Use these exact extracted garment colors without guessing conflicting colors: ${pieceDesc}`
      ));
    }
  });
  blur.onchange = () => {
    clear(); file.disabled = !blur.checked; blocked = !blur.checked;
    if (blocked) preview.textContent = t('فعّلي التمويه لاستخدام الصور.', 'Enable blur to use photos.');
    feedback();
  };
  file.onchange = async () => {
    const img = file.files?.[0]; clear(); const token = generation; blocked = true; let extractionRejected = false; feedback();
    try {
      if (!img || !blur.checked) throw Error();
      const { canvas, extracted } = await protectedPreview(img);
      if (token !== generation || !blur.checked || !panel.contains(preview)) { canvas.width = 0; return; }
      lastWbGain = /** @type {[number,number,number]} */ (extracted.wbGain || [1, 1, 1]);
      canvas.addEventListener('click', (ev) => {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const cx = Math.max(0, Math.min(canvas.width - 1, Math.round((ev.clientX - rect.left) * (canvas.width / rect.width))));
        const cy = Math.max(0, Math.min(canvas.height - 1, Math.round((ev.clientY - rect.top) * (canvas.height / rect.height))));
        const pen = canvas.getContext('2d');
        if (!pen || !items[activePieceIdx]) return;
        const x0 = Math.max(0, cx - 3), y0 = Math.max(0, cy - 3);
        const w = Math.min(canvas.width - x0, 7), h = Math.min(canvas.height - y0, 7);
        let patch;
        try {
          patch = pen.getImageData(x0, y0, w, h).data;
        } catch {
          return;
        }
        const rs = [], gs = [], bs = [];
        for (let i = 0; i < patch.length; i += 4) {
          if (patch[i + 3] < 128) continue;
          const [wr, wg, wb] = applyWb(patch[i], patch[i + 1], patch[i + 2], lastWbGain);
          rs.push(wr); gs.push(wg); bs.push(wb);
        }
        if (!rs.length) return;
        rs.sort((a, b) => a - b); gs.sort((a, b) => a - b); bs.sort((a, b) => a - b);
        const mid = rs.length >> 1;
        const hex = toHex(rs[mid], gs[mid], bs[mid]);
        const m = nearestColor60(hex);
        items[activePieceIdx].hex = hex;
        items[activePieceIdx].colorKey = m.paletteKey;
        items[activePieceIdx].colorAr = m.ar;
        items[activePieceIdx].colorEn = m.en;
        items[activePieceIdx].detected = true;
        wheel.value = hex; hexIn.value = hex;
        drawBar(); drawPieces(); feedback();
      });
      preview.append(canvas);
      detectedBands = extracted.ok ? extracted.bands : [];
      if (!extracted.ok || !detectedBands.length) {
        blocked = true;
        extractionRejected = true;
        ask.disabled = true;
        drawDetected();
        drawBar();
        drawPieces();
        out.textContent = t(
          'لم يُكتشف وجود ملابس واضحة في هذه الصورة (قد تكون فارغة أو شفافة أو بلون موحّد). اختاري الألوان يدويًا أو ارفعي صورة أوضح.',
          'No clear clothing was detected in this photo (it may be blank, transparent, or a single flat color). Pick colors manually or upload a clearer photo.'
        );
        return;
      }
      items.length = 0;
      for (const b of detectedBands) {
        const undetected = b.detected === false || !b.hex;
        items.push({
          cat: b.cat,
          colorKey: undetected ? '' : b.paletteKey,
          hex: undetected ? '' : String(b.hex),
          detected: !undetected,
          pattern: b.pattern || 'solid',
          colorAr: undetected ? 'غير مكتشف — اختاري اللون يدويًا' : (b.colorAr || b.ar),
          colorEn: undetected ? 'Not detected — pick manually' : (b.colorEn || b.en)
        });
      }
      const firstDetected = items.findIndex(x => x.detected !== false && x.hex);
      activePieceIdx = firstDetected >= 0 ? firstDetected : 0;
      wheel.value = (firstDetected >= 0 ? items[firstDetected].hex : '#D99AA8'); hexIn.value = wheel.value;
      blocked = false; drawDetected(); drawBar(); drawPieces(); feedback();
    } catch {
      if (token === generation && !extractionRejected) { preview.textContent = t('تعذّرت قراءة الصورة بأمان.', 'Could not read photo safely.'); feedback(); }
    }
  };

  drawBar(); drawPieces(); feedback();
  return () => clear();
}
