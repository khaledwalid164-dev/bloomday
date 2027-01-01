// @ts-check
// BloomDay v10.0 — Visual Outfit Evaluator:
// Garment emoji picker, visual Color Bar with HEX codes, interactive bottom Color Wheel + custom HEX,
// SVG pattern thumbnails, occasion/temperature emojis + 1-tap live city weather sync,
// and local on-device canvas band-color extractor (STRICTLY AFTER mandatory top-28% band-blur succeeds!).
import {
  blurTopFaceRegionCanvas, evaluateOutfit,
  GARMENT_CATEGORIES, PATTERN_TYPES, OCCASION_PROFILES, COLOR_PALETTE, extractDominantGarmentColors
} from './outfit-style.js';
import { mountOutfitMannequin } from './ui-outfit-mannequin.js';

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

const PATTERN_AR = {
  solid: 'سادة', striped: 'مخطط', plaid: 'مربعات', floral: 'مورّد',
  geometric: 'هندسي', polka_dot: 'منقّط', textured: 'بارز الملمس', printed: 'مطبوع'
};

const OCC_META = {
  campus: ['🎓', 'جامعة', 'Campus'],
  work: ['💼', 'عمل', 'Work'],
  formal: ['✨', 'رسمي', 'Formal'],
  casual: ['☕', 'يومي', 'Casual'],
  sport: ['🏃‍♀️', 'رياضة', 'Sport'],
  rainy: ['🌧️', 'طريق ممطر', 'Rainy'],
  home: ['🏠', 'منزل', 'Home']
};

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
const hexOf = (k) => String(COLOR_HEX[k] || '#D99AA8').toUpperCase();

/** @param {string} hex */
function nearestPaletteKey(hex) {
  const m = String(hex).replace('#', '').match(/.{2}/g);
  if (!m) return 'ivory';
  const [r, g, b] = m.map(h => parseInt(h, 16));
  let best = 'ivory', bestD = Infinity;
  for (const [k, raw] of Object.entries(COLOR_HEX)) {
    const pm = raw.replace('#', '').match(/.{2}/g);
    if (!pm) continue;
    const [pr, pg, pb] = pm.map(h => parseInt(h, 16));
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (d < bestD) { bestD = d; best = k; }
  }
  return best;
}

/**
 * Pure pixel-level 4-band garment color extractor with:
 * - transparent image guard (opaque ratio < 8%)
 * - uniform/blank image guard (low luminance + chroma spread)
 * - studio background estimation from outer border + exclusion (keeps black garment black on white bg)
 * - quantized 24-bucket RGB histogram mode (avoids half-red/half-blue -> purple averaging)
 * @param {Uint8ClampedArray|Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 */
