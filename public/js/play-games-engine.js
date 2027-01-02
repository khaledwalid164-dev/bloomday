// @ts-check
// BloomDay v11.0 — Modular 12K Play Games Engine (6 curated 2,000-Q banks + upgraded Memory & Color Match + History)
import { toWesternDigits } from './i18n.js';
export const DIFF_LABELS = Object.freeze({
  ar: ['سهل', 'متوسط', 'صعب', 'بالغ الصعوبة'],
  en: ['Easy', 'Medium', 'Hard', 'Expert']
});
export const TIER_POINTS = Object.freeze([10, 20, 35, 50]);
export const TIER_COLORS = Object.freeze(['#1F9D6B', '#2B7BBB', '#B86B1A', '#C93B52']);
export const GAME_META = Object.freeze([
  { id: 'maths', icon: '➕', kind: 'bank', ar: 'حساب سريع', en: 'Quick Maths' },
  { id: 'odd', icon: '🔎', kind: 'bank', ar: 'المختلف بين الأربعة', en: 'Odd One Out' },
  { id: 'pattern', icon: '✨', kind: 'bank', ar: 'أكملي النمط', en: 'Pattern Maker' },
  { id: 'trivia', icon: '🌍', kind: 'bank', ar: 'معلومات لطيفة', en: 'Cozy Trivia' },
  { id: 'emoji', icon: '🎬', kind: 'bank', ar: 'خمّني من الإيموجي', en: 'Emoji Guess' },
  { id: 'word', icon: '💡', kind: 'bank', ar: 'عالم الكلمات', en: 'Word Link' },
  { id: 'memory', icon: '🃏', kind: 'memory', ar: 'بطاقات الذاكرة', en: 'Memory Flip' },
  { id: 'colormatch', icon: '🎨', kind: 'colormatch', ar: 'تطابق الألوان السريع', en: 'Color Match Rush' }
]);

const ENGINE_CSS = `<style>
.bd-ge{display:grid;gap:12px;color:var(--ink)}
.bd-ge .ge-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.bd-ge .ge-between{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center}
.bd-ge .ge-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,156px),1fr));gap:10px}
.bd-ge .ge-card{background:var(--surface-2);border:1px solid var(--line);border-radius:18px;padding:12px;display:grid;gap:8px;box-shadow:var(--shadow-sm);min-width:0}
.bd-ge .ge-gcard{text-align:center;cursor:pointer;transition:transform .12s ease,border-color .12s ease}
.bd-ge .ge-gcard:hover{transform:translateY(-2px);border-color:var(--primary-strong)}
.bd-ge .ge-badge{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;font-size:.72rem;font-weight:700;color:#fff;white-space:nowrap}
.bd-ge .ge-chip{min-height:34px;padding:4px 10px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font:inherit;font-size:.78rem;font-weight:600;cursor:pointer}
.bd-ge .ge-chip[aria-pressed="true"]{background:var(--primary-strong);color:#fff;border-color:var(--primary-strong)}
.bd-ge .ge-prog{height:8px;border-radius:999px;background:var(--blush);overflow:hidden}
.bd-ge .ge-prog>i{display:block;height:100%;background:var(--primary-strong);transition:width .2s ease}
.bd-ge .ge-q{font-size:1.18rem;font-weight:800;line-height:1.5;margin:6px 0;text-align:center;word-break:break-word}
.bd-ge .ge-opts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:6px}
.bd-ge .ge-opt{min-height:48px;padding:10px 12px;border-radius:14px;border:2px solid var(--line);background:var(--surface-2);color:var(--ink);font:inherit;font-weight:700;cursor:pointer;transition:transform .08s,background .15s,border-color .15s;word-break:break-word}
.bd-ge .ge-opt:active:not(:disabled){transform:scale(.98)}
.bd-ge .ge-opt.is-ok{background:rgba(31,157,107,.16);border-color:#1F9D6B;color:var(--ink)}
.bd-ge .ge-opt.is-bad{background:rgba(214,69,69,.16);border-color:#D64545;color:var(--ink)}
.bd-ge .ge-opt:disabled{cursor:default;opacity:.96}
.bd-ge .ge-exp{border-radius:14px;padding:10px 12px;font-size:.86rem;line-height:1.55;border:1px solid var(--line);background:var(--blush)}
.bd-ge .ge-exp.is-ok{border-color:#1F9D6B;background:rgba(31,157,107,.11)}
.bd-ge .ge-exp.is-bad{border-color:#D64545;background:rgba(214,69,69,.11)}
.bd-ge .ge-tier-box{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.bd-ge .ge-step{display:grid;gap:4px;padding:8px 10px;border-radius:14px;border:1px solid var(--line);background:var(--blush)}
.bd-ge .ge-step input{width:64px;text-align:center;font:inherit;font-weight:700;padding:4px;border-radius:10px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink)}
.bd-ge .ge-mem{display:grid;gap:7px;margin-top:8px}
.bd-ge .ge-mcard{aspect-ratio:1;border-radius:13px;border:2px solid var(--line);background:var(--blush);font-size:1.35rem;cursor:pointer;display:grid;place-items:center;transition:transform .12s,background .15s}
.bd-ge .ge-mcard.is-open{background:var(--surface-2);border-color:var(--primary-strong)}
.bd-ge .ge-mcard.is-done{background:rgba(31,157,107,.16);border-color:#1F9D6B}
.bd-ge .ge-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:8px}
.bd-ge .ge-kpi>div{background:var(--blush);border-radius:14px;padding:9px;text-align:center}
.bd-ge .ge-missed{display:grid;gap:6px;margin-top:8px}
.bd-ge .ge-miss-item{border-radius:12px;padding:8px 10px;background:rgba(214,69,69,.07);border:1px solid rgba(214,69,69,.28);font-size:.82rem;line-height:1.5}
@media(max-width:460px){.bd-ge .ge-opts,.bd-ge .ge-tier-box{grid-template-columns:1fr}}
</style>`;

/** @typedef {[number,string,string,string[],string[],number,string,string]} GameTuple */
/** @typedef {{schema?:string,type:string,total:number,diffLabels?:{ar:string[],en:string[]},items:GameTuple[]}} GameBank */
/** @typedef {{id:string,ts:string,type:string,score:number,maxScore:number,correct:number,total:number,accuracy:number,mix:number[],missed:{q:string,chosen:string,answer:string,exp:string}[]}} GameSessionRecord */

