// @ts-check
// BloomDay v10.0 — Play & Entertainment Studio:
// 1. 100 Inspiring Cartoons, World Movies, Anime & Books Library (dual EN+AR titles in AR mode, deep 6+ line summaries, verified YT official trailers with duration)
// 2. 8 Smooth Tap-Driven Quick Mini-Games (Maths, Odd One Out, Pattern Maker, Cozy Trivia, Memory Flip, Emoji Movie Guess, Color Match, Word Link)
// 3. 5-Min Break & Hobbies (zero credit links under images)
import { loadPlayPack, pickNextMicroActivity, FIVE_MINUTE_HOBBIES } from './play-hobbies.js';

const styles = `<style>
.bd-play-v10{display:grid;gap:14px;color:var(--ink)}
.bd-play-v10 .pl-tabs,.bd-play-v10 .pl-filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bd-play-v10 .pl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,172px),1fr));gap:12px;align-items:start}
.bd-play-v10 .pl-card{background:var(--surface-2);border:1px solid var(--line);border-radius:18px;overflow:hidden;display:grid;box-shadow:var(--shadow-sm);min-width:0}
.bd-play-v10 .pl-card.pl-picked{outline:3px solid var(--primary-strong);outline-offset:2px}
.bd-play-v10 .pl-poster{width:100%;aspect-ratio:300/440;object-fit:cover;display:block;background:var(--blush)}
.bd-play-v10 .pl-body{padding:10px;display:grid;gap:6px}
.bd-play-v10 .pl-body h3{margin:0;font-size:.9rem;line-height:1.35}
.bd-play-v10 .pl-meta{display:flex;justify-content:space-between;gap:4px;flex-wrap:wrap;font-size:.72rem;color:var(--primary-strong);font-weight:600}
.bd-play-v10 .pl-summary{margin:0;font-size:.8rem;color:var(--muted);line-height:1.55}
.bd-play-v10 .pl-actions{display:flex;gap:4px;flex-wrap:wrap}
.bd-play-v10 .pl-actions button,.bd-play-v10 .pl-actions a{flex:1 1 auto;min-height:36px;padding:4px 8px;font-size:.74rem;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}
.bd-play-v10 .pl-game-opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.bd-play-v10 .pl-game-opt{min-height:46px;padding:10px;border-radius:14px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font:inherit;font-weight:600;cursor:pointer}
.bd-play-v10 .pl-mem-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:10px}
.bd-play-v10 .pl-mem-card{aspect-ratio:1;border-radius:14px;border:1px solid var(--line);background:var(--blush);font-size:1.5rem;cursor:pointer;display:grid;place-items:center}
</style>`;

/** @type {Promise<any[]>|null} */
let entCache = null;
function loadEntertainment() {
  entCache ??= fetch('./data/entertainment-v100.json')
    .then(r => (r.ok ? r.json() : fetch('./data/entertainment-v90.json').then(x => (x.ok ? x.json() : null))))
    .then(j => (Array.isArray(j?.items) ? j.items : []))
    .catch(() => []);
  return entCache;
}

