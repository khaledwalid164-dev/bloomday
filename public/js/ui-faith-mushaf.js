// @ts-check
// BloomDay v10.0 — Clean 3-Tab Faith Module (Zero AI generation, verbatim DOM textContent only!):
// 1. Complete 604-page Madani Uthmani Mushaf (12 lazy JSON chunks) with Start/Stop bookmark & progress
// 2. 100 Verbatim Sahih/Hasan Hope, Relief, Trust, Patience & Prophetic Duas (exact 4-block order: AR -> AR exp -> EN -> EN exp)
// 3. Companion Quran Apps: Tarteel & Mushaf Makkah with official icons, descriptions & Google Play / App Store links

const APP_LINKS = [
  {
    id: 'tarteel',
    icon: './images/apps/tarteel.webp',
    ar: 'ترتيل — Tarteel AI',
    en: 'Tarteel: AI Quran Memorization',
    descAr: 'رفيق ذكي لحفظ القرآن ومراجعته بالصوت: يتابع تلاوتك لحظة بلحظة، يكتشف الأخطاء والنسيان تلقائيًا، ويخفي الآيات لتختبري حفظك بسهولة، مع خطط وأهداف يومية وسجل إنجاز.',
    descEn: 'A smart voice companion for Quran memorization and revision: follows your recitation in real time, catches mistakes and skipped words, hides verses for active recall, and tracks daily streaks and goals.',
    featuresAr: ['تسميع تلقائي بالصوت واكتشاف الأخطاء', 'إخفاء الآيات لتقوية الحفظ', 'خطط مراجعة وأهداف يومية مرنة'],
    featuresEn: ['Real-time voice mistake detection', 'Hidden-verse recall testing', 'Flexible daily goals & streaks'],
    playUrl: 'https://play.google.com/store/apps/details?id=com.mmmoussa.iqra',
    appStoreUrl: 'https://apps.apple.com/app/tarteel-ai-quran-memorization/id1391340605',
    siteUrl: 'https://www.tarteel.ai/'
  },
  {
    id: 'makkah',
    icon: './images/apps/makkah.webp',
    ar: 'مصحف مكة — Mushaf Makkah',
    en: 'Mushaf Makkah',
    descAr: 'تطبيق مصحف رسمي متكامل للقراءة الهادئة بتصميم مصحف المدينة الواضح، يضم تلاوات لكبار القراء مع متابعة الآيات، وتفسيرًا ميسّرًا، ووضع القراءة الليلية، وإمكانية العمل بدون إنترنت مع الفواصل والختمات.',
    descEn: 'An official serene Quran reading app with crisp Madani pages, audio recitations from renowned reciters with verse highlighting, concise tafsir, night reading mode, bookmarks, khatmah tracking, and offline support.',
    featuresAr: ['صفحات واضحة عالية الدقة بدون إعلانات', 'تلاوات لكبار القراء وتفسير ميسّر', 'يعمل دون إنترنت مع الفواصل والختمات'],
    featuresEn: ['Crisp ad-free Mushaf pages', 'Renowned recitations & concise tafsir', 'Offline access, bookmarks & khatmah'],
    playUrl: 'https://play.google.com/store/apps/details?id=com.ntp.mushafmakkah',
    appStoreUrl: 'https://apps.apple.com/app/id6443431718',
    siteUrl: 'https://mushafmakkah.com/'
  }
];

/** @param {string} tag @param {Record<string,string>} [attrs] @param {string|null} [text] */
function el(tag, attrs = {}, text = null) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (v !== undefined && v !== null) n.setAttribute(k, v);
  }
  if (text !== null) n.textContent = String(text);
  return n;
}

/** @type {Promise<any>|null} */
let mushafIndexPromise = null;
/** @type {Map<number, Promise<any>>} */
const chunkCache = new Map();
/** @type {Promise<any>|null} */
let hope100Promise = null;

