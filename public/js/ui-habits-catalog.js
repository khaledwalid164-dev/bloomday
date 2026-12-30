// @ts-check
// BloomDay v9.0 — Categorized Habits Library (64 bilingual habits across 10 categories + 6 starter routines)

/** @type {Promise<any>|null} */
let catalogPromise = null;
/** @type {string} */
let activeCat = 'all';

export function loadHabitsCatalog() {
  catalogPromise ??= fetch('./data/habits-catalog.json')
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null);
  return catalogPromise;
}

/** @param {string} catId */
export function setHabitsCatalogCategory(catId) {
  activeCat = catId || 'all';
}

/**
 * @param {any} existingRules
 * @param {string} title
 */
function hasRule(existingRules, title) {
  const key = String(title || '').trim().toLowerCase();
  return (existingRules || []).some(r => String(r.title || r.t || '').trim().toLowerCase() === key);
}

/**
 * @param {any} h
 * @param {string} tk
 * @param {number} ws
 * @param {string} lang
 * @param {() => string} uid
 */
function makeHabitRule(h, tk, ws, lang, uid) {
  const title = h[lang] || h.en || h.ar;
  const unit = h.unit?.[lang] || '';
  const freq = h.freq || 'daily';
  const recurrence = freq === 'every_n_days'
    ? { type: 'every_n_days', interval: h.interval || 2, anchorDate: tk }
    : freq === 'weekdays'
      ? { type: 'weekdays', days: [0, 1, 2, 3, 4] }
      : freq === 'weekly_quota'
        ? { type: 'weekly_quota', count: h.count || 3, flexible: true }
        : { type: 'daily' };
  return {
    id: `hr_${uid()}`,
    catalogId: h.id,
    title,
    t: title,
    cat: h.goalCat || 'general',
    kind: (h.target || 1) > 1 ? (unit === 'min' || unit === 'دقيقة' ? 'time' : 'count') : 'check',
    target: h.target || 1,
    unit,
    startDate: tk,
    weekStart: ws,
    rev: 1,
    recurrence,
    lightDayTarget: { target: h.light || 1, unit }
  };
}

/**
 * @param {{lang:string, esc:(s:string)=>string}} ctx
 */
export function renderHabitsCatalogSection(ctx) {
  const isAr = ctx.lang === 'ar';
  return `<section class="card" id="habCatalogCard">
    <div class="card-h">
      <h3>${ctx.esc(isAr ? '✨ مكتبة العادات المقترحة (60+ عادة)' : '✨ Suggested Habits Library (60+ habits)')}</h3>
    </div>
    <p class="tiny muted">${ctx.esc(isAr ? 'أضيفي أي عادة بضغطة واحدة أو اختاري روتينًا جاهزًا.' : 'Add any habit with one tap or pick a ready starter routine.')}</p>
    <div id="habCatalogMount" style="margin-top:10px">${ctx.esc(isAr ? 'جارٍ تحميل الاقتراحات…' : 'Loading suggestions…')}</div>
  </section>`;
}

/**
 * @param {HTMLElement} page
 * @param {{S:any, lang:string, tk:string, ws:number, esc:(s:string)=>string, uid:()=>string, saveNow:()=>unknown, toast:(s:string)=>void, rerender:()=>void, initialCategory?:string}} ctx
 */
