// @ts-check
// BloomDay v9.0 — Style Lookbook Studio:
// 1. 50 real outfit photos (LOOK01..LOOK50, 600x750 WebP) with sharp-extracted matching color swatches & stylist notes.
// 2. Local-only outfit evaluator with mandatory top-28% band-blur (no face detection claims, never uploaded).
import {
  blurTopFaceRegionCanvas, evaluateOutfit,
  GARMENT_CATEGORIES, PATTERN_TYPES, OCCASION_PROFILES, COLOR_PALETTE
} from './outfit-style.js';

/** @typedef {{hex:string,ar:string,en:string}} Swatch
 * @typedef {{id:string,photo:string,occasion:string,mood:string,ar:string,en:string,colors:string[],swatches?:Swatch[],stylistNote?:{ar:string,en:string}}} Look
 * @typedef {{lang:string,esc:(s:string)=>string,toast:(s:string)=>void,saveNow:(triggerCloud?:boolean)=>unknown,
 * getWeatherSummary?:()=>{temp?:number,tempC?:number,isRainy?:boolean}|null,onOpenAi?:(prompt:string)=>unknown,
 * initialRecipeId?:string,initialTripId?:string,initialId?:string}} Context */

const OCC_LABELS = {
  all: ['الكل', 'All'],
  casual: ['يومي', 'Casual'],
  work: ['عمل', 'Work'],
  modest: ['محتشم', 'Modest'],
  campus: ['جامعة', 'Campus'],
  evening: ['مساء ومناسبات', 'Evening'],
  autumn: ['خريفي', 'Autumn']
};

const styles = `<style>
.bd-style-v9{display:grid;gap:14px;color:var(--ink)}
.bd-style-v9 .st-tabs{display:flex;gap:8px;flex-wrap:wrap}
.bd-style-v9 .st-filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bd-style-v9 .st-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:14px;align-items:start}
.bd-style-v9 .st-card{background:var(--surface-2);border:1px solid var(--line);border-radius:20px;overflow:hidden;display:grid;box-shadow:var(--shadow-sm);min-width:0}
.bd-style-v9 .st-card.st-picked{outline:3px solid var(--primary-strong);outline-offset:2px}
.bd-style-v9 .st-photo{width:100%;aspect-ratio:4/5;object-fit:cover;object-position:top center;display:block;background:var(--blush)}
.bd-style-v9 .st-body{padding:12px;display:grid;gap:8px}
.bd-style-v9 .st-body h3{margin:0;font-size:.96rem;line-height:1.4}
.bd-style-v9 .st-swatches{display:grid;grid-template-columns:repeat(auto-fit,minmax(52px,1fr));gap:5px;border-radius:12px;overflow:hidden}
.bd-style-v9 .st-swatch{display:grid;gap:2px;text-align:center;min-width:0}
.bd-style-v9 .st-chip{display:block;height:28px;border-radius:8px;border:1px solid rgba(0,0,0,.08)}
.bd-style-v9 .st-sw-lbl{font-size:.66rem;line-height:1.25;color:var(--ink);overflow-wrap:anywhere}
.bd-style-v9 .st-sw-hex{font-size:.62rem;color:var(--muted);direction:ltr;font-variant-numeric:tabular-nums}
.bd-style-v9 .st-note{margin:0;font-size:.82rem;color:var(--muted);line-height:1.45}
.bd-style-v9 .st-meta{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
.bd-style-v9 .st-badge{display:inline-flex;padding:2px 9px;border-radius:999px;background:var(--blush);color:var(--primary-strong);font-size:.74rem;font-weight:600}
.bd-style-v9 [data-preview] canvas{max-width:100%;border-radius:14px;border:1px solid var(--line)}
</style>`;

