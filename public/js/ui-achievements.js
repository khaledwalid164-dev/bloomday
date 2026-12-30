// @ts-check
/**
 * @typedef {{done?:number, planned?:number, totalCompleted?:number, completedGoals?:number,
 * activeStreak?:number, streak?:number, bestStreak?:number, completionPct?:number}} Stats
 * @typedef {{id?:string, category?:string, module?:string, title?:string, ar?:string, en?:string,
 * unlocked?:boolean, current?:number, progress?:number, target?:number}} Badge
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
  const next = (Math.floor(done / 10) + 1) * 10;
  const growth = t('Bloom Garden', 'حديقة الإنجازات');
  const completion = t('Completion', 'نسبة الإنجاز');
  const badges = ctx.getBadgeList?.() ?? [];
  const categories = [
    ['habits', 'Habits', 'العادات'], ['study', 'Study', 'الدراسة'],
    ['kitchen', 'Kitchen', 'المطبخ'], ['travel', 'Travel', 'السفر'],
    ['play', 'Play', 'اللعب'], ['savings', 'Savings', 'الادخار']
  ];
  const milestones = categories.map(([key, en, arabic]) => {
    const label = t(en, arabic);
    const items = badges.filter(b => (b.category ?? b.module)?.toLowerCase() === key);
    /** @param {Badge} b */
    const earned = b => b.unlocked ?? Boolean(b.id && Object.hasOwn(ctx.state.badges ?? {}, b.id) && ctx.state.badges?.[b.id]);
    const unlocked = items.filter(earned);
    const pending = items.find(b => !earned(b));
    // Savings badges may carry balances or private goal names. Show counts only.
    const badge = pending ?? unlocked.at(-1);
    const title = key === 'savings' ? '' : badge?.[ar ? 'ar' : 'en'] ?? badge?.title ?? '';
    const target = count(pending?.target);
    const current = pending?.current ?? pending?.progress;
    const measured = key !== 'savings' && target && current != null && count(current) === current;
    const value = measured ? Math.min(current, target) : unlocked.length;
    const max = measured ? target : items.length;
    return `<article class="module-card" style="min-width:0;overflow-wrap:anywhere;align-content:start"><h3>${label}</h3>
      ${items.length ? `<p>${t('Unlocked', 'مكتسب')} · ${e(unlocked.length)} / ${e(items.length)}</p>
      <strong>${pending ? t('Next milestone', 'المحطة التالية') : t('All unlocked', 'اكتملت كل الأوسمة')}</strong>
      ${title ? `<p>${e(title)}</p>` : ''}
      <progress style="width:100%;min-width:0" aria-label="${label}" value="${e(value)}" max="${e(max)}"></progress>
      ${measured ? `<small>${e(value)} / ${e(max)}</small>` : ''}`
      : `<p>${t('No milestones yet', 'لا توجد محطات بعد')}</p>`}</article>`;
  }).join('');

  const weather = ctx.getMoodWeatherSummary?.() ?? {};
  const rows = weather.rows ?? [];
  const days = count(weather.n ?? weather.days ?? rows.reduce((n, r) => n + count(r.count ?? r.n), 0));
  const yearData = ctx.getYearSummary?.() ?? {};
  const candidate = count(yearData.year);
  const year = candidate >= 1000 && candidate <= 9999 ? candidate : new Date().getFullYear();
  // Construct a new allowlisted object. Never pass state, raw records or a click event to print.
  const months = (yearData.months ?? []).slice(0, 12).map((m, i) => ({
    month: m.month ?? i + 1, done: count(m.done ?? m.completed)
  })).filter(m => Number.isInteger(m.month) && m.month >= 1 && m.month <= 12);
  const monthName = new Intl.DateTimeFormat(ar ? 'ar' : 'en', { month: 'long' });

  container.id ||= 'page-ach';
  container.innerHTML = `<div class="tabcol" lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}">
    <section class="card">
      <h2>${t('Achievements', 'الإنجازات')}</h2>
      <div class="levelbox"><img class="ach-hero-art" src="./images/trophy-bloom.webp" width="68" height="68" alt="">
        <div style="min-width:0"><h3>${growth}</h3>
        <p>${t('Every goal adds a bloom. Your garden keeps its flowers on rest days.', 'كل هدف يضيف زهرة، وتبقى أزهارك في أيام الراحة.')}</p>
        <progress style="width:100%" aria-label="${growth}" max="${e(next)}" value="${e(done)}"></progress>
        <small>${e(done)} / ${e(next)} ${t('blooms', 'زهرة')}</small></div>
      </div>
    </section>
    <section class="card"><h2>${t('Your progress', 'تقدّمك')}</h2>
      <dl class="two" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
        <div><dt>${t('Active streak (days)', 'السلسلة الحالية بالأيام')}</dt><dd>${e(streak)}</dd></div>
        <div><dt>${t('Best streak (days)', 'أطول سلسلة بالأيام')}</dt><dd>${e(Math.max(streak,count(stats.bestStreak)))}</dd></div>
        <div><dt>${t('Completed goals', 'الأهداف المكتملة')}</dt><dd>${e(done)}</dd></div>
        <div><dt>${completion}</dt><dd>
          <svg aria-hidden="true" width="42" height="42" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4">
            <circle cx="20" cy="20" r="17" opacity=".15"/>
            <circle cx="20" cy="20" r="17" pathLength="100" stroke-dasharray="${e(pct ?? 0)} 100" transform="rotate(-90 20 20)"/>
          </svg> ${pct === null ? t('No data yet', 'لا توجد بيانات بعد') : e(pct + '%')}</dd></div>
      </dl>
    </section>
    <section class="card"><h2>${t('Milestone badges', 'أوسمة الإنجاز')}</h2>
      <div class="badges">${milestones}</div>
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
  container.querySelector('[data-ach-print]')?.addEventListener('click', () => ctx.onPrintYearSummary?.({ year, months }));
  container.querySelector('[data-ach-today]')?.addEventListener('click', () => ctx.onNavigateTab?.('today'));
  container.querySelector('[data-ach-ai]')?.addEventListener('click', () => ctx.onOpenAi?.());
}