const QUIZ_GAMES = [
  { id: 'maths', icon: '➕', ar: 'حساب سريع', en: 'Quick Maths', rounds: [
    { q: '7 + 8 = ?', opts: ['13', '15', '16', '14'], a: '15' },
    { q: '12 × 3 = ?', opts: ['32', '36', '38', '39'], a: '36' },
    { q: '45 − 17 = ?', opts: ['26', '27', '28', '32'], a: '28' },
    { q: '64 ÷ 8 = ?', opts: ['6', '7', '8', '9'], a: '8' }
  ]},
  { id: 'odd', icon: '🔎', ar: 'المختلف بين الأربعة', en: 'Odd One Out', rounds: [
    { q: '2 · 4 · 7 · 8', opts: ['2', '4', '7', '8'], a: '7' },
    { q: '5 · 10 · 12 · 15', opts: ['5', '10', '12', '15'], a: '12' },
    { q: '🌹 · 🌷 · 🌻 · 🍋', opts: ['🌹', '🌷', '🌻', '🍋'], a: '🍋' }
  ]},
  { id: 'pattern', icon: '✨', ar: 'أكملي النمط', en: 'Pattern Maker', rounds: [
    { q: 'A · B · A · B · …', opts: ['A', 'B', 'C', 'D'], a: 'A' },
    { q: '2 · 4 · 8 · 16 · …', opts: ['24', '30', '32', '36'], a: '32' },
    { q: '3 · 6 · 9 · 12 · …', opts: ['14', '15', '16', '18'], a: '15' }
  ]},
  { id: 'trivia', icon: '🌍', ar: 'معلومات لطيفة', en: 'Cozy Trivia', rounds: [
    { q: 'ما أسرع حيوان بري؟', en: 'Fastest land animal?', opts: ['الفهد / Cheetah', 'الأسد / Lion', 'الحصان / Horse', 'النمر / Tiger'], a: 'الفهد / Cheetah' },
    { q: 'كم عدد ألوان قوس قزح؟', en: 'Colors in a rainbow?', opts: ['5', '6', '7', '8'], a: '7' },
    { q: 'أي كوكب يُعرف بالكوكب الأحمر؟', en: 'The Red Planet?', opts: ['الزهرة / Venus', 'المريخ / Mars', 'زحل / Saturn', 'عطارد / Mercury'], a: 'المريخ / Mars' }
  ]},
  { id: 'emoji', icon: '🎬', ar: 'خمّني الفيلم من الإيموجي', en: 'Emoji Movie Guess', rounds: [
    { q: '🎈🏠👴👦', opts: ['Up', 'Soul', 'Coco', 'Brave'], a: 'Up' },
    { q: '🎸💀🌺', opts: ['Moana', 'Coco', 'Encanto', 'Luca'], a: 'Coco' },
    { q: '🤖🌲🦆', opts: ['The Wild Robot', 'WALL-E', 'Big Hero 6', 'Cars'], a: 'The Wild Robot' },
    { q: '🧠😭😊😡', opts: ['Inside Out', 'Turning Red', 'Zootopia', 'Frozen'], a: 'Inside Out' }
  ]},
  { id: 'word', icon: '💡', ar: 'اربطي الكلمة بالأقرب', en: 'Word Link', rounds: [
    { q: 'قهوة : كوب :: شاي : …', en: 'Coffee : Cup :: Soup : …', opts: ['طبق / Bowl', 'كتاب / Book', 'قلم / Pen', 'وسادة / Pillow'], a: 'طبق / Bowl' },
    { q: 'نهار : شمس :: ليل : …', en: 'Day : Sun :: Night : …', opts: ['قمر / Moon', 'شجرة / Tree', 'بحر / Sea', 'زهرة / Flower'], a: 'قمر / Moon' },
    { q: 'ريشة : رسام :: نوتة : …', en: 'Brush : Painter :: Note : …', opts: ['موسيقي / Musician', 'خباز / Baker', 'نجار / Carpenter', 'بحار / Sailor'], a: 'موسيقي / Musician' }
  ]}
];

