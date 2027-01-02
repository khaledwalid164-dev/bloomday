// @ts-check
// BloomDay v12.0 — Style Lookbook Studio:
// 1. Dynamic full head-to-toe modest hijabi outfits (600x900 2:3 WebP) with exact CIELAB 4-band swatches & stylist notes.
// 2. Delegates Tab 2 ("تقييم إطلالتي") cleanly to ui-style-evaluator.js (emojis, HEX bars, bottom Color Wheel, SVG patterns, weather sync, local band extractor).
import { mountStyleEvaluator } from './ui-style-evaluator.js';
import { resolveMediaUrl } from './asset-url.js';

/** @typedef {{hex:string,ar:string,en:string,part?:string}} Swatch
 * @typedef {{id:string,photo:string,occasion:string,season?:string,mood:string,ar:string,en:string,paletteName?:{ar:string,en:string},colors:string[],swatches?:Swatch[],stylistNote?:{ar:string,en:string}}} Look
 * @typedef {{lang:string,esc:(s:string)=>string,toast:(s:string)=>void,saveNow:(triggerCloud?:boolean)=>unknown,
 * getWeatherSummary?:()=>{temp?:number,tempC?:number,code?:number,isRainy?:boolean}|null,onOpenAi?:(prompt:string)=>unknown,
 * initialRecipeId?:string,initialTripId?:string,initialId?:string}} Context */

/** @type {Record<string, [string, string]>} */
const OCC_LABELS = {
  all: ['الكل', 'All'],
  modest: ['محتشم يومي', 'Everyday Modest'],
  work: ['عمل رسمي', 'Work'],
  campus: ['جامعة', 'Campus'],
  casual: ['كاجوال مريح', 'Casual'],
  evening: ['مساء ومناسبات', 'Evening'],
  autumn: ['خريفي / شتوي', 'Autumn / Winter']
};

const styles = `<style>
.bd-style-v10{display:grid;gap:14px;color:var(--ink)}
.bd-style-v10 .st-tabs,.bd-style-v10 .st-filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bd-style-v10 .st-tabs .btn[aria-selected="true"]{background:var(--primary-strong);color:var(--surface-2);border-color:var(--primary-strong);font-weight:700;box-shadow:var(--shadow-sm)}
.bd-style-v10 .st-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:14px;align-items:start}
.bd-style-v10 .st-card{background:var(--surface-2);border:1px solid var(--line);border-radius:20px;overflow:hidden;display:grid;box-shadow:var(--shadow-sm);min-width:0}
.bd-style-v10 .st-card.st-picked{outline:3px solid var(--primary-strong);outline-offset:2px}
.bd-style-v10 .st-photo{width:100%;aspect-ratio:2/3;object-fit:contain;display:block;background:#F4F1EC}
.bd-style-v10 [data-st-occ],.bd-style-v10 [data-st-mood]{transition:background .15s ease,color .15s ease,border-color .15s ease}
.bd-style-v10 [data-st-occ][aria-pressed="true"],.bd-style-v10 [data-st-mood][aria-pressed="true"]{background:#7B3F52!important;color:#FFFFFF!important;border-color:#7B3F52!important;box-shadow:0 2px 6px rgba(123,63,82,.25);font-weight:700}
.bd-style-v10 .st-body{padding:12px;display:grid;gap:8px}
.bd-style-v10 .st-body h3{margin:0;font-size:.96rem;line-height:1.4}
.bd-style-v10 .st-swatches{display:grid;grid-template-columns:repeat(auto-fit,minmax(52px,1fr));gap:4px}
.bd-style-v10 .st-swatch{display:grid;gap:2px;text-align:center;min-width:0}
.bd-style-v10 .st-chip{display:block;height:30px;border-radius:8px;border:1px solid rgba(0,0,0,.09)}
.bd-style-v10 .st-sw-lbl{font-size:.66rem;line-height:1.25;color:var(--ink);overflow-wrap:anywhere}
.bd-style-v10 .st-sw-hex{font-size:.62rem;color:var(--muted);direction:ltr;font-family:monospace}
.bd-style-v10 .st-note{margin:0;font-size:.82rem;color:var(--muted);line-height:1.5}
.bd-style-v10 .st-meta{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
.bd-style-v10 .st-badge{display:inline-flex;padding:2px 9px;border-radius:999px;background:var(--blush);color:var(--primary-strong);font-size:.74rem;font-weight:600}
.bd-style-v10 [data-preview] canvas{max-width:100%;border-radius:14px;border:1px solid var(--line)}
</style>`;

/** @type {Promise<Look[]>|null} */
let looksCache = null;
const styleViewState = {
  tab: 'lookbook',
  occasion: 'all',
  mood: 'all',
  limit: 20,
  picked: ''
};
function loadLooks() {
  looksCache ??= fetch('./data/outfits-v100.json')
    .then(r => (r.ok ? r.json() : null))
    .then(j => (Array.isArray(j?.looks) ? j.looks : []))
    .catch(() => []);
  return looksCache;
}