/** @type {Map<string, Promise<GameBank|null>>} */
const bankCache = new Map();

/** @param {unknown} v */
const fallbackEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

/** @param {string} type @param {typeof fetch} [fetchImpl] @returns {Promise<GameBank|null>} */
export function loadGameBank(type, fetchImpl = fetch) {
  if (!/^[a-z]+$/.test(type)) return Promise.resolve(null);
  const hit = bankCache.get(type);
  if (hit) return hit;
  const p = fetchImpl(`./data/games/${type}.json`)
    .then(r => (r.ok ? r.json() : null))
    .then(j => (j && Array.isArray(j.items) && j.items.length ? /** @type {GameBank} */ (j) : null))
    .catch(() => null)
    .then(res => { if (!res) bankCache.delete(type); return res; });
  bankCache.set(type, p);
  return p;
}

/** @template T @param {T[]} arr @returns {T[]} */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** @param {string} s */
const isLtrText = s => !/[\u0600-\u06FF]/.test(s) && /[\d=+\-×÷·:?!A-Za-z√π]/.test(s);

/** @param {GameBank} bank @param {{mode?:'random'|'custom',count?:number,mix?:number[]}} [opts] */
export function selectSessionQuestions(bank, opts = {}) {
  /** @type {GameTuple[][]} */
  const buckets = [[], [], [], []];
  for (const it of bank.items) {
    const d = Math.max(0, Math.min(3, Number(it[0]) | 0));
    buckets[d].push(it);
  }
  /** @type {GameTuple[]} */
  let picked = [];
  const usedMix = [0, 0, 0, 0];
  if (opts.mode === 'custom' && Array.isArray(opts.mix)) {
    const want = [0, 1, 2, 3].map(i => Math.max(0, Math.min(50, Math.floor(Number(opts.mix?.[i]) || 0))));
    let budget = 50;
    for (let d = 0; d < 4; d++) {
      const take = Math.min(want[d], buckets[d].length, budget);
      if (take > 0) { picked.push(...shuffle(buckets[d]).slice(0, take)); usedMix[d] = take; budget -= take; }
    }
    picked = shuffle(picked);
  } else {
    const count = Math.max(5, Math.min(50, Math.floor(Number(opts.count) || 10)));
    picked = shuffle(bank.items).slice(0, Math.min(count, bank.items.length));
    for (const it of picked) usedMix[Math.max(0, Math.min(3, Number(it[0]) | 0))]++;
  }
  if (!picked.length && bank.items.length) {
    picked = [bank.items[0]];
    usedMix[Math.max(0, Math.min(3, Number(picked[0][0]) | 0))] = 1;
  }
  const maxScore = picked.reduce((s, it) => s + TIER_POINTS[Math.max(0, Math.min(3, Number(it[0]) | 0))], 0);
  return { items: picked, mix: usedMix, maxScore };
}

