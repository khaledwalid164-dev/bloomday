// @ts-check
// BloomDay v11.0 — Interactive HSV Canvas Color Wheel & Full-Length Modest Dress-Up Mannequin
import { evaluateOutfit, COLOR_CATALOG_60, nearestColor60 } from './outfit-style.js';

const CSS = `<style>
.bd-mq{display:grid;gap:14px;color:var(--ink)}
.bd-mq-grid{display:grid;grid-template-columns:minmax(220px,280px) minmax(0,1fr);gap:14px;align-items:start}
@media(max-width:720px){.bd-mq-grid{grid-template-columns:1fr}}
.bd-mq-stage{background:linear-gradient(180deg,#FFF8F6 0%,#F7ECEE 100%);border:1px solid var(--line);border-radius:22px;padding:12px;display:grid;justify-items:center;gap:8px;position:relative}
.dark .bd-mq-stage{background:linear-gradient(180deg,#2D2429 0%,#221B1F 100%)}
.bd-mq-svg{width:100%;max-width:230px;height:auto;cursor:pointer;filter:drop-shadow(0 8px 18px rgba(107,74,85,.12))}
.bd-mq-svg [data-mq-zone]{transition:opacity .15s,stroke-width .15s;cursor:pointer}
.bd-mq-svg [data-mq-zone].is-sel{filter:drop-shadow(0 0 6px rgba(201,130,150,.85))}
.bd-mq-panel{display:grid;gap:10px}
.bd-mq-zones{display:flex;flex-wrap:wrap;gap:6px}
.bd-mq-cuts{display:flex;flex-wrap:wrap;gap:6px}
.bd-mq-wheel-wrap{display:flex;flex-wrap:wrap;gap:12px;align-items:center;background:var(--surface-2);border:1px solid var(--line);border-radius:18px;padding:12px}
.bd-mq-wheel-box{position:relative;width:168px;height:168px;flex:0 0 168px;touch-action:none}
.bd-mq-wheel-box canvas{width:168px;height:168px;border-radius:50%;display:block;cursor:crosshair}
.bd-mq-cursor{position:absolute;width:18px;height:18px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1.5px #333;transform:translate(-50%,-50%);pointer-events:none}
.bd-mq-color-info{flex:1 1 160px;display:grid;gap:6px}
.bd-mq-preview{display:flex;align-items:center;gap:10px}
.bd-mq-swatch-lg{width:46px;height:46px;border-radius:14px;border:1px solid rgba(0,0,0,.12);flex-shrink:0}
.bd-mq-harm{display:flex;flex-wrap:wrap;gap:6px}
.bd-mq-hbtn{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font:inherit;font-size:.76rem;cursor:pointer}
.bd-mq-hdot{width:14px;height:14px;border-radius:50%;border:1px solid rgba(0,0,0,.15)}
.bd-mq-quick{display:flex;flex-wrap:wrap;gap:5px}
.bd-mq-qdot{width:28px;height:28px;border-radius:50%;border:2px solid var(--line);cursor:pointer;padding:0}
.bd-mq-out{background:var(--blush);border:1px solid var(--line);border-radius:16px;padding:12px;display:grid;gap:6px}
</style>`;

/** @typedef {'hijab'|'top'|'outer'|'bottom'|'bag'|'shoes'} MannequinZone */
/** @typedef {{zone:MannequinZone, colors:Record<MannequinZone,string>, cuts:Record<MannequinZone,string>, occasion:string, tempC:number, rain:boolean, hsv:[number,number,number], evalResult:ReturnType<typeof evaluateOutfit>|null}} MannequinState */

/** @type {ReadonlyArray<[MannequinZone, string, string]>} */
const ZONES = [
  ['hijab', 'الحجاب', 'Hijab'],
  ['top', 'القطعة العلوية', 'Top'],
  ['outer', 'الجاكيت / العباية', 'Outerwear / Abaya'],
  ['bottom', 'بنطال / تنورة / فستان', 'Bottom / Dress'],
  ['bag', 'الحقيبة', 'Bag'],
  ['shoes', 'الحذاء', 'Shoes'],
];

