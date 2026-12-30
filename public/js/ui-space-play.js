// @ts-check
// BloomDay v9.0 — Play & Entertainment Studio:
// 1. Movies, Modern Cartoons, Global Anime & Books Library (68 titles, real posters, summaries, watchlist/watched)
// 2. Smooth Tap-Driven Quick Mini-Games (Quiz Battle, 20 Questions, Quick Maths, Odd One Out, Pattern Maker)
// 3. 5-Min Break & Hobbies (zero credit links under images)
import { loadPlayPack, pickNextMicroActivity, FIVE_MINUTE_HOBBIES } from './play-hobbies.js';

/** @typedef {{id:string,kind:'cartoon'|'movie'|'anime'|'book',year:number,rating:string,runtimeMin?:number,pages?:number,genre:string,title:{ar:string,en:string},summary:{ar:string,en:string},poster:string,posterAvailable:boolean}} EntItem
 * @typedef {{id:string,minutes:number,energy:string,group?:string,ar:string,en:string}} Activity
 * @typedef {{watchlist?:string[],watched?:string[]}} EntState
 * @typedef {{lang:string,esc:(s:string)=>string,toast:(s:string)=>void,saveNow:(triggerCloud?:boolean)=>unknown,
 * state:{recentActivityIds?:string[],entertainmentState?:EntState},onOpenAi?:(prompt:string)=>unknown,initialId?:string}} Context */

const styles = `<style>
.bd-play-v9{display:grid;gap:14px;color:var(--ink)}
.bd-play-v9 .pl-tabs,.bd-play-v9 .pl-filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bd-play-v9 .pl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,168px),1fr));gap:12px;align-items:start}
.bd-play-v9 .pl-card{background:var(--surface-2);border:1px solid var(--line);border-radius:18px;overflow:hidden;display:grid;box-shadow:var(--shadow-sm);min-width:0}
.bd-play-v9 .pl-card.pl-picked{outline:3px solid var(--primary-strong);outline-offset:2px}
.bd-play-v9 .pl-poster{width:100%;aspect-ratio:300/440;object-fit:cover;display:block;background:var(--blush)}
.bd-play-v9 .pl-body{padding:10px;display:grid;gap:6px}
.bd-play-v9 .pl-body h3{margin:0;font-size:.9rem;line-height:1.35}
.bd-play-v9 .pl-meta{display:flex;justify-content:space-between;gap:4px;flex-wrap:wrap;font-size:.72rem;color:var(--primary-strong);font-weight:600}
.bd-play-v9 .pl-summary{margin:0;font-size:.78rem;color:var(--muted);line-height:1.4;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.bd-play-v9 .pl-actions{display:flex;gap:4px;flex-wrap:wrap}
.bd-play-v9 .pl-actions button{flex:1 1 auto;min-height:36px;padding:4px 8px;font-size:.74rem}
.bd-play-v9 .pl-game-opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.bd-play-v9 .pl-game-opt{min-height:46px;padding:10px;border-radius:14px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font:inherit;font-weight:600;cursor:pointer}
.bd-play-v9 .pl-game-opt:hover{border-color:var(--primary-strong)}
</style>`;

/** @type {Promise<EntItem[]>|null} */
let entCache = null;
function loadEntertainment() {
  entCache ??= fetch('./data/entertainment-v90.json')
    .then(r => (r.ok ? r.json() : null))
    .then(j => (Array.isArray(j?.items) ? j.items : []))
    .catch(() => []);
  return entCache;
}

