// @ts-check
// BloomDay v11.0 — Play & Entertainment Studio:
// 1. 300 Inspiring Cartoons, World Movies, Anime & Books Library (Sort + Genre/Kind/Rating filters, deep inspiring lessons, smooth Show More)
// 2. 8 Upgraded Quick Games powered by play-games-engine.js (6 x 2,000-Q banks = 12,000 Qs + Memory/ColorMatch + Score + Explanations + History)
// 3. 120+ 5-Min Break Ideas (with emojis) & 24+ Creative Hobbies (with emojis & thumbnails)
import { loadPlayPack, pickNextMicroActivity, FIVE_MINUTE_HOBBIES } from './play-hobbies.js';
import { mountGamesStudio, GAME_META } from './play-games-engine.js';
import { resolveMediaUrl } from './asset-url.js';

const styles = `<style>
.bd-play-v10{display:grid;gap:14px;color:var(--ink)}
.bd-play-v10 .pl-tabs,.bd-play-v10 .pl-filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bd-play-v10 .pl-subtitle{margin:-6px 0 0;font-size:.86rem;font-weight:600;color:var(--muted);line-height:1.45}
.bd-play-v10 .pl-tabs .btn[aria-selected="true"]{background:var(--primary-strong);color:var(--surface-2);border-color:var(--primary-strong);font-weight:700;box-shadow:var(--shadow-sm)}
.bd-play-v10 .pl-tabs .btn[aria-selected="false"]{opacity:.88}
.bd-play-v10 .pl-filters .pill.btn-pill{background:var(--card-2,var(--surface-2));color:var(--ink);border:1px solid var(--line);font-weight:500;min-height:38px;padding:6px 12px;transition:background .15s,color .15s,border-color .15s,box-shadow .15s}
.bd-play-v10 .pl-filters .pill.btn-pill:hover,.bd-play-v10 .pl-filters .tab:hover{border-color:var(--primary-strong)}
.bd-play-v10 .pl-filters .pill.btn-pill[aria-pressed="true"],.bd-play-v10 .pl-filters .tab[aria-pressed="true"]{background:var(--accent);color:var(--on-accent);border-color:var(--primary-strong);font-weight:700;box-shadow:0 0 0 2px color-mix(in srgb,var(--primary-strong) 22%,transparent)}
.bd-play-v10 .pl-actions button[aria-pressed="true"]{background:var(--primary-strong);color:var(--surface-2);border-color:var(--primary-strong);font-weight:700}
.bd-play-v10 .pl-tabs .btn:focus-visible,.bd-play-v10 .pl-filters .pill.btn-pill:focus-visible,.bd-play-v10 .pl-filters .tab:focus-visible,.bd-play-v10 .pl-actions button:focus-visible{outline:2px solid var(--primary-strong);outline-offset:2px}
.bd-play-v10 .pl-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.bd-play-v10 .pl-toolbar input{flex:1 1 180px}
.bd-play-v10 .pl-toolbar select{min-height:42px;border-radius:14px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);padding:0 10px;font:inherit;font-size:.82rem}
.bd-play-v10 .pl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,172px),1fr));gap:12px;align-items:start}
.bd-play-v10 .pl-grid.pl-single{grid-template-columns:minmax(0,340px);justify-content:center}
.bd-play-v10 .pl-card{background:var(--surface-2);border:1px solid var(--line);border-radius:18px;overflow:hidden;display:grid;box-shadow:var(--shadow-sm);min-width:0}
.bd-play-v10 .pl-card.pl-picked{outline:3px solid var(--primary-strong);outline-offset:2px}
.bd-play-v10 .pl-poster{width:100%;aspect-ratio:300/440;object-fit:cover;display:block;background:linear-gradient(155deg,var(--blush),var(--surface))}
.bd-play-v10 .pl-poster-fb{width:100%;aspect-ratio:300/440;display:grid;place-items:center;padding:12px;text-align:center;font-weight:800;font-size:.88rem;color:var(--primary-strong);background:linear-gradient(155deg,#FCECEC,#E8D7F1)}
.bd-play-v10 .pl-body{padding:10px;display:grid;gap:6px}
.bd-play-v10 .pl-body h3{margin:0;font-size:.9rem;line-height:1.35}
.bd-play-v10 .pl-meta{display:flex;justify-content:space-between;gap:4px;flex-wrap:wrap;font-size:.72rem;color:var(--primary-strong);font-weight:600}
.bd-play-v10 .pl-summary{margin:0;font-size:.8rem;color:var(--muted);line-height:1.55}
.bd-play-v10 .pl-lesson{margin:0;padding:6px 8px;border-radius:10px;background:var(--blush);font-size:.76rem;color:var(--ink);line-height:1.45}
.bd-play-v10 .pl-actions{display:flex;gap:4px;flex-wrap:wrap}
.bd-play-v10 .pl-actions button,.bd-play-v10 .pl-actions a{flex:1 1 auto;min-height:36px;padding:4px 8px;font-size:.74rem;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}
#page-space .bd-play-v10 .pl-body a.btn,.bd-play-v10 .pl-body a.btn{color:#4A1C2C;background:var(--accent)}
.bd-play-v10 .pl-hobby-thumb{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:12px;display:block;background:var(--blush)}
.bd-play-v10 .pl-hobby-emo{font-size:2rem;line-height:1;display:grid;place-items:center;aspect-ratio:16/10;border-radius:12px;background:var(--blush)}
</style>`;