/** @param {HTMLElement} container @param {any} ctx */
export async function renderPlayStudio(container, ctx) {
  const ar = ctx.lang === 'ar';
  const { esc, state } = ctx;
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const entState = state.entertainmentState ??= { watchlist: [], watched: [] };
  entState.watchlist ??= []; entState.watched ??= [];

  const picked = ctx.initialId || '';
  let activeTab = 'library';
  let kindFilter = ['cartoon', 'movie', 'anime', 'book'].includes(picked) ? picked : 'all';
  let ratingFilter = 'all';
  let query = '';
  let onlySaved = false;
  let limit = 20;
  let stopTimer = () => {};

  const root = document.createElement('section');
  root.className = 'bd-play-v10';
  root.dir = ar ? 'rtl' : 'ltr';
  root.innerHTML = `${styles}<nav class="pl-tabs" role="tablist">
    <button type="button" class="btn sm" role="tab" data-pl-tab="library" aria-pressed="true">${esc(t('أفلام وكرتون وأنمي (100)', 'Movies, Cartoons & Anime (100)'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-pl-tab="games" aria-pressed="false">${esc(t('ألعاب سريعة (8)', 'Quick Games (8)'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-pl-tab="five" aria-pressed="false">${esc(t('استراحة 5 د وهوايات', '5-Min Break & Hobbies'))}</button>
  </nav><div class="space-stack" id="plPanel"></div>`;
  container.replaceChildren(root);
  const panel = /** @type {HTMLElement} */ (root.querySelector('#plPanel'));

  function setTab(tab) {
    stopTimer(); stopTimer = () => {}; activeTab = tab;
    root.querySelectorAll('[data-pl-tab]').forEach(b => {
      const on = /** @type {HTMLElement} */ (b).dataset.plTab === tab;
      b.className = on ? 'btn sm' : 'btn soft sm'; b.setAttribute('aria-pressed', String(on));
    });
    if (tab === 'library') void drawLibrary();
    else if (tab === 'games') drawGames();
    else void drawFiveMin();
  }
  root.querySelectorAll('[data-pl-tab]').forEach(b => b.addEventListener('click', () => setTab(/** @type {HTMLElement} */ (b).dataset.plTab || 'library')));

  async function drawLibrary() {
    panel.innerHTML = `<p class="tiny muted">${esc(t('جارٍ تحميل المكتبة…', 'Loading library…'))}</p>`;
    const items = await loadEntertainment();
    if (!panel.isConnected || activeTab !== 'library') return;
    const countKind = k => items.filter(x => x.kind === k).length;
    const kindLabels = {
      all: t(`الكل (${items.length})`, `All (${items.length})`),
      cartoon: t(`كرتون حديث (${countKind('cartoon')})`, `Modern Cartoons (${countKind('cartoon')})`),
      movie: t(`أفلام ملهمة (${countKind('movie')})`, `Inspiring Movies (${countKind('movie')})`),
      anime: t(`أنمي عالمي (${countKind('anime')})`, `Global Anime (${countKind('anime')})`),
      book: t(`كتب ملهمة (${countKind('book')})`, `Books (${countKind('book')})`)
    };

    const drawGrid = () => {
      const q = query.trim().toLowerCase();
      let list = items.filter(it => {
        if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
        if (ratingFilter !== 'all' && it.rating !== ratingFilter) return false;
        if (onlySaved && !entState.watchlist.includes(it.id)) return false;
        if (q && !`${it.title?.ar} ${it.title?.en} ${it.summary?.ar} ${it.summary?.en} ${it.genre}`.toLowerCase().includes(q)) return false;
        return true;
      });
      if (picked && !['cartoon', 'movie', 'anime', 'book'].includes(picked)) {
        list = [...list].sort((a, b) => Number(b.id === picked) - Number(a.id === picked));
      }
      const gridHost = /** @type {HTMLElement} */ (panel.querySelector('#plGridHost'));
      gridHost.innerHTML = `<p class="tiny muted">${list.length} ${esc(t('عنوان متاح', 'titles available'))}</p>
        <div class="pl-grid">${list.slice(0, limit).map(it => {
          const saved = entState.watchlist.includes(it.id);
          const seen = entState.watched.includes(it.id);
          const trUrl = it.trailer?.verified && /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(it.trailer.url) ? it.trailer.url : '';
          const trDur = it.trailer?.durationLabel ? ` (${esc(it.trailer.durationLabel)})` : '';
          const heading = ar ? `<b dir="ltr" style="display:block;font-size:.82rem;color:var(--primary-strong)">${esc(it.title?.en || '')}</b>${esc(it.title?.ar || '')}` : esc(it.title?.en || '');
          const sumTxt = String(it.summary?.[ar ? 'ar' : 'en'] || '');
          return `<article class="pl-card ${picked === it.id ? 'pl-picked' : ''}" data-ent-id="${esc(it.id)}">
            ${it.poster ? `<img class="pl-poster" src="./${esc(it.poster)}" alt="${esc(it.title?.en || '')}" width="300" height="440" loading="lazy" decoding="async">` : ''}
            <div class="pl-body">
              <div class="pl-meta"><span>${it.year || ''} · ${esc(it.rating || '')}</span><span>${it.runtimeMin ? it.runtimeMin + (ar ? ' د' : 'm') : (it.pages ? it.pages + (ar ? ' ص' : 'p') : '')}</span></div>
              <h3>${heading}</h3>
              <details${picked === it.id ? ' open' : ''}><summary class="tiny" style="color:var(--primary-strong);font-weight:600;cursor:pointer">${esc(t('القصة الكاملة والشرح', 'Full Story & Overview'))}</summary><p class="pl-summary" style="margin-top:6px">${esc(sumTxt)}</p></details>
              <p class="pl-summary" style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(sumTxt)}</p>
              ${trUrl ? `<a class="btn sm" href="${esc(trUrl)}" target="_blank" rel="noopener noreferrer">▶ ${esc(t('الإعلان الرسمي', 'Official Trailer'))}${trDur}</a>` : ''}
              <div class="pl-actions">
                <button type="button" class="btn ${saved ? '' : 'soft'} sm" data-pl-save="${esc(it.id)}">${saved ? '✓ ' + t('بقائمتي', 'Saved') : '+ ' + t('قائمتي', 'Save')}</button>
                <button type="button" class="btn ${seen ? '' : 'soft'} sm" data-pl-seen="${esc(it.id)}">${seen ? '✓ ' + t('شاهدته', 'Seen') : t('تمت المشاهدة', 'Mark Seen')}</button>
              </div>
            </div>
          </article>`;
        }).join('')}</div>
        ${list.length > limit ? `<button type="button" class="btn soft" id="plMoreBtn" style="width:100%;margin-top:10px">${esc(t(`عرض المزيد (${list.length - limit})`, `Show more (${list.length - limit})`))}</button>` : ''}`;

      gridHost.querySelector('#plMoreBtn')?.addEventListener('click', () => { limit += 20; drawGrid(); });
      gridHost.querySelectorAll('[data-pl-save]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.plSave || '';
        const i = entState.watchlist.indexOf(id); if (i >= 0) entState.watchlist.splice(i, 1); else entState.watchlist.push(id);
        ctx.saveNow(false); drawGrid();
      }));
      gridHost.querySelectorAll('[data-pl-seen]').forEach(b => b.addEventListener('click', () => {
        const id = /** @type {HTMLElement} */ (b).dataset.plSeen || '';
        const i = entState.watched.indexOf(id); if (i >= 0) entState.watched.splice(i, 1); else entState.watched.push(id);
        ctx.saveNow(false); drawGrid();
      }));
    };

    panel.innerHTML = `<input class="inp" type="search" id="plSearchIn" value="${esc(query)}" placeholder="${esc(t('ابحثي بالاسم العربي أو الإنجليزي…', 'Search titles or themes…'))}">
      <div class="pl-filters">${Object.entries(kindLabels).map(([k, lbl]) => `<button type="button" class="pill btn-pill" data-pl-kind="${k}" aria-pressed="${kindFilter === k}">${esc(lbl)}</button>`).join('')}</div>
      <div class="pl-filters">
        ${['all', 'G', 'PG', 'PG-13'].map(r => `<button type="button" class="tab" data-pl-rate="${r}" aria-pressed="${ratingFilter === r}">${esc(r === 'all' ? t('كل التصنيفات', 'All ratings') : r)}</button>`).join('')}
        <button type="button" class="tab" id="plSavedBtn" aria-pressed="${onlySaved}">${esc(t('قائمتي فقط', 'My list'))}</button>
      </div><div id="plGridHost"></div>`;
    panel.querySelector('#plSearchIn')?.addEventListener('input', e => { query = /** @type {HTMLInputElement} */ (e.target).value; limit = 20; drawGrid(); });
    panel.querySelectorAll('[data-pl-kind]').forEach(b => b.addEventListener('click', () => { kindFilter = /** @type {HTMLElement} */ (b).dataset.plKind || 'all'; limit = 20; panel.querySelectorAll('[data-pl-kind]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawGrid(); }));
    panel.querySelectorAll('[data-pl-rate]').forEach(b => b.addEventListener('click', () => { ratingFilter = /** @type {HTMLElement} */ (b).dataset.plRate || 'all'; limit = 20; panel.querySelectorAll('[data-pl-rate]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawGrid(); }));
    panel.querySelector('#plSavedBtn')?.addEventListener('click', e => { onlySaved = !onlySaved; /** @type {HTMLElement} */ (e.currentTarget).setAttribute('aria-pressed', String(onlySaved)); drawGrid(); });
    drawGrid();
  }

  function drawGames() {
    panel.innerHTML = `<div id="plGameArea"></div>
      <div class="pl-grid">
        ${QUIZ_GAMES.map(g => `<article class="card" style="display:grid;gap:8px;text-align:center"><div style="font-size:2rem">${g.icon}</div><h3>${esc(ar ? g.ar : g.en)}</h3><button type="button" class="btn sm" data-play-game="${g.id}">${esc(t('ابدئي', 'Play'))}</button></article>`).join('')}
        <article class="card" style="display:grid;gap:8px;text-align:center"><div style="font-size:2rem">🃏</div><h3>${esc(t('بطاقات الذاكرة', 'Memory Flip'))}</h3><button type="button" class="btn sm" data-play-game="memory">${esc(t('ابدئي', 'Play'))}</button></article>
        <article class="card" style="display:grid;gap:8px;text-align:center"><div style="font-size:2rem">🎨</div><h3>${esc(t('تطابق الألوان السريع', 'Color Match Rush'))}</h3><button type="button" class="btn sm" data-play-game="colormatch">${esc(t('ابدئي', 'Play'))}</button></article>
      </div>`;
    const area = /** @type {HTMLElement} */ (panel.querySelector('#plGameArea'));

    panel.querySelectorAll('[data-play-game]').forEach(b => b.addEventListener('click', () => {
      const id = /** @type {HTMLElement} */ (b).dataset.playGame || '';
      if (id === 'memory') {
        const syms = ['🌸', '🦋', '🌙', '🍵', '🎨', '📚', '🌸', '🦋', '🌙', '🍵', '🎨', '📚'].sort(() => Math.random() - 0.5);
        let open = [], matched = new Set(), moves = 0;
        const paint = () => {
          area.innerHTML = `<section class="card"><div class="card-h"><h3>🃏 ${esc(t('بطاقات الذاكرة', 'Memory Flip'))}</h3><span class="tiny">${moves} ${esc(t('محاولة', 'moves'))}</span></div>
            <div class="pl-mem-grid">${syms.map((s, i) => `<button type="button" class="pl-mem-card" data-mc="${i}">${open.includes(i) || matched.has(i) ? s : '✦'}</button>`).join('')}</div>
            ${matched.size === syms.length ? `<p style="text-align:center;margin-top:8px"><b>${esc(t('🎉 ممتازة! وجدتِ كل الأزواج!', '🎉 Matched all pairs!'))}</b></p>` : ''}</section>`;
          area.querySelectorAll('[data-mc]').forEach(cb => cb.addEventListener('click', () => {
            const i = Number(/** @type {HTMLElement} */ (cb).dataset.mc);
            if (open.length >= 2 || open.includes(i) || matched.has(i)) return;
            open.push(i); paint();
            if (open.length === 2) {
              moves++;
              if (syms[open[0]] === syms[open[1]]) { matched.add(open[0]); matched.add(open[1]); open = []; paint(); }
              else setTimeout(() => { open = []; paint(); }, 550);
            }
          }));
        };
        paint(); return;
      }
      if (id === 'colormatch') {
        const colors = [{ ar: 'وردي', en: 'Pink', hex: '#E883A3' }, { ar: 'أخضر', en: 'Green', hex: '#6BA368' }, { ar: 'أزرق', en: 'Blue', hex: '#4F86C6' }, { ar: 'ذهبي', en: 'Gold', hex: '#D9A441' }];
        let round = 0, score = 0;
        const drawR = () => {
          if (round >= 6) { area.innerHTML = `<section class="card" style="text-align:center"><h3>🎨 ${score}/6</h3><p>${esc(t('تركيز رائع!', 'Sharp focus!'))}</p></section>`; return; }
          const word = colors[Math.floor(Math.random() * colors.length)];
          const ink = colors[Math.floor(Math.random() * colors.length)];
          area.innerHTML = `<section class="card" style="text-align:center"><p class="tiny">${round + 1}/6 · ${esc(t('اختاري لون الخط وليس الكلمة:', 'Tap the INK color, not the word:'))}</p>
            <div style="font-size:2.1rem;font-weight:900;color:${ink.hex};margin:10px 0">${esc(ar ? word.ar : word.en)}</div>
            <div class="pl-game-opts">${colors.map(c => `<button type="button" class="pl-game-opt" data-cm="${c.hex}">${esc(ar ? c.ar : c.en)}</button>`).join('')}</div></section>`;
          area.querySelectorAll('[data-cm]').forEach(cb => cb.addEventListener('click', () => { if (/** @type {HTMLElement} */ (cb).dataset.cm === ink.hex) score++; round++; drawR(); }));
        };
        drawR(); return;
      }
      const g = QUIZ_GAMES.find(x => x.id === id); if (!g) return;
      let idx = 0, score = 0;
      const drawRound = (fb = '') => {
        if (idx >= g.rounds.length) {
          area.innerHTML = `<section class="card" style="text-align:center"><h3>${g.icon} ${esc(ar ? g.ar : g.en)}</h3><p><b>${score} / ${g.rounds.length}</b> ${esc(t('أحسنتِ!', 'Lovely!'))}</p></section>`;
          return;
        }
        const r = g.rounds[idx];
        area.innerHTML = `<section class="card"><div class="card-h"><h3>${g.icon} ${esc(ar ? g.ar : g.en)}</h3><span class="tiny">${idx + 1}/${g.rounds.length} · ${score}</span></div>
          <p style="font-size:1.15rem;font-weight:700;margin:8px 0">${esc(!ar && 'en' in r && r.en ? r.en : r.q)}</p>
          ${fb ? `<p class="tiny" role="status">${esc(fb)}</p>` : ''}
          <div class="pl-game-opts">${r.opts.map(opt => `<button type="button" class="pl-game-opt" data-opt="${esc(opt)}">${esc(opt)}</button>`).join('')}</div></section>`;
        area.querySelectorAll('[data-opt]').forEach(ob => ob.addEventListener('click', () => {
          const ok = /** @type {HTMLElement} */ (ob).dataset.opt === r.a; if (ok) score++; idx++;
          drawRound(ok ? t('✓ إجابة صحيحة!', '✓ Correct!') : t(`الإجابة: ${r.a}`, `Answer: ${r.a}`));
        }));
      };
      drawRound();
    }));
  }

  async function drawFiveMin() {
    const activities = await loadPlayPack().catch(() => []);
    if (!panel.isConnected || activeTab !== 'five') return;
    let timer = 0; const stop = () => { window.clearInterval(timer); timer = 0; }; stopTimer = stop;
    panel.innerHTML = `<section class="card" style="display:grid;gap:10px;text-align:center"><div id="plFivePick"></div>
      <div class="btn-row-wrap" style="justify-content:center">
        <button type="button" class="btn soft sm" id="plSwapBtn">${esc(t('فكرة أخرى', 'Swap'))}</button>
        <button type="button" class="btn sm" id="plTimerBtn">${esc(t('مؤقت 5 دقائق', 'Start 5-min timer'))}</button>
        <output id="plClock" role="timer" dir="ltr" style="font-weight:700;color:var(--primary-strong)"></output>
      </div></section>
      <h3>${esc(t('هوايات 5 دقائق', '5-Minute Hobbies'))}</h3>
      <div class="pl-grid">${FIVE_MINUTE_HOBBIES.map(h => `<article class="card" style="display:grid;gap:6px"><h4>${esc(h.title[ar ? 'ar' : 'en'])}</h4><p class="tiny muted">${esc(h.exercise[ar ? 'ar' : 'en'])}</p></article>`).join('')}</div>`;
    const swap = () => {
      stop(); const clock = panel.querySelector('#plClock'); if (clock) clock.textContent = '';
      const item = pickNextMicroActivity(activities, { maxMinutes: 5, recentIds: state.recentActivityIds || [] });
      const box = panel.querySelector('#plFivePick');
      if (box) box.innerHTML = item ? `<h3>${esc(item[ar ? 'ar' : 'en'])}</h3><small class="tiny muted">${item.minutes} ${esc(t('دقائق', 'min'))}</small>` : esc(t('خذي نفسًا عميقًا واسترخي 5 دقائق ♡', 'Take a calm 5-minute breather ♡'));
      if (item) { state.recentActivityIds = [...(state.recentActivityIds || []), item.id].slice(-7); ctx.saveNow(false); }
    };
    panel.querySelector('#plSwapBtn')?.addEventListener('click', swap);
    panel.querySelector('#plTimerBtn')?.addEventListener('click', () => {
      const btn = /** @type {HTMLButtonElement|null} */ (panel.querySelector('#plTimerBtn'));
      const clock = panel.querySelector('#plClock');
      if (timer) { stop(); if (btn) btn.textContent = t('مؤقت 5 دقائق', 'Start 5-min timer'); if (clock) clock.textContent = ''; return; }
      const end = Date.now() + 300000; if (btn) btn.textContent = t('إيقاف', 'Stop');
      const tick = () => {
        if (!clock?.isConnected) { stop(); return; }
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        if (!left) { stop(); if (btn) btn.textContent = t('مؤقت 5 دقائق', 'Start 5-min timer'); clock.textContent = '0:00'; ctx.toast(t('انتهت الدقائق الخمس ♡', 'Five minutes are up ♡')); return; }
        clock.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      };
      timer = window.setInterval(tick, 1000); tick();
    });
    swap();
  }

  setTab('library');
}

/** @param {string} lang */
export async function pickSpotlightPlayCard(lang) {
  const items = await loadEntertainment(); const ar = lang === 'ar';
  if (!items.length) return { id: 'C01', title: ar ? 'مكتبة الأفلام والأنمي' : 'Movies & Anime', subtitle: '', photoSrc: 'images/covers/play.webp', photoAlt: ar ? 'وقتي' : 'Play' };
  const it = items[(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) / 86400000) % items.length];
  return { id: it.id, title: it.title[ar ? 'ar' : 'en'], subtitle: `${it.year} · ${it.rating}`, photoSrc: it.poster || 'images/covers/play.webp', photoAlt: it.title[ar ? 'ar' : 'en'] };
}
