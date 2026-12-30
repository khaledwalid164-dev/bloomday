// @ts-check
// BloomDay v10.0 — Expanded Achievements (64 Badges across 10 categories, filters, progress bars, Bloom Points)

/**
 * @typedef {{done?:number, planned?:number, totalCompleted?:number, completedGoals?:number,
 * activeStreak?:number, streak?:number, bestStreak?:number, completionPct?:number}} Stats
 * @typedef {{id?:string, category?:string, module?:string, title?:string, ar?:string, en?:string,
 * desc?:{ar?:string,en?:string}, unlocked?:boolean, current?:number, progress?:number, target?:number, ic?:string, c?:string}} Badge
 * @typedef {{n?:number, days?:number, rows?:{weather:string, count?:number, n?:number, avgMood?:number, average?:number}[]}} Weather
 * @typedef {{year?:number, months?:{month?:number, done?:number, completed?:number}[]}} Year
 * @typedef {{lang:string, esc:(value:string)=>string, state:{badges?:Record<string,unknown>},
 * stats:Stats|(()=>Stats), getBadgeList?:()=>Badge[], getMoodWeatherSummary?:()=>Weather,
 * getYearSummary?:()=>Year, onNavigateTab?:(tab:string)=>void,
 * onPrintYearSummary?:(summary:{year:number,months:{month:number,done:number}[]})=>void,
 * onOpenAi?:()=>void}} Context
 */