export const MATURE_RATING_RE = /^(R|TV-MA|NC-17)$/i;
/** @param {unknown} r */
export const isMatureRating = r => MATURE_RATING_RE.test(String(r || '').trim());
/** @param {any[]} items @param {boolean} [isAdult18Plus] */
export function filterEntertainmentForAge(items, isAdult18Plus) {
  const list = Array.isArray(items) ? items : [];
  return isAdult18Plus === true ? list : list.filter(it => !isMatureRating(it?.rating));
}

/** @type {Promise<any[]>|null} */
let entCache = null;
function loadEntertainment() {
  entCache ??= fetch('./data/entertainment-v100.json')
    .then(r => (r.ok ? r.json() : fetch('./data/entertainment-v90.json').then(x => (x.ok ? x.json() : null))))
    .then(j => (Array.isArray(j?.items) ? j.items : []))
    .catch(() => []);
  return entCache;
}

const GENRE_FILTERS = [
  ['all', 'كل التصنيفات', 'All Genres'],
  ['sci-fi', 'خيال علمي', 'Sci-Fi'],
  ['inspiring', 'ملهمة', 'Inspiring'],
  ['adventure', 'مغامرة', 'Adventure'],
  ['science', 'علوم', 'Science'],
  ['fantasy', 'خيال', 'Fantasy'],
  ['family', 'عائلي', 'Family'],
  ['mystery', 'غموض وذكاء', 'Mystery'],
  ['biography', 'سيرة ذاتية', 'Biography'],
  ['nature', 'طبيعة', 'Nature'],
  ['comedy', 'كوميديا راقية', 'Comedy'],
  ['growth', 'تطوير الذات', 'Growth'],
];