function loadMushafIndex() {
  mushafIndexPromise ??= fetch('./data/mushaf/index.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return mushafIndexPromise;
}
/** @param {number} page */
function loadMushafChunk(page) {
  const chunk = Math.min(12, Math.max(1, Math.ceil(page / 51)));
  let p = chunkCache.get(chunk);
  if (!p) {
    const file = `./data/mushaf/p${String(chunk).padStart(2, '0')}.json`;
    p = fetch(file).then(r => (r.ok ? r.json() : null)).catch(() => null);
    chunkCache.set(chunk, p);
  }
  return p;
}
export function loadFaith100Hope() {
  hope100Promise ??= fetch('./data/faith-100-hope.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return hope100Promise;
}

const STYLES = `
.bd-mushaf-v10{display:grid;gap:12px;color:var(--ink)}
.bd-mushaf-v10 .mf-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.bd-mushaf-v10 .mf-tabs button{min-height:42px;padding:6px 4px;border-radius:14px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font-weight:600;font-size:.78rem;cursor:pointer;line-height:1.25}
.bd-mushaf-v10 .mf-tabs button[aria-selected="true"]{background:var(--primary-strong);color:#fff;border-color:var(--primary-strong)}
.bd-mushaf-v10 .mf-book-page{background:linear-gradient(180deg,#FFFBF2,#FBF3E2);border:2px solid #D9C49B;border-radius:20px;padding:18px 14px;color:#2E2118;box-shadow:0 8px 24px rgba(123,63,82,.08);display:grid;gap:10px}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-book-page{background:#2D241B;border-color:#6E5A3E;color:#F8EFE2}
.bd-mushaf-v10 .mf-page-head{display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid rgba(181,148,92,.45);padding-bottom:6px;font-size:.84rem;font-weight:700}
.bd-mushaf-v10 .mf-ayah-flow{font-family:'Amiri','Traditional Arabic','Scheherazade New','Noto Naskh Arabic',serif;font-size:clamp(1.22rem,3.6vw,1.5rem);line-height:2.2;text-align:justify;direction:rtl;margin:0}
.bd-mushaf-v10 .mf-surah-banner{text-align:center;font-weight:700;padding:6px 10px;border-radius:12px;background:rgba(217,196,155,.3);border:1px solid rgba(181,148,92,.55);margin:6px 0;font-size:1.05rem}
.bd-mushaf-v10 .mf-ayah-num{display:inline-flex;align-items:center;justify-content:center;font-size:.78em;color:#7B5B2A;margin-inline:3px;padding:0 4px}
.bd-mushaf-v10 .mf-ctrl-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.bd-mushaf-v10 .mf-ctrl-row select,.bd-mushaf-v10 .mf-ctrl-row input{min-height:40px;border-radius:12px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);padding:6px 8px;font:inherit;max-width:100%}
.bd-mushaf-v10 .mf-hope-card{background:var(--surface-2);border:1px solid var(--line);border-radius:18px;padding:14px;display:grid;gap:10px}
.bd-mushaf-v10 .mf-block-lbl{font-size:.74rem;font-weight:700;color:var(--primary-strong);margin-bottom:2px}
.bd-mushaf-v10 .mf-ar-matn{font-family:'Amiri','Noto Naskh Arabic',serif;font-size:1.14rem;line-height:1.95;direction:rtl;text-align:right;margin:0;white-space:pre-line}
.bd-mushaf-v10 .mf-ar-exp{font-size:.88rem;line-height:1.75;color:var(--muted);direction:rtl;text-align:right;margin:0;white-space:pre-line}
.bd-mushaf-v10 .mf-en-matn{font-size:.94rem;line-height:1.65;direction:ltr;text-align:left;margin:0;white-space:pre-line;padding-top:8px;border-top:1px dashed var(--line)}
.bd-mushaf-v10 .mf-en-exp{font-size:.84rem;line-height:1.6;color:var(--muted);direction:ltr;text-align:left;margin:0;white-space:pre-line}
.bd-mushaf-v10 .mf-app-card{display:grid;gap:10px;background:var(--surface-2);border:1px solid var(--line);border-radius:20px;padding:14px}
.bd-mushaf-v10 .mf-app-head{display:flex;gap:12px;align-items:center}
.bd-mushaf-v10 .mf-app-logo{width:64px;height:64px;border-radius:16px;object-fit:cover;flex:none;border:1px solid var(--line)}
.bd-mushaf-v10 .mf-store-row{display:flex;flex-wrap:wrap;gap:8px}
.bd-mushaf-v10 .mf-store-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 14px;min-height:42px;border-radius:999px;background:var(--primary-strong);color:#fff;text-decoration:none;font-weight:600;font-size:.84rem;flex:1 1 130px}
.bd-mushaf-v10 .mf-store-btn.alt{background:var(--cream);color:var(--primary-strong);border:1px solid var(--primary)}
`;

/**
 * Mounts the v10.0 clean 3-tab Faith Companion inside `container`.
 * Uses DOM textContent strictly for ALL Quran & Hadith text (never innerHTML on religious content).
 * @param {HTMLElement} container
 * @param {{lang:string, state:any, saveNow:(cloud?:boolean)=>unknown, toast?:(m:string)=>void}} opts
 */
export function mountFaithV10(container, opts) {
  const ar = opts.lang !== 'en';
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const bm = opts.state.mushafBookmark ??= { startPage: 1, currentPage: 1, endPage: 604, updatedAt: Date.now() };
  const favs = new Set(Array.isArray(opts.state.faithFavorites) ? opts.state.faithFavorites : []);

  let tab = 'mushaf'; // 'mushaf' | 'hope' | 'apps'
  let pageNum = Math.min(604, Math.max(1, Number(bm.currentPage) || 1));
  let hopeCat = 'all';
  let hopeLimit = 15;
  let hopeSearch = '';

  const styleEl = el('style');
  styleEl.textContent = STYLES;
  const root = el('section', { class: 'bd-mushaf-v10', dir: ar ? 'rtl' : 'ltr', 'data-faith-enabled': 'true' });

  const tabBar = el('nav', { class: 'mf-tabs', role: 'tablist', 'aria-label': t('القارئ الإيماني', 'Faith Reader') });
  const pane = el('div', { style: 'display:grid;gap:12px' });

  const tabDefs = [
    ['mushaf', t('📖 المصحف (604)', '📖 Mushaf (604)')],
    ['hope', t('🤲 أحاديث وأدعية (100)', '🤲 Hadiths & Duas (100)')],
    ['apps', t('📱 تطبيقات القرآن', '📱 Quran Apps')]
  ];

  function renderTabs() {
    tabBar.replaceChildren();
    for (const [id, label] of tabDefs) {
      const b = el('button', { type: 'button', role: 'tab', 'data-mf-tab': id, 'aria-selected': String(tab === id) }, label);
      b.addEventListener('click', () => { tab = id; renderTabs(); void renderPane(); });
      tabBar.append(b);
    }
  }

  async function renderMushaf() {
    pane.replaceChildren(el('p', { class: 'tiny muted' }, t('جارٍ تحميل فهرس المصحف الشريف…', 'Loading Mushaf index…')));
    const idx = await loadMushafIndex();
    if (!pane.isConnected || tab !== 'mushaf') return;
    if (!idx) {
      pane.replaceChildren(el('p', { class: 'tiny muted' }, t('تعذّر تحميل صفحات المصحف حاليًا.', 'Could not load Mushaf pages right now.')));
      return;
    }

    const ctrl = el('div', { class: 'card', style: 'display:grid;gap:10px' });
    const row1 = el('div', { class: 'mf-ctrl-row' });
    const surahSel = /** @type {HTMLSelectElement} */ (el('select', { id: 'mfSurahSel', 'aria-label': t('اختيار السورة', 'Select Surah'), style: 'flex:1 1 150px' }));
    for (const s of idx.surahs) {
      const opt = el('option', { value: String(s.startPage) }, `${s.n}. ${ar ? s.ar : `${s.en} (${s.ar})`}`);
      surahSel.append(opt);
    }
    const pageIn = /** @type {HTMLInputElement} */ (el('input', { id: 'mfPageIn', type: 'number', min: '1', max: '604', value: String(pageNum), 'aria-label': t('رقم الصفحة', 'Page number'), style: 'width:76px' }));
    const goBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfGoBtn' }, t('انتقال', 'Go'));
    row1.append(surahSel, pageIn, goBtn);

    // Progress & Start/Stop Range Tracker
    const startP = Math.min(604, Math.max(1, Number(bm.startPage) || 1));
    const endP = Math.min(604, Math.max(startP, Number(bm.endPage) || 604));
    const pct = endP > startP ? Math.min(100, Math.max(0, Math.round(((pageNum - startP + 1) / (endP - startP + 1)) * 100))) : 100;
    const progWrap = el('div', { style: 'display:grid;gap:4px' });
    const progTxt = el('div', { class: 'tiny muted', id: 'mfBmStatus' },
      t(`بدايتكِ: ص ${startP} · وقوفكِ: ص ${pageNum} · نهايتكِ: ص ${endP} (${pct}%)`, `Start: p.${startP} · Stopped: p.${pageNum} · End: p.${endP} (${pct}%)`));
    const progBar = el('progress', { value: String(pct), max: '100', style: 'width:100%' });
    progWrap.append(progTxt, progBar);

    const bmRow = el('div', { class: 'mf-ctrl-row' });
    const setStartBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfSetStartBtn' }, t('تحديد كبداية', 'Set Start'));
    const saveStopBtn = el('button', { type: 'button', class: 'btn sm', id: 'mfSaveStopBtn' }, t('حفظ مكان الوقوف', 'Save Progress'));
    const setEndBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfSetEndBtn' }, t('تحديد كنهاية', 'Set End'));
    bmRow.append(setStartBtn, saveStopBtn, setEndBtn);

    const navRow = el('div', { class: 'mf-ctrl-row', style: 'justify-content:space-between' });
    const prevBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfPrevBtn' }, t('→ الصفحة السابقة', '← Prev page'));
    const pageBadge = el('b', { class: 'tiny', id: 'mfPageBadge' }, t(`صفحة ${pageNum} / 604`, `Page ${pageNum} / 604`));
    const nextBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfNextBtn' }, t('الصفحة التالية ←', 'Next page →'));
    navRow.append(prevBtn, pageBadge, nextBtn);

    ctrl.append(row1, progWrap, bmRow, navRow);

    const bookBox = el('article', { class: 'mf-book-page', id: 'mfBookPage', 'aria-live': 'polite' });
    pane.replaceChildren(ctrl, bookBox);

    async function drawPage(target) {
      pageNum = Math.min(604, Math.max(1, Number(target) || 1));
      pageIn.value = String(pageNum);
      pageBadge.textContent = t(`صفحة ${pageNum} / 604`, `Page ${pageNum} / 604`);
      prevBtn.toggleAttribute('disabled', pageNum <= 1);
      nextBtn.toggleAttribute('disabled', pageNum >= 604);
      const sp = Math.min(604, Math.max(1, Number(bm.startPage) || 1));
      const ep = Math.min(604, Math.max(sp, Number(bm.endPage) || 604));
      const pr = ep > sp ? Math.min(100, Math.max(0, Math.round(((pageNum - sp + 1) / (ep - sp + 1)) * 100))) : 100;
      progTxt.textContent = t(`بدايتكِ: ص ${sp} · وقوفكِ: ص ${pageNum} · نهايتكِ: ص ${ep} (${pr}%)`, `Start: p.${sp} · Stopped: p.${pageNum} · End: p.${ep} (${pr}%)`);
      progBar.setAttribute('value', String(pr));

      bookBox.replaceChildren(el('p', { class: 'tiny muted', style: 'text-align:center' }, t('جارٍ فتح الصفحة…', 'Opening page…')));
      const chunk = await loadMushafChunk(pageNum);
      const ayahs = chunk?.pages?.[String(pageNum)];
      if (!bookBox.isConnected) return;
      if (!Array.isArray(ayahs) || !ayahs.length) {
        bookBox.replaceChildren(el('p', { class: 'tiny muted' }, t('تعذّر تحميل هذه الصفحة.', 'Page unavailable.')));
        return;
      }

      const surahsOnPage = [...new Set(ayahs.map(a => a.sn))];
      const head = el('div', { class: 'mf-page-head' });
      head.append(
        el('span', {}, surahsOnPage.join(' · ')),
        el('span', {}, t(`الجزء ${ayahs[0].j}`, `Juz ${ayahs[0].j}`))
      );

      const bodyWrap = el('div', { style: 'display:grid;gap:8px' });
      let currentSurah = 0;
      let flow = el('p', { class: 'mf-ayah-flow' });
      for (const a of ayahs) {
        if (a.s !== currentSurah) {
          if (flow.childNodes.length) { bodyWrap.append(flow); flow = el('p', { class: 'mf-ayah-flow' }); }
          currentSurah = a.s;
          if (a.a === 1) {
            bodyWrap.append(el('div', { class: 'mf-surah-banner' }, a.sn));
          }
        }
        flow.append(document.createTextNode(a.t + ' '));
        flow.append(el('span', { class: 'mf-ayah-num' }, `﴿${a.a}﴾`));
        flow.append(document.createTextNode(' '));
      }
      if (flow.childNodes.length) bodyWrap.append(flow);
      bookBox.replaceChildren(head, bodyWrap, el('div', { class: 'tiny muted', style: 'text-align:center;border-top:1px solid rgba(181,148,92,.35);padding-top:6px' }, String(pageNum)));
    }

    surahSel.addEventListener('change', () => { void drawPage(Number(surahSel.value)); });
    goBtn.addEventListener('click', () => { void drawPage(Number(pageIn.value)); });
    prevBtn.addEventListener('click', () => { void drawPage(pageNum - 1); });
    nextBtn.addEventListener('click', () => { void drawPage(pageNum + 1); });
    setStartBtn.addEventListener('click', () => {
      bm.startPage = pageNum; bm.currentPage = pageNum; bm.updatedAt = Date.now();
      opts.saveNow(false); opts.toast?.(t(`تم تحديد بداية القراءة: صفحة ${pageNum} ✓`, `Start set to page ${pageNum} ✓`));
      void drawPage(pageNum);
    });
    saveStopBtn.addEventListener('click', () => {
      bm.currentPage = pageNum; bm.updatedAt = Date.now();
      opts.saveNow(false); opts.toast?.(t(`تم حفظ وقوفكِ عند صفحة ${pageNum} ✓`, `Saved reading spot: page ${pageNum} ✓`));
      void drawPage(pageNum);
    });
    setEndBtn.addEventListener('click', () => {
      bm.endPage = Math.max(Number(bm.startPage) || 1, pageNum); bm.updatedAt = Date.now();
      opts.saveNow(false); opts.toast?.(t(`تم تحديد نهاية القراءة: صفحة ${bm.endPage} ✓`, `End set to page ${bm.endPage} ✓`));
      void drawPage(pageNum);
    });

    await drawPage(pageNum);
  }

  async function renderHope100() {
    pane.replaceChildren(el('p', { class: 'tiny muted' }, t('جارٍ تحميل 100 حديث ودعاء موثق…', 'Loading 100 verified Hadiths & Duas…')));
    const data = await loadFaith100Hope();
    if (!pane.isConnected || tab !== 'hope') return;
    if (!data?.items?.length) {
      pane.replaceChildren(el('p', { class: 'tiny muted' }, t('تعذّر تحميل المكتبة حاليًا.', 'Library unavailable right now.')));
      return;
    }

    const searchIn = /** @type {HTMLInputElement} */ (el('input', { class: 'inp', type: 'search', value: hopeSearch, placeholder: t('ابحثي في الـ 100 حديث ودعاء…', 'Search 100 Hadiths & Duas…') }));
    const chips = el('div', { class: 'chips', style: 'margin:0' });
    const listHost = el('div', { style: 'display:grid;gap:10px' });
    const moreBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfHopeMoreBtn' }, t('عرض المزيد', 'Show more'));

    const allCats = [{ id: 'all', ar: 'الكل (100)', en: 'All (100)' }, { id: 'fav', ar: 'المفضلة', en: 'Saved' }, ...(data.categories || [])];
    function drawChips() {
      chips.replaceChildren();
      for (const c of allCats) {
        const b = el('button', { type: 'button', class: 'tab', 'aria-pressed': String(hopeCat === c.id) }, ar ? c.ar : c.en);
        b.addEventListener('click', () => { hopeCat = c.id; hopeLimit = 15; drawChips(); drawList(); });
        chips.append(b);
      }
    }

    function drawList() {
      const q = hopeSearch.trim().toLowerCase();
      const filtered = data.items.filter(it => {
        if (hopeCat === 'fav' && !favs.has(it.id)) return false;
        if (hopeCat !== 'all' && hopeCat !== 'fav' && it.category !== hopeCat) return false;
        if (q && !`${it.titleAr} ${it.hadithAr} ${it.explanationAr} ${it.hadithEn} ${it.explanationEn}`.toLowerCase().includes(q)) return false;
        return true;
      });
      listHost.replaceChildren();
      for (const it of filtered.slice(0, hopeLimit)) {
        const card = el('article', { class: 'mf-hope-card', 'data-hope-id': String(it.id) });
        const head = el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' });
        head.append(el('span', { class: 'tiny muted' }, `${it.grade || ''}${it.takhrij ? ' · ' + it.takhrij : ''}`));
        const favBtn = el('button', { type: 'button', class: 'btn ghost sm', 'aria-pressed': String(favs.has(it.id)) }, favs.has(it.id) ? '♥' : '♡');
        favBtn.addEventListener('click', () => {
          if (favs.has(it.id)) favs.delete(it.id); else favs.add(it.id);
          opts.state.faithFavorites = [...favs]; opts.saveNow(false);
          favBtn.textContent = favs.has(it.id) ? '♥' : '♡';
          favBtn.setAttribute('aria-pressed', String(favs.has(it.id)));
        });
        head.append(favBtn);

        // Exact 4-block verbatim order requested by Khaled: AR Hadith -> AR Explanation -> EN Translation -> EN Explanation
        const b1 = el('div'); b1.append(el('div', { class: 'mf-block-lbl' }, '1 · الحديث / الدعاء'), el('p', { class: 'mf-ar-matn' }, it.hadithAr));
        const b2 = el('div'); b2.append(el('div', { class: 'mf-block-lbl' }, '2 · الشرح بالعربية'), el('p', { class: 'mf-ar-exp' }, it.explanationAr));
        const b3 = el('div'); b3.append(el('div', { class: 'mf-block-lbl', dir: 'ltr' }, '3 · English Translation'), el('p', { class: 'mf-en-matn' }, it.hadithEn));
        const b4 = el('div'); b4.append(el('div', { class: 'mf-block-lbl', dir: 'ltr' }, '4 · English Explanation'), el('p', { class: 'mf-en-exp' }, it.explanationEn));
        card.append(head, b1, b2, b3, b4);
        listHost.append(card);
      }
      if (!filtered.length) listHost.append(el('p', { class: 'tiny muted' }, t('لا توجد نتائج مطابقة.', 'No matching entries.')));
      moreBtn.hidden = filtered.length <= hopeLimit;
    }

    searchIn.addEventListener('input', () => { hopeSearch = searchIn.value; hopeLimit = 15; drawList(); });
    moreBtn.addEventListener('click', () => { hopeLimit += 20; drawList(); });
    drawChips(); drawList();
    pane.replaceChildren(
      el('p', { class: 'tiny muted' }, t('100 نص موثّق ومأخوذ حرفيًا من موسوعة الحديث النبوي (HadeethEnc) بدون أي تعديل بالذكاء الاصطناعي.', '100 verified verbatim narrations from HadeethEnc AR/EN — zero AI modification.')),
      searchIn, chips, listHost, moreBtn
    );
  }

  function renderApps() {
    const wrap = el('div', { style: 'display:grid;gap:12px' });
    wrap.append(el('p', { class: 'tiny muted' }, t('تطبيقان موصى بهما للحفظ والقراءة الهادئة بجودة مصحف عالية:', 'Two trusted companion apps for memorization and serene Mushaf reading:')));
    for (const app of APP_LINKS) {
      const card = el('article', { class: 'mf-app-card', 'data-faith-app': app.id });
      const head = el('div', { class: 'mf-app-head' });
      head.append(
        el('img', { class: 'mf-app-logo', src: app.icon, alt: ar ? app.ar : app.en, width: '64', height: '64', loading: 'lazy' }),
        (() => { const d = el('div'); d.append(el('h3', { style: 'margin:0;font-size:1.05rem' }, ar ? app.ar : app.en)); return d; })()
      );
      const desc = el('p', { style: 'margin:0;font-size:.9rem;line-height:1.6' }, ar ? app.descAr : app.descEn);
      const ul = el('ul', { style: 'margin:0;padding-inline-start:1.2rem;font-size:.84rem;color:var(--muted)' });
      for (const f of (ar ? app.featuresAr : app.featuresEn)) ul.append(el('li', {}, f));
      const storeRow = el('div', { class: 'mf-store-row' });
      storeRow.append(
        el('a', { class: 'mf-store-btn', href: app.playUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Google Play'),
        el('a', { class: 'mf-store-btn alt', href: app.appStoreUrl, target: '_blank', rel: 'noopener noreferrer' }, 'App Store')
      );
      card.append(head, desc, ul, storeRow);
      wrap.append(card);
    }
    pane.replaceChildren(wrap);
  }

  function renderPane() {
    if (tab === 'mushaf') return renderMushaf();
    if (tab === 'hope') return renderHope100();
    renderApps();
  }

  renderTabs();
  root.append(styleEl, tabBar, pane);
  container.replaceChildren(root);
  void renderPane();
  return { destroy() { root.remove(); } };
}