/** @type {Record<MannequinZone, ReadonlyArray<[string, string, string]>>} */
const CUTS = {
  hijab: [['wrap', 'لفة عملية', 'Wrap'], ['shayla', 'شيلة منسدلة', 'Shayla'], ['drape', 'طبقات ناعمة', 'Layered'], ['turban', 'توربان مع رقبة', 'Turban + Neck']],
  top: [['shirt', 'قميص كلاسيك', 'Shirt'], ['knit', 'تريكو دافئ', 'Knit'], ['tunic', 'تونيك طويل', 'Tunic'], ['blouse', 'بلوزة ناعمة', 'Blouse']],
  outer: [['none', 'بدون', 'None'], ['blazer', 'بليزر أنيق', 'Blazer'], ['trench', 'ترنش كوت', 'Trench Coat'], ['cardigan', 'كارديجان طويل', 'Cardigan'], ['abaya', 'عباية مفتوحة', 'Open Abaya'], ['puffer', 'جاكيت شتوي', 'Puffer']],
  bottom: [['wide', 'بنطال واسع', 'Wide-Leg'], ['straight', 'بنطال مستقيم', 'Straight'], ['pleated', 'تنورة بليسيه', 'Pleated Skirt'], ['aline', 'تنورة A-Line', 'A-Line Skirt'], ['maxi', 'فستان محتشم طويل', 'Maxi Dress']],
  bag: [['tote', 'توت باج', 'Tote'], ['crossbody', 'كروس بودي', 'Crossbody'], ['mini', 'ميني منظمة', 'Mini'], ['backpack', 'حقيبة ظهر', 'Backpack']],
  shoes: [['sneakers', 'سنيكرز', 'Sneakers'], ['loafers', 'لوفرز', 'Loafers'], ['boots', 'بوت كاحل', 'Ankle Boots'], ['flats', 'باليه فلات', 'Flats'], ['heels', 'كعب مريح', 'Low Heels']],
};

const QUICK_HEX = ['#F5EDE4','#FAF7F2','#1E1E24','#4B5563','#8B6F5E','#D4C2AE','#2C3E66','#5B7BA6','#556B4E','#7E9B8C','#7B3F52','#C98296','#A84A44','#C49B3B','#6B4C7A','#D9A88F'];

/** @param {number} h @param {number} s @param {number} v @returns {[number, number, number]} */
function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
/** @param {number} r @param {number} g @param {number} b @returns {[number, number, number]} */
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  return [(h + 360) % 360, max ? d / max : 0, max];
}
/** @param {string} hex @returns {[number, number, number]} */
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [201, 130, 150];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** @param {number} r @param {number} g @param {number} b */
const rgbToHex = (r, g, b) => '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('').toUpperCase();

/** @param {string} hex @param {boolean} ar */
function colorNameFor(hex, ar) {
  try {
    const info = typeof nearestColor60 === 'function' ? nearestColor60(hex) : null;
    if (info) return ar ? (info.ar || info.key) : (info.en || info.key);
  } catch {}
  return hex;
}

/** @param {string} hex */
function buildHarmonyHexes(hex) {
  const [r, g, b] = hexToRgb(hex);
  const [h, s, v] = rgbToHsv(r, g, b);
  return {
    neutral: rgbToHex(...hsvToRgb(35, Math.min(0.18, s * 0.4), v > 0.55 ? 0.94 : 0.25)),
    analog: rgbToHex(...hsvToRgb(h + 28, Math.max(0.18, s * 0.85), Math.min(0.9, v * 1.05))),
    comp: rgbToHex(...hsvToRgb(h + 180, Math.max(0.2, s * 0.72), Math.max(0.32, Math.min(0.82, v)))),
  };
}