export function extractGarmentBandsFromPixels(rgba, width, height) {
  if (!rgba || !width || !height || rgba.length < width * height * 4) {
    return { ok: false, reason: 'invalid', bands: [] };
  }
  const px = (x, y) => {
    const idx = (y * width + x) * 4;
    return [rgba[idx], rgba[idx + 1], rgba[idx + 2], rgba[idx + 3]];
  };

  // Sample overall opacity + central garment region spread.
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
  if (!totalSampled || opaqueCount / totalSampled < 0.08) {
    return { ok: false, reason: 'transparent', bands: [] };
  }
  const lumSpread = maxLum - minLum;
  const maxChromaSpread = Math.max(maxR - minR, maxG - minG, maxB - minB);
  if (lumSpread < 16 && maxChromaSpread < 18) {
    return { ok: false, reason: 'uniform_blank', bands: [] };
  }

  // Estimate border background color from outer 4% perimeter pixels (mode bucket).
  const borderBuckets = new Map();
  const mx = Math.max(1, Math.round(width * 0.04));
  const my = Math.max(1, Math.round(height * 0.04));
  const addBorder = (x, y) => {
    const [r, g, b, a] = px(x, y);
    if (a < 128) return;
    const key = `${Math.floor(r / 24)}:${Math.floor(g / 24)}:${Math.floor(b / 24)}`;
    const e = borderBuckets.get(key) || { n: 0, rs: 0, gs: 0, bs: 0 };
    e.n++; e.rs += r; e.gs += g; e.bs += b;
    borderBuckets.set(key, e);
  };
  for (let x = 0; x < width; x += stepX) { addBorder(x, 0); addBorder(x, Math.min(height - 1, my - 1)); addBorder(x, height - 1); }
  for (let y = 0; y < height; y += stepY) { addBorder(0, y); addBorder(Math.min(width - 1, mx - 1), y); addBorder(width - 1, y); }
  let bg = null, bestBg = null;
  for (const e of borderBuckets.values()) if (!bestBg || e.n > bestBg.n) bestBg = e;
  if (bestBg && bestBg.n >= 3) bg = [bestBg.rs / bestBg.n, bestBg.gs / bestBg.n, bestBg.bs / bestBg.n];

  const bandDefs = [
    { cat: 'hijab', y0: 0.14, y1: 0.28, ar: 'حجاب / أعلى', en: 'Hijab / Top' },
    { cat: 'top', y0: 0.30, y1: 0.54, ar: 'بلوزة / معطف', en: 'Top / Coat' },
    { cat: 'bottom', y0: 0.56, y1: 0.80, ar: 'بنطال / تنورة', en: 'Bottom / Skirt' },
    { cat: 'shoes', y0: 0.82, y1: 0.96, ar: 'حذاء / لمسة', en: 'Shoes / Accent' }
  ];

  const bands = [];
  for (const b of bandDefs) {
    const x0 = Math.round(width * 0.20), x1 = Math.max(x0 + 1, Math.round(width * 0.80));
    const y0 = Math.round(height * b.y0), y1 = Math.max(y0 + 1, Math.round(height * b.y1));
    const fgBuckets = new Map();
    const allBuckets = new Map();
    let fgCount = 0, allCount = 0;
    const bsX = Math.max(1, Math.floor((x1 - x0) / 36));
    const bsY = Math.max(1, Math.floor((y1 - y0) / 28));
    for (let y = y0; y < y1; y += bsY) {
      for (let x = x0; x < x1; x += bsX) {
        const [r, g, bCh, a] = px(x, y);
        if (a < 128) continue;
        allCount++;
        const key = `${Math.floor(r / 24)}:${Math.floor(g / 24)}:${Math.floor(bCh / 24)}`;
        const ae = allBuckets.get(key) || { n: 0, rs: 0, gs: 0, bs: 0 };
        ae.n++; ae.rs += r; ae.gs += g; ae.bs += bCh; allBuckets.set(key, ae);
        const distBg = bg ? Math.hypot(r - bg[0], g - bg[1], bCh - bg[2]) : 999;
        if (distBg >= 28) {
          fgCount++;
          const fe = fgBuckets.get(key) || { n: 0, rs: 0, gs: 0, bs: 0 };
          fe.n++; fe.rs += r; fe.gs += g; fe.bs += bCh; fgBuckets.set(key, fe);
        }
      }
    }
    const useBuckets = fgCount >= Math.max(4, Math.floor(allCount * 0.04)) ? fgBuckets : allBuckets;
    let mode = null;
    for (const e of useBuckets.values()) if (!mode || e.n > mode.n) mode = e;
    if (!mode || mode.n === 0) continue;
    const hex = toHex(mode.rs / mode.n, mode.gs / mode.n, mode.bs / mode.n);
    bands.push({ ...b, hex, paletteKey: nearestPaletteKey(hex) });
  }
  if (!bands.length) return { ok: false, reason: 'no_foreground', bands: [] };
  return { ok: true, reason: null, bands };
}

/**
 * Extracts 4 local dominant garment band colors strictly on-device from the blurred canvas.
 * @param {HTMLCanvasElement} canvas
 */
function extractGarmentBands(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !canvas.width || !canvas.height) return { ok: false, reason: 'invalid', bands: [] };
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return extractGarmentBandsFromPixels(imgData.data, canvas.width, canvas.height);
}

/** @param {File} file */
async function protectedPreview(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || !file.size || file.size > 10 * 1024 * 1024) throw Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.style.maxWidth = '100%';
    const pen = canvas.getContext('2d');
    if (!pen) throw Error();
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (blurTopFaceRegionCanvas(canvas, 0.28) !== true) throw Error();
    return canvas;
  } catch (error) {
    canvas.width = 0;
    throw error;
  } finally { bitmap.close(); }
}