/** @param {number|undefined} value */
function count(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

const CATS = [
  ['all', 'All', 'الكل'],
  ['habits', 'Habits', 'العادات'],
  ['streaks', 'Streaks', 'الاستمرارية'],
  ['wellness', 'Self-Care', 'العناية'],
  ['mind', 'Mindfulness', 'الهدوء'],
  ['study', 'Study', 'الدراسة'],
  ['home', 'Home & Life', 'البيت والحياة'],
  ['play', 'Play & Create', 'اللعب والإبداع'],
  ['kitchen', 'Kitchen', 'المطبخ'],
  ['travel', 'Travel', 'السفر'],
  ['savings', 'Milestones', 'المحطات']
];

const styles = `<style>
.bd-ach-v9 .ach-filters{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.bd-ach-v9 .ach-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,168px),1fr));gap:10px}
.bd-ach-v9 .ach-badge-card{border:1px solid var(--line);border-radius:18px;padding:12px;background:var(--surface-2);display:grid;gap:6px;align-content:start;min-width:0;overflow-wrap:anywhere}
.bd-ach-v9 .ach-badge-card.earned{background:linear-gradient(155deg,var(--cream),var(--blush));border-color:var(--primary)}
.bd-ach-v9 .ach-badge-card.locked{opacity:.78}
.bd-ach-v9 .ach-badge-head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.bd-ach-v9 .ach-badge-ico{width:28px;height:28px;flex:none}
.bd-ach-v9 .ach-pill-pts{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;background:var(--blush);color:var(--primary-strong);font-size:.82rem;font-weight:700}
</style>`;

/** @param {HTMLElement} container @param {Context} ctx */
export function renderAchievementsPage(container, ctx) {
  const ar = ctx.lang === 'ar';
  /** @param {string|number} value */
  const e = value => ctx.esc(String(value));
  /** @param {string} en @param {string} arabic */
  const t = (en, arabic) => e(ar ? arabic : en);

  const stats = typeof ctx.stats === 'function' ? ctx.stats() : ctx.stats;
  const done = count(stats.totalCompleted ?? stats.completedGoals ?? stats.done);
  const planned = count(stats.planned);
  const rate = stats.completionPct ?? (planned ? 100 * done / planned : NaN);
  const pct = Number.isFinite(rate) ? Math.max(0, Math.min(100, Math.round(rate))) : null;
  const streak = count(stats.activeStreak ?? stats.streak);
  const bestStreak = Math.max(streak, count(stats.bestStreak));
  const badges = ctx.getBadgeList?.() ?? [];
  /** @param {Badge} b */
  const isEarned = b => Boolean(b.unlocked ?? (b.id && Object.hasOwn(ctx.state.badges ?? {}, b.id) && ctx.state.badges?.[b.id]));
  const earnedCount = badges.filter(isEarned).length;
  const bloomPoints = done * 10 + earnedCount * 25 + bestStreak * 5;
  const gardenLevel = Math.max(1, Math.floor(bloomPoints / 120) + 1);
  const levelProgress = bloomPoints % 120;
  const next = (Math.floor(done / 10) + 1) * 10;
  const growth = t('Bloom Garden', 'حديقة الإنجازات');
  const completion = t('Completion', 'نسبة الإنجاز');

  let stateFilter = 'all'; // 'all' | 'earned' | 'close'
  let catFilter = 'all';

  const weather = ctx.getMoodWeatherSummary?.() ?? {};
  const rows = weather.rows ?? [];
  const days = count(weather.n ?? weather.days ?? rows.reduce((n, r) => n + count(r.count ?? r.n), 0));
  const yearData = ctx.getYearSummary?.() ?? {};
  const candidate = count(yearData.year);
  const year = candidate >= 1000 && candidate <= 9999 ? candidate : new Date().getFullYear();
  const months = (yearData.months ?? []).slice(0, 12).map((m, i) => ({
    month: m.month ?? i + 1, done: count(m.done ?? m.completed)
  })).filter(m => Number.isInteger(m.month) && m.month >= 1 && m.month <= 12);
  const monthName = new Intl.DateTimeFormat(ar ? 'ar' : 'en', { month: 'long' });

  const normalizeCat = (/** @type {Badge} */ b) => {
    const raw = (b.category ?? b.module ?? 'habits').toLowerCase();
    return CATS.some(([k]) => k === raw) ? raw : 'habits';
  };

  function drawBadges() {
    const host = container.querySelector('#achBadgesGrid');
    const summary = container.querySelector('#achFilterSummary');
    if (!host) return;
    const filtered = badges.filter(b => {
      if (catFilter !== 'all' && normalizeCat(b) !== catFilter) return false;
      const earned = isEarned(b);
      if (stateFilter === 'earned' && !earned) return false;
      if (stateFilter === 'close' && earned) return false;
      return true;
    });
    if (summary) summary.textContent = `${earnedCount} / ${badges.length} ${ar ? 'وسام مكتسب' : 'badges unlocked'}`;
    host.innerHTML = filtered.map(b => {
      const earned = isEarned(b);
      const isSavings = (b.category ?? b.module)?.toLowerCase() === 'savings' && b.id?.startsWith('sav_');
      const title = isSavings ? (ar ? 'وسام ادخار' : 'Savings badge') : (b[ar ? 'ar' : 'en'] ?? b.title ?? '');
      const desc = isSavings ? '' : (b.desc?.[ar ? 'ar' : 'en'] ?? '');
      const target = count(b.target) || 1;
      const cur = earned ? target : Math.min(target, count(b.current ?? b.progress ?? 0));
      const icoId = b.ic && /^[a-z0-9-]+$/i.test(b.ic) ? b.ic : 'i-star';
      const color = b.c && /^#[0-9a-f]{3,6}$/i.test(b.c) ? b.c : '#B0607A';
      return `<article class="ach-badge-card ${earned ? 'earned' : 'locked'}">
        <div class="ach-badge-head">
          <svg class="ach-badge-ico" style="color:${color}" aria-hidden="true"><use href="#${icoId}"/></svg>
          <span class="tiny">${earned ? (ar ? '✓ مكتسب' : '✓ Earned') : (ar ? 'قريب' : 'Locked')}</span>
        </div>
        <b>${e(title)}</b>
        ${desc ? `<small class="tiny muted">${e(desc)}</small>` : ''}
        <progress style="width:100%" value="${e(cur)}" max="${e(target)}" aria-label="${e(title)}"></progress>
      </article>`;
    }).join('') || `<p class="tiny muted">${t('No badges match this filter yet.', 'لا توجد أوسمة مطابقة لهذا الفلتر حاليًا.')}</p>`;
  }

  container.id ||= 'page-ach';
  container.innerHTML = `${styles}<div class="tabcol bd-ach-v9" lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}">
    <section class="card">
      <div class="card-h">
        <h2>${t('Achievements', 'الإنجازات')}</h2>
        <span class="ach-pill-pts">🌸 ${e(bloomPoints)} ${t('pts', 'نقطة')} · Lv.${e(gardenLevel)}</span>
      </div>
      <div class="levelbox"><img class="ach-hero-art" src="./images/trophy-bloom.webp" width="68" height="68" alt="">
        <div style="min-width:0"><h3>${growth}</h3>
        <p>${t('Every goal adds a bloom. Your garden keeps its flowers on rest days.', 'كل هدف يضيف زهرة، وتبقى أزهارك في أيام الراحة.')}</p>
        <progress style="width:100%" aria-label="${growth}" max="${e(next)}" value="${e(done)}"></progress>
        <small>${e(done)} / ${e(next)} ${t('blooms', 'زهرة')} · ${e(levelProgress)}/120 ${t('to next level', 'للمستوى التالي')}</small></div>
      </div>
    </section>

    <section class="card"><h2>${t('Your progress', 'تقدّمك')}</h2>
      <dl class="two" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
        <div><dt>${t('Active streak (days)', 'السلسلة الحالية بالأيام')}</dt><dd>${e(streak)}</dd></div>
        <div><dt>${t('Best streak (days)', 'أطول سلسلة بالأيام')}</dt><dd>${e(bestStreak)}</dd></div>
        <div><dt>${t('Completed goals', 'الأهداف المكتملة')}</dt><dd>${e(done)}</dd></div>
        <div><dt>${completion}</dt><dd>
          <svg aria-hidden="true" width="42" height="42" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4">
            <circle cx="20" cy="20" r="17" opacity=".15"/>
            <circle cx="20" cy="20" r="17" pathLength="100" stroke-dasharray="${e(pct ?? 0)} 100" transform="rotate(-90 20 20)"/>
          </svg> ${pct === null ? t('No data yet', 'لا توجد بيانات بعد') : e(pct + '%')}</dd></div>
      </dl>
    </section>

    <section class="card">
      <div class="card-h">
        <h2>${t('Milestone badges', 'أوسمة الإنجاز')}</h2>
        <span class="tiny muted" id="achFilterSummary">${e(earnedCount)} / ${e(badges.length)}</span>
      </div>
      <div class="ach-filters" role="group" aria-label="${t('Status filter', 'حالة الوسام')}">
        ${[['all', 'All', 'الكل'], ['earned', 'Unlocked', 'المكتسبة'], ['close', 'Next to unlock', 'قريبة الفتح']].map(([k, en, arabic]) =>
          `<button type="button" class="tab" data-ach-status="${k}" aria-pressed="${stateFilter === k}">${t(en, arabic)}</button>`
        ).join('')}
      </div>
      <div class="ach-filters" role="group" aria-label="${t('Category filter', 'تصنيف الوسام')}">
        ${CATS.map(([k, en, arabic]) =>
          `<button type="button" class="pill btn-pill" data-ach-cat="${k}" aria-pressed="${catFilter === k}">${t(en, arabic)}</button>`
        ).join('')}
      </div>
      <div class="badges ach-grid" id="achBadgesGrid"></div>
    </section>

    <section class="card"><h2>${t('Mood and weather', 'المزاج والطقس')}</h2>
      <table><caption>n = ${e(days)} ${t('days', 'يومًا')}</caption>
        <thead><tr><th scope="col">${t('Weather', 'الطقس')}</th><th scope="col">${t('Days', 'الأيام')}</th><th scope="col">${t('Average mood', 'متوسط المزاج')}</th></tr></thead>
        <tbody>${rows.map(r => {
          const avg = r.avgMood ?? r.average;
          return `<tr><th scope="row">${e(r.weather)}</th><td>${e(count(r.count ?? r.n))}</td><td>${typeof avg === 'number' && Number.isFinite(avg) ? e(avg.toFixed(1)) : '—'}</td></tr>`;
        }).join('') || `<tr><td colspan="3">${t('No paired entries yet', 'لا توجد أيام تجمع المزاج والطقس بعد')}</td></tr>`}</tbody>
      </table>
      <p class="tiny muted">${t('These observations cannot establish a cause or provide a diagnosis.', 'هذه الملاحظات لا تثبت سببًا ولا تقدّم تشخيصًا طبيًا.')}</p>
    </section>

    <section class="card"><h2>${t('Year in Review', 'حصاد السنة')} · ${e(year)}</h2>
      <p>${t('Completed goals by month', 'الأهداف المكتملة حسب الشهر')}</p>
      ${months.length ? `<ul>${months.map(m => `<li>${e(monthName.format(new Date(year, m.month - 1, 1)))} · ${e(m.done)}</li>`).join('')}</ul>`
        : `<p>${t('No monthly totals yet', 'لا توجد حصيلة شهرية بعد')}</p>`}
      <button class="btn" type="button" data-ach-print ${ctx.onPrintYearSummary ? '' : 'disabled'}>${t('Print Year Summary', 'طباعة ملخص السنة')}</button>
    </section>
    <div class="row">
      ${ctx.onNavigateTab ? `<button type="button" class="btn" data-ach-today>${t('Today', 'اليوم')}</button>` : ''}
      ${ctx.onOpenAi ? `<button type="button" class="btn" data-ach-ai>${t('Open assistant', 'فتح المساعد')}</button>` : ''}
    </div>
  </div>`;

  container.querySelectorAll('[data-ach-status]').forEach(btn => {
    btn.addEventListener('click', () => {
      stateFilter = /** @type {HTMLElement} */ (btn).dataset.achStatus || 'all';
      container.querySelectorAll('[data-ach-status]').forEach(x => x.setAttribute('aria-pressed', String(x === btn)));
      drawBadges();
    });
  });
  container.querySelectorAll('[data-ach-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      catFilter = /** @type {HTMLElement} */ (btn).dataset.achCat || 'all';
      container.querySelectorAll('[data-ach-cat]').forEach(x => x.setAttribute('aria-pressed', String(x === btn)));
      drawBadges();
    });
  });
  container.querySelector('[data-ach-print]')?.addEventListener('click', () => ctx.onPrintYearSummary?.({ year, months }));
  container.querySelector('[data-ach-today]')?.addEventListener('click', () => ctx.onNavigateTab?.('today'));
  container.querySelector('[data-ach-ai]')?.addEventListener('click', () => ctx.onOpenAi?.());
  drawBadges();
}