/** @param {MannequinState} cfg @param {MannequinZone} selZone */
function buildMannequinSvg(cfg, selZone) {
  const c = cfg.colors;
  const cut = cfg.cuts;
  const stroke = (/** @type {MannequinZone} */ z) => z === selZone ? 'stroke="#C98296" stroke-width="2.6"' : 'stroke="rgba(55,40,46,.35)" stroke-width="1.2"';
  const cls = (/** @type {MannequinZone} */ z) => z === selZone ? 'class="is-sel"' : '';
  const hijabExtra = cut.hijab === 'shayla' ? `<path d="M84 44 Q76 86 80 128 L100 116 L100 62 Z" fill="${c.hijab}" opacity=".94" stroke="rgba(0,0,0,.18)"/>`
    : cut.hijab === 'drape' ? `<path d="M88 64 Q120 82 152 64 L148 94 Q120 112 92 94 Z" fill="${c.hijab}" opacity=".95" stroke="rgba(0,0,0,.18)"/>`
    : cut.hijab === 'turban' ? `<path d="M98 62 L142 62 L140 86 L100 86 Z" fill="${c.hijab}" stroke="rgba(0,0,0,.15)"/>`
    : `<path d="M86 52 Q120 96 154 52 L148 86 Q120 104 92 86 Z" fill="${c.hijab}" opacity=".95" stroke="rgba(0,0,0,.16)"/>`;
  const bottomPath = cut.bottom === 'maxi' || cut.bottom === 'aline'
    ? `<path d="M90 176 L150 176 L168 328 L72 328 Z" fill="${c.bottom}" ${stroke('bottom')}/>`
    : cut.bottom === 'pleated'
    ? `<path d="M90 176 L150 176 L166 322 L74 322 Z" fill="${c.bottom}" ${stroke('bottom')}/><path d="M102 180 L94 320 M114 180 L110 321 M126 180 L130 321 M138 180 L146 320" stroke="rgba(0,0,0,.16)" stroke-width="1"/>`
    : cut.bottom === 'straight'
    ? `<path d="M90 176 L150 176 L149 326 L124 326 L120 220 L116 326 L91 326 Z" fill="${c.bottom}" ${stroke('bottom')}/>`
    : `<path d="M88 176 L152 176 L162 326 L125 326 L120 218 L115 326 L78 326 Z" fill="${c.bottom}" ${stroke('bottom')}/>`;
  const outerSvg = cut.outer === 'none' ? '' :
    cut.outer === 'blazer' ? `<g data-mq-zone="outer" ${cls('outer')}><path d="M82 88 L108 86 L108 190 L76 188 L72 150 Z" fill="${c.outer}" ${stroke('outer')}/><path d="M158 88 L132 86 L132 190 L164 188 L168 150 Z" fill="${c.outer}" ${stroke('outer')}/></g>`
    : cut.outer === 'trench' || cut.outer === 'abaya' || cut.outer === 'cardigan'
    ? `<g data-mq-zone="outer" ${cls('outer')}><path d="M78 88 L108 86 L105 292 L64 290 L66 150 Z" fill="${c.outer}" ${stroke('outer')}/><path d="M162 88 L132 86 L135 292 L176 290 L174 150 Z" fill="${c.outer}" ${stroke('outer')}/></g>`
    : `<g data-mq-zone="outer" ${cls('outer')}><path d="M76 88 L108 86 L106 205 L70 202 L66 146 Z" fill="${c.outer}" ${stroke('outer')}/><path d="M164 88 L132 86 L134 205 L170 202 L174 146 Z" fill="${c.outer}" ${stroke('outer')}/></g>`;
  const topLen = cut.top === 'tunic' ? 214 : 182;
  const bagSvg = cut.bag === 'tote'
    ? `<g data-mq-zone="bag" ${cls('bag')}><path d="M164 180 Q176 148 188 180" fill="none" stroke="${c.bag}" stroke-width="3.2"/><rect x="160" y="180" width="34" height="36" rx="5" fill="${c.bag}" ${stroke('bag')}/></g>`
    : cut.bag === 'crossbody'
    ? `<g data-mq-zone="bag" ${cls('bag')}><line x1="94" y1="92" x2="174" y2="198" stroke="${c.bag}" stroke-width="2.6"/><rect x="160" y="196" width="28" height="22" rx="6" fill="${c.bag}" ${stroke('bag')}/></g>`
    : cut.bag === 'backpack'
    ? `<g data-mq-zone="bag" ${cls('bag')}><rect x="150" y="128" width="22" height="34" rx="8" fill="${c.bag}" ${stroke('bag')}/></g>`
    : `<g data-mq-zone="bag" ${cls('bag')}><path d="M166 184 Q175 166 184 184" fill="none" stroke="${c.bag}" stroke-width="2.6"/><rect x="161" y="184" width="28" height="24" rx="6" fill="${c.bag}" ${stroke('bag')}/></g>`;
  const shoesSvg = cut.shoes === 'boots'
    ? `<g data-mq-zone="shoes" ${cls('shoes')}><path d="M90 318 L112 318 L114 344 L80 344 Q82 330 90 326 Z" fill="${c.shoes}" ${stroke('shoes')}/><path d="M128 318 L150 318 L150 326 Q158 330 160 344 L126 344 Z" fill="${c.shoes}" ${stroke('shoes')}/></g>`
    : `<g data-mq-zone="shoes" ${cls('shoes')}><ellipse cx="97" cy="336" rx="18" ry="8" fill="${c.shoes}" ${stroke('shoes')}/><ellipse cx="143" cy="336" rx="18" ry="8" fill="${c.shoes}" ${stroke('shoes')}/></g>`;

  return `<svg class="bd-mq-svg" viewBox="0 0 240 360" role="img" aria-label="Modest outfit mannequin">
    <ellipse cx="120" cy="346" rx="68" ry="7" fill="rgba(107,74,85,.12)"/>
    <!-- Bottom -->
    <g data-mq-zone="bottom" ${cls('bottom')}>${bottomPath}</g>
    <!-- Top -->
    <g data-mq-zone="top" ${cls('top')}>
      <path d="M84 88 Q120 76 156 88 L174 166 L154 170 L146 116 L150 ${topLen} L90 ${topLen} L94 116 L86 170 L66 166 Z" fill="${c.top}" ${stroke('top')}/>
    </g>
    <!-- Outer Layer -->
    ${outerSvg}
    <!-- Modest Minimal Face Silhouette -->
    <ellipse cx="120" cy="48" rx="18" ry="22" fill="#EBD3C4" opacity=".9"/>
    <!-- Hijab -->
    <g data-mq-zone="hijab" ${cls('hijab')}>
      <path d="M92 48 C92 16 148 16 148 48 C148 64 142 74 120 74 C98 74 92 64 92 48 Z" fill="none" stroke="rgba(0,0,0,.05)"/>
      <path d="M90 50 C88 12 152 12 150 50 L152 68 C148 80 92 80 88 68 Z" fill="${c.hijab}" ${stroke('hijab')}/>
      <ellipse cx="120" cy="48" rx="14.5" ry="18.5" fill="#EBD3C4"/>
      ${hijabExtra}
    </g>
    <!-- Bag & Shoes -->
    ${bagSvg}
    ${shoesSvg}
  </svg>`;
}