const TAP_GAMES = [
  {
    id: 'maths', icon: '➕', ar: 'حساب سريع', en: 'Quick Maths',
    rounds: [
      { q: '7 + 8 = ?', opts: ['13', '15', '16', '14'], a: '15' },
      { q: '12 × 3 = ?', opts: ['32', '36', '38', '39'], a: '36' },
      { q: '45 − 17 = ?', opts: ['26', '27', '28', '32'], a: '28' },
      { q: '64 ÷ 8 = ?', opts: ['6', '7', '8', '9'], a: '8' }
    ]
  },
  {
    id: 'odd', icon: '🔎', ar: 'المختلف بين الأربعة', en: 'Odd One Out',
    rounds: [
      { q: '2 · 4 · 7 · 8', opts: ['2', '4', '7', '8'], a: '7' },
      { q: '5 · 10 · 12 · 15', opts: ['5', '10', '12', '15'], a: '12' },
      { q: '1 · 4 · 9 · 12', opts: ['1', '4', '9', '12'], a: '12' },
      { q: '🌹 · 🌷 · 🌻 · 🍋', opts: ['🌹', '🌷', '🌻', '🍋'], a: '🍋' }
    ]
  },
  {
    id: 'pattern', icon: '✨', ar: 'أكملي النمط', en: 'Pattern Maker',
    rounds: [
      { q: 'A · B · A · B · …', opts: ['A', 'B', 'C', 'D'], a: 'A' },
      { q: '2 · 4 · 8 · 16 · …', opts: ['24', '30', '32', '36'], a: '32' },
      { q: '🌙 · ⭐ · 🌙 · ⭐ · …', opts: ['🌙', '⭐', '☀️', '☁️'], a: '🌙' },
      { q: '3 · 6 · 9 · 12 · …', opts: ['14', '15', '16', '18'], a: '15' }
    ]
  },
  {
    id: 'trivia', icon: '🌍', ar: 'معلومات لطيفة', en: 'Cozy Trivia',
    rounds: [
      { q: 'ما أسرع حيوان بري؟', en: 'Fastest land animal?', opts: ['الفهد / Cheetah', 'الأسد / Lion', 'الحصان / Horse', 'النمر / Tiger'], a: 'الفهد / Cheetah' },
      { q: 'كم عدد ألوان قوس قزح؟', en: 'Colors in a rainbow?', opts: ['5', '6', '7', '8'], a: '7' },
      { q: 'أي كوكب يُعرف بالكوكب الأحمر؟', en: 'The Red Planet?', opts: ['الزهرة / Venus', 'المريخ / Mars', 'زحل / Saturn', 'عطارد / Mercury'], a: 'المريخ / Mars' }
    ]
  }
];