/** @param {HTMLElement} container @param {any} ctx */
export async function renderPlayStudio(container, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc, state } = ctx;
  const t = (/** @type {string} */ a, /** @type {string} */ e) => (ar ? a : e);
  const entState = state.entertainmentState ??= { watchlist: [], watched: [] };
  entState.watchlist ??= []; entState.watched ??= [];

  const picked = ctx.initialId || '';
  const initialTab = picked.startsWith('game/') ? 'games' : (picked === 'five' ? 'five' : 'library');
  let activeTab = initialTab;
  let kindFilter = ['cartoon', 'movie', 'anime', 'book'].includes(picked) ? picked : 'all';
  let ratingFilter = 'all';
  let genreFilter = 'all';
  let sortMode = 'newest';
  let query = '';
  let onlySaved = false;
  let limit = 20;
  let stopTimer = () => {};
  let stopGames = () => {};

  const root = document.createElement('section');
  root.className = 'bd-play-v10';
  root.dir = ar ? 'rtl' : 'ltr';
  root.innerHTML = `${styles}<nav class="pl-tabs" role="tablist" aria-label="${esc(t('أقسام وقتي', 'Play sections'))}">
    <button type="button" class="btn sm" role="tab" data-pl-tab="library" aria-selected="true" id="plLibTab">${esc(t('أفلام وكرتون وأنمي', 'Movies, Cartoons & Anime'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-pl-tab="games" aria-selected="false" id="plGamesTab">${esc(t(`ألعاب سريعة (${GAME_META.length} · 12,000 سؤال)`, `Quick Games (${GAME_META.length} · 12K Qs)`))}</button>
    <button type="button" class="btn soft sm" role="tab" data-pl-tab="five" aria-selected="false" id="plFiveTab">${esc(t(`استراحة 5 د وهوايات (${FIVE_MINUTE_HOBBIES.length})`, `5-Min Break & Hobbies (${FIVE_MINUTE_HOBBIES.length})`))}</button>
  </nav><p class="pl-subtitle" id="plSubtitle">${esc(t('(أفلام، هوايات، ألعاب)', '(Movies, Hobbies, Games)'))}</p><div class="space-stack" id="plPanel"></div>`;
  container.replaceChildren(root);
  const panel = /** @type {HTMLElement} */ (root.querySelector('#plPanel'));
  const isAdult = state?.profile?.isAdult18Plus === true;
  const ratingChips = ['all', 'G', 'PG', 'PG-13', ...(isAdult ? ['R', 'TV-MA'] : [])];
  void loadEntertainment().then(list => {
    const safeList = filterEntertainmentForAge(list, isAdult);
    if (!root.isConnected || !safeList.length) return;
    const libTabBtn = root.querySelector('#plLibTab');
    if (libTabBtn) libTabBtn.textContent = t(`أفلام وكرتون وأنمي (${safeList.length})`, `Movies, Cartoons & Anime (${safeList.length})`);
  });

  /** @param {string} tab */
  function setTab(tab) {
    stopTimer(); stopTimer = () => {};
    stopGames(); stopGames = () => {};
    activeTab = tab;
    root.querySelectorAll('[data-pl-tab]').forEach(b => {
      const on = /** @type {HTMLElement} */ (b).dataset.plTab === tab;
      b.className = on ? 'btn sm' : 'btn soft sm';
      b.setAttribute('aria-selected', String(on));
    });
    if (tab === 'library') void drawLibrary();
    else if (tab === 'games') {
      const handle = mountGamesStudio(panel, { ...ctx, initialGame: picked.startsWith('game/') ? picked.slice(5) : '' });
      if (handle && typeof handle.destroy === 'function') stopGames = handle.destroy;
    }
    else void drawFiveMin();
  }
  root.querySelectorAll('[data-pl-tab]').forEach(b => b.addEventListener('click', () => setTab(/** @type {HTMLElement} */ (b).dataset.plTab || 'library')));

  /** @param {any} it */
  function renderCardHtml(it, animate = false) {
    const saved = entState.watchlist.includes(it.id);
    const seen = entState.watched.includes(it.id);
    const trUrl = it.trailer?.verified && /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(it.trailer.url) ? it.trailer.url : '';
    const trDur = it.trailer?.durationLabel ? ` (${esc(it.trailer.durationLabel)})` : '';
    const heading = ar ? `<b dir="ltr" style="display:block;font-size:.82rem;color:var(--primary-strong)">${esc(it.title?.en || '')}</b>${esc(it.title?.ar || '')}` : esc(it.title?.en || '');
    const sumTxt = String(it.summary?.[ar ? 'ar' : 'en'] || '');
    const lessonTxt = String(it.lesson?.[ar ? 'ar' : 'en'] || '');
    const posterHtml = it.poster && it.posterAvailable !== false
      ? `<img class="pl-poster" src="${esc(resolveMediaUrl(it.poster))}" alt="${esc(it.title?.en || '')}" width="300" height="440" loading="lazy" decoding="async" data-fallback-class="pl-poster-fb" data-fallback-text="${esc(it.title?.en || '')}">`
      : `<div class="pl-poster-fb">🎬<br>${esc(ar ? (it.title?.ar || it.title?.en) : it.title?.en)}</div>`;
    return `<article class="pl-card ${picked === it.id ? 'pl-picked' : ''} ${animate ? 'bd-reveal-in' : ''}" data-ent-id="${esc(it.id)}">
      ${posterHtml}
      <div class="pl-body">
        <div class="pl-meta"><span>${it.year || ''} · ${esc(it.rating || '')}</span><span>${it.runtimeMin ? it.runtimeMin + (ar ? ' د' : 'm') : (it.pages ? it.pages + (ar ? ' ص' : 'p') : '')}</span></div>
        <h3>${heading}</h3>
        ${lessonTxt ? `<p class="pl-lesson">💡 ${esc(lessonTxt)}</p>` : ''}
        <details${picked === it.id ? ' open' : ''}><summary class="tiny" style="color:var(--primary-strong);font-weight:600;cursor:pointer">${esc(t('القصة الكاملة والشرح', 'Full Story & Overview'))}</summary><p class="pl-summary" style="margin-top:6px">${esc(sumTxt)}</p></details>
        ${trUrl ? `<a class="btn sm" href="${esc(trUrl)}" target="_blank" rel="noopener noreferrer">▶ ${esc(t('الإعلان الرسمي', 'Official Trailer'))}${trDur}</a>` : ''}
        <div class="pl-actions">
          <button type="button" class="btn ${saved ? '' : 'soft'} sm" data-pl-save="${esc(it.id)}" aria-pressed="${saved}">${saved ? '✓ ' + t('بقائمتي', 'Saved') : '+ ' + t('قائمتي', 'Save')}</button>
          <button type="button" class="btn ${seen ? '' : 'soft'} sm" data-pl-seen="${esc(it.id)}" aria-pressed="${seen}">${seen ? '✓ ' + t('شاهدته', 'Seen') : t('تمت المشاهدة', 'Mark Seen')}</button>
        </div>
      </div>
    </article>`;
  }

  async function drawLibrary() {
    panel.innerHTML = `<p class="tiny muted">${esc(t('جارٍ تحميل المكتبة…', 'Loading library…'))}</p>`;
    const items = filterEntertainmentForAge(await loadEntertainment(), isAdult);
    if (!panel.isConnected || activeTab !== 'library') return;
    const libTabBtn = root.querySelector('#plLibTab');
    if (libTabBtn) libTabBtn.textContent = t(`أفلام وكرتون وأنمي (${items.length})`, `Movies, Cartoons & Anime (${items.length})`);
    /** @param {string} k */
    const countKind = k => items.filter(x => x.kind === k).length;
    const kindLabels = {
      all: t(`الكل (${items.length})`, `All (${items.length})`),
      cartoon: t(`كرتون حديث (${countKind('cartoon')})`, `Modern Cartoons (${countKind('cartoon')})`),
      movie: t(`أفلام ملهمة (${countKind('movie')})`, `Inspiring Movies (${countKind('movie')})`),
      anime: t(`أنمي عالمي (${countKind('anime')})`, `Global Anime (${countKind('anime')})`),
      book: t(`كتب ملهمة (${countKind('book')})`, `Books (${countKind('book')})`)
    };
    /** @type {any[]} */
    let lastFiltered = [];
    let shown = 0;

    const getFiltered = () => {
      const q = query.trim().toLowerCase();
      let list = items.filter(it => {
        if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
        if (ratingFilter !== 'all' && it.rating !== ratingFilter) return false;
        if (genreFilter !== 'all') {
          const gs = Array.isArray(it.genres) ? it.genres.map((/** @type {unknown} */ x) => String(x).toLowerCase()) : [String(it.genre || '').toLowerCase()];
          if (!gs.includes(genreFilter)) return false;
        }
        if (onlySaved && !entState.watchlist.includes(it.id)) return false;
        if (q && !`${it.title?.ar} ${it.title?.en} ${it.summary?.ar} ${it.summary?.en} ${it.genre} ${(it.genres || []).join(' ')}`.toLowerCase().includes(q)) return false;
        return true;
      });
      if (sortMode === 'newest') list = [...list].sort((a, b) => (b.year || 0) - (a.year || 0));
      else if (sortMode === 'oldest') list = [...list].sort((a, b) => (a.year || 0) - (b.year || 0));
      else if (sortMode === 'alpha') list = [...list].sort((a, b) => String(a.title?.[ar ? 'ar' : 'en'] || '').localeCompare(String(b.title?.[ar ? 'ar' : 'en'] || ''), ar ? 'ar' : 'en'));
      if (picked && !['cartoon', 'movie', 'anime', 'book'].includes(picked)) {
        list = [...list].sort((a, b) => Number(b.id === picked) - Number(a.id === picked));
      }
      return list;
    };

    const syncSavedBtn = () => {
      const sb = panel.querySelector('#plSavedBtn');
      if (sb) {
        sb.textContent = t(`قائمتي فقط (${entState.watchlist.length})`, `My list (${entState.watchlist.length})`);
        sb.setAttribute('aria-pressed', String(onlySaved));
      }
    };

    /** @param {ParentNode} scope */
    const bindCardBtns = (scope) => {
      scope.querySelectorAll('[data-pl-save]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.plSave || '';
        const i = entState.watchlist.indexOf(id); if (i >= 0) entState.watchlist.splice(i, 1); else entState.watchlist.push(id);
        const on = entState.watchlist.includes(id);
        b.className = `btn ${on ? '' : 'soft'} sm`;
        b.setAttribute('aria-pressed', String(on));
        b.textContent = on ? '✓ ' + t('بقائمتي', 'Saved') : '+ ' + t('قائمتي', 'Save');
        syncSavedBtn();
        ctx.saveNow(false);
      }));
      scope.querySelectorAll('[data-pl-seen]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.plSeen || '';
        const i = entState.watched.indexOf(id); if (i >= 0) entState.watched.splice(i, 1); else entState.watched.push(id);
        const on = entState.watched.includes(id);
        b.className = `btn ${on ? '' : 'soft'} sm`;
        b.setAttribute('aria-pressed', String(on));
        b.textContent = on ? '✓ ' + t('شاهدته', 'Seen') : t('تمت المشاهدة', 'Mark Seen');
        ctx.saveNow(false);
      }));
    };

    const drawGrid = (append = false) => {
      const gridHost = /** @type {HTMLElement} */ (panel.querySelector('#plGridHost'));
      if (!append) {
        lastFiltered = getFiltered();
        shown = Math.min(limit, lastFiltered.length);
        gridHost.innerHTML = `<p class="tiny muted" id="plCountEl">${lastFiltered.length} ${esc(t('عنوان متاح', 'titles available'))}</p>
          <div class="pl-grid${lastFiltered.length === 1 ? ' pl-single' : ''}" id="plGridBox">${lastFiltered.slice(0, shown).map(it => renderCardHtml(it, false)).join('')}</div>
          <button type="button" class="btn soft" id="plMoreBtn" style="width:100%;margin-top:10px" ${lastFiltered.length > shown ? '' : 'hidden'}>${esc(t(`عرض المزيد (${lastFiltered.length - shown})`, `Show more (${lastFiltered.length - shown})`))}</button>`;
        bindCardBtns(gridHost);
        gridHost.querySelector('#plMoreBtn')?.addEventListener('click', () => {
          const prev = shown;
          limit += 20;
          shown = Math.min(limit, lastFiltered.length);
          const box = gridHost.querySelector('#plGridBox');
          if (box && shown > prev) {
            const tpl = document.createElement('template');
            tpl.innerHTML = lastFiltered.slice(prev, shown).map(it => renderCardHtml(it, true)).join('');
            const nodes = Array.from(tpl.content.children);
            nodes.forEach(n => { box.appendChild(n); bindCardBtns(n); });
            if (typeof ctx.toast === 'function') ctx.toast(t(`+${shown - prev} عنوانًا جديدًا`, `+${shown - prev} more loaded`));
          }
          const btn = /** @type {HTMLButtonElement|null} */ (gridHost.querySelector('#plMoreBtn'));
          const left = Math.max(0, lastFiltered.length - shown);
          if (btn) { btn.hidden = left <= 0; btn.textContent = t(`عرض المزيد (${left})`, `Show more (${left})`); }
        });
      }
    };

    panel.innerHTML = `<div class="pl-toolbar">
        <input class="inp" type="search" id="plSearchIn" value="${esc(query)}" placeholder="${esc(t('ابحثي بالاسم العربي أو الإنجليزي…', 'Search titles or themes…'))}">
        <select id="plSortSel" aria-label="${esc(t('الترتيب', 'Sort'))}">
          <option value="newest"${sortMode === 'newest' ? ' selected' : ''}>${esc(t('الأحدث ← الأقدم', 'Newest first'))}</option>
          <option value="oldest"${sortMode === 'oldest' ? ' selected' : ''}>${esc(t('الأقدم ← الأحدث', 'Oldest first'))}</option>
          <option value="featured"${sortMode === 'featured' ? ' selected' : ''}>${esc(t('الأبرز إلهامًا', 'Featured'))}</option>
          <option value="alpha"${sortMode === 'alpha' ? ' selected' : ''}>${esc(t('أبجديًا', 'Alphabetical'))}</option>
        </select>
      </div>
      <div class="pl-filters">${Object.entries(kindLabels).map(([k, lbl]) => `<button type="button" class="pill btn-pill" data-pl-kind="${k}" aria-pressed="${kindFilter === k}">${esc(lbl)}</button>`).join('')}</div>
      <div class="pl-filters">${GENRE_FILTERS.map(([k, a, e]) => `<button type="button" class="tab" data-pl-genre="${k}" aria-pressed="${genreFilter === k}">${esc(ar ? a : e)}</button>`).join('')}</div>
      <div class="pl-filters">
        ${ratingChips.map(r => `<button type="button" class="tab" data-pl-rate="${r}" aria-pressed="${ratingFilter === r}">${esc(r === 'all' ? t('كل الأعمار', 'All Ratings') : r)}</button>`).join('')}
        <button type="button" class="tab" id="plSavedBtn" aria-pressed="${onlySaved}">${esc(t(`قائمتي فقط (${entState.watchlist.length})`, `My list (${entState.watchlist.length})`))}</button>
      </div><div id="plGridHost"></div>`;
    panel.querySelector('#plSearchIn')?.addEventListener('input', e => { query = /** @type {HTMLInputElement} */ (e.target).value; limit = 20; drawGrid(); });
    panel.querySelector('#plSortSel')?.addEventListener('change', e => { sortMode = /** @type {HTMLSelectElement} */ (e.target).value; limit = 20; drawGrid(); });
    panel.querySelectorAll('[data-pl-kind]').forEach(b => b.addEventListener('click', () => { kindFilter = /** @type {HTMLElement} */ (b).dataset.plKind || 'all'; limit = 20; panel.querySelectorAll('[data-pl-kind]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawGrid(); }));
    panel.querySelectorAll('[data-pl-genre]').forEach(b => b.addEventListener('click', () => { genreFilter = /** @type {HTMLElement} */ (b).dataset.plGenre || 'all'; limit = 20; panel.querySelectorAll('[data-pl-genre]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawGrid(); }));
    panel.querySelectorAll('[data-pl-rate]').forEach(b => b.addEventListener('click', () => { ratingFilter = /** @type {HTMLElement} */ (b).dataset.plRate || 'all'; limit = 20; panel.querySelectorAll('[data-pl-rate]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawGrid(); }));
    panel.querySelector('#plSavedBtn')?.addEventListener('click', () => { onlySaved = !onlySaved; limit = 20; syncSavedBtn(); drawGrid(); });
    drawGrid();
  }

  async function drawFiveMin() {
    /** @type {(import('./play-hobbies.js').MicroActivity & {emoji?:string})[]} */
    const activities = await loadPlayPack().catch(() => []);
    if (!panel.isConnected || activeTab !== 'five') return;
    let timer = 0;
    const stop = () => {
      window.clearInterval(timer);
      timer = 0;
      const btn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#plTimerBtn'));
      if (btn) btn.textContent = t('مؤقت 5 دقائق', 'Start 5-min timer');
      const clock = panel.querySelector('#plClock');
      if (clock) clock.textContent = '';
    };
    stopTimer = stop;
    const fiveTabBtn = root.querySelector('#plFiveTab');
    if (fiveTabBtn) fiveTabBtn.textContent = t(`استراحة 5 د وهوايات (${FIVE_MINUTE_HOBBIES.length})`, `5-Min Break & Hobbies (${FIVE_MINUTE_HOBBIES.length})`);
    panel.innerHTML = `<section class="card" style="display:grid;gap:10px;text-align:center"><div id="plFivePick"></div>
      <div class="btn-row-wrap" style="justify-content:center">
        <button type="button" class="btn soft sm" id="plSwapBtn">${esc(t('فكرة أخرى', 'Swap'))}</button>
        <button type="button" class="btn sm" id="plTimerBtn">${esc(t('مؤقت 5 دقائق', 'Start 5-min timer'))}</button>
        <output id="plClock" role="timer" dir="ltr" style="font-weight:700;color:var(--primary-strong)"></output>
      </div>
      <p class="tiny muted" style="margin:0">${esc(t(`${activities.length} فكرة استراحة سريعة · ${FIVE_MINUTE_HOBBIES.length} هواية مصوّرة`, `${activities.length} quick break ideas · ${FIVE_MINUTE_HOBBIES.length} visual hobbies`))}</p></section>
      <h3>${esc(t(`هوايات 5 دقائق (${FIVE_MINUTE_HOBBIES.length})`, `5-Minute Hobbies (${FIVE_MINUTE_HOBBIES.length})`))}</h3>
      <div class="pl-grid">${FIVE_MINUTE_HOBBIES.map(h => {
        const em = h.emoji || '✨';
        const thumb = h.thumbnail ? `<img class="pl-hobby-thumb" src="./${esc(h.thumbnail)}" alt="${esc(h.title[ar ? 'ar' : 'en'])}" loading="lazy" data-fallback-class="pl-hobby-emo" data-fallback-text="${esc(em)}">` : `<div class="pl-hobby-emo">${esc(em)}</div>`;
        return `<article class="card" style="display:grid;gap:6px">${thumb}<h4>${esc(em)} ${esc(h.title[ar ? 'ar' : 'en'])}</h4><p class="tiny muted">${esc(h.exercise[ar ? 'ar' : 'en'])}</p></article>`;
      }).join('')}</div>`;
    const swap = () => {
      stop(); const clock = panel.querySelector('#plClock'); if (clock) clock.textContent = '';
      const pickedItem = pickNextMicroActivity(activities, { maxMinutes: 5, recentIds: state.recentActivityIds || [] });
      /** @type {(import('./play-hobbies.js').MicroActivity & {emoji?:string}) | null} */
      const item = pickedItem ? (activities.find(a => a.id === pickedItem.id) || null) : null;
      const box = panel.querySelector('#plFivePick');
      if (box) box.innerHTML = item ? `<div style="font-size:2rem">${esc(item.emoji || '🌿')}</div><h3>${esc(item[ar ? 'ar' : 'en'])}</h3><small class="tiny muted">${item.minutes} ${esc(t('دقائق', 'min'))}</small>` : esc(t('خذي نفسًا عميقًا واسترخي 5 دقائق ♡', 'Take a calm 5-minute breather ♡'));
      if (item) { state.recentActivityIds = [...(state.recentActivityIds || []), item.id].slice(-7); ctx.saveNow(false); }
    };
    panel.querySelector('#plSwapBtn')?.addEventListener('click', swap);
    panel.querySelector('#plTimerBtn')?.addEventListener('click', () => {
      const btn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#plTimerBtn'));
      const clock = panel.querySelector('#plClock');
      if (timer) { stop(); return; }
      const end = Date.now() + 300000; if (btn) btn.textContent = t('إيقاف', 'Stop');
      const tick = () => {
        if (!clock?.isConnected) { stop(); return; }
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        if (!left) { stop(); clock.textContent = '0:00'; ctx.toast(t('انتهت الدقائق الخمس ♡', 'Five minutes are up ♡')); return; }
        clock.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      };
      timer = window.setInterval(tick, 1000); tick();
    });
    swap();
  }

  setTab(initialTab);
  return { destroy: () => { stopTimer(); stopGames(); } };
}

/** @param {string} lang */
export async function pickSpotlightPlayCard(lang) {
  const items = filterEntertainmentForAge(await loadEntertainment(), false); const ar = lang === 'ar';
  if (!items.length) return { id: 'C01', title: ar ? 'مكتبة الأفلام والأنمي' : 'Movies & Anime', subtitle: '', photoSrc: 'images/covers/play.webp', photoAlt: ar ? 'وقتي' : 'Play' };
  const it = items[(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 86400000) % items.length];
  return { id: it.id, title: it.title[ar ? 'ar' : 'en'], subtitle: `${it.year} · ${it.rating}`, photoSrc: resolveMediaUrl(it.posterAvailable === false ? 'images/covers/play.webp' : it.poster || 'images/covers/play.webp'), photoAlt: it.title[ar ? 'ar' : 'en'] };
}