/** @param {HTMLElement} container @param {Context} ctx */
export function renderStyleStudio(container, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const explicitPicked = ctx.initialId || ctx.initialRecipeId || ctx.initialTripId || '';
  if (explicitPicked) {
    styleViewState.picked = explicitPicked;
    styleViewState.tab = 'lookbook';
  }
  const picked = styleViewState.picked;

  let occasion = styleViewState.occasion;
  let mood = styleViewState.mood;
  let limit = styleViewState.limit;
  let cleanup = () => {};

  const root = document.createElement('section');
  root.className = 'bd-style-v10';
  root.dir = ar ? 'rtl' : 'ltr';
  root.innerHTML = `${styles}<nav class="st-tabs" role="tablist">
    <button type="button" class="btn sm" role="tab" data-st-tab="lookbook" aria-selected="${styleViewState.tab === 'lookbook'}">${esc(t('إلهام محجبات', 'Modest Looks'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-st-tab="evaluate" aria-selected="${styleViewState.tab === 'evaluate'}">${esc(t('تقييم إطلالتي', 'Evaluate Outfit'))}</button>
  </nav><div class="space-stack" id="stPanel"></div>`;
  container.replaceChildren(root);
  const panel = /** @type {HTMLElement} */ (root.querySelector('#stPanel'));
  const lookbookTab = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-st-tab="lookbook"]'));
  const setLookbookTabLabel = (/** @type {number} */ n) => {
    if (!lookbookTab) return;
    const count = Number(n);
    lookbookTab.textContent = count > 0
      ? t(`إلهام محجبات (${count} إطلالة)`, `${count} Full-Body Modest Looks`)
      : t('إلهام محجبات', 'Modest Looks');
  };

  /** @param {string} tab */
  function setTab(tab) {
    cleanup(); cleanup = () => {};
    styleViewState.tab = tab;
    root.querySelectorAll('[data-st-tab]').forEach(b => {
      const on = /** @type {HTMLElement} */ (b).dataset.stTab === tab;
      b.className = on ? 'btn sm' : 'btn soft sm';
      b.setAttribute('aria-selected', String(on));
    });
    if (tab === 'lookbook') void drawLookbook();
    else cleanup = mountStyleEvaluator(panel, ctx);
  }

  root.querySelectorAll('[data-st-tab]').forEach(b => b.addEventListener('click', () => setTab(/** @type {HTMLElement} */ (b).dataset.stTab || 'lookbook')));

  async function drawLookbook() {
    panel.innerHTML = `<p class="tiny muted">${esc(t('جارٍ تحميل تنسيقات المحجبات…', 'Loading modest hijabi lookbook…'))}</p>`;
    const looks = await loadLooks();
    if (!panel.isConnected) return;
    if (!looks.length) { setLookbookTabLabel(0); panel.innerHTML = `<p class="tiny muted">${esc(t('تعذّر تحميل مكتبة الإطلالات.', 'Lookbook unavailable.'))}</p>`; return; }
    setLookbookTabLabel(looks.length);

    const draw = () => {
      let filtered = looks.filter(l => (occasion === 'all' || l.occasion === occasion) && (mood === 'all' || l.mood === mood));
      if (picked) filtered = [...filtered].sort((a, b) => Number(b.id === picked) - Number(a.id === picked));
      const slice = filtered.slice(0, limit);
      const moodOpts = [['all', t('كل الألوان', 'All moods')], ['light', t('ألوان فاتحة', 'Light tones')], ['deep', t('ألوان عميقة', 'Deep tones')], ['neutral', t('محايدة', 'Neutral')], ['warm', t('دافئة', 'Warm')]];

      panel.innerHTML = `<div class="st-filters">
        ${Object.entries(OCC_LABELS).filter(([k]) => k === 'all' || looks.some(l => l.occasion === k)).map(([k, [la, le]]) => `<button type="button" class="pill btn-pill" data-st-occ="${k}" aria-pressed="${occasion === k}">${esc(ar ? la : le)}</button>`).join('')}
      </div>
      <div class="st-filters">
        ${moodOpts.map(([k, lbl]) => `<button type="button" class="tab" data-st-mood="${k}" aria-pressed="${mood === k}">${esc(lbl)}</button>`).join('')}
        <span class="tiny muted" style="margin-inline-start:auto">${filtered.length} ${esc(t('إطلالة', 'looks'))}</span>
      </div>
      <div class="st-grid">${slice.map((lk, idx) => {
        const occLbl = OCC_LABELS[lk.occasion]?.[ar ? 0 : 1] || lk.occasion;
        const swatches = (lk.swatches || []).slice(0, 4).map(s => `<div class="st-swatch">
          <span class="st-chip" style="background:${esc(s.hex)}"></span>
          <span class="st-sw-lbl">${esc(ar ? s.ar : s.en)}</span>
          <span class="st-sw-hex">${esc(s.hex)}</span>
        </div>`).join('');
        return `<article class="st-card ${picked === lk.id ? 'st-picked' : ''}" data-look-id="${esc(lk.id)}">
          <img class="st-photo" src="${esc(resolveMediaUrl(lk.photo))}" alt="${esc(ar ? lk.ar : lk.en)}" width="600" height="900" loading="${idx < 4 ? 'eager' : 'lazy'}" decoding="async">
          <div class="st-body">
            <div class="st-meta"><span class="st-badge">${esc(occLbl)}</span><span class="tiny muted">${esc(lk.id)}</span></div>
            <h3>${esc(ar ? lk.ar : lk.en)}</h3>
            ${lk.paletteName ? `<div class="tiny" style="font-weight:700;color:var(--primary-strong)">🎨 ${esc(ar ? lk.paletteName.ar : lk.paletteName.en)}</div>` : ''}
            ${swatches ? `<div class="st-swatches">${swatches}</div>` : ''}
            ${lk.stylistNote ? `<p class="st-note">${esc(ar ? lk.stylistNote.ar : lk.stylistNote.en)}</p>` : ''}
            <button type="button" class="btn soft sm" data-st-ask="${esc(lk.id)}">${esc(t('اسألي المساعد عن هذا التنسيق', 'Ask AI about this look'))}</button>
          </div>
        </article>`;
      }).join('')}</div>
      ${filtered.length > limit ? `<button type="button" class="btn soft" id="stMoreBtn" style="width:100%">${esc(t(`عرض المزيد (${filtered.length - limit})`, `Show more (${filtered.length - limit})`))}</button>` : ''}`;

      panel.querySelectorAll('[data-st-occ]').forEach(b => b.addEventListener('click', () => { occasion = /** @type {HTMLElement} */ (b).dataset.stOcc || 'all'; limit = 20; styleViewState.occasion = occasion; styleViewState.limit = limit; draw(); }));
      panel.querySelectorAll('[data-st-mood]').forEach(b => b.addEventListener('click', () => { mood = /** @type {HTMLElement} */ (b).dataset.stMood || 'all'; limit = 20; styleViewState.mood = mood; styleViewState.limit = limit; draw(); }));
      panel.querySelector('#stMoreBtn')?.addEventListener('click', () => { limit += 20; styleViewState.limit = limit; draw(); });
      panel.querySelectorAll('[data-st-ask]').forEach(b => b.addEventListener('click', () => {
        const lk = looks.find(x => x.id === /** @type {HTMLElement} */ (b).dataset.stAsk);
        if (lk && ctx.onOpenAi) {
          const w = ctx.getWeatherSummary?.();
          const rawTemp = w ? Number(w.tempC ?? w.temp) : NaN;
          const hasTemp = w != null && ((w.tempC != null && String(w.tempC) !== '') || (w.temp != null && String(w.temp) !== '')) && Number.isFinite(rawTemp);
          const code = w != null ? Number(w.code) : NaN;
          const rainFromCode = Number.isFinite(code) && ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95);
          const isRainy = w?.isRainy !== undefined ? Boolean(w.isRainy) : rainFromCode;
          const weatherAr = hasTemp ? ` (الطقس: ${Math.round(rawTemp)}°C${isRainy ? '، ممطر' : ''})` : (isRainy ? ' (الطقس: ممطر)' : '');
          const weatherEn = hasTemp ? ` (weather: ${Math.round(rawTemp)}°C${isRainy ? ', rainy' : ''})` : (isRainy ? ' (weather: rainy)' : '');
          ctx.onOpenAi(t(
            `اقترحي لي تفاصيل لفة طرحة وإكسسوارات تناسب "${lk.ar}" بألوان (${(lk.colors || []).join(', ')})${weatherAr}`,
            `Suggest hijab drape and accessories for "${lk.en}" (${(lk.colors || []).join(', ')})${weatherEn}`
          ));
        }
      }));
    };
    draw();
  }

  setTab(styleViewState.tab === 'evaluate' ? 'evaluate' : 'lookbook');
}

/** @param {string} lang */
export async function pickSpotlightStyleCard(lang) {
  const looks = await loadLooks();
  const ar = lang === 'ar';
  if (!looks.length) return { id: 'H001', title: ar ? 'تنسيقات محجبات' : 'Modest Looks', subtitle: '', photoSrc: 'images/covers/outfit.webp', photoAlt: ar ? 'إطلالتي' : 'Style' };
  const now = new Date();
  const lk = looks[(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000) % looks.length];
  return { id: lk.id, title: ar ? lk.ar : lk.en, subtitle: (lk.colors || []).join(' · '), photoSrc: resolveMediaUrl(lk.photo), photoAlt: ar ? lk.ar : lk.en };
}