/** @type {Promise<Look[]>|null} */
let looksCache = null;
function loadLooks() {
  looksCache ??= fetch('./data/outfits-v90.json')
    .then(r => (r.ok ? r.json() : null))
    .then(j => (Array.isArray(j?.looks) ? j.looks : []))
    .catch(() => []);
  return looksCache;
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

/** @param {HTMLElement} container @param {Context} ctx */
export function renderStyleStudio(container, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const picked = ctx.initialId || ctx.initialRecipeId || ctx.initialTripId || '';

  let activeTab = 'lookbook';
  let occasion = 'all';
  let mood = 'all';
  let limit = 18;
  let cleanup = () => {};

  const root = document.createElement('section');
  root.className = 'bd-style-v9';
  root.dir = ar ? 'rtl' : 'ltr';
  root.innerHTML = `${styles}<nav class="st-tabs" role="tablist">
    <button type="button" class="btn sm" role="tab" data-st-tab="lookbook" aria-pressed="true">${esc(t('إلهام وتنسيقات (50 إطلالة)', '50 Style Looks'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-st-tab="evaluate" aria-pressed="false">${esc(t('تقييم إطلالتي', 'Evaluate Outfit'))}</button>
  </nav><div class="space-stack" id="stPanel"></div>`;
  container.replaceChildren(root);
  const panel = /** @type {HTMLElement} */ (root.querySelector('#stPanel'));

  function setTab(tab) {
    cleanup();
    cleanup = () => {};
    activeTab = tab;
    root.querySelectorAll('[data-st-tab]').forEach(b => {
      const on = /** @type {HTMLElement} */ (b).dataset.stTab === tab;
      b.className = on ? 'btn sm' : 'btn soft sm';
      b.setAttribute('aria-pressed', String(on));
    });
    if (tab === 'lookbook') void drawLookbook();
    else cleanup = drawEvaluate();
  }

  root.querySelectorAll('[data-st-tab]').forEach(b => {
    b.addEventListener('click', () => setTab(/** @type {HTMLElement} */ (b).dataset.stTab || 'lookbook'));
  });

  async function drawLookbook() {
    panel.innerHTML = `<p class="tiny muted">${esc(t('جارٍ تحميل التنسيقات…', 'Loading lookbook…'))}</p>`;
    const looks = await loadLooks();
    if (!panel.isConnected || activeTab !== 'lookbook') return;
    if (!looks.length) {
      panel.innerHTML = `<p class="tiny muted">${esc(t('تعذّر تحميل الإطلالات حاليًا.', 'Lookbook unavailable right now.'))}</p>`;
      return;
    }

    const renderGrid = () => {
      let filtered = looks.filter(l => (occasion === 'all' || l.occasion === occasion) && (mood === 'all' || l.mood === mood));
      if (picked) {
        filtered = [...filtered].sort((a, b) => Number(b.id === picked) - Number(a.id === picked));
      }
      const occs = ['all', 'casual', 'work', 'modest', 'campus', 'evening', 'autumn'];
      const shown = picked && filtered.findIndex(x => x.id === picked) >= limit ? filtered : filtered.slice(0, limit);
      panel.innerHTML = `<div class="st-filters">
          ${occs.map(k => `<button type="button" class="pill btn-pill" data-st-occ="${k}" aria-pressed="${occasion === k}">${esc(OCC_LABELS[/** @type {keyof typeof OCC_LABELS} */ (k)][ar ? 0 : 1])}</button>`).join('')}
        </div>
        <div class="st-filters">
          ${[['all', 'الكل', 'All'], ['light', 'ألوان فاتحة', 'Light tones'], ['deep', 'ألوان عميقة', 'Deep tones']].map(([k, a, e]) =>
            `<button type="button" class="tab" data-st-mood="${k}" aria-pressed="${mood === k}">${esc(t(a, e))}</button>`
          ).join('')}
          <span class="tiny muted">${filtered.length} ${esc(t('إطلالة', 'looks'))}</span>
        </div>
        <div class="st-grid">
          ${shown.map(l => {
            const swatches = Array.isArray(l.swatches) && l.swatches.length
              ? l.swatches
              : (l.colors || []).map(hex => ({ hex, ar: '', en: '' }));
            const note = l.stylistNote?.[ar ? 'ar' : 'en'] || '';
            const occLabel = OCC_LABELS[/** @type {keyof typeof OCC_LABELS} */ (l.occasion)]?.[ar ? 0 : 1] || l.occasion;
            return `<article class="st-card ${picked === l.id ? 'st-picked' : ''}" data-look-id="${esc(l.id)}">
              <img class="st-photo" src="./${esc(l.photo)}" alt="${esc(ar ? l.ar : l.en)}" width="600" height="750" loading="lazy" decoding="async">
              <div class="st-body">
                <div class="st-meta">
                  <span class="st-badge">${esc(occLabel)}</span>
                  <small class="tiny muted" dir="ltr">${esc(l.id)}</small>
                </div>
                <h3>${esc(ar ? l.ar : l.en)}</h3>
                <div class="st-swatches">${swatches.filter(s => /^#[0-9a-f]{6}$/i.test(s.hex)).map(s =>
                  `<div class="st-swatch"><span class="st-chip" style="background:${esc(s.hex)}"></span><span class="st-sw-lbl">${esc(ar ? s.ar : s.en)}</span><span class="st-sw-hex">${esc(s.hex)}</span></div>`
                ).join('')}</div>
                ${note ? `<p class="st-note">${esc(note)}</p>` : ''}
                ${ctx.onOpenAi ? `<button type="button" class="btn soft sm" data-st-ask="${esc(l.id)}">${esc(t('ناقشي هذا التنسيق مع المساعد', 'Ask AI about this look'))}</button>` : ''}
              </div>
            </article>`;
          }).join('')}
        </div>
        ${filtered.length > shown.length ? `<button type="button" class="btn soft" id="stMoreBtn" style="width:100%">${esc(t('عرض المزيد من الإطلالات', 'Show more looks'))}</button>` : ''}`;

      panel.querySelectorAll('[data-st-occ]').forEach(b => b.addEventListener('click', () => {
        occasion = /** @type {HTMLElement} */ (b).dataset.stOcc || 'all';
        limit = 18;
        renderGrid();
      }));
      panel.querySelectorAll('[data-st-mood]').forEach(b => b.addEventListener('click', () => {
        mood = /** @type {HTMLElement} */ (b).dataset.stMood || 'all';
        limit = 18;
        renderGrid();
      }));
      panel.querySelector('#stMoreBtn')?.addEventListener('click', () => { limit += 18; renderGrid(); });
      panel.querySelectorAll('[data-st-ask]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.stAsk;
        const lk = looks.find(x => x.id === id);
        if (lk && ctx.onOpenAi) {
          ctx.onOpenAi(t(
            `اقترحي لي تعديلات وإكسسوارات تناسب "${lk.ar}" بألوان (${(lk.colors || []).join(', ')})`,
            `Suggest styling tweaks and accessories for "${lk.en}" with palette (${(lk.colors || []).join(', ')})`
          ));
        }
      }));
      if (picked) {
        const el = panel.querySelector(`[data-look-id="${picked}"]`);
        if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
    renderGrid();
  }

  function drawEvaluate() {
    const weather = ctx.getWeatherSummary?.();
    const temp = Number(weather?.tempC ?? weather?.temp);
    const select = (/** @type {string} */ name, /** @type {string} */ label, /** @type {readonly string[]} */ values, selected = '', /** @type {string[]} */ labels = []) =>
      `<label>${esc(label)} <select class="inp" name="${name}">${values.map((v, i) =>
        `<option value="${esc(v)}"${selected === v ? ' selected' : ''}>${esc(labels[i] || v.replaceAll('_', ' '))}</option>`).join('')}</select></label>`;

    panel.innerHTML = `<section class="card space-stack">
      <label><input name="blur" type="checkbox" checked> ${esc(t('تمويه أعلى 28% من الصورة محليًا', 'Blur top 28% of photo locally'))}</label>
      <p class="tiny muted">${esc(t('التمويه لا يكتشف الوجوه. الصورة تبقى على جهازكِ فقط ولا تُرفع أبدًا.', 'Band blur cannot detect faces. Your photo stays strictly on this device.'))}</p>
      <label>${esc(t('اختاري صورة الإطلالة', 'Choose an outfit photo'))} <input name="photo" type="file" accept="image/*" capture="environment"></label>
      <div data-preview role="status"></div>
      <button type="button" class="btn soft sm" id="stClearPhoto">${esc(t('إزالة الصورة', 'Remove photo'))}</button>
      <div data-pieces class="space-stack"></div>
      <button type="button" class="btn soft sm" id="stAddPiece">${esc(t('+ إضافة قطعة', '+ Add piece'))}</button>
      <div class="btn-row-wrap">
        ${select('occasion', t('المناسبة', 'Occasion'), Object.keys(OCCASION_PROFILES), 'casual', ar ? ['جامعة', 'عمل', 'رسمي', 'يومي', 'رياضة', 'طريق ممطر', 'منزل'] : [])}
        <label>${esc(t('الحرارة °C', 'Temp °C'))} <input class="inp" name="temp" type="number" min="-60" max="60" value="${Number.isFinite(temp) ? temp : ''}" style="width:90px"></label>
        <label><input type="checkbox" name="rain" ${weather?.isRainy ? 'checked' : ''}> ${esc(t('مطر', 'Rain'))}</label>
      </div>
      <output aria-live="polite" class="module-card"></output>
      <button type="button" class="btn sm" id="stAskEval">${esc(t('مناقشة مع المساعد', 'Ask AI'))}</button>
    </section>`;

    const pieces = /** @type {HTMLElement} */ (panel.querySelector('[data-pieces]'));
    const preview = /** @type {HTMLElement} */ (panel.querySelector('[data-preview]'));
    const output = /** @type {HTMLOutputElement} */ (panel.querySelector('output'));
    const file = /** @type {HTMLInputElement} */ (panel.querySelector('[name="photo"]'));
    const blur = /** @type {HTMLInputElement} */ (panel.querySelector('[name="blur"]'));
    const ask = /** @type {HTMLButtonElement} */ (panel.querySelector('#stAskEval'));
    let blocked = false, generation = 0;

    function garments() {
      return Array.from(pieces.children, row => {
        const [category, color, pattern] = row.querySelectorAll('select');
        return { category: category.value, color: color.value, pattern: pattern.value };
      });
    }
    function feedback() {
      ask.disabled = blocked || !ctx.onOpenAi;
      output.textContent = '';
      if (blocked) return;
      const result = evaluateOutfit({
        garments: garments(),
        occasion: /** @type {HTMLSelectElement} */ (panel.querySelector('[name="occasion"]')).value,
        locale: ar ? 'ar' : 'en',
        weatherTempC: /** @type {HTMLInputElement} */ (panel.querySelector('[name="temp"]')).value === '' ? null : Number(/** @type {HTMLInputElement} */ (panel.querySelector('[name="temp"]')).value),
        isRainy: /** @type {HTMLInputElement} */ (panel.querySelector('[name="rain"]')).checked
      });
      output.innerHTML = `<p>${esc(result.strengths[0]?.[ar ? 'ar' : 'en'] || result.summary[ar ? 'ar' : 'en'])}</p><strong>${esc(result.gentleTweak[ar ? 'ar' : 'en'])}</strong>`;
    }
    function addPiece(cat = 'top', col = 'ivory') {
      const row = document.createElement('div');
      row.className = 'btn-row-wrap';
      row.innerHTML = select('piece', t('قطعة', 'Piece'), GARMENT_CATEGORIES, cat, ar ? 'بلوزة بنطال فستان معطف حجاب حذاء حقيبة إكسسوار زيّ تريكو رياضة'.split(' ') : [])
        + select('color', t('لون', 'Color'), Object.keys(COLOR_PALETTE), col, ar ? 'أسود أبيض سكري عاجي رمادي رمادي_فحمي بيج كريمي جملي عسلي بني كحلي جينز أزرق سماوي فيروزي أخضر زيتوني مريمي نبيتي أحمر مرجاني وردي زهري لافندر بنفسجي خردلي أصفر برتقالي ذهبي فضي'.split(' ') : [])
        + select('pattern', t('نقشة', 'Pattern'), PATTERN_TYPES, 'solid', ar ? 'سادة مخطط كاروهات زهور هندسي منقّط بارز مطبوع'.split(' ') : [])
        + `<button type="button" class="btn ghost sm">×</button>`;
      row.querySelector('button')?.addEventListener('click', () => { if (pieces.childElementCount > 1) row.remove(); feedback(); });
      pieces.append(row);
    }
    function clear() {
      generation++; file.value = '';
      const canvas = preview.querySelector('canvas');
      if (canvas) canvas.width = 0;
      preview.replaceChildren();
    }
    panel.querySelector('#stClearPhoto')?.addEventListener('click', () => { clear(); blocked = false; feedback(); });
    panel.querySelector('#stAddPiece')?.addEventListener('click', () => { addPiece('accessory', 'camel'); feedback(); });
    blur.onchange = () => {
      clear(); file.disabled = !blur.checked; blocked = !blur.checked;
      if (blocked) preview.textContent = t('فعّلي التمويه لاستخدام الصور.', 'Enable blur to use photos.');
      feedback();
    };
    file.onchange = async () => {
      const img = file.files?.[0];
      clear(); const token = generation; blocked = true; feedback();
      try {
        if (!img || !blur.checked) throw Error();
        const canvas = await protectedPreview(img);
        if (token !== generation || !blur.checked || !panel.contains(preview)) { canvas.width = 0; return; }
        preview.append(canvas); blocked = false; feedback();
      } catch {
        if (token === generation) {
          blocked = true;
          preview.textContent = t('تعذر التمويه بأمان. أزيلي الصورة للمتابعة يدويًا.', 'Blur failed safely. Remove photo to continue manually.');
          feedback();
        }
      }
    };
    ask.onclick = () => {
      if (!blocked) ctx.onOpenAi?.(t('اقترحي تغييرًا لطيفًا واحدًا لتنسيق ألوان الملابس: ', 'Suggest one gentle clothing color tweak: ') + JSON.stringify({ garments: garments() }));
    };
    addPiece('top', 'ivory');
    addPiece('bottom', 'navy');
    const onInput = (/** @type {Event} */ e) => { if (e.target !== file && e.target !== blur) feedback(); };
    panel.addEventListener('input', onInput);
    feedback();
    return () => { clear(); panel.removeEventListener('input', onInput); };
  }

  setTab('lookbook');
}

/** @param {string} lang */
export async function pickSpotlightStyleCard(lang) {
  const looks = await loadLooks();
  const ar = lang === 'ar';
  if (!looks.length) return { id: 'LOOK01', title: ar ? 'تنسيقات الأزياء' : 'Style Lookbook', subtitle: '', photoSrc: 'images/covers/outfit.webp', photoAlt: ar ? 'الأزياء' : 'Style' };
  const now = new Date();
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const lk = looks[day % looks.length];
  return { id: lk.id, title: ar ? lk.ar : lk.en, subtitle: (lk.colors || []).join(' · '), photoSrc: lk.photo, photoAlt: ar ? lk.ar : lk.en };
}
