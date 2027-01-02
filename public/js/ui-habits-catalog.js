// @ts-check
// BloomDay v10.3 — Categorized Habits Library (120+ bilingual habits across 12 categories + starter routines + pagination)

const PAGE_SIZE = 20;

/** @type {Promise<any>|null} */
let catalogPromise = null;
/** @type {string} */
let activeCat = 'all';
/** @type {number} */
let visibleCount = PAGE_SIZE;

/** @param {unknown} v @param {number} fallback */
function toPosFloat(v, fallback = 1) {
  const n = parseFloat(String(v ?? ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : fallback;
}

export function loadHabitsCatalog() {
  catalogPromise ??= fetch('./data/habits-catalog.json')
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null);
  return catalogPromise;
}

/** @param {string} catId */
export function setHabitsCatalogCategory(catId) {
  activeCat = catId || 'all';
  visibleCount = PAGE_SIZE;
}

/**
 * @param {any} existingRules
 * @param {string} title
 */
function hasRule(existingRules, title) {
  const key = String(title || '').trim().toLowerCase();
  return (existingRules || []).some((/** @type {any} */ r) => String(r.title || r.t || '').trim().toLowerCase() === key);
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
      : (freq === 'weekly_quota' || freq === '3x_week')
        ? { type: 'weekly_quota', count: h.count || 3, target: h.count || 3, flexible: true }
        : freq === 'monthly_quota'
          ? { type: 'monthly_quota', count: h.count || 1, target: h.count || 1, flexible: true }
          : { type: 'daily' };
  const target = toPosFloat(h.target, 1);
  const light = toPosFloat(h.light, Math.min(1, target));
  const isTimeUnit = /^(min|mins|minute|minutes|hr|hrs|hour|hours|دقيقة|دقائق|ساعة|ساعات)$/i.test(unit.trim());
  return {
    id: `hr_${uid()}`,
    catalogId: h.id,
    title,
    t: title,
    cat: h.goalCat || 'general',
    kind: isTimeUnit ? 'time' : (target !== 1 ? 'count' : 'check'),
    target,
    unit,
    startDate: tk,
    weekStart: ws,
    rev: 1,
    recurrence,
    lightDayTarget: { target: light, unit }
  };
}

/**
 * @param {{lang:string, esc:(s:string)=>string}} ctx
 */
export function renderHabitsCatalogSection(ctx) {
  const isAr = ctx.lang === 'ar';
  return `<section class="card" id="habCatalogCard">
    <div class="card-h">
      <h3 id="habCatalogHeading">${ctx.esc(isAr ? '✨ مكتبة العادات المقترحة (120+ عادة)' : '✨ Suggested Habits Library (120+ habits)')}</h3>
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
  if (ctx.initialCategory) { activeCat = ctx.initialCategory; visibleCount = PAGE_SIZE; }
  const data = await loadHabitsCatalog();
  if (!mount.isConnected || !data) {
    if (mount.isConnected) mount.textContent = ctx.lang === 'ar' ? 'تعذّر تحميل المكتبة.' : 'Library unavailable.';
    return;
  }
  const { lang, esc, S, tk, ws, uid, saveNow, toast, rerender } = ctx;
  const isAr = lang === 'ar';
  const headingEl = page.querySelector('#habCatalogHeading');
  if (headingEl && Array.isArray(data.habits)) {
    headingEl.textContent = isAr
      ? `✨ مكتبة العادات المقترحة (${data.habits.length} عادة)`
      : `✨ Suggested Habits Library (${data.habits.length} habits)`;
  }

  const habits = /** @type {any[]} */ (Array.isArray(data.habits) ? data.habits : []);
  const routines = /** @type {any[]} */ (Array.isArray(data.routines) ? data.routines : []);

  const draw = () => {
    const cats = [{ id: 'all', icon: '✨', ar: 'الكل', en: 'All' }, ...(data.categories || [])];
    const items = habits.filter(h => activeCat === 'all' || h.cat === activeCat);
    const shownItems = items.slice(0, visibleCount);
    const remaining = Math.max(0, items.length - shownItems.length);
    const existingRules = /** @type {any[]} */ (Array.isArray(S.habitRules) ? S.habitRules : []);
    const routinesHtml = `<div class="hab-routines-wrap" style="margin-bottom:12px">
      <div class="tiny muted" style="margin-bottom:6px"><b>${esc(isAr ? 'روتينات جاهزة (إضافة دفعة واحدة)' : 'Starter Routines (1-tap pack)')}</b></div>
      <div class="btn-row-wrap">${routines.map(rt =>
        `<button type="button" class="pill btn-pill" data-rt-add="${esc(rt.id)}">${esc(rt.icon)} ${esc(rt[lang])}</button>`
      ).join('')}</div>
    </div>`;
    const chipsHtml = `<div class="btn-row-wrap hab-cat-chips" style="margin-bottom:10px">${cats.map(c =>
      `<button type="button" class="tab ${activeCat === c.id ? 'active' : ''}" aria-pressed="${activeCat === c.id}" data-hab-cat="${esc(c.id)}">${esc(c.icon)} ${esc(c[lang])}</button>`
    ).join('')}</div>`;
    const countBadgeHtml = `<div class="tiny muted" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
      <span class="pill" id="habCatalogCounter">${esc(isAr ? `عرض ${shownItems.length} من ${items.length}` : `Showing ${shownItems.length} of ${items.length}`)}</span>
      ${visibleCount > PAGE_SIZE ? `<button type="button" class="tiny-link" data-hab-collapse="1">${esc(isAr ? 'طيّ القائمة' : 'Show less')}</button>` : ''}
    </div>`;
    const listHtml = `<div class="hab-catalog-grid">${shownItems.map(h => {
      const added = hasRule(existingRules, h[lang]) || existingRules.some(r => r.catalogId === h.id);
      const badge = h.freq === 'daily' ? (isAr ? 'يومي' : 'Daily')
        : h.freq === 'weekdays' ? (isAr ? 'أيام العمل' : 'Weekdays')
        : h.freq === 'every_n_days' ? (isAr ? `كل ${h.interval || 2} أيام` : `Every ${h.interval || 2}d`)
        : h.freq === 'monthly_quota' ? (isAr ? `${h.count || 1}× شهريًا` : `${h.count || 1}× / mo`)
        : (isAr ? `${h.count || 3}× أسبوعيًا` : `${h.count || 3}× / wk`);
      return `<article class="hab-cat-item ${added ? 'added' : ''}">
        <div class="hab-cat-info">
          <b>${esc(h[lang])}</b>
          <small class="tiny muted">${esc(badge)}${h.target !== 1 ? ` · <bdi>${h.target}</bdi> ${esc(h.unit?.[lang] || '')}` : ''}</small>
        </div>
        <button type="button" class="btn ${added ? 'ghost' : 'soft'} sm" data-hab-cat-add="${esc(h.id)}" aria-pressed="${added}">${esc(added ? (isAr ? '✓ مضافة — إزالة' : '✓ Added — Remove') : (isAr ? '+ أضيفي' : '+ Add'))}</button>
      </article>`;
    }).join('')}</div>`;
    const moreHtml = remaining > 0
      ? `<div style="text-align:center;margin-top:12px"><button type="button" class="btn soft sm" id="habCatalogShowMore">${esc(isAr ? `عرض المزيد (+${Math.min(PAGE_SIZE, remaining)} من أصل ${remaining})` : `Show More (+${Math.min(PAGE_SIZE, remaining)} of ${remaining} left)`)}</button></div>`
      : '';

    mount.innerHTML = routinesHtml + chipsHtml + countBadgeHtml + listHtml + moreHtml;

    mount.querySelectorAll('[data-hab-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCat = /** @type {HTMLElement} */ (btn).dataset.habCat || 'all';
        visibleCount = PAGE_SIZE;
        draw();
      });
    });
    mount.querySelector('#habCatalogShowMore')?.addEventListener('click', () => {
      visibleCount += PAGE_SIZE;
      draw();
    });
    mount.querySelector('[data-hab-collapse]')?.addEventListener('click', () => {
      visibleCount = PAGE_SIZE;
      draw();
    });

    mount.querySelectorAll('[data-hab-cat-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (btn).dataset.habCatAdd;
        const h = habits.find(x => x.id === id);
        if (!h) return;
        const rules = /** @type {any[]} */ (Array.isArray(S.habitRules) ? S.habitRules : []);
        const matchKey = String(h[lang] || '').trim().toLowerCase();
        const existingIdx = rules.findIndex(r => r.catalogId === h.id || String(r.title || r.t || '').trim().toLowerCase() === matchKey);
        if (existingIdx >= 0) {
          const removedRule = rules[existingIdx];
          S.habitRules = rules.filter((_, i) => i !== existingIdx);
          saveNow();
          const undoMsg = isAr ? `تمت إزالة: ${h.ar}` : `Removed: ${h.en}`;
          /** @type {any} */ (toast)(undoMsg, isAr ? 'تراجع' : 'Undo', () => {
            const cur = Array.isArray(S.habitRules) ? [...S.habitRules] : [];
            if (!cur.some(r => r.id === removedRule.id)) {
              cur.splice(Math.min(existingIdx, cur.length), 0, removedRule);
              S.habitRules = cur;
              saveNow();
              rerender();
            }
          });
          rerender();
          return;
        }
        S.habitRules = [...rules, makeHabitRule(h, tk, ws, lang, uid)];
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
          const h = habits.find(x => x.id === hid);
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

const DAY_PILLS = [
  [6, 'سبت', 'Sat'], [0, 'أحد', 'Sun'], [1, 'إثنين', 'Mon'],
  [2, 'ثلاثاء', 'Tue'], [3, 'أربعاء', 'Wed'], [4, 'خميس', 'Thu'], [5, 'جمعة', 'Fri']
];

/**
 * Clean natural-language Habit Composer mirroring "هدف جديد" with interactive recurrence controls:
 * Daily, Every N days, Specific Days (7-day tap pills), Weekly/Monthly quota, and Active-then-Rest steppers!
 * @param {{lang:string, esc:(s:string)=>string}} ctx
 */
export function renderHabitComposerSection(ctx) {
  const ar = ctx.lang === 'ar';
  const e = ctx.esc;
  return `<section class="card" id="habComposerCard">
    <div class="card-h"><h3>${e(ar ? '✨ أضيفي عادة جديدة بسهولة' : '✨ New Habit')}</h3></div>
    <p class="tiny muted">${e(ar ? 'اكتبي العادة بطريقتكِ العادية (مثال: «مذاكرة كيمياء ساعة الصبح» أو «مشي 20 دقيقة»).' : 'Write your habit naturally (e.g. “Read 15 pages” or “Walk 20 min”).')}</p>
    <div style="display:grid;gap:10px;margin-top:8px">
      <textarea id="habAddTitle" class="inp" rows="2" maxlength="120" style="min-height:66px" placeholder="${e(ar ? 'مثال: قراءة 10 صفحات أو شرب 8 أكواب ماء' : 'e.g. Read 10 pages or drink 8 glasses water')}"></textarea>
      <div id="habSmartPreview" class="tiny muted"></div>
      <div class="hab-cat-chips" id="habFreqPills" role="group" aria-label="${e(ar ? 'التكرار' : 'Recurrence')}">
        ${[
          ['daily', ar ? 'يوميًا' : 'Daily'],
          ['every_n_days', ar ? 'كل عدة أيام' : 'Every N days'],
          ['weekdays', ar ? 'أيام محددة' : 'Specific days'],
          ['weekly_quota', ar ? 'مرات أسبوعيًا' : 'Weekly quota'],
          ['monthly_quota', ar ? 'مرات شهريًا' : 'Monthly quota'],
          ['cycle_on_rest', ar ? 'نشاط ثم راحة' : 'Active / Rest']
        ].map(([k, lbl]) => `<button type="button" class="tab" data-hab-freq="${k}" aria-pressed="${k === 'daily'}">${e(lbl)}</button>`).join('')}
      </div>
      <div id="habFreqOptions"></div>
      <button type="button" class="btn sm" id="habAddBtn">${e(ar ? '+ أضيفي العادة' : '+ Add Habit')}</button>
    </div>
  </section>`;
}

/**
 * Binds natural-language composer + recurrence pickers inside `page`.
 * @param {HTMLElement} page
 * @param {{S:any, lang:string, tk:string, ws:number, esc:(s:string)=>string, uid:()=>string, saveNow:()=>unknown, toast:(s:string)=>void, rerender:()=>void, parseSmart:(txt:string)=>any}} ctx
 */
export function bindHabitComposer(page, ctx) {
  const { S, lang, tk, ws, esc, uid, saveNow, toast, rerender, parseSmart } = ctx;
  const ar = lang === 'ar';
  const inp = /** @type {HTMLTextAreaElement|null} */ (page.querySelector('#habAddTitle'));
  const prev = /** @type {HTMLElement|null} */ (page.querySelector('#habSmartPreview'));
  const optsHost = /** @type {HTMLElement|null} */ (page.querySelector('#habFreqOptions'));
  const addBtn = /** @type {HTMLButtonElement|null} */ (page.querySelector('#habAddBtn'));
  if (!inp || !optsHost || !addBtn) return;

  let freq = 'daily';
  let intervalN = 2;
  let quotaW = 3;
  let quotaM = 8;
  let onDays = 2;
  let restDays = 1;
  const selectedDays = new Set([6, 1, 3]); // Sat, Mon, Wed default

  const renderPreview = () => {
    if (!prev) return;
    const raw = inp.value.trim();
    if (!raw) { prev.textContent = ''; return; }
    const p = parseSmart(raw);
    if (!p) { prev.textContent = ''; return; }
    const parts = [p.t || raw];
    const pTarget = toPosFloat(p.target, 1);
    if (pTarget !== 1) parts.push(`${pTarget} ${p.unit || ''}`.trim());
    prev.textContent = (ar ? '💡 سأضيف: ' : '💡 Will add: ') + parts.join(' · ');
  };

  const renderFreqOpts = () => {
    if (freq === 'daily') { optsHost.innerHTML = ''; return; }
    if (freq === 'every_n_days') {
      optsHost.innerHTML = `<div class="btn-row-wrap" style="align-items:center"><span class="tiny">${esc(ar ? 'تتكرر كل' : 'Repeat every')}</span><input id="hfInterval" type="number" class="inp num" min="2" max="30" value="${intervalN}" style="width:74px"><span class="tiny">${esc(ar ? 'أيام' : 'days')}</span></div>`;
      optsHost.querySelector('#hfInterval')?.addEventListener('change', e => { intervalN = Math.max(2, Math.min(30, parseInt(/** @type {HTMLInputElement} */ (e.target).value, 10) || 2)); });
      return;
    }
    if (freq === 'weekdays') {
      optsHost.innerHTML = `<div class="tiny muted" style="margin-bottom:4px">${esc(ar ? 'اختاري الأيام المناسبة:' : 'Tap active days:')}</div><div class="btn-row-wrap">${DAY_PILLS.map(([idx, la, le]) =>
        `<button type="button" class="pill btn-pill" data-hf-day="${idx}" aria-pressed="${selectedDays.has(/** @type {number} */ (idx))}">${esc(ar ? /** @type {string} */ (la) : /** @type {string} */ (le))}</button>`
      ).join('')}</div>`;
      optsHost.querySelectorAll('[data-hf-day]').forEach(b => b.addEventListener('click', () => {
        const d = Number(/** @type {HTMLElement} */ (b).dataset.hfDay);
        if (selectedDays.has(d)) { if (selectedDays.size > 1) selectedDays.delete(d); } else selectedDays.add(d);
        b.setAttribute('aria-pressed', String(selectedDays.has(d)));
      }));
      return;
    }
    if (freq === 'weekly_quota') {
      optsHost.innerHTML = `<div class="btn-row-wrap" style="align-items:center"><span class="tiny">${esc(ar ? 'عدد المرات أسبوعيًا:' : 'Times per week:')}</span><input id="hfQW" type="number" class="inp num" min="1" max="7" value="${quotaW}" style="width:74px"></div>`;
      optsHost.querySelector('#hfQW')?.addEventListener('change', e => { quotaW = Math.max(1, Math.min(7, parseInt(/** @type {HTMLInputElement} */ (e.target).value, 10) || 3)); });
      return;
    }
    if (freq === 'monthly_quota') {
      optsHost.innerHTML = `<div class="btn-row-wrap" style="align-items:center"><span class="tiny">${esc(ar ? 'عدد المرات شهريًا:' : 'Times per month:')}</span><input id="hfQM" type="number" class="inp num" min="1" max="31" value="${quotaM}" style="width:74px"></div>`;
      optsHost.querySelector('#hfQM')?.addEventListener('change', e => { quotaM = Math.max(1, Math.min(31, parseInt(/** @type {HTMLInputElement} */ (e.target).value, 10) || 8)); });
      return;
    }
    if (freq === 'cycle_on_rest') {
      optsHost.innerHTML = `<div class="btn-row-wrap" style="align-items:center;gap:10px">
        <label class="tiny">${esc(ar ? 'أيام النشاط' : 'Active days')} <input id="hfOn" type="number" class="inp num" min="1" max="14" value="${onDays}" style="width:70px"></label>
        <label class="tiny">${esc(ar ? 'ثم أيام الراحة' : 'then Rest days')} <input id="hfRest" type="number" class="inp num" min="1" max="14" value="${restDays}" style="width:70px"></label>
      </div>`;
      optsHost.querySelector('#hfOn')?.addEventListener('change', e => { onDays = Math.max(1, Math.min(14, parseInt(/** @type {HTMLInputElement} */ (e.target).value, 10) || 2)); });
      optsHost.querySelector('#hfRest')?.addEventListener('change', e => { restDays = Math.max(1, Math.min(14, parseInt(/** @type {HTMLInputElement} */ (e.target).value, 10) || 1)); });
    }
  };

  inp.addEventListener('input', renderPreview);
  page.querySelectorAll('[data-hab-freq]').forEach(b => b.addEventListener('click', () => {
    freq = /** @type {HTMLElement} */ (b).dataset.habFreq || 'daily';
    page.querySelectorAll('[data-hab-freq]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderFreqOpts();
  }));
  addBtn.addEventListener('click', () => {
    const raw = inp.value.trim();
    if (!raw) return;
    const p = parseSmart(raw);
    const target = toPosFloat(p?.target, 1);
    const recurrence = freq === 'every_n_days'
      ? { type: 'every_n_days', interval: intervalN, anchorDate: tk }
      : freq === 'weekdays'
        ? { type: 'weekdays', days: [...selectedDays].sort((a, b) => a - b) }
        : freq === 'weekly_quota'
          ? { type: 'weekly_quota', count: quotaW, flexible: true }
          : freq === 'monthly_quota'
            ? { type: 'monthly_quota', count: quotaM, flexible: true }
            : freq === 'cycle_on_rest'
              ? { type: 'cycle_on_rest', onDays, restDays, anchorDate: tk }
              : { type: 'daily' };
    const unitStr = String(p?.unit || '');
    const isTimeUnit = p?.kind === 'time' || /^(min|mins|minute|minutes|hr|hrs|hour|hours|دقيقة|دقائق|ساعة|ساعات)$/i.test(unitStr.trim());
    const lightVal = target >= 1 ? Math.max(0.5, Math.round((target / 2) * 10) / 10) : Math.max(0.1, Math.round((target / 2) * 100) / 100);
    S.habitRules = [...(S.habitRules || []), {
      id: `hr_${uid()}`, title: p?.t || raw, t: p?.t || raw, cat: p?.cat || 'general',
      kind: isTimeUnit ? 'time' : (target !== 1 ? 'count' : 'check'),
      target, unit: unitStr, startDate: tk, weekStart: ws, rev: 1,
      recurrence, lightDayTarget: { target: lightVal, unit: unitStr }
    }];
    saveNow();
    toast(ar ? 'تمت إضافة العادة بنجاح ✓' : 'Habit added ✓');
    rerender();
  });
  renderFreqOpts();
}