/**
 * Renders the upgraded BloomDay v10.0 Outfit Evaluator inside `panel`.
 * @param {HTMLElement} panel
 * @param {{lang:string, esc:(s:string)=>string, getWeatherSummary?:()=>{temp?:number,tempC?:number,isRainy?:boolean}|null, onOpenAi?:(p:string)=>unknown}} ctx
 */
export function mountStyleEvaluator(panel, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const weather = ctx.getWeatherSummary?.();
  const liveTemp = Number(weather?.tempC ?? weather?.temp);

  const items = /** @type {{cat:string, colorKey:string, hex:string, pattern:string}[]} */ ([
    { cat: 'hijab', colorKey: 'ivory', hex: hexOf('ivory'), pattern: 'solid' },
    { cat: 'top', colorKey: 'blush', hex: hexOf('blush'), pattern: 'solid' },
    { cat: 'bottom', colorKey: 'navy', hex: hexOf('navy'), pattern: 'solid' }
  ]);
  let occasion = 'casual';
  let tempVal = Number.isFinite(liveTemp) ? Math.round(liveTemp) : 22;
  let isRainy = Boolean(weather?.isRainy);
  let activePieceIdx = 0;
  let blocked = false;
  let generation = 0;
  let detectedBands = /** @type {Array<{cat:string,y0:number,y1:number,ar:string,en:string,hex:string,paletteKey:string}>} */ ([]);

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

  const drawDetected = () => {
    detectedHost.innerHTML = detectedBands.length
      ? `<b class="tiny">${esc(t('الألوان المستخرجة تلقائيًا من الصورة:', 'Auto-extracted garment colors:'))}</b>
         <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(72px,1fr));gap:6px">${detectedBands.map(b =>
           `<div style="text-align:center;font-size:.7rem"><span style="display:block;height:32px;border-radius:10px;background:${b.hex};border:1px solid var(--line)"></span><b>${esc(ar ? b.ar : b.en)}</b><div dir="ltr" style="font-family:monospace">${b.hex}</div></div>`).join('')}</div>`
      : (preview.children.length ? `<p class="tiny muted">${esc(t('لم نتمكّن من رصد ملابس واضحة في هذه الصورة (قد تكون بيضاء أو شفافة) — جرّبي صورة بإضاءة وخلفية واضحة أو نسّقي الألوان على الماكيت.', 'No clear garments detected in this image (blank/transparent) — try a clearer photo or use the mannequin above.'))}</p>` : '');
  };
  const mqHost = /** @type {HTMLElement|null} */ (panel.querySelector('#evMannequinHost'));
  if (mqHost) mountOutfitMannequin(mqHost, { lang: ctx.lang, esc, toast: ctx.toast, initialColors: /** @type {any} */ (ctx).initialPalette || null, tempC: tempVal, rain: isRainy });

  const drawBar = () => {
    barHost.innerHTML = items.map((it, i) => {
      const m = PIECE_META[it.cat] || ['👕', it.cat, it.cat];
      return `<div style="border:2px solid ${i === activePieceIdx ? 'var(--primary-strong)' : 'var(--line)'};border-radius:12px;padding:6px;text-align:center;background:var(--surface-2);cursor:pointer" data-ev-pick="${i}">
        <span style="display:block;height:30px;border-radius:8px;background:${esc(it.hex)};border:1px solid rgba(0,0,0,.1)"></span>
        <div class="tiny"><b>${m[0]} ${esc(ar ? m[1] : m[2])}</b></div>
        <div style="font-size:.68rem;font-family:monospace;direction:ltr">${esc(it.hex)}</div>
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
      garments: items.map(x => ({ category: x.cat, color: x.colorKey, pattern: x.pattern })),
      occasion, locale: ar ? 'ar' : 'en', weatherTempC: tempVal, isRainy
    });
    out.innerHTML = `<p>${esc(result.strengths[0]?.[ar ? 'ar' : 'en'] || result.summary[ar ? 'ar' : 'en'])}</p><strong>${esc(result.gentleTweak[ar ? 'ar' : 'en'])}</strong>`;
  };

  const drawPieces = () => {
    piecesHost.innerHTML = items.map((it, i) => `
      <div class="module-card" style="display:grid;gap:6px;padding:10px;border-color:${i === activePieceIdx ? 'var(--primary-strong)' : 'var(--line)'}">
        <div class="btn-row-wrap" style="justify-content:space-between;align-items:center">
          <select class="inp" data-p-cat="${i}" aria-label="${esc(t('القطعة', 'Piece'))}">
            ${GARMENT_CATEGORIES.map(k => { const m = PIECE_META[k] || ['👕', k, k]; return `<option value="${k}"${k === it.cat ? ' selected' : ''}>${m[0]} ${esc(ar ? m[1] : m[2])}</option>`; }).join('')}
          </select>
          <select class="inp" data-p-col="${i}" aria-label="${esc(t('اللون', 'Color'))}">
            ${Object.entries(COLOR_PALETTE).filter(([k]) => k !== 'grey').map(([k, info]) => `<option value="${k}"${k === it.colorKey ? ' selected' : ''}>${esc(ar ? (COLOR_AR[k] || info?.ar || k) : (info?.en || k))} (${hexOf(k)})</option>`).join('')}
          </select>
          <span style="width:28px;height:28px;border-radius:8px;background:${esc(it.hex)};border:1px solid var(--line);flex:none" title="${esc(it.hex)}"></span>
          <button type="button" class="btn ghost sm" data-p-del="${i}" ${items.length <= 1 ? 'disabled' : ''}>×</button>
        </div>
        <div class="btn-row-wrap" style="align-items:center">
          ${PATTERN_TYPES.slice(0, 6).map(pt => `<button type="button" class="tab" data-p-pat="${i}:${pt}" aria-pressed="${it.pattern === pt}" style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px">${patternSvg(pt)}<span class="tiny">${esc(ar ? PATTERN_AR[pt] : pt.replace('_', ' '))}</span></button>`).join('')}
        </div>
      </div>`).join('');

    piecesHost.querySelectorAll('[data-p-cat]').forEach(s => s.addEventListener('change', e => {
      const i = Number(/** @type {HTMLElement} */ (s).dataset.pCat);
      items[i].cat = /** @type {HTMLSelectElement} */ (e.target).value; drawBar(); feedback();
    }));
    piecesHost.querySelectorAll('[data-p-col]').forEach(s => s.addEventListener('change', e => {
      const i = Number(/** @type {HTMLElement} */ (s).dataset.pCol);
      const ck = /** @type {HTMLSelectElement} */ (e.target).value;
      items[i].colorKey = ck; items[i].hex = hexOf(ck);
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
    generation++; file.value = ''; detectedBands = []; drawDetected();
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
    items[activePieceIdx].hex = h;
    items[activePieceIdx].colorKey = nearestPaletteKey(h);
    wheel.value = h; drawBar(); drawPieces(); feedback();
  });
  ask.addEventListener('click', () => {
    if (!blocked && ctx.onOpenAi) {
      ctx.onOpenAi(t(
        `قيّمي إطلالتي لمناسبة ${OCC_META[occasion][1]} وحرارة ${tempVal}°C: ${items.map(x => `${PIECE_META[x.cat][1]} (${x.hex})`).join('، ')}`,
        `Evaluate my ${occasion} outfit at ${tempVal}°C: ${items.map(x => `${x.cat} (${x.hex})`).join(', ')}`
      ));
    }
  });
  blur.onchange = () => {
    clear(); file.disabled = !blur.checked; blocked = !blur.checked;
    if (blocked) preview.textContent = t('فعّلي التمويه لاستخدام الصور.', 'Enable blur to use photos.');
    feedback();
  };
  file.onchange = async () => {
    const img = file.files?.[0]; clear(); const token = generation; blocked = true; feedback();
    try {
      if (!img || !blur.checked) throw Error();
      const canvas = await protectedPreview(img);
      if (token !== generation || !blur.checked || !panel.contains(preview)) { canvas.width = 0; return; }
      preview.append(canvas);
      const extracted = extractGarmentBands(canvas);
      detectedBands = extracted.ok ? extracted.bands : [];
      if (detectedBands.length) {
        items.length = 0;
        for (const b of detectedBands) items.push({ cat: b.cat, colorKey: b.paletteKey, hex: b.hex, pattern: 'solid' });
        activePieceIdx = 0;
      }
      blocked = false; drawDetected(); drawBar(); drawPieces(); feedback();
    } catch {
      if (token === generation) { preview.textContent = t('تعذّرت قراءة الصورة بأمان.', 'Could not read photo safely.'); feedback(); }
    }
  };

  drawBar(); drawPieces(); feedback();
  return () => clear();
}
