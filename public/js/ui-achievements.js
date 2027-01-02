// @ts-check
// BloomDay v12.0 — 84 Distinct Bilingual Badges across 10 Categories & 4 Difficulty Tiers
// Western ASCII digits (ar-EG-u-nu-latn), Tier filter pills, exact current / target progress!
import { BADGES_V12, BADGE_TIERS, computeBadgeCurrentV12, inferBadgeTier } from './badges-catalog.js';

/**
 * @typedef {{done?:number, planned?:number, totalCompleted?:number, completedGoals?:number,
 * activeStreak?:number, streak?:number, bestStreak?:number, completionPct?:number, level?:number}} Stats
 * @typedef {{id?:string, category?:string, module?:string, tier?:string, metric?:string, title?:string, ar?:string, en?:string,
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
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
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

const TIER_FILTERS = [
  ['all', 'All tiers', 'كل المستويات'],
  ['bronze', 'Bronze', 'برونزي'],
  ['silver', 'Silver', 'فضي'],
  ['gold', 'Gold', 'ذهبي'],
  ['diamond', 'Diamond', 'ماسي']
];

const styles = `<style>
.bd-ach-v9 .ach-filters{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.bd-ach-v9 .ach-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,178px),1fr));gap:10px}
.bd-ach-v9 .ach-badge-card{border:1px solid var(--line);border-radius:18px;padding:12px;background:var(--surface-2);display:grid;gap:6px;align-content:start;min-width:0;overflow-wrap:anywhere}
.bd-ach-v9 .ach-badge-card.earned{background:linear-gradient(155deg,var(--cream),var(--blush));border-color:var(--primary)}
.bd-ach-v9 .ach-badge-card.locked{opacity:.86}
.bd-ach-v9 .ach-badge-head{display:flex;align-items:center;justify-content:space-between;gap:6px}
.bd-ach-v9 .ach-badge-ico{width:28px;height:28px;flex:none}
.bd-ach-v9 .ach-pill-pts{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;background:var(--blush);color:var(--primary-strong);font-size:.82rem;font-weight:700}
.bd-ach-v9 .ach-tier-pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:.7rem;font-weight:700;letter-spacing:.01em;border:1px solid currentColor;width:max-content}
.bd-ach-v9 .ach-tier-pill.tier-bronze{color:#6A3C12;background:rgba(169,113,66,.14)}
.bd-ach-v9 .ach-tier-pill.tier-silver{color:#3C485C;background:rgba(122,134,154,.16)}
.bd-ach-v9 .ach-tier-pill.tier-gold{color:#664202;background:rgba(197,139,27,.18)}
.bd-ach-v9 .ach-tier-pill.tier-diamond{color:#41319A;background:rgba(106,90,205,.16)}
.bd-ach-v9 .ach-prog-meta{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:.76rem;font-variant-numeric:tabular-nums}
.bd-ach-v9 .ach-tier-tab[aria-pressed="true"]{background:var(--primary);color:var(--on-accent,#fff);border-color:var(--primary)}
</style>`;

/** @param {HTMLElement} container @param {Context} ctx */
export function renderAchievementsPage(container, ctx) {
  const ar = ctx.lang === 'ar';
  const numFmt = new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-US', { useGrouping: false });
  const decFmt = new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  /** @param {number} n */
  const fmtN = n => numFmt.format(n);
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

  const rawBadges = ctx.getBadgeList?.();
  /** @type {Badge[]} */
  const sourceBadges = Array.isArray(rawBadges) && rawBadges.length > 0 ? rawBadges : BADGES_V12;
  const badges = sourceBadges.map(b => {
    const tier = inferBadgeTier(b);
    const currentVal = typeof b.current === 'number'
      ? count(b.current)
      : (typeof b.progress === 'number'
        ? count(b.progress)
        : computeBadgeCurrentV12({ id: b.id, metric: b.metric, target: b.target }, { ...stats, bestStreak, activeStreak: streak }, ctx.state));
    return { ...b, tier, current: currentVal };
  });

  /** @param {Badge} b */
  const isEarned = b => {
    if (typeof b.unlocked === 'boolean') return b.unlocked;
    if (b.id && Object.hasOwn(ctx.state.badges ?? {}, b.id) && ctx.state.badges?.[b.id]) return true;
    const tgt = count(b.target) || 1;
    return count(b.current ?? b.progress ?? 0) >= tgt;
  };
  const earnedCount = badges.filter(isEarned).length;
  const bloomPoints = done * 10 + earnedCount * 25 + bestStreak * 5;
  const gardenLevel = Math.max(1, Math.floor(bloomPoints / 120) + 1);
  const levelProgress = bloomPoints % 120;
  const next = (Math.floor(done / 10) + 1) * 10;
  const growth = t('Bloom Garden', 'حديقة الإنجازات');
  const completion = t('Completion', 'نسبة الإنجاز');

  let stateFilter = 'all'; // 'all' | 'earned' | 'close'
  let catFilter = 'all';
  let tierFilter = 'all'; // 'all' | 'bronze' | 'silver' | 'gold' | 'diamond'

  const weather = ctx.getMoodWeatherSummary?.() ?? {};
  const rows = weather.rows ?? [];
  const days = count(weather.n ?? weather.days ?? rows.reduce((n, r) => n + count(r.count ?? r.n), 0));
  const yearData = ctx.getYearSummary?.() ?? {};
  const candidate = count(yearData.year);
  const year = candidate >= 1000 && candidate <= 9999 ? candidate : new Date().getFullYear();
  const months = (yearData.months ?? []).slice(0, 12).map((m, i) => ({
    month: m.month ?? i + 1, done: count(m.done ?? m.completed)
  })).filter(m => Number.isInteger(m.month) && m.month >= 1 && m.month <= 12);
  const monthName = new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-US', { month: 'long' });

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
      if (tierFilter !== 'all' && b.tier !== tierFilter) return false;
      const earned = isEarned(b);
      if (stateFilter === 'earned' && !earned) return false;
      if (stateFilter === 'close' && earned) return false;
      return true;
    });
    if (summary) summary.textContent = `${fmtN(earnedCount)} / ${fmtN(badges.length)} ${ar ? 'وسام مكتسب' : 'badges unlocked'}`;
    host.innerHTML = filtered.map(b => {
      const earned = isEarned(b);
      const tier = b.tier || inferBadgeTier(b);
      const tierInfo = BADGE_TIERS[tier] || BADGE_TIERS.bronze;
      const title = b[ar ? 'ar' : 'en'] ?? b.title ?? '';
      const desc = b.desc?.[ar ? 'ar' : 'en'] ?? '';
      const target = count(b.target) || 1;
      const cur = earned ? target : Math.min(target, count(b.current ?? b.progress ?? 0));
      const icoId = b.ic && /^[a-z0-9-]+$/i.test(b.ic) ? b.ic : 'i-star';
      const color = b.c && /^#[0-9a-f]{3,6}$/i.test(b.c) ? b.c : '#B0607A';
      const pctCard = Math.min(100, Math.round((cur / target) * 100));
      return `<article class="ach-badge-card ${earned ? 'earned' : 'locked'}" data-badge-tier="${e(tier)}">
        <div class="ach-badge-head">
          <svg class="ach-badge-ico" style="color:${color}" aria-hidden="true"><use href="#${icoId}"/></svg>
          <span class="ach-tier-pill tier-${e(tier)}">${e(ar ? tierInfo.ar : tierInfo.en)}</span>
        </div>
        <b>${e(title)}</b>
        ${desc ? `<small class="tiny muted">${e(desc)}</small>` : ''}
        <progress style="width:100%" value="${e(cur)}" max="${e(target)}" aria-label="${e(title)}"></progress>
        <div class="ach-prog-meta">
          <bdi class="num">${e(fmtN(cur))} / ${e(fmtN(target))}</bdi>
          <span class="muted">${earned ? (ar ? '✓ مكتسب' : '✓ Earned') : `${e(fmtN(pctCard))}%`}</span>
        </div>
      </article>`;
    }).join('') || `<p class="tiny muted">${t('No badges match this filter yet.', 'لا توجد أوسمة مطابقة لهذا الفلتر حاليًا.')}</p>`;
  }

  container.id ||= 'page-ach';
  container.innerHTML = `${styles}<div class="tabcol bd-ach-v9" lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}">
    <section class="card">
      <div class="card-h">
        <h2>${t('Achievements', 'الإنجازات')}</h2>
        <span class="ach-pill-pts num">🌸 ${e(fmtN(bloomPoints))} ${t('pts', 'نقطة')} · Lv.${e(fmtN(gardenLevel))}</span>
      </div>
      <div class="levelbox"><img class="ach-hero-art" src="./images/trophy-bloom.webp" width="68" height="68" alt="">
        <div style="min-width:0"><h3>${growth}</h3>
        <p>${t('Every goal adds a bloom. Your garden keeps its flowers on rest days.', 'كل هدف يضيف زهرة، وتبقى أزهارك في أيام الراحة.')}</p>
        <progress style="width:100%" aria-label="${growth}" max="${e(next)}" value="${e(done)}"></progress>
        <small class="num">${e(fmtN(done))} / ${e(fmtN(next))} ${t('blooms', 'زهرة')} · ${e(fmtN(levelProgress))}/120 ${t('to next level', 'للمستوى التالي')}</small></div>
      </div>
    </section>

    <section class="card"><h2>${t('Your progress', 'تقدّمك')}</h2>
      <dl class="two" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
        <div><dt>${t('Active streak (days)', 'السلسلة الحالية بالأيام')}</dt><dd class="num">${e(fmtN(streak))}</dd></div>
        <div><dt>${t('Best streak (days)', 'أطول سلسلة بالأيام')}</dt><dd class="num">${e(fmtN(bestStreak))}</dd></div>
        <div><dt>${t('Completed goals', 'الأهداف المكتملة')}</dt><dd class="num">${e(fmtN(done))}</dd></div>
        <div><dt>${completion}</dt><dd class="num">
          <svg aria-hidden="true" width="42" height="42" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4">
            <circle cx="20" cy="20" r="17" opacity=".15"/>
            <circle cx="20" cy="20" r="17" pathLength="100" stroke-dasharray="${e(pct ?? 0)} 100" transform="rotate(-90 20 20)"/>
          </svg> ${pct === null ? t('No data yet', 'لا توجد بيانات بعد') : e(fmtN(pct) + '%')}</dd></div>
      </dl>
    </section>

    <section class="card">
      <div class="card-h">
        <h2>${t('Milestone badges', 'أوسمة الإنجاز')}</h2>
        <span class="tiny muted num" id="achFilterSummary">${e(fmtN(earnedCount))} / ${e(fmtN(badges.length))}</span>
      </div>
      <div class="ach-filters" role="group" aria-label="${t('Status filter', 'حالة الوسام')}">
        ${[['all', 'All', 'الكل'], ['earned', 'Unlocked', 'المكتسبة'], ['close', 'Next to unlock', 'قريبة الفتح']].map(([k, en, arabic]) =>
          `<button type="button" class="tab" data-ach-status="${k}" aria-pressed="${stateFilter === k}">${t(en, arabic)}</button>`
        ).join('')}
      </div>
      <div class="ach-filters" role="group" aria-label="${t('Tier filter', 'مستوى الصعوبة')}">
        ${TIER_FILTERS.map(([k, en, arabic]) =>
          `<button type="button" class="pill btn-pill ach-tier-tab" data-ach-tier="${k}" aria-pressed="${tierFilter === k}">${t(en, arabic)}</button>`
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
      <table><caption class="num">n = ${e(fmtN(days))} ${t('days', 'يومًا')}</caption>
        <thead><tr><th scope="col">${t('Weather', 'الطقس')}</th><th scope="col">${t('Days', 'الأيام')}</th><th scope="col">${t('Average mood', 'متوسط المزاج')}</th></tr></thead>
        <tbody>${rows.map(r => {
          const avg = r.avgMood ?? r.average;
          return `<tr><th scope="row">${e(r.weather)}</th><td class="num">${e(fmtN(count(r.count ?? r.n)))}</td><td class="num">${typeof avg === 'number' && Number.isFinite(avg) ? e(decFmt.format(avg)) : '—'}</td></tr>`;
        }).join('') || `<tr><td colspan="3">${t('No paired entries yet', 'لا توجد أيام تجمع المزاج والطقس بعد')}</td></tr>`}</tbody>
      </table>
      <p class="tiny muted">${t('These observations cannot establish a cause or provide a diagnosis.', 'هذه الملاحظات لا تثبت سببًا ولا تقدّم تشخيصًا طبيًا.')}</p>
    </section>

    <section class="card"><h2>${t('Year in Review', 'حصاد السنة')} · <span class="num">${e(fmtN(year))}</span></h2>
      <p>${t('Completed goals by month', 'الأهداف المكتملة حسب الشهر')}</p>
      ${months.length ? `<ul>${months.map(m => `<li class="num">${e(monthName.format(new Date(year, m.month - 1, 1)))} · ${e(fmtN(m.done))}</li>`).join('')}</ul>`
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
  container.querySelectorAll('[data-ach-tier]').forEach(btn => {
    btn.addEventListener('click', () => {
      tierFilter = /** @type {HTMLElement} */ (btn).dataset.achTier || 'all';
      container.querySelectorAll('[data-ach-tier]').forEach(x => x.setAttribute('aria-pressed', String(x === btn)));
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