/**
 * @param {HTMLElement} host
 * @param {{lang?:string, esc?:(s:unknown)=>string, initialColors?:Partial<Record<MannequinZone,string>>, tempC?:number|string, rain?:boolean, toast?:(msg:string)=>void}} [ctx]
 */
export function mountOutfitMannequin(host, ctx = {}) {
  const ar = ctx.lang === 'ar';
  const t = (/** @type {string} */ a, /** @type {string} */ e) => (ar ? a : e);
  /** @type {Record<string, string>} */
  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = typeof ctx.esc === 'function' ? ctx.esc : (/** @type {unknown} */ s) => String(s ?? '').replace(/[&<>"']/g, c => HTML_ESC[c] || c);
  /** @param {string|undefined} z @returns {MannequinZone} */
  const toZone = (z) => (z && Object.hasOwn(CUTS, z) ? /** @type {MannequinZone} */ (z) : 'hijab');
  /** @type {MannequinState} */
  const state = {
    zone: 'hijab',
    colors: {
      hijab: ctx.initialColors?.hijab || '#D9C3B0',
      top: ctx.initialColors?.top || '#FAF6F0',
      outer: ctx.initialColors?.outer || '#7B3F52',
      bottom: ctx.initialColors?.bottom || '#2C3E66',
      bag: '#8B6F5E',
      shoes: ctx.initialColors?.shoes || '#5E4B3C',
    },
    cuts: { hijab: 'wrap', top: 'shirt', outer: 'blazer', bottom: 'wide', bag: 'crossbody', shoes: 'loafers' },
    occasion: 'casual',
    tempC: Number.isFinite(Number(ctx.tempC)) ? Number(ctx.tempC) : 22,
    rain: Boolean(ctx.rain),
    hsv: [25, 0.25, 0.85],
    evalResult: null,
  };
  let curHsv = rgbToHsv(...hexToRgb(state.colors[state.zone]));

  const root = document.createElement('section');
  root.className = 'bd-mq';
  root.dir = ar ? 'rtl' : 'ltr';
  host.replaceChildren(root);

  function render() {
    const curHex = state.colors[state.zone];
    const [r, g, b] = hexToRgb(curHex);
    const harm = buildHarmonyHexes(curHex);
    const cName = colorNameFor(curHex, ar);
    root.innerHTML = `${CSS}
      <div class="card-h"><h3>👗 ${esc(t('ماكيت تنسيق الإطلالة التفاعلي وعجلة الألوان', 'Interactive Outfit Mannequin & Color Wheel'))}</h3></div>
      <div class="bd-mq-grid">
        <div class="bd-mq-stage">
          ${buildMannequinSvg(state, state.zone)}
          <span class="tiny muted">${esc(t('اضغطي على أي قطعة لتغيير لونها وقصّتها', 'Tap any piece to change its color & cut'))}</span>
        </div>
        <div class="bd-mq-panel">
          <div class="bd-mq-zones">${ZONES.map(([k, a, e]) => `<button type="button" class="btn ${state.zone === k ? '' : 'soft'} sm" data-mq-zbtn="${k}"><span class="bd-mq-hdot" style="background:${state.colors[k]}"></span>${esc(ar ? a : e)}</button>`).join('')}</div>
          <div class="bd-mq-cuts">${(CUTS[state.zone] || []).map(([k, a, e]) => `<button type="button" class="tab" data-mq-cut="${k}" aria-pressed="${state.cuts[state.zone] === k}">${esc(ar ? a : e)}</button>`).join('')}</div>
          <div class="bd-mq-wheel-wrap">
            <div class="bd-mq-wheel-box">
              <canvas id="mqWheelCanvas" width="168" height="168"></canvas>
              <span class="bd-mq-cursor" id="mqWheelDot"></span>
            </div>
            <div class="bd-mq-color-info">
              <div class="bd-mq-preview">
                <div class="bd-mq-swatch-lg" id="mqSwLg" style="background:${curHex}"></div>
                <div>
                  <strong id="mqColName">${esc(cName)}</strong><br>
                  <code id="mqHexCode" dir="ltr">${curHex}</code> · <span class="tiny muted" id="mqRgbCode" dir="ltr">rgb(${r},${g},${b})</span>
                </div>
              </div>
              <label class="tiny">${esc(t('درجة الإضاءة', 'Brightness'))}<input type="range" id="mqValSlider" min="10" max="100" value="${Math.round(curHsv[2] * 100)}" style="width:100%"></label>
              <div class="btn-row-wrap">
                <input type="text" id="mqHexInp" class="inp" dir="ltr" value="${curHex}" style="width:98px;min-height:36px;padding:4px 8px" aria-label="HEX">
                <button type="button" class="btn soft sm" id="mqCopyHex">${esc(t('نسخ الكود', 'Copy HEX'))}</button>
              </div>
              <div class="bd-mq-harm">
                <button type="button" class="bd-mq-hbtn" data-mq-apply="${harm.neutral}"><span class="bd-mq-hdot" style="background:${harm.neutral}"></span>${esc(t('محايد', 'Neutral'))}</button>
                <button type="button" class="bd-mq-hbtn" data-mq-apply="${harm.analog}"><span class="bd-mq-hdot" style="background:${harm.analog}"></span>${esc(t('متدرّج', 'Analogous'))}</button>
                <button type="button" class="bd-mq-hbtn" data-mq-apply="${harm.comp}"><span class="bd-mq-hdot" style="background:${harm.comp}"></span>${esc(t('تباين', 'Contrast'))}</button>
              </div>
            </div>
          </div>
          <div class="bd-mq-quick">${QUICK_HEX.map(hx => `<button type="button" class="bd-mq-qdot" style="background:${hx}" data-mq-apply="${hx}" aria-label="${hx}"></button>`).join('')}</div>
          <div class="btn-row-wrap">
            <select id="mqOccSel" class="inp" style="min-height:38px">
              <option value="casual"${state.occasion==='casual'?' selected':''}>${esc(t('كاجوال ويومي', 'Casual'))}</option>
              <option value="work"${state.occasion==='work'?' selected':''}>${esc(t('عمل ومكتب', 'Work'))}</option>
              <option value="campus"${state.occasion==='campus'?' selected':''}>${esc(t('جامعة', 'Campus'))}</option>
              <option value="evening"${state.occasion==='evening'?' selected':''}>${esc(t('سهرة ومناسبة', 'Evening'))}</option>
            </select>
            <label class="tiny">${esc(t('الحرارة °C', 'Temp °C'))} <input id="mqTempIn" type="number" class="inp" value="${state.tempC}" style="width:68px;min-height:36px"></label>
            <label class="tiny" style="display:flex;align-items:center;gap:4px"><input type="checkbox" id="mqRainChk"${state.rain?' checked':''}> ${esc(t('مطر', 'Rain'))}</label>
            <button type="button" class="btn sm" id="mqEvalBtn">✨ ${esc(t('قيّمي هذا التنسيق الآن', 'Evaluate Look'))}</button>
          </div>
          ${state.evalResult ? `<div class="bd-mq-out" role="status">
            <strong>${esc(t('التقييم:', 'Score:'))} ${state.evalResult.score}/100</strong>
            <div>${esc(state.evalResult.strengths?.[0]?.[ar ? 'ar' : 'en'] || '')}</div>
            <div class="tiny">💡 ${esc(state.evalResult.gentleTweak?.[ar ? 'ar' : 'en'] || '')}</div>
          </div>` : ''}
        </div>
      </div>`;

    drawWheel();
    bind();
  }

  function drawWheel() {
    const cv = /** @type {HTMLCanvasElement|null} */ (root.querySelector('#mqWheelCanvas'));
    const dot = /** @type {HTMLElement|null} */ (root.querySelector('#mqWheelDot'));
    if (!cv) return;
    const c2d = cv.getContext('2d');
    if (!c2d) return;
    const w = cv.width, r = w / 2;
    const img = c2d.createImageData(w, w);
    const val = curHsv[2];
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - r, dy = y - r, dist = Math.hypot(dx, dy);
        if (dist > r) continue;
        const h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        const s = Math.min(1, dist / r);
        const [rr, gg, bb] = hsvToRgb(h, s, val);
        const i = (y * w + x) * 4;
        img.data[i] = rr; img.data[i + 1] = gg; img.data[i + 2] = bb; img.data[i + 3] = 255;
      }
    }
    c2d.putImageData(img, 0, 0);
    if (dot) {
      const ang = curHsv[0] * Math.PI / 180;
      dot.style.left = `${r + Math.cos(ang) * curHsv[1] * (r - 2)}px`;
      dot.style.top = `${r + Math.sin(ang) * curHsv[1] * (r - 2)}px`;
    }
  }

  /** @param {string} hex */
  function updateZoneColor(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
    state.colors[state.zone] = hex.toUpperCase();
    curHsv = rgbToHsv(...hexToRgb(hex));
    state.evalResult = null;
    render();
  }

  function bind() {
    root.querySelectorAll('[data-mq-zone]').forEach(el => el.addEventListener('click', () => {
      state.zone = toZone(/** @type {HTMLElement} */ (el).dataset.mqZone);
      curHsv = rgbToHsv(...hexToRgb(state.colors[state.zone]));
      render();
    }));
    root.querySelectorAll('[data-mq-zbtn]').forEach(el => el.addEventListener('click', () => {
      state.zone = toZone(/** @type {HTMLElement} */ (el).dataset.mqZbtn);
      curHsv = rgbToHsv(...hexToRgb(state.colors[state.zone]));
      render();
    }));
    root.querySelectorAll('[data-mq-cut]').forEach(el => el.addEventListener('click', () => {
      state.cuts[state.zone] = /** @type {HTMLElement} */ (el).dataset.mqCut || 'wrap';
      state.evalResult = null;
      render();
    }));
    root.querySelectorAll('[data-mq-apply]').forEach(el => el.addEventListener('click', () => {
      updateZoneColor(/** @type {HTMLElement} */ (el).dataset.mqApply || '#C98296');
    }));
    const cv = /** @type {HTMLCanvasElement|null} */ (root.querySelector('#mqWheelCanvas'));
    if (cv) {
      let dragging = false;
      const pickAt = (/** @type {PointerEvent} */ ev) => {
        const rect = cv.getBoundingClientRect();
        const r = rect.width / 2;
        const dx = (ev.clientX - rect.left) - r, dy = (ev.clientY - rect.top) - r;
        const dist = Math.min(r, Math.hypot(dx, dy));
        const h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        const s = dist / r;
        curHsv = [h, s, curHsv[2]];
        const hex = rgbToHex(...hsvToRgb(h, s, curHsv[2]));
        state.colors[state.zone] = hex;
        const sw = /** @type {HTMLElement|null} */ (root.querySelector('#mqSwLg'));
        const hc = root.querySelector('#mqHexCode');
        const hi = /** @type {HTMLInputElement|null} */ (root.querySelector('#mqHexInp'));
        if (sw) sw.style.background = hex;
        if (hc) hc.textContent = hex;
        if (hi) hi.value = hex;
        const dot = /** @type {HTMLElement|null} */ (root.querySelector('#mqWheelDot'));
        if (dot) { dot.style.left = `${r + Math.cos(h * Math.PI / 180) * s * (r - 2)}px`; dot.style.top = `${r + Math.sin(h * Math.PI / 180) * s * (r - 2)}px`; }
      };
      cv.addEventListener('pointerdown', ev => { dragging = true; cv.setPointerCapture?.(ev.pointerId); pickAt(ev); });
      cv.addEventListener('pointermove', ev => { if (dragging) pickAt(ev); });
      cv.addEventListener('pointerup', () => { if (dragging) { dragging = false; render(); } });
    }
    root.querySelector('#mqValSlider')?.addEventListener('input', ev => {
      curHsv[2] = Math.max(0.1, Number(/** @type {HTMLInputElement} */ (ev.target).value) / 100);
      state.colors[state.zone] = rgbToHex(...hsvToRgb(...curHsv));
      drawWheel();
      const sw = /** @type {HTMLElement|null} */ (root.querySelector('#mqSwLg'));
      if (sw) sw.style.background = state.colors[state.zone];
    });
    root.querySelector('#mqHexInp')?.addEventListener('change', ev => updateZoneColor(/** @type {HTMLInputElement} */ (ev.target).value));
    root.querySelector('#mqCopyHex')?.addEventListener('click', () => {
      const hex = state.colors[state.zone];
      navigator.clipboard?.writeText(hex).catch(() => {});
      ctx.toast?.(t(`تم نسخ ${hex} ✓`, `Copied ${hex} ✓`));
    });
    root.querySelector('#mqOccSel')?.addEventListener('change', ev => { state.occasion = /** @type {HTMLSelectElement} */ (ev.target).value; });
    root.querySelector('#mqTempIn')?.addEventListener('change', ev => { const v = Number(/** @type {HTMLInputElement} */ (ev.target).value); if (Number.isFinite(v)) state.tempC = v; });
    root.querySelector('#mqRainChk')?.addEventListener('change', ev => { state.rain = /** @type {HTMLInputElement} */ (ev.target).checked; });
    root.querySelector('#mqEvalBtn')?.addEventListener('click', () => {
      const garments = [
        { category: 'hijab', color: state.colors.hijab, hex: state.colors.hijab },
        { category: 'top', color: state.colors.top, hex: state.colors.top },
        ...(state.cuts.outer !== 'none' ? [{ category: state.cuts.outer === 'trench' || state.cuts.outer === 'puffer' ? 'coat' : 'jacket', color: state.colors.outer, hex: state.colors.outer }] : []),
        { category: state.cuts.bottom === 'maxi' ? 'dress' : 'pants', color: state.colors.bottom, hex: state.colors.bottom },
        { category: 'shoes', color: state.colors.shoes, hex: state.colors.shoes },
      ];
      state.evalResult = evaluateOutfit({
        garments,
        occasion: state.occasion,
        weatherTempC: state.tempC,
        isRainy: state.rain,
      });
      render();
    });
  }

  render();
  return {
    /** @param {Partial<Record<'hijab'|'top'|'bottom'|'shoes', string>>|null|undefined} swatches */
    applyPalette(swatches) {
      if (swatches?.hijab) state.colors.hijab = swatches.hijab;
      if (swatches?.top) state.colors.top = swatches.top;
      if (swatches?.bottom) state.colors.bottom = swatches.bottom;
      if (swatches?.shoes) state.colors.shoes = swatches.shoes;
      state.evalResult = null;
      render();
    }
  };
}