/** @param {any} state @param {Omit<GameSessionRecord,'id'|'ts'|'accuracy'>} entry @returns {GameSessionRecord} */
export function recordGameSession(state, entry) {
  const list = Array.isArray(state.gameHistory) ? state.gameHistory : (state.gameHistory = []);
  const total = Math.max(0, Math.floor(Number(entry.total) || 0));
  const correct = Math.max(0, Math.min(total, Math.floor(Number(entry.correct) || 0)));
  const accuracy = total ? Math.round((correct / total) * 100) : 0;
  /** @type {GameSessionRecord} */
  const rec = {
    id: `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    ts: new Date().toISOString(),
    type: String(entry.type || 'maths'),
    score: Math.max(0, Math.floor(Number(entry.score) || 0)),
    maxScore: Math.max(0, Math.floor(Number(entry.maxScore) || 0)),
    correct, total, accuracy,
    mix: Array.isArray(entry.mix) ? entry.mix.slice(0, 4).map(n => Math.max(0, Number(n) | 0)) : [0, 0, 0, 0],
    missed: Array.isArray(entry.missed) ? entry.missed.slice(0, 50).map(m => ({
      q: String(m.q || ''), chosen: String(m.chosen || ''), answer: String(m.answer || ''), exp: String(m.exp || '')
    })) : []
  };
  list.unshift(rec);
  if (list.length > 100) list.length = 100;
  return rec;
}

/** @param {string} iso @param {boolean} ar */
function fmtDate(iso, ar) {
  try { return toWesternDigits(new Date(iso).toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })); }
  catch { return toWesternDigits(String(iso || '').slice(0, 16)); }
}

/** @param {HTMLElement} container @param {any} ctx */
export function mountGamesStudio(container, ctx) {
  const ar = ctx?.lang === 'ar';
  const esc = typeof ctx?.esc === 'function' ? ctx.esc : fallbackEsc;
  const state = ctx?.state ?? {};
  const saveNow = typeof ctx?.saveNow === 'function' ? ctx.saveNow : () => {};
  const t = (/** @type {string} */ a, /** @type {string} */ e) => (ar ? a : e);
  const history = () => /** @type {GameSessionRecord[]} */ (Array.isArray(state.gameHistory) ? state.gameHistory : (state.gameHistory = []));
  const metaOf = (/** @type {string} */ id) => GAME_META.find(g => g.id === id) || GAME_META[0];
  const dLabel = (/** @type {number} */ d) => DIFF_LABELS[ar ? 'ar' : 'en'][d] || '';
  const tierBadge = (/** @type {number} */ d, pts = true) =>
    `<span class="ge-badge" style="background:${TIER_COLORS[d]}">${esc(dLabel(d))}${pts ? ` +${TIER_POINTS[d]}` : ''}</span>`;

  let cleanup = () => {};
  let subTab = 'games';
  let histFilter = 'all';
  let clearArmed = false;
  const lastCfg = { mode: /** @type {'random'|'custom'} */ ('random'), count: 10, mix: [3, 3, 2, 2], memSize: '4x4', memSpeed: 'normal', cmRounds: 15, cmSpeed: 'balanced' };

  const root = document.createElement('div');
  root.className = 'bd-ge';
  root.dir = ar ? 'rtl' : 'ltr';
  root.innerHTML = `${ENGINE_CSS}<div class="ge-row" role="tablist">
    <button type="button" class="btn sm" role="tab" data-ge-tab="games" aria-selected="true">🎮 ${esc(t('الألعاب (8)', 'Games (8)'))}</button>
    <button type="button" class="btn soft sm" role="tab" data-ge-tab="history" aria-selected="false" id="geHistTab">📜 ${esc(t('سجل تاريخ اللعب', 'Play History'))} (${history().length})</button>
  </div><div id="geBody"></div>`;
  container.replaceChildren(root);
  const body = /** @type {HTMLElement} */ (root.querySelector('#geBody'));
  const stopActive = () => { cleanup(); cleanup = () => {}; };
  const refreshHistBadge = () => {
    const b = root.querySelector('#geHistTab');
    if (b) b.textContent = `📜 ${t('سجل تاريخ اللعب', 'Play History')} (${history().length})`;
  };

  /** @param {string} tab */
  function setSubTab(tab) {
    stopActive(); subTab = tab; clearArmed = false;
    root.querySelectorAll('[data-ge-tab]').forEach(el => {
      const on = /** @type {HTMLElement} */ (el).dataset.geTab === tab;
      el.className = on ? 'btn sm' : 'btn soft sm';
      el.setAttribute('aria-selected', String(on));
    });
    if (tab === 'history') drawHistory(); else drawCatalog();
  }
  root.querySelectorAll('[data-ge-tab]').forEach(el => el.addEventListener('click', () => setSubTab(/** @type {HTMLElement} */ (el).dataset.geTab || 'games')));

  function drawCatalog() {
    stopActive(); refreshHistBadge();
    const h = history();
    body.innerHTML = `<div class="ge-grid">${GAME_META.map(g => {
      const runs = h.filter(r => r.type === g.id);
      const best = runs.length ? Math.max(...runs.map(r => r.accuracy)) : null;
      const bankTxt = g.kind === 'bank' ? t('2,000 سؤال · 4 مستويات', '2,000 Qs · 4 tiers')
        : g.id === 'memory' ? t('3 مقاسات · 3 سرعات', '3 grids · 3 speeds') : t('10–30 جولة · 3 سرعات', '10–30 rounds · 3 speeds');
      return `<article class="ge-card ge-gcard" data-open-g="${g.id}" role="button" tabindex="0">
        <div style="font-size:1.95rem">${g.icon}</div>
        <h4 style="margin:0;font-size:.95rem">${esc(ar ? g.ar : g.en)}</h4>
        <span class="tiny muted">${esc(bankTxt)}</span>
        ${best !== null ? `<span class="tiny" style="color:#1F9D6B;font-weight:700">${esc(t('أفضل دقة:', 'Best:'))} ${best}% (${runs.length})</span>` : ''}
        <button type="button" class="btn sm">${esc(t('تخصيص وبدء', 'Configure & Play'))}</button>
      </article>`;
    }).join('')}</div>`;
    body.querySelectorAll('[data-open-g]').forEach(el => {
      const open = () => {
        const id = /** @type {HTMLElement} */ (el).dataset.openG || 'maths';
        if (id === 'memory') drawMemorySetup();
        else if (id === 'colormatch') drawColorSetup();
        else void drawBankSetup(id);
      };
      el.addEventListener('click', open);
      el.addEventListener('keydown', e => {
        const ke = /** @type {KeyboardEvent} */ (e);
        if (ke.key === 'Enter' || ke.key === ' ') { e.preventDefault(); open(); }
      });
    });
  }

  /** @param {string} type */
  async function drawBankSetup(type) {
    stopActive();
    const meta = metaOf(type);
    body.innerHTML = `<section class="ge-card"><p class="tiny muted" style="text-align:center">${esc(t('جارٍ تحميل بنك الأسئلة…', 'Loading question bank…'))}</p></section>`;
    const bank = await loadGameBank(type);
    if (!body.isConnected || subTab !== 'games') return;
    if (!bank) {
      body.innerHTML = `<section class="ge-card" style="text-align:center"><h4>${meta.icon} ${esc(ar ? meta.ar : meta.en)}</h4>
        <p class="tiny muted">${esc(t('تعذّر تحميل بنك الأسئلة حالياً.', 'Could not load question bank right now.'))}</p>
        <div class="ge-row" style="justify-content:center"><button type="button" class="btn sm" id="geRetry">${esc(t('إعادة المحاولة', 'Retry'))}</button>
        <button type="button" class="btn soft sm" id="geBack">${esc(t('عودة', 'Back'))}</button></div></section>`;
      body.querySelector('#geRetry')?.addEventListener('click', () => void drawBankSetup(type));
      body.querySelector('#geBack')?.addEventListener('click', drawCatalog);
      return;
    }
    const counts = [0, 0, 0, 0];
    for (const it of bank.items) counts[Math.max(0, Math.min(3, Number(it[0]) | 0))]++;
    const renderSetup = () => {
      const mixTotal = lastCfg.mix.reduce((a, b) => a + b, 0);
      const maxPts = lastCfg.mix.reduce((s, n, i) => s + n * TIER_POINTS[i], 0);
      body.innerHTML = `<section class="ge-card">
        <div class="ge-between"><h3 style="margin:0">${meta.icon} ${esc(ar ? meta.ar : meta.en)}</h3>
          <button type="button" class="btn soft sm" id="geBack">${esc(t('← الألعاب', '← Games'))}</button></div>
        <p class="tiny muted" style="margin:0">${esc(t(`البنك يحتوي ${bank.items.length} سؤال فريد (${counts.join(' / ')}).`, `Bank holds ${bank.items.length} unique Qs (${counts.join(' / ')}).`))}</p>
        <div class="ge-row">
          <button type="button" class="ge-chip" data-mode="random" aria-pressed="${lastCfg.mode === 'random'}">${esc(t('عشوائي', 'Random'))}</button>
          <button type="button" class="ge-chip" data-mode="custom" aria-pressed="${lastCfg.mode === 'custom'}">${esc(t('توزيع مخصّص', 'Custom Mix'))}</button>
        </div>
        ${lastCfg.mode === 'random' ? `<div style="display:grid;gap:8px">
          <label class="ge-between"><span>${esc(t('عدد الأسئلة (5–50):', 'Questions (5–50):'))}</span><strong id="geCntVal">${lastCfg.count}</strong></label>
          <input type="range" id="geCntRange" min="5" max="50" step="1" value="${lastCfg.count}">
          <div class="ge-row">${[5, 10, 20, 30, 50].map(n => `<button type="button" class="ge-chip" data-qcnt="${n}" aria-pressed="${lastCfg.count === n}">${n}</button>`).join('')}</div>
        </div>` : `<div style="display:grid;gap:8px">
          <div class="ge-row">
            <button type="button" class="ge-chip" data-preset="3,3,2,2">${esc(t('متوازن (10)', 'Balanced (10)'))}</button>
            <button type="button" class="ge-chip" data-preset="2,5,5,3">${esc(t('تحدي (15)', 'Challenge (15)'))}</button>
            <button type="button" class="ge-chip" data-preset="5,10,10,5">${esc(t('ماراثون (30)', 'Marathon (30)'))}</button>
            <button type="button" class="ge-chip" data-preset="0,0,5,5">${esc(t('خبير (10)', 'Expert (10)'))}</button>
          </div>
          <div class="ge-tier-box">${[0, 1, 2, 3].map(d => `<div class="ge-step">
            <div class="ge-between">${tierBadge(d)}<span class="tiny muted">${counts[d]}</span></div>
            <div class="ge-between"><button type="button" class="btn soft sm" data-step="${d}:-1">−</button>
              <input type="number" min="0" max="50" data-mix="${d}" value="${lastCfg.mix[d]}" aria-label="${esc(dLabel(d))}">
              <button type="button" class="btn soft sm" data-step="${d}:1">+</button></div></div>`).join('')}</div>
          <div class="ge-between tiny"><span id="geMixSum">${esc(t(`المجموع: ${mixTotal} / 50`, `Total: ${mixTotal} / 50`))}</span>
            <strong id="geMixPts">${esc(t(`الحد الأقصى: ${maxPts} نقطة`, `Max Score: ${maxPts} pts`))}</strong></div>
        </div>`}
        <div class="tiny muted">${esc(t('النقاط: سهل +10 · متوسط +20 · صعب +35 · بالغ الصعوبة +50 · خطأ 0', 'Points: Easy +10 · Med +20 · Hard +35 · Expert +50 · Wrong 0'))}</div>
        <button type="button" class="btn" id="geStart" ${lastCfg.mode === 'custom' && mixTotal === 0 ? 'disabled' : ''}>▶ ${esc(t('ابدئي الجلسة', 'Start Session'))}</button>
      </section>`;
      body.querySelector('#geBack')?.addEventListener('click', drawCatalog);
      body.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
        lastCfg.mode = /** @type {any} */ (/** @type {HTMLElement} */ (b).dataset.mode); renderSetup();
      }));
      body.querySelector('#geCntRange')?.addEventListener('input', e => {
        lastCfg.count = Number(/** @type {HTMLInputElement} */ (e.target).value);
        const out = body.querySelector('#geCntVal'); if (out) out.textContent = String(lastCfg.count);
      });
      body.querySelectorAll('[data-qcnt]').forEach(b => b.addEventListener('click', () => {
        lastCfg.count = Number(/** @type {HTMLElement} */ (b).dataset.qcnt); renderSetup();
      }));
      body.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
        lastCfg.mix = String(/** @type {HTMLElement} */ (b).dataset.preset).split(',').map(Number); renderSetup();
      }));
      const syncMix = () => {
        const sum = lastCfg.mix.reduce((a, b) => a + b, 0);
        const pts = lastCfg.mix.reduce((s, n, i) => s + n * TIER_POINTS[i], 0);
        const sEl = body.querySelector('#geMixSum'); const pEl = body.querySelector('#geMixPts'); const st = /** @type {HTMLButtonElement|null} */ (body.querySelector('#geStart'));
        if (sEl) sEl.textContent = t(`المجموع: ${sum} / 50`, `Total: ${sum} / 50`);
        if (pEl) pEl.textContent = t(`الحد الأقصى: ${pts} نقطة`, `Max Score: ${pts} pts`);
        if (st) st.disabled = sum < 1 || sum > 50;
      };
      body.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
        const [d, delta] = String(/** @type {HTMLElement} */ (b).dataset.step).split(':').map(Number);
        const curSum = lastCfg.mix.reduce((a, c) => a + c, 0);
        const next = Math.max(0, Math.min(counts[d], lastCfg.mix[d] + delta));
        if (delta > 0 && curSum >= 50) return;
        lastCfg.mix[d] = next;
        const inp = /** @type {HTMLInputElement|null} */ (body.querySelector(`[data-mix="${d}"]`));
        if (inp) inp.value = String(next);
        syncMix();
      }));
      body.querySelectorAll('[data-mix]').forEach(inp => inp.addEventListener('input', () => {
        const d = Number(/** @type {HTMLElement} */ (inp).dataset.mix);
        lastCfg.mix[d] = Math.max(0, Math.min(50, Math.floor(Number(/** @type {HTMLInputElement} */ (inp).value) || 0)));
        syncMix();
      }));
      body.querySelector('#geStart')?.addEventListener('click', () => {
        const session = selectSessionQuestions(bank, { mode: lastCfg.mode, count: lastCfg.count, mix: lastCfg.mix });
        runBankQuiz(type, bank, session);
      });
    };
    renderSetup();
  }

  /** @param {string} type @param {GameBank} bank @param {{items:GameTuple[],mix:number[],maxScore:number}} session */
  function runBankQuiz(type, bank, session) {
    stopActive();
    const meta = metaOf(type);
    const items = session.items;
    let idx = 0, score = 0, correct = 0, streak = 0, locked = false, chosen = -1;
    /** @type {{q:string,chosen:string,answer:string,exp:string}[]} */
    const missed = [];
    const tierHit = [0, 0, 0, 0], tierTot = [0, 0, 0, 0];

    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (!container.isConnected || !body.isConnected) { stopActive(); return; }
      if (!locked && ['1', '2', '3', '4'].includes(e.key)) {
        const btn = /** @type {HTMLButtonElement|null} */ (body.querySelector(`[data-oi="${Number(e.key) - 1}"]`));
        btn?.click();
      } else if (locked && (e.key === 'Enter' || e.key === ' ')) {
        const nxt = /** @type {HTMLButtonElement|null} */ (body.querySelector('#geNext'));
        if (nxt) { e.preventDefault(); nxt.click(); }
      }
    };
    window.addEventListener('keydown', onKey);
    cleanup = () => window.removeEventListener('keydown', onKey);

    const drawQ = () => {
      if (idx >= items.length) {
        stopActive();
        const rec = recordGameSession(state, { type, score, maxScore: session.maxScore, correct, total: items.length, mix: session.mix, missed });
        saveNow(false); refreshHistBadge();
        drawSummary(meta, rec, tierHit, tierTot, () => {
          const again = selectSessionQuestions(bank, { mode: lastCfg.mode, count: lastCfg.count, mix: lastCfg.mix });
          runBankQuiz(type, bank, again);
        });
        return;
      }
      const [diff, qAr, qEn, oAr, oEn, ansIdx, expAr, expEn] = items[idx];
      const q = ar ? qAr : qEn;
      const opts = ar ? oAr : oEn;
      const exp = ar ? expAr : expEn;
      const d = Math.max(0, Math.min(3, Number(diff) | 0));
      const isChoiceRight = (/** @type {number} */ i) => i === ansIdx
        || (opts[i] !== undefined && opts[ansIdx] !== undefined && String(opts[i]).trim().toLowerCase() === String(opts[ansIdx]).trim().toLowerCase());
      const pct = Math.round(((idx + (locked ? 1 : 0)) / items.length) * 100);
      body.innerHTML = `<section class="ge-card">
        <div class="ge-between"><div class="ge-row">${tierBadge(d)}<span class="tiny muted">${idx + 1} / ${items.length}</span></div>
          <div class="ge-row"><strong style="color:var(--primary-strong)">⭐ ${score}</strong>
            ${streak > 1 ? `<span class="tiny">🔥 ${streak}</span>` : ''}
            <button type="button" class="btn soft sm" id="geQuit">${esc(t('إنهاء', 'Exit'))}</button></div></div>
        <div class="ge-prog"><i style="width:${pct}%"></i></div>
        <div class="ge-q" dir="${isLtrText(q) ? 'ltr' : (ar ? 'rtl' : 'ltr')}">${esc(q)}</div>
        <div class="ge-opts">${opts.map((opt, i) => {
          const cls = locked ? (isChoiceRight(i) ? ' is-ok' : (i === chosen ? ' is-bad' : '')) : '';
          return `<button type="button" class="ge-opt${cls}" data-oi="${i}" dir="${isLtrText(opt) ? 'ltr' : (ar ? 'rtl' : 'ltr')}" ${locked ? 'disabled' : ''}>${esc(opt)}</button>`;
        }).join('')}</div>
        ${locked ? (isChoiceRight(chosen)
          ? `<div class="ge-exp is-ok" role="status"><strong>✓ ${esc(t(`إجابة صحيحة! +${TIER_POINTS[d]} نقطة`, `Correct! +${TIER_POINTS[d]} pts`))}</strong>
              <details style="margin-top:6px"><summary style="cursor:pointer;font-weight:700">${esc(t('عرض التفسير', 'Show Explanation'))}</summary><p style="margin:6px 0 0">${esc(exp)}</p></details></div>`
          : `<div class="ge-exp is-bad" role="status"><strong>✕ ${esc(t('التفسير:', 'Explanation:'))}</strong> ${esc(exp)}</div>`) : ''}
        ${locked ? `<button type="button" class="btn" id="geNext">${esc(idx + 1 >= items.length ? t('عرض النتيجة', 'View Results') : t('السؤال التالي ←', 'Next Question →'))}</button>` : ''}
      </section>`;
      body.querySelector('#geQuit')?.addEventListener('click', () => { stopActive(); drawCatalog(); });
      body.querySelectorAll('[data-oi]').forEach(ob => ob.addEventListener('click', () => {
        if (locked) return;
        chosen = Number(/** @type {HTMLElement} */ (ob).dataset.oi);
        locked = true; tierTot[d]++;
        if (isChoiceRight(chosen)) { correct++; tierHit[d]++; streak++; score += TIER_POINTS[d]; }
        else { streak = 0; missed.push({ q, chosen: opts[chosen] ?? '', answer: opts[ansIdx] ?? '', exp }); }
        drawQ();
      }));
      body.querySelector('#geNext')?.addEventListener('click', () => { idx++; locked = false; chosen = -1; drawQ(); });
    };
    drawQ();
  }

  /** @param {{id:string,icon:string,ar:string,en:string}} meta @param {GameSessionRecord} rec @param {number[]} hit @param {number[]} tot @param {()=>void} replay */
  function drawSummary(meta, rec, hit, tot, replay) {
    const tierRows = tot.map((n, d) => (n ? `<span class="ge-badge" style="background:${TIER_COLORS[d]}">${esc(dLabel(d))}: ${hit[d]}/${n}</span>` : '')).filter(Boolean).join(' ');
    body.innerHTML = `<section class="ge-card" style="text-align:center">
      <div style="font-size:2.2rem">${rec.accuracy >= 80 ? '🎉' : rec.accuracy >= 50 ? '✨' : '🌱'}</div>
      <h3 style="margin:0">${meta.icon} ${esc(ar ? meta.ar : meta.en)}</h3>
      <div class="ge-kpi">
        <div><strong style="font-size:1.3rem">${rec.score}</strong><div class="tiny muted">${esc(t(`من ${rec.maxScore}`, `of ${rec.maxScore}`))}</div></div>
        <div><strong style="font-size:1.3rem">${rec.correct}/${rec.total}</strong><div class="tiny muted">${esc(t('إجابات صحيحة', 'Correct'))}</div></div>
        <div><strong style="font-size:1.3rem">${rec.accuracy}%</strong><div class="tiny muted">${esc(t('الدقة', 'Accuracy'))}</div></div>
      </div>
      ${tierRows ? `<div class="ge-row" style="justify-content:center">${tierRows}</div>` : ''}
      <div class="ge-row" style="justify-content:center">
        <button type="button" class="btn sm" id="geAgain">↻ ${esc(t('العب مجدداً', 'Play Again'))}</button>
        <button type="button" class="btn soft sm" id="geGoHist">📜 ${esc(t('سجل تاريخ اللعب', 'Play History'))}</button>
        <button type="button" class="btn soft sm" id="geHome">${esc(t('الألعاب', 'Games'))}</button>
      </div>
      ${rec.missed.length ? `<details style="text-align:${ar ? 'right' : 'left'}" open><summary style="cursor:pointer;font-weight:700">${esc(t(`مراجعة الأخطاء (${rec.missed.length})`, `Review Missed (${rec.missed.length})`))}</summary>
        <div class="ge-missed">${rec.missed.map(m => `<div class="ge-miss-item"><div><b>${esc(m.q)}</b></div>
          <div>${esc(t('إجابتك:', 'Yours:'))} <span style="color:#C93B52">${esc(m.chosen)}</span> · ${esc(t('الصحيحة:', 'Answer:'))} <span style="color:#1F9D6B"><b>${esc(m.answer)}</b></span></div>
          ${m.exp ? `<div class="tiny muted">${esc(m.exp)}</div>` : ''}</div>`).join('')}</div></details>` : ''}
    </section>`;
    body.querySelector('#geAgain')?.addEventListener('click', replay);
    body.querySelector('#geGoHist')?.addEventListener('click', () => setSubTab('history'));
    body.querySelector('#geHome')?.addEventListener('click', drawCatalog);
  }

  function drawMemorySetup() {
    stopActive();
    const sizes = [['4x3', 4, 3, 6], ['4x4', 4, 4, 8], ['6x4', 6, 4, 12]];
    const speeds = [['relaxed', 850, 1, t('هادئ', 'Relaxed')], ['normal', 520, 1.5, t('متوازن', 'Normal')], ['fast', 280, 2, t('سريع', 'Fast')]];
    const render = () => {
      body.innerHTML = `<section class="ge-card"><div class="ge-between"><h3 style="margin:0">🃏 ${esc(t('بطاقات الذاكرة', 'Memory Flip'))}</h3>
        <button type="button" class="btn soft sm" id="geBack">${esc(t('← الألعاب', '← Games'))}</button></div>
        <div class="tiny muted">${esc(t('مقاس الشبكة:', 'Grid Size:'))}</div>
        <div class="ge-row">${sizes.map(([id, c, r, p]) => `<button type="button" class="ge-chip" data-ms="${id}" aria-pressed="${lastCfg.memSize === id}">${c}×${r} (${p} ${esc(t('أزواج', 'pairs'))})</button>`).join('')}</div>
        <div class="tiny muted">${esc(t('السرعة والمستوى:', 'Speed Tier:'))}</div>
        <div class="ge-row">${speeds.map(([id, , , lbl]) => `<button type="button" class="ge-chip" data-sp="${id}" aria-pressed="${lastCfg.memSpeed === id}">${esc(String(lbl))}</button>`).join('')}</div>
        <button type="button" class="btn" id="geStart">▶ ${esc(t('ابدئي', 'Start'))}</button></section>`;
      body.querySelector('#geBack')?.addEventListener('click', drawCatalog);
      body.querySelectorAll('[data-ms]').forEach(b => b.addEventListener('click', () => { lastCfg.memSize = String(/** @type {HTMLElement} */ (b).dataset.ms); render(); }));
      body.querySelectorAll('[data-sp]').forEach(b => b.addEventListener('click', () => { lastCfg.memSpeed = String(/** @type {HTMLElement} */ (b).dataset.sp); render(); }));
      body.querySelector('#geStart')?.addEventListener('click', () => {
        const [, cols, , pairs] = sizes.find(s => s[0] === lastCfg.memSize) || sizes[1];
        const [, delay, mult] = speeds.find(s => s[0] === lastCfg.memSpeed) || speeds[1];
        runMemory(Number(cols), Number(pairs), Number(delay), Number(mult));
      });
    };
    render();
  }

  /** @param {number} cols @param {number} pairs @param {number} delay @param {number} mult */
  function runMemory(cols, pairs, delay, mult) {
    stopActive();
    const pool = ['🌸', '🦋', '🌙', '🍵', '🎨', '📚', '🍓', '🎧', '🌟', '🕊️', '🌻', '🎀', '🧸', '☕', '🪴', '🌈'];
    const deck = shuffle([...pool.slice(0, pairs), ...pool.slice(0, pairs)]);
    /** @type {number[]} */ let open = [];
    const matched = new Set();
    let moves = 0, secs = 0, busy = false, timer = window.setInterval(() => {
      if (!container.isConnected || !body.isConnected) { window.clearInterval(timer); return; }
      secs++; const el = body.querySelector('#geMT'); if (el) el.textContent = `${secs}s`;
    }, 1000);
    cleanup = () => window.clearInterval(timer);
    const paint = () => {
      body.innerHTML = `<section class="ge-card"><div class="ge-between"><h4 style="margin:0">🃏 ${cols}×${Math.round((pairs * 2) / cols)}</h4>
        <div class="ge-row tiny"><span id="geMT">${secs}s</span><span>${moves} ${esc(t('محاولة', 'moves'))}</span><span>${matched.size / 2}/${pairs}</span>
        <button type="button" class="btn soft sm" id="geQuit">${esc(t('إنهاء', 'Exit'))}</button></div></div>
        <div class="ge-mem" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${deck.map((s, i) => {
          const isDone = matched.has(i), isOpen = open.includes(i);
          return `<button type="button" class="ge-mcard${isDone ? ' is-done' : isOpen ? ' is-open' : ''}" data-mc="${i}">${isDone || isOpen ? s : '✦'}</button>`;
        }).join('')}</div></section>`;
      body.querySelector('#geQuit')?.addEventListener('click', () => { stopActive(); drawCatalog(); });
      body.querySelectorAll('[data-mc]').forEach(cb => cb.addEventListener('click', () => {
        const i = Number(/** @type {HTMLElement} */ (cb).dataset.mc);
        if (busy || open.includes(i) || matched.has(i)) return;
        open.push(i); paint();
        if (open.length === 2) {
          moves++;
          if (deck[open[0]] === deck[open[1]]) {
            matched.add(open[0]); matched.add(open[1]); open = []; paint();
            if (matched.size === deck.length) {
              stopActive();
              const maxScore = Math.round(pairs * 30 * mult);
              const penalty = Math.max(0, moves - pairs) * 6;
              const score = Math.max(Math.round(maxScore * 0.3), maxScore - penalty);
              const correctPairs = Math.min(pairs, Math.round((pairs * pairs) / Math.max(pairs, moves)));
              const rec = recordGameSession(state, { type: 'memory', score, maxScore, correct: correctPairs, total: pairs, mix: [cols === 4 && pairs === 6 ? pairs : 0, pairs === 8 ? pairs : 0, pairs === 12 ? pairs : 0, 0], missed: [] });
              saveNow(false); refreshHistBadge();
              drawSummary(metaOf('memory'), rec, [0, 0, 0, 0], [0, 0, 0, 0], () => runMemory(cols, pairs, delay, mult));
            }
          } else { busy = true; window.setTimeout(() => { open = []; busy = false; if (body.isConnected) paint(); }, delay); }
        }
      }));
    };
    paint();
  }

  function drawColorSetup() {
    stopActive();
    const speeds = [['calm', 0, 10, t('هادئ (بدون مؤقت)', 'Calm (no timer)')], ['balanced', 4000, 15, t('متوازن (4 ث/جولة)', 'Balanced (4s/round)')], ['rush', 2400, 22, t('سريع (2.4 ث/جولة)', 'Rush (2.4s/round)')]];
    const render = () => {
      body.innerHTML = `<section class="ge-card"><div class="ge-between"><h3 style="margin:0">🎨 ${esc(t('تطابق الألوان السريع', 'Color Match Rush'))}</h3>
        <button type="button" class="btn soft sm" id="geBack">${esc(t('← الألعاب', '← Games'))}</button></div>
        <div class="tiny muted">${esc(t('عدد الجولات:', 'Rounds:'))}</div>
        <div class="ge-row">${[10, 15, 20, 30].map(r => `<button type="button" class="ge-chip" data-cr="${r}" aria-pressed="${lastCfg.cmRounds === r}">${r}</button>`).join('')}</div>
        <div class="tiny muted">${esc(t('مستوى السرعة:', 'Speed Tier:'))}</div>
        <div class="ge-row">${speeds.map(([id, , , lbl]) => `<button type="button" class="ge-chip" data-cs="${id}" aria-pressed="${lastCfg.cmSpeed === id}">${esc(String(lbl))}</button>`).join('')}</div>
        <button type="button" class="btn" id="geStart">▶ ${esc(t('ابدئي', 'Start'))}</button></section>`;
      body.querySelector('#geBack')?.addEventListener('click', drawCatalog);
      body.querySelectorAll('[data-cr]').forEach(b => b.addEventListener('click', () => { lastCfg.cmRounds = Number(/** @type {HTMLElement} */ (b).dataset.cr); render(); }));
      body.querySelectorAll('[data-cs]').forEach(b => b.addEventListener('click', () => { lastCfg.cmSpeed = String(/** @type {HTMLElement} */ (b).dataset.cs); render(); }));
      body.querySelector('#geStart')?.addEventListener('click', () => {
        const [, ms, pts] = speeds.find(s => s[0] === lastCfg.cmSpeed) || speeds[1];
        runColor(lastCfg.cmRounds, Number(ms), Number(pts));
      });
    };
    render();
  }

  /** @param {number} totalRounds @param {number} roundMs @param {number} pts */
  function runColor(totalRounds, roundMs, pts) {
    stopActive();
    const colors = [{ ar: 'وردي', en: 'Pink', hex: '#D95B87' }, { ar: 'أخضر', en: 'Green', hex: '#2D8A57' }, { ar: 'أزرق', en: 'Blue', hex: '#2E6FBE' }, { ar: 'ذهبي', en: 'Gold', hex: '#B98212' }, { ar: 'بنفسجي', en: 'Purple', hex: '#7A4BC4' }, { ar: 'برتقالي', en: 'Orange', hex: '#D16027' }];
    let r = 0, score = 0, ok = 0, timer = 0, locked = false;
    /** @type {{q:string,chosen:string,answer:string,exp:string}[]} */ const missed = [];
    const clearT = () => { window.clearTimeout(timer); timer = 0; };
    cleanup = clearT;
    const next = () => {
      clearT();
      if (r >= totalRounds) {
        stopActive();
        const rec = recordGameSession(state, { type: 'colormatch', score, maxScore: totalRounds * pts, correct: ok, total: totalRounds, mix: [roundMs === 0 ? totalRounds : 0, roundMs === 4000 ? totalRounds : 0, roundMs === 2400 ? totalRounds : 0, 0], missed });
        saveNow(false); refreshHistBadge();
        drawSummary(metaOf('colormatch'), rec, [0, 0, 0, 0], [0, 0, 0, 0], () => runColor(totalRounds, roundMs, pts));
        return;
      }
      locked = false;
      const pool = shuffle(colors).slice(0, 4);
      const word = pool[Math.floor(Math.random() * 4)];
      const ink = pool[Math.floor(Math.random() * 4)];
      const answer = (/** @type {string} */ pickedHex, timedOut = false) => {
        if (locked) return;
        locked = true; clearT();
        const isOk = !timedOut && pickedHex === ink.hex;
        const chosenObj = colors.find(c => c.hex === pickedHex);
        if (isOk) { ok++; score += pts; }
        else missed.push({ q: `${ar ? word.ar : word.en} (${t('لون الخط', 'ink')})`, chosen: timedOut ? t('انتهى الوقت', 'Time out') : (chosenObj ? (ar ? chosenObj.ar : chosenObj.en) : ''), answer: ar ? ink.ar : ink.en, exp: t(`الكلمة «${word.ar}» لكن لون خطها ${ink.ar}.`, `Word was "${word.en}", ink color was ${ink.en}.`) });
        body.querySelectorAll('[data-cm]').forEach(el => {
          const h = /** @type {HTMLElement} */ (el).dataset.cm;
          if (h === ink.hex) el.classList.add('is-ok');
          else if (h === pickedHex) el.classList.add('is-bad');
          /** @type {HTMLButtonElement} */ (el).disabled = true;
        });
        const fb = body.querySelector('#geCFb');
        if (fb) fb.innerHTML = isOk ? `<div class="ge-exp is-ok">✓ +${pts}</div>` : `<div class="ge-exp is-bad">✕ ${esc(t(`لون الخط الصحيح: ${ink.ar}`, `Correct ink: ${ink.en}`))}</div>`;
        timer = window.setTimeout(() => { if (!container.isConnected || !body.isConnected) { clearT(); return; } r++; next(); }, isOk ? 340 : 950);
      };
      body.innerHTML = `<section class="ge-card" style="text-align:center">
        <div class="ge-between"><span class="tiny muted">${r + 1}/${totalRounds}</span><strong>⭐ ${score}</strong><button type="button" class="btn soft sm" id="geQuit">${esc(t('إنهاء', 'Exit'))}</button></div>
        <div class="ge-prog"><i style="width:${Math.round((r / totalRounds) * 100)}%"></i></div>
        <div class="tiny muted">${esc(t('اختاري لون الخط وليس معنى الكلمة:', 'Tap the INK color, not the word:'))}</div>
        <div style="font-size:2.35rem;font-weight:900;color:${ink.hex};margin:8px 0">${esc(ar ? word.ar : word.en)}</div>
        <div class="ge-opts">${pool.map(c => `<button type="button" class="ge-opt" data-cm="${c.hex}">${esc(ar ? c.ar : c.en)}</button>`).join('')}</div>
        <div id="geCFb"></div></section>`;
      body.querySelector('#geQuit')?.addEventListener('click', () => { stopActive(); drawCatalog(); });
      body.querySelectorAll('[data-cm]').forEach(el => el.addEventListener('click', () => answer(String(/** @type {HTMLElement} */ (el).dataset.cm))));
      if (roundMs > 0) timer = window.setTimeout(() => { if (!container.isConnected || !body.isConnected) { clearT(); return; } answer('', true); }, roundMs);
    };
    next();
  }

  function drawHistory() {
    stopActive(); refreshHistBadge();
    const all = history();
    const filtered = histFilter === 'all' ? all : all.filter(r => r.type === histFilter);
    const totalPts = all.reduce((s, r) => s + r.score, 0);
    const avgAcc = all.length ? Math.round(all.reduce((s, r) => s + r.accuracy, 0) / all.length) : 0;
    const totalMissed = all.reduce((s, r) => s + (r.missed?.length || 0), 0);
    body.innerHTML = `<section class="ge-card">
      <div class="ge-between"><h3 style="margin:0">📜 ${esc(t('سجل تاريخ اللعب', 'Play History'))}</h3>
        ${all.length ? (clearArmed
          ? `<div class="ge-row"><button type="button" class="btn sm" style="background:#C93B52" id="geClearYes">${esc(t('تأكيد المسح', 'Confirm Clear'))}</button><button type="button" class="btn soft sm" id="geClearNo">${esc(t('إلغاء', 'Cancel'))}</button></div>`
          : `<button type="button" class="btn soft sm" id="geClear">${esc(t('مسح السجل', 'Clear History'))}</button>`) : ''}</div>
      <div class="ge-kpi">
        <div><strong>${all.length}</strong><div class="tiny muted">${esc(t('جلسات', 'Sessions'))}</div></div>
        <div><strong>${totalPts}</strong><div class="tiny muted">${esc(t('مجموع النقاط', 'Total Score'))}</div></div>
        <div><strong>${avgAcc}%</strong><div class="tiny muted">${esc(t('متوسط الدقة', 'Avg Accuracy'))}</div></div>
        <div><strong>${totalMissed}</strong><div class="tiny muted">${esc(t('أخطاء للمراجعة', 'Missed'))}</div></div>
      </div>
      <div class="ge-row">
        <button type="button" class="ge-chip" data-hf="all" aria-pressed="${histFilter === 'all'}">${esc(t('الكل', 'All'))}</button>
        ${GAME_META.map(g => `<button type="button" class="ge-chip" data-hf="${g.id}" aria-pressed="${histFilter === g.id}">${g.icon} ${esc(ar ? g.ar : g.en)}</button>`).join('')}
      </div>
      ${!filtered.length ? `<p class="tiny muted" style="text-align:center;padding:12px 0">${esc(t('لا توجد جلسات محفوظة بعد. ابدئي أي لعبة لتسجيل نتيجتك هنا!', 'No sessions yet. Play any game to log your results here!'))}</p>`
        : `<div style="display:grid;gap:8px">${filtered.map(r => {
          const m = metaOf(r.type);
          const mixTxt = (r.mix || []).some(Boolean) ? r.mix.map((n, i) => (n ? `${dLabel(i)} ${n}` : '')).filter(Boolean).join(' · ') : '';
          return `<article class="ge-step">
            <div class="ge-between"><strong>${m.icon} ${esc(ar ? m.ar : m.en)}</strong><span class="tiny muted">${esc(fmtDate(r.ts, ar))}</span></div>
            <div class="ge-between tiny"><span><b>${r.score}/${r.maxScore}</b> ${esc(t('نقطة', 'pts'))} · ${r.correct}/${r.total} (${r.accuracy}%)</span>${mixTxt ? `<span class="muted">${esc(mixTxt)}</span>` : ''}</div>
            <div class="ge-prog"><i style="width:${r.accuracy}%;background:${r.accuracy >= 80 ? '#1F9D6B' : r.accuracy >= 50 ? '#B86B1A' : '#C93B52'}"></i></div>
            ${r.missed?.length ? `<details><summary class="tiny" style="cursor:pointer;font-weight:700;color:var(--primary-strong)">${esc(t(`مراجعة الأخطاء (${r.missed.length})`, `Review missed (${r.missed.length})`))}</summary>
              <div class="ge-missed">${r.missed.map(x => `<div class="ge-miss-item"><div><b>${esc(x.q)}</b></div>
                <div>${esc(t('اختيارك:', 'Chosen:'))} <span style="color:#C93B52">${esc(x.chosen)}</span> · ${esc(t('الصحيحة:', 'Answer:'))} <span style="color:#1F9D6B"><b>${esc(x.answer)}</b></span></div>
                ${x.exp ? `<div class="tiny muted">${esc(x.exp)}</div>` : ''}</div>`).join('')}</div></details>` : ''}
          </article>`;
        }).join('')}</div>`}
    </section>`;
    body.querySelectorAll('[data-hf]').forEach(el => el.addEventListener('click', () => { histFilter = String(/** @type {HTMLElement} */ (el).dataset.hf); drawHistory(); }));
    body.querySelector('#geClear')?.addEventListener('click', () => { clearArmed = true; drawHistory(); });
    body.querySelector('#geClearNo')?.addEventListener('click', () => { clearArmed = false; drawHistory(); });
    body.querySelector('#geClearYes')?.addEventListener('click', () => { state.gameHistory = []; clearArmed = false; saveNow(false); drawHistory(); });
  }

  drawCatalog();
  return { destroy: stopActive, openHistory: () => setSubTab('history'), openGame: (/** @type {string} */ id) => (id === 'memory' ? drawMemorySetup() : id === 'colormatch' ? drawColorSetup() : void drawBankSetup(id)) };
}