export async function bindHabitsCatalog(page, ctx) {
  const mount = page.querySelector('#habCatalogMount');
  if (!mount) return;
  if (ctx.initialCategory) activeCat = ctx.initialCategory;
  const data = await loadHabitsCatalog();
  if (!mount.isConnected || !data) {
    if (mount.isConnected) mount.textContent = ctx.lang === 'ar' ? 'تعذّر تحميل المكتبة.' : 'Library unavailable.';
    return;
  }
  const { lang, esc, S, tk, ws, uid, saveNow, toast, rerender } = ctx;
  const isAr = lang === 'ar';

  const draw = () => {
    const cats = [{ id: 'all', icon: '✨', ar: 'الكل', en: 'All' }, ...(data.categories || [])];
    const items = (data.habits || []).filter(h => activeCat === 'all' || h.cat === activeCat);
    const routines = data.routines || [];
    const routinesHtml = `<div class="hab-routines-wrap" style="margin-bottom:12px">
      <div class="tiny muted" style="margin-bottom:6px"><b>${esc(isAr ? 'روتينات جاهزة (إضافة دفعة واحدة)' : 'Starter Routines (1-tap pack)')}</b></div>
      <div class="btn-row-wrap">${routines.map(rt =>
        `<button type="button" class="pill btn-pill" data-rt-add="${esc(rt.id)}">${esc(rt.icon)} ${esc(rt[lang])}</button>`
      ).join('')}</div>
    </div>`;
    const chipsHtml = `<div class="btn-row-wrap hab-cat-chips" style="margin-bottom:10px">${cats.map(c =>
      `<button type="button" class="tab ${activeCat === c.id ? 'active' : ''}" aria-pressed="${activeCat === c.id}" data-hab-cat="${esc(c.id)}">${esc(c.icon)} ${esc(c[lang])}</button>`
    ).join('')}</div>`;
    const listHtml = `<div class="hab-catalog-grid">${items.map(h => {
      const added = hasRule(S.habitRules, h[lang]) || (S.habitRules || []).some(r => r.catalogId === h.id);
      const badge = h.freq === 'daily' ? (isAr ? 'يومي' : 'Daily')
        : h.freq === 'weekdays' ? (isAr ? 'أيام العمل' : 'Weekdays')
        : h.freq === 'every_n_days' ? (isAr ? `كل ${h.interval || 2} أيام` : `Every ${h.interval || 2}d`)
        : (isAr ? `${h.count || 3}× أسبوعيًا` : `${h.count || 3}× / wk`);
      return `<article class="hab-cat-item ${added ? 'added' : ''}">
        <div class="hab-cat-info">
          <b>${esc(h[lang])}</b>
          <small class="tiny muted">${esc(badge)}${h.target > 1 ? ` · ${h.target} ${esc(h.unit?.[lang] || '')}` : ''}</small>
        </div>
        <button type="button" class="btn ${added ? 'ghost' : 'soft'} sm" data-hab-cat-add="${esc(h.id)}" ${added ? 'disabled' : ''}>${esc(added ? (isAr ? 'مضافة ✓' : 'Added ✓') : (isAr ? '+ أضيفي' : '+ Add'))}</button>
      </article>`;
    }).join('')}</div>`;

    mount.innerHTML = routinesHtml + chipsHtml + listHtml;

    mount.querySelectorAll('[data-hab-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCat = /** @type {HTMLElement} */ (btn).dataset.habCat || 'all';
        draw();
      });
    });

    mount.querySelectorAll('[data-hab-cat-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (btn).dataset.habCatAdd;
        const h = (data.habits || []).find(x => x.id === id);
        if (!h) return;
        if (hasRule(S.habitRules, h[lang]) || (S.habitRules || []).some(r => r.catalogId === h.id)) return;
        S.habitRules = [...(S.habitRules || []), makeHabitRule(h, tk, ws, lang, uid)];
        saveNow();
        toast(isAr ? `تمت إضافة: ${h.ar} ♡` : `Added: ${h.en} ♡`);
        rerender();
      });
    });

    mount.querySelectorAll('[data-rt-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (btn).dataset.rtAdd;
        const rt = routines.find(x => x.id === id);
        if (!rt) return;
        let count = 0;
        const next = [...(S.habitRules || [])];
        for (const hid of rt.habitIds || []) {
          const h = (data.habits || []).find(x => x.id === hid);
          if (!h) continue;
          if (hasRule(next, h[lang]) || next.some(r => r.catalogId === h.id)) continue;
          next.push(makeHabitRule(h, tk, ws, lang, uid));
          count++;
        }
        if (count) {
          S.habitRules = next;
          saveNow();
          toast(isAr ? `تمت إضافة ${count} عادات من "${rt.ar}" ♡` : `Added ${count} habits from "${rt.en}" ♡`);
          rerender();
        } else {
          toast(isAr ? 'كل عادات هذا الروتين مضافة بالفعل.' : 'All habits in this routine are already added.');
        }
      });
    });
  };
  draw();
}