/** @param {HTMLElement} container @param {Context} ctx */
export async function renderPlayStudio(container, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc, state } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const entState = state.entertainmentState ??= { watchlist: [], watched: [] };
  entState.watchlist ??= [];
  entState.watched ??= [];

  const picked = ctx.initialId || '';
  const initialKind = ['cartoon', 'movie', 'anime', 'book'].includes(picked) ? picked : 'all';
  let activeTab = 'library';
  let kindFilter = initialKind;
  let ratingFilter = 'all';
  let query = '';
  let onlySaved = false;
  let stopTimer = () => {};

  const root = document.createElement('section');
  root.className = 'bd-play-v9';
  root.dir = ar ? 'rtl' : 'ltr';
  root.innerHTML = `${styles}<nav class="pl-tabs" role="tablist">
    <button type="button" class="btn sm" role="tab" data-pl-tab="library" aria-pressed="true">${esc(t('أفلام وكرتون وأنمي (68)', 'Movies, Cartoons & Anime (68)'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-pl-tab="games" aria-pressed="false">${esc(t('ألعاب سريعة', 'Quick Games'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-pl-tab="five" aria-pressed="false">${esc(t('استراحة 5 د وهوايات', '5-Min Break & Hobbies'))}</button>
  </nav><div class="space-stack" id="plPanel"></div>`;
  container.replaceChildren(root);
  const panel = /** @type {HTMLElement} */ (root.querySelector('#plPanel'));

  function setTab(tab) {
    stopTimer();
    stopTimer = () => {};
    activeTab = tab;
    root.querySelectorAll('[data-pl-tab]').forEach(b => {
      const on = /** @type {HTMLElement} */ (b).dataset.plTab === tab;
      b.className = on ? 'btn sm' : 'btn soft sm';
      b.setAttribute('aria-pressed', String(on));
    });
    if (tab === 'library') void drawLibrary();
    else if (tab === 'games') drawGames();
    else void drawFiveMin();
  }

  root.querySelectorAll('[data-pl-tab]').forEach(b => {
    b.addEventListener('click', () => setTab(/** @type {HTMLElement} */ (b).dataset.plTab || 'library'));
  });

  async function drawLibrary() {
    panel.innerHTML = `<p class="tiny muted">${esc(t('جارٍ تحميل المكتبة…', 'Loading library…'))}</p>`;
    const items = await loadEntertainment();
    if (!panel.isConnected || activeTab !== 'library') return;

    const counts = {
      all: items.length,
      cartoon: items.filter(x => x.kind === 'cartoon').length,
      movie: items.filter(x => x.kind === 'movie').length,
      anime: items.filter(x => x.kind === 'anime').length,
      book: items.filter(x => x.kind === 'book').length
    };
    const kindLabels = {
      all: t(`الكل (${counts.all})`, `All (${counts.all})`),
      cartoon: t(`كرتون حديث (${counts.cartoon})`, `Modern Cartoons (${counts.cartoon})`),
      movie: t(`أفلام إنجليزية (${counts.movie})`, `English Movies (${counts.movie})`),
      anime: t(`أنمي عالمي (${counts.anime})`, `Anime (${counts.anime})`),
      book: t(`كتب (${counts.book})`, `Books (${counts.book})`)
    };

    const drawGrid = () => {
      const q = query.trim().toLowerCase();
      let filtered = items.filter(it => {
        if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
        if (ratingFilter !== 'all' && it.rating !== ratingFilter) return false;
        if (onlySaved && !entState.watchlist?.includes(it.id) && !entState.watched?.includes(it.id)) return false;
        if (q) {
          const hay = `${it.title.ar} ${it.title.en} ${it.summary.ar} ${it.summary.en} ${it.genre}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (picked && !['cartoon', 'movie', 'anime', 'book'].includes(picked)) {
        filtered = [...filtered].sort((a, b) => Number(b.id === picked) - Number(a.id === picked));
      }

      const gridHost = panel.querySelector('#plGridHost');
      if (!gridHost) return;
      gridHost.innerHTML = `<p class="tiny muted" role="status">${filtered.length} ${esc(t('عنوان متاح', 'titles'))}</p>
        <div class="pl-grid">${filtered.map(it => {
          const saved = Boolean(entState.watchlist?.includes(it.id));
          const seen = Boolean(entState.watched?.includes(it.id));
          const metric = it.pages ? `${it.pages} ${t('ص', 'p')}` : `${it.runtimeMin || 100} ${t('د', 'm')}`;
          return `<article class="pl-card ${picked === it.id ? 'pl-picked' : ''}" data-ent-id="${esc(it.id)}">
            ${it.posterAvailable ? `<img class="pl-poster" src="./${esc(it.poster)}" alt="${esc(it.title[ar ? 'ar' : 'en'])}" width="300" height="440" loading="lazy" decoding="async">` : ''}
            <div class="pl-body">
              <div class="pl-meta"><span>${it.year} · ${esc(it.rating)}</span><span>${esc(metric)}</span></div>
              <h3>${esc(it.title[ar ? 'ar' : 'en'])}</h3>
              <p class="pl-summary">${esc(it.summary[ar ? 'ar' : 'en'])}</p>
              <div class="pl-actions">
                <button type="button" class="btn ${saved ? '' : 'soft'} sm" data-pl-save="${esc(it.id)}" aria-pressed="${saved}">${saved ? '★' : '☆'} ${esc(t('لاحقًا', 'List'))}</button>
                <button type="button" class="btn ${seen ? '' : 'soft'} sm" data-pl-seen="${esc(it.id)}" aria-pressed="${seen}">${seen ? '✓' : '○'} ${esc(t('تم', 'Seen'))}</button>
              </div>
              ${ctx.onOpenAi ? `<button type="button" class="btn ghost sm" data-pl-ask="${esc(it.id)}">${esc(t('اسألي المساعد عنه', 'Ask AI'))}</button>` : ''}
            </div>
          </article>`;
        }).join('')}</div>`;

      gridHost.querySelectorAll('[data-pl-save]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.plSave || '';
        const list = entState.watchlist ??= [];
        const idx = list.indexOf(id);
        if (idx >= 0) list.splice(idx, 1); else list.push(id);
        ctx.saveNow(false);
        drawGrid();
      }));
      gridHost.querySelectorAll('[data-pl-seen]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.plSeen || '';
        const list = entState.watched ??= [];
        const idx = list.indexOf(id);
        if (idx >= 0) list.splice(idx, 1); else list.push(id);
        ctx.saveNow(false);
        drawGrid();
      }));
      gridHost.querySelectorAll('[data-pl-ask]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.plAsk;
        const it = items.find(x => x.id === id);
        if (it && ctx.onOpenAi) ctx.onOpenAi(t(`احكي لي أكثر عن "${it.title.ar}" (${it.title.en}) وهل يناسب مزاجي اليوم؟`, `Tell me more about "${it.title.en}" and whether it fits my mood today.`));
      }));
      if (picked && !['cartoon', 'movie', 'anime', 'book'].includes(picked)) {
        const el = gridHost.querySelector(`[data-ent-id="${picked}"]`);
        if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };

    panel.innerHTML = `<input class="inp" type="search" id="plSearchIn" value="${esc(query)}" placeholder="${esc(t('ابحثي عن فيلم أو كرتون أو أنمي أو كتاب…', 'Search cartoons, movies, anime, or books…'))}">
      <div class="pl-filters">${(['all', 'cartoon', 'movie', 'anime', 'book']).map(k =>
        `<button type="button" class="pill btn-pill" data-pl-kind="${k}" aria-pressed="${kindFilter === k}">${esc(kindLabels[/** @type {keyof typeof kindLabels} */ (k)])}</button>`
      ).join('')}</div>
      <div class="pl-filters">
        ${['all', 'G', 'PG', 'PG-13'].map(r => `<button type="button" class="tab" data-pl-rate="${r}" aria-pressed="${ratingFilter === r}">${esc(r === 'all' ? t('كل التصنيفات', 'All ratings') : r)}</button>`).join('')}
        <button type="button" class="tab" id="plSavedBtn" aria-pressed="${onlySaved}">${esc(t('قائمتي فقط', 'My list only'))}</button>
      </div>
      <div id="plGridHost"></div>`;

    panel.querySelector('#plSearchIn')?.addEventListener('input', e => { query = /** @type {HTMLInputElement} */ (e.target).value; drawGrid(); });
    panel.querySelectorAll('[data-pl-kind]').forEach(b => b.addEventListener('click', () => {
      kindFilter = /** @type {HTMLElement} */ (b).dataset.plKind || 'all';
      panel.querySelectorAll('[data-pl-kind]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      drawGrid();
    }));
    panel.querySelectorAll('[data-pl-rate]').forEach(b => b.addEventListener('click', () => {
      ratingFilter = /** @type {HTMLElement} */ (b).dataset.plRate || 'all';
      panel.querySelectorAll('[data-pl-rate]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      drawGrid();
    }));
    panel.querySelector('#plSavedBtn')?.addEventListener('click', e => {
      onlySaved = !onlySaved;
      /** @type {HTMLElement} */ (e.currentTarget).setAttribute('aria-pressed', String(onlySaved));
      drawGrid();
    });
    drawGrid();
  }

  function drawGames() {
    panel.innerHTML = `<div id="plGameArea"></div>
      <div class="pl-grid">${TAP_GAMES.map(g =>
        `<article class="card" style="display:grid;gap:8px;text-align:center">
          <div style="font-size:2rem">${g.icon}</div>
          <h3>${esc(ar ? g.ar : g.en)}</h3>
          <button type="button" class="btn sm" data-play-game="${g.id}">${esc(t('ابدئي باللمس', 'Play now'))}</button>
        </article>`
      ).join('')}</div>`;
    const area = /** @type {HTMLElement} */ (panel.querySelector('#plGameArea'));

    panel.querySelectorAll('[data-play-game]').forEach(b => b.addEventListener('click', () => {
      const g = TAP_GAMES.find(x => x.id === /** @type {HTMLElement} */ (b).dataset.playGame);
      if (!g) return;
      let idx = 0, score = 0;
      const drawRound = (feedback = '') => {
        if (idx >= g.rounds.length) {
          area.innerHTML = `<section class="card" style="text-align:center"><h3>${g.icon} ${esc(ar ? g.ar : g.en)}</h3><p><b>${score} / ${g.rounds.length}</b> ${esc(t('أحسنتِ! استراحة لطيفة 🎉', 'Lovely! Nice quick break 🎉'))}</p><button type="button" class="btn soft sm" id="plReplay">${esc(t('العب مرة أخرى', 'Play again'))}</button></section>`;
          area.querySelector('#plReplay')?.addEventListener('click', () => { idx = 0; score = 0; drawRound(); });
          return;
        }
        const r = g.rounds[idx];
        const qText = !ar && 'en' in r && r.en ? r.en : r.q;
        area.innerHTML = `<section class="card">
          <div class="card-h"><h3>${g.icon} ${esc(ar ? g.ar : g.en)}</h3><span class="tiny muted">${idx + 1}/${g.rounds.length} · ${score}</span></div>
          <p style="font-size:1.15rem;font-weight:700;margin:8px 0">${esc(qText)}</p>
          ${feedback ? `<p class="tiny" role="status">${esc(feedback)}</p>` : ''}
          <div class="pl-game-opts">${r.opts.map(opt => `<button type="button" class="pl-game-opt" data-opt="${esc(opt)}">${esc(opt)}</button>`).join('')}</div>
        </section>`;
        area.querySelectorAll('[data-opt]').forEach(ob => ob.addEventListener('click', () => {
          const pickedOpt = /** @type {HTMLElement} */ (ob).dataset.opt;
          const ok = pickedOpt === r.a;
          if (ok) score++;
          idx++;
          drawRound(ok ? t('✓ إجابة صحيحة!', '✓ Correct!') : t(`الإجابة: ${r.a}`, `Answer: ${r.a}`));
        }));
      };
      drawRound();
    }));
  }

  async function drawFiveMin() {
    /** @type {Activity[]} */
    const activities = await loadPlayPack().catch(() => []);
    if (!panel.isConnected || activeTab !== 'five') return;
    let timer = 0;
    const stop = () => { window.clearInterval(timer); timer = 0; };
    stopTimer = stop;

    panel.innerHTML = `<section class="card" style="display:grid;gap:10px;text-align:center">
        <div id="plFivePick"></div>
        <div class="btn-row-wrap" style="justify-content:center">
          <button type="button" class="btn soft sm" id="plSwapBtn">${esc(t('فكرة أخرى', 'Swap'))}</button>
          <button type="button" class="btn sm" id="plTimerBtn">${esc(t('مؤقت 5 دقائق', 'Start 5-min timer'))}</button>
          <output id="plClock" role="timer" dir="ltr" style="font-weight:700;color:var(--primary-strong)"></output>
        </div>
      </section>
      <h3>${esc(t('هوايات 5 دقائق', '5-Minute Hobbies'))}</h3>
      <div class="pl-grid">${FIVE_MINUTE_HOBBIES.map(h =>
        `<article class="card" style="display:grid;gap:6px"><h4>${esc(h.title[ar ? 'ar' : 'en'])}</h4><p class="tiny muted">${esc(h.exercise[ar ? 'ar' : 'en'])}</p></article>`
      ).join('')}</div>`;

    const swap = () => {
      stop();
      const clock = panel.querySelector('#plClock');
      if (clock) clock.textContent = '';
      const recentIds = state.recentActivityIds || [];
      const item = pickNextMicroActivity(activities, { maxMinutes: 5, recentIds });
      const box = panel.querySelector('#plFivePick');
      if (box) box.innerHTML = item ? `<h3>${esc(item[ar ? 'ar' : 'en'])}</h3><small class="tiny muted">${item.minutes} ${esc(t('دقائق', 'min'))}</small>` : esc(t('خذي نفسًا عميقًا واسترخي 5 دقائق ♡', 'Take a calm 5-minute breather ♡'));
      if (item) { state.recentActivityIds = [...recentIds, item.id].slice(-7); ctx.saveNow(false); }
    };
    panel.querySelector('#plSwapBtn')?.addEventListener('click', swap);
    panel.querySelector('#plTimerBtn')?.addEventListener('click', () => {
      const btn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#plTimerBtn'));
      const clock = panel.querySelector('#plClock');
      if (timer) { stop(); if (btn) btn.textContent = t('مؤقت 5 دقائق', 'Start 5-min timer'); if (clock) clock.textContent = ''; return; }
      const end = Date.now() + 300000;
      if (btn) btn.textContent = t('إيقاف', 'Stop');
      const tick = () => {
        if (!clock?.isConnected) { stop(); return; }
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        if (!left) { stop(); if (btn) btn.textContent = t('مؤقت 5 دقائق', 'Start 5-min timer'); clock.textContent = '0:00'; ctx.toast(t('انتهت الدقائق الخمس ♡', 'Five minutes are up ♡')); return; }
        clock.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      };
      timer = window.setInterval(tick, 1000);
      tick();
    });
    swap();
  }

  setTab('library');
}

/** @param {string} lang */
export async function pickSpotlightPlayCard(lang) {
  const items = await loadEntertainment();
  const ar = lang === 'ar';
  if (!items.length) return { id: 'C01', title: ar ? 'مكتبة الأفلام والأنمي' : 'Movies & Anime', subtitle: '', photoSrc: 'images/covers/play.webp', photoAlt: ar ? 'وقتي' : 'Play' };
  const now = new Date();
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const it = items[day % items.length];
  return { id: it.id, title: it.title[ar ? 'ar' : 'en'], subtitle: `${it.year} · ${it.rating}`, photoSrc: it.poster || 'images/covers/play.webp', photoAlt: it.title[ar ? 'ar' : 'en'] };
}
