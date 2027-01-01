// @ts-check
// BloomDay v11.0 — Authentic 4-Tab Faith Companion (Zero AI generation, verbatim DOM textContent only!):
// 1. Complete 604-page Madani Uthmani Mushaf (Amiri Quran WOFF2, renderToken race guard,
//    honest completion math, per-session start/end reading history log with Surah:Ayah & Page)
// 2. Verbatim Sahih al-Bukhari & Sahih Muslim Hadiths (faith-bukhari-muslim.json, 6 themes, smooth Show More)
// 3. Verbatim Authentic Quranic & Prophetic Duas (faith-duas-authentic.json, zero wedding-feast noise)
// 4. Companion Quran Apps: Tarteel & Mushaf Makkah (quick app links)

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

const MAX_SESSIONS = 200;

/** @param {number|string} n @param {boolean} [_ar] */
function fmtNum(n, _ar) {
  return String(n).replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660));
}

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

/** @param {number|string|undefined} ts @param {boolean} ar */
function fmtTime(ts, ar) {
  if (!ts) return '';
  const d = new Date(Number(ts));
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/**
 * Honest Khatmah completion percentage.
 * Never returns 100% mid-range (e.g. page 603/604 stays < 100%);
 * returns 100% ONLY when the user explicitly finishes `endPage`.
 * @param {number} pageNum
 * @param {number} startP
 * @param {number} endP
 * @param {boolean} completedEnd
 */
export function computeReadingPct(pageNum, startP, endP, completedEnd) {
  const sp = Math.min(604, Math.max(1, Number(startP) || 1));
  const ep = Math.min(604, Math.max(sp, Number(endP) || 604));
  const pg = Math.min(604, Math.max(1, Number(pageNum) || 1));
  if (pg < sp) return 0;
  if (completedEnd && pg >= ep) return 100;
  const totalPages = ep - sp + 1;
  if (totalPages <= 1) return completedEnd && pg >= ep ? 100 : 0;
  const doneBeforeCurrent = Math.min(ep, pg) - sp;
  return Math.min(99, Math.max(0, Math.floor((doneBeforeCurrent / totalPages) * 100)));
}

/** @type {Promise<any>|null} */
let mushafIndexPromise = null;
/** @type {Map<number, Promise<any>>} */
const chunkCache = new Map();
/** @type {Promise<any>|null} */
let hope100Promise = null;
/** @type {Promise<any>|null} */
let bukhariMuslimPromise = null;
/** @type {Promise<any>|null} */
let duasAuthenticPromise = null;

function loadMushafIndex() {
  if (!mushafIndexPromise) {
    mushafIndexPromise = fetch('./data/mushaf/index.json')
      .then(r => (r.ok ? r.json() : null))
      .catch(() => { mushafIndexPromise = null; return null; });
  }
  return mushafIndexPromise;
}

/** @param {number} page */
function loadMushafChunk(page) {
  const chunk = Math.min(12, Math.max(1, Math.ceil(page / 51)));
  let p = chunkCache.get(chunk);
  if (!p) {
    const file = `./data/mushaf/p${String(chunk).padStart(2, '0')}.json`;
    p = fetch(file)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .catch(() => { chunkCache.delete(chunk); return null; });
    chunkCache.set(chunk, p);
  }
  return p;
}

export function loadFaith100Hope() {
  if (!hope100Promise) {
    hope100Promise = fetch('./data/faith-100-hope.json')
      .then(r => (r.ok ? r.json() : null))
      .catch(() => { hope100Promise = null; return null; });
  }
  return hope100Promise;
}

export function loadFaithBukhariMuslim() {
  if (!bukhariMuslimPromise) {
    bukhariMuslimPromise = fetch('./data/faith-bukhari-muslim.json')
      .then(r => (r.ok ? r.json() : null))
      .catch(() => { bukhariMuslimPromise = null; return null; });
  }
  return bukhariMuslimPromise;
}

export function loadFaithDuasAuthentic() {
  if (!duasAuthenticPromise) {
    duasAuthenticPromise = fetch('./data/faith-duas-authentic.json')
      .then(r => (r.ok ? r.json() : null))
      .catch(() => { duasAuthenticPromise = null; return null; });
  }
  return duasAuthenticPromise;
}

// Inline SVG Islamic geometric 8-point star-lattice patterns (calm, subtle, zero external requests)
const STAR_LATTICE_LIGHT = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cg fill='none' stroke='%23B89452' stroke-width='0.7' stroke-opacity='0.18'%3E%3Cpath d='M48 8 L60 36 L88 48 L60 60 L48 88 L36 60 L8 48 L36 36 Z'/%3E%3Crect x='25' y='25' width='46' height='46' transform='rotate(45 48 48)'/%3E%3Ccircle cx='48' cy='48' r='11'/%3E%3Cpath d='M0 0 L18 18 M96 0 L78 18 M0 96 L18 78 M96 96 L78 78'/%3E%3C/g%3E%3C/svg%3E")`;
const STAR_LATTICE_DARK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cg fill='none' stroke='%23D6B36A' stroke-width='0.7' stroke-opacity='0.14'%3E%3Cpath d='M48 8 L60 36 L88 48 L60 60 L48 88 L36 60 L8 48 L36 36 Z'/%3E%3Crect x='25' y='25' width='46' height='46' transform='rotate(45 48 48)'/%3E%3Ccircle cx='48' cy='48' r='11'/%3E%3Cpath d='M0 0 L18 18 M96 0 L78 18 M0 96 L18 78 M96 96 L78 78'/%3E%3C/g%3E%3C/svg%3E")`;

const STYLES = `
@font-face{font-family:'Amiri Quran';src:url('./fonts/AmiriQuran-Regular.woff2') format('woff2');font-weight:400;font-style:normal;font-display:swap}
.bd-mushaf-v10.mf-wrap{
  display:grid;gap:12px;color:var(--ink);padding:12px;border-radius:22px;
  background-color:#FBF5E8;background-image:${STAR_LATTICE_LIGHT};background-size:96px 96px;
  border:1px solid rgba(184,148,82,.35);
  box-shadow:inset 0 0 0 1px rgba(255,252,244,.7);
}
:root[data-theme="dark"] .bd-mushaf-v10.mf-wrap{
  background-color:#131C2B;background-image:${STAR_LATTICE_DARK};
  border-color:rgba(214,179,106,.28);color:#F6EFE2;
  box-shadow:inset 0 0 0 1px rgba(214,179,106,.08);
}
.bd-mushaf-v10 .mf-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
@media(min-width:560px){.bd-mushaf-v10 .mf-tabs{grid-template-columns:repeat(4,minmax(0,1fr))}}
.bd-mushaf-v10 .mf-tabs button{
  min-height:44px;padding:7px 6px;border-radius:14px;border:1px solid rgba(184,148,82,.38);
  background:rgba(255,252,246,.88);color:#3A2C1D;font-weight:600;font-size:.77rem;
  cursor:pointer;line-height:1.25;transition:background .16s ease,border-color .16s ease,color .16s ease;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-tabs button{
  background:rgba(24,35,56,.9);border-color:rgba(214,179,106,.28);color:#EFE6D4;
}
.bd-mushaf-v10 .mf-tabs button[aria-selected="true"]{
  background:linear-gradient(135deg,#7A5826,#9A7336);color:#FFFBF2;border-color:#9A7336;
  box-shadow:0 3px 10px rgba(122,88,38,.22);
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-tabs button[aria-selected="true"]{
  background:linear-gradient(135deg,#A57F3A,#C8A257);color:#111827;border-color:#D6B36A;
}
.bd-mushaf-v10 .mf-ctrl-card,.bd-mushaf-v10 .mf-sessions-card{
  background:rgba(255,252,246,.93);border:1px solid rgba(184,148,82,.35);
  border-radius:18px;padding:12px;display:grid;gap:10px;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-ctrl-card,:root[data-theme="dark"] .bd-mushaf-v10 .mf-sessions-card{
  background:rgba(21,31,48,.92);border-color:rgba(214,179,106,.25);color:#F3ECDD;
}
.bd-mushaf-v10 .mf-book-page{
  position:relative;
  background-color:#FFFBF2;
  background-image:radial-gradient(circle at 50% 0%,rgba(217,183,115,.11),transparent 65%),${STAR_LATTICE_LIGHT};
  background-size:100% 100%,112px 112px;
  border:2px solid #C9A96E;border-radius:20px;padding:22px 18px;color:#2A1F15;
  box-shadow:inset 0 0 0 4px rgba(255,251,242,.92),inset 0 0 0 5px rgba(184,148,82,.48),0 10px 26px rgba(92,66,30,.1);
  display:grid;gap:12px;transition:opacity .12s ease;
}
.bd-mushaf-v10 .mf-book-page.mf-loading{opacity:.58}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-book-page{
  background-color:#182338;
  background-image:radial-gradient(circle at 50% 0%,rgba(214,179,106,.1),transparent 65%),${STAR_LATTICE_DARK};
  background-size:100% 100%,112px 112px;
  border-color:#B89552;color:#F8F1E4;
  box-shadow:inset 0 0 0 4px rgba(24,35,56,.9),inset 0 0 0 5px rgba(214,179,106,.34),0 12px 30px rgba(0,0,0,.35);
}
.bd-mushaf-v10 .mf-page-head{
  display:flex;justify-content:space-between;align-items:center;gap:8px;
  border-bottom:1px solid rgba(184,148,82,.5);padding-bottom:8px;
  font-size:.86rem;font-weight:700;color:#6E4F20;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-page-head{color:#E4C483;border-bottom-color:rgba(214,179,106,.35)}
.bd-mushaf-v10 .mf-ayah-flow{
  font-family:'Amiri Quran','Amiri','Traditional Arabic',serif;
  font-size:clamp(1.45rem,4.1vw,1.75rem);line-height:2.25;
  text-align:justify;text-align-last:center;direction:rtl;margin:0;
  font-feature-settings:"liga" 1,"calt" 1;
}
.bd-mushaf-v10 .mf-surah-banner{
  font-family:'Amiri Quran','Amiri','Traditional Arabic',serif;
  text-align:center;font-weight:400;padding:8px 14px;border-radius:14px;
  background:linear-gradient(90deg,rgba(201,169,110,.08),rgba(201,169,110,.24),rgba(201,169,110,.08));
  border:1px solid rgba(184,148,82,.6);margin:6px 0;font-size:1.35rem;line-height:1.8;
  color:#5B3F16;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-surah-banner{
  background:linear-gradient(90deg,rgba(214,179,106,.06),rgba(214,179,106,.18),rgba(214,179,106,.06));
  border-color:rgba(214,179,106,.45);color:#F0D397;
}
.bd-mushaf-v10 .mf-ayah-num{
  display:inline;font-family:'Amiri Quran','Amiri','Traditional Arabic',serif;
  font-size:.9em;color:#8A6427;margin-inline:2px;white-space:nowrap;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-ayah-num{color:#E2BF76}
.bd-mushaf-v10 .mf-page-foot{
  text-align:center;border-top:1px solid rgba(184,148,82,.42);padding-top:6px;
  font-size:.82rem;font-weight:700;color:#7A5826;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-page-foot{color:#E4C483;border-top-color:rgba(214,179,106,.28)}
.bd-mushaf-v10 .mf-ctrl-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.bd-mushaf-v10 .mf-ctrl-row select,.bd-mushaf-v10 .mf-ctrl-row input{
  min-height:40px;border-radius:12px;border:1px solid rgba(184,148,82,.38);
  background:var(--surface-2);color:var(--ink);padding:6px 8px;font:inherit;max-width:100%;
}
.bd-mushaf-v10 .mf-active-banner{
  display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;
  padding:8px 10px;border-radius:12px;background:rgba(184,148,82,.14);
  border:1px dashed rgba(154,115,54,.6);font-size:.8rem;
}
.bd-mushaf-v10 .mf-session-list{display:grid;gap:8px;max-height:290px;overflow-y:auto;padding-inline-end:2px}
.bd-mushaf-v10 .mf-session-item{
  display:flex;justify-content:space-between;align-items:flex-start;gap:8px;
  padding:9px 11px;border-radius:12px;border:1px solid rgba(184,148,82,.3);
  background:rgba(251,245,232,.65);font-size:.81rem;line-height:1.5;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-session-item{
  background:rgba(16,24,39,.72);border-color:rgba(214,179,106,.22);
}
.bd-mushaf-v10 .mf-hope-card{
  background:rgba(255,252,246,.96);border:1px solid rgba(184,148,82,.38);
  border-radius:18px;padding:14px;display:grid;gap:10px;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hope-card{
  background:rgba(21,31,48,.95);border-color:rgba(214,179,106,.26);
}
.bd-mushaf-v10 .mf-hadith-block{
  border-radius:12px;padding:10px 12px;display:grid;gap:4px;
  border:1px solid rgba(184,148,82,.22);
}
.bd-mushaf-v10 .mf-hadith-block.is-ar-matn{
  background:rgba(251,244,228,.88);border-inline-start:3px solid #9A7336;
}
.bd-mushaf-v10 .mf-hadith-block.is-ar-exp{
  background:rgba(244,248,243,.88);border-inline-start:3px solid #4B7A5D;
}
.bd-mushaf-v10 .mf-hadith-block.is-en-matn{
  background:rgba(241,245,251,.88);border-inline-start:3px solid #4C6E96;
}
.bd-mushaf-v10 .mf-hadith-block.is-en-exp{
  background:rgba(248,246,252,.88);border-inline-start:3px solid #6E5B8E;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block{
  border-color:rgba(214,179,106,.16);
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block.is-ar-matn{
  background:rgba(48,39,24,.72);border-inline-start-color:#D6B36A;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block.is-ar-exp{
  background:rgba(22,40,34,.72);border-inline-start-color:#6EA685;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block.is-en-matn{
  background:rgba(22,34,52,.78);border-inline-start-color:#7EA2CF;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block.is-en-exp{
  background:rgba(34,29,48,.76);border-inline-start-color:#A593C7;
}
.bd-mushaf-v10 .mf-block-lbl{
  display:inline-flex;align-items:center;width:fit-content;
  font-size:.73rem;font-weight:700;letter-spacing:.01em;color:#7A5826;
  background:rgba(184,148,82,.14);padding:2px 8px;border-radius:999px;margin-bottom:2px;
}
.bd-mushaf-v10 .mf-hadith-block.is-ar-exp .mf-block-lbl{color:#2F5D42;background:rgba(75,122,93,.13)}
.bd-mushaf-v10 .mf-hadith-block.is-en-matn .mf-block-lbl{color:#2E4E73;background:rgba(76,110,150,.13)}
.bd-mushaf-v10 .mf-hadith-block.is-en-exp .mf-block-lbl{color:#4D3B6C;background:rgba(110,91,142,.13)}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-block-lbl{color:#E4C483;background:rgba(214,179,106,.16)}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block.is-ar-exp .mf-block-lbl{color:#9AD1B0;background:rgba(110,166,133,.16)}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block.is-en-matn .mf-block-lbl{color:#A7C7EE;background:rgba(126,162,207,.16)}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-hadith-block.is-en-exp .mf-block-lbl{color:#C8BAE2;background:rgba(165,147,199,.16)}
.bd-mushaf-v10 .mf-ar-matn{
  font-family:'Amiri','Noto Naskh Arabic',serif;font-size:1.16rem;line-height:1.98;
  direction:rtl;text-align:right;margin:0;white-space:pre-line;
}
.bd-mushaf-v10 .mf-ar-matn.mf-quran-dua{
  font-family:'Amiri Quran','Amiri','Traditional Arabic',serif;
  font-size:1.42rem;line-height:2.2;
}
.bd-mushaf-v10 .mf-ar-exp{font-size:.89rem;line-height:1.78;color:var(--ink);direction:rtl;text-align:right;margin:0;white-space:pre-line}
.bd-mushaf-v10 .mf-en-matn{font-size:.94rem;line-height:1.68;direction:ltr;text-align:left;margin:0;white-space:pre-line}
.bd-mushaf-v10 .mf-en-exp{font-size:.85rem;line-height:1.65;color:var(--ink);direction:ltr;text-align:left;margin:0;white-space:pre-line}
.bd-mushaf-v10 .mf-cite-link{font-size:.74rem;color:#7A5826;text-decoration:none}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-cite-link{color:#E4C483}
.bd-mushaf-v10 .mf-app-card{
  display:grid;gap:10px;background:rgba(255,252,246,.95);
  border:1px solid rgba(184,148,82,.35);border-radius:20px;padding:14px;
}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-app-card{
  background:rgba(21,31,48,.94);border-color:rgba(214,179,106,.24);
}
.bd-mushaf-v10 .mf-app-head{display:flex;gap:12px;align-items:center}
.bd-mushaf-v10 .mf-app-logo{width:64px;height:64px;border-radius:16px;object-fit:cover;flex:none;border:1px solid rgba(184,148,82,.35)}
.bd-mushaf-v10 .mf-store-row{display:flex;flex-wrap:wrap;gap:8px}
.bd-mushaf-v10 .mf-store-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 14px;
  min-height:42px;border-radius:999px;background:linear-gradient(135deg,#7A5826,#9A7336);
  color:#FFFBF2;text-decoration:none;font-weight:600;font-size:.84rem;flex:1 1 130px;
}
.bd-mushaf-v10 .mf-store-btn.alt{background:transparent;color:#7A5826;border:1px solid #9A7336}
:root[data-theme="dark"] .bd-mushaf-v10 .mf-store-btn.alt{color:#E4C483;border-color:#C8A257}
`;

/**
 * Mounts the v11.0 clean 4-tab Faith Companion inside `container`.
 * Uses DOM textContent strictly for ALL Quran & Hadith text (never innerHTML on religious content).
 * @param {HTMLElement} container
 * @param {{lang:string, state:any, saveNow:(cloud?:boolean)=>unknown, toast?:(m:string)=>void}} opts
 */
export function mountFaithV10(container, opts) {
  const ar = opts.lang !== 'en';
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const bm = opts.state.mushafBookmark ??= {
    startPage: 1,
    currentPage: 1,
    endPage: 604,
    completedEnd: false,
    updatedAt: Date.now()
  };
  if (!Array.isArray(opts.state.mushafSessions)) opts.state.mushafSessions = [];
  if (!Array.isArray(opts.state.faithFavorites)) opts.state.faithFavorites = [];
  const favs = new Set(opts.state.faithFavorites);

  let tab = 'mushaf'; // 'mushaf' | 'bukhari' | 'duas' | 'apps'
  let pageNum = Math.min(604, Math.max(1, Number(bm.currentPage) || 1));
  let tabToken = 0;

  let bmCat = 'all';
  let bmLimit = 12;
  let bmSearch = '';

  let duaCat = 'all';
  let duaLimit = 12;
  let duaSearch = '';

  const styleEl = el('style');
  styleEl.textContent = STYLES;
  const root = el('section', { class: 'bd-mushaf-v10 mf-wrap', dir: ar ? 'rtl' : 'ltr', 'data-faith-enabled': 'true' });

  const tabBar = el('nav', { class: 'mf-tabs', role: 'tablist', 'aria-label': t('القارئ الإيماني', 'Faith Reader') });
  const pane = el('div', { style: 'display:grid;gap:12px' });

  const tabDefs = [
    ['mushaf', t('📖 المصحف الشريف', '📖 Holy Mushaf')],
    ['bukhari', t('📚 أحاديث صحيحة (البخاري ومسلم)', '📚 Sahih (Bukhari & Muslim)')],
    ['duas', t('🤲 أدعية مأثورة', '🤲 Authentic Duas')],
    ['apps', t('📱 ترتيل ومصحف مكة', '📱 Tarteel & Makkah')]
  ];

  function renderTabs() {
    tabBar.replaceChildren();
    for (const [id, label] of tabDefs) {
      const b = el('button', { type: 'button', role: 'tab', 'data-mf-tab': id, 'aria-selected': String(tab === id) }, label);
      b.addEventListener('click', () => {
        if (tab === id) return;
        tab = id;
        renderTabs();
        void renderPane();
      });
      tabBar.append(b);
    }
  }

  async function renderMushaf(myTabToken) {
    pane.replaceChildren(el('p', { class: 'tiny muted' }, t('جارٍ تحميل فهرس المصحف الشريف…', 'Loading Mushaf index…')));
    const idx = await loadMushafIndex();
    if (myTabToken !== tabToken || !pane.isConnected || tab !== 'mushaf') return;
    if (!idx) {
      pane.replaceChildren(el('p', { class: 'tiny muted' }, t('تعذّر تحميل صفحات المصحف حاليًا.', 'Could not load Mushaf pages right now.')));
      return;
    }

    const surahMetaByNum = new Map((idx.surahs || []).map(s => [Number(s.n), s]));
    /** @type {any[]} */
    let currentPageAyahs = [];
    let renderToken = 0;

    const ctrl = el('div', { class: 'mf-ctrl-card' });
    const row1 = el('div', { class: 'mf-ctrl-row' });
    const surahSel = /** @type {HTMLSelectElement} */ (el('select', { id: 'mfSurahSel', 'aria-label': t('اختيار السورة', 'Select Surah'), style: 'flex:1 1 155px' }));
    for (const s of idx.surahs) {
      surahSel.append(el('option', { value: String(s.startPage) }, `${s.n}. ${ar ? s.ar : `${s.en} (${s.ar})`}`));
    }
    const ayahSel = /** @type {HTMLSelectElement} */ (el('select', { id: 'mfAyahSel', 'aria-label': t('تحديد الآية للبداية أو النهاية', 'Select Surah/Ayah marker'), style: 'flex:1 1 120px' }));
    const pageIn = /** @type {HTMLInputElement} */ (el('input', { id: 'mfPageIn', type: 'number', min: '1', max: '604', value: String(pageNum), 'aria-label': t('رقم الصفحة', 'Page number'), style: 'width:74px' }));
    const goBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfGoBtn' }, t('انتقال', 'Go'));
    row1.append(surahSel, ayahSel, pageIn, goBtn);

    // Honest Khatmah range progress bar
    const progWrap = el('div', { style: 'display:grid;gap:4px' });
    const progTxt = el('div', { class: 'tiny muted', id: 'mfBmStatus' });
    const progBar = el('progress', { max: '100', style: 'width:100%' });
    progWrap.append(progTxt, progBar);

    // Active reading session status banner
    const activeBanner = el('div', { class: 'mf-active-banner', id: 'mfActiveSessionBanner' });
    activeBanner.hidden = true;

    // Session start / end controls + Khatmah range controls
    const sessCtrlRow = el('div', { class: 'mf-ctrl-row' });
    const startHereBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfStartHereBtn' }, t('بدأتُ من هنا', 'Start Here'));
    const endHereBtn = el('button', { type: 'button', class: 'btn sm', id: 'mfEndHereBtn' }, t('انتهيتُ هنا — حفظ الجلسة', 'Finish Here — Save Session'));
    const setStartRangeBtn = el('button', { type: 'button', class: 'btn ghost sm', id: 'mfSetStartBtn' }, t('بداية الختمة', 'Khatmah Start'));
    const setEndRangeBtn = el('button', { type: 'button', class: 'btn ghost sm', id: 'mfSetEndBtn' }, t('نهاية الختمة', 'Khatmah End'));
    sessCtrlRow.append(startHereBtn, endHereBtn, setStartRangeBtn, setEndRangeBtn);

    const navRow = el('div', { class: 'mf-ctrl-row', style: 'justify-content:space-between' });
    const prevBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfPrevBtn' }, t('→ الصفحة السابقة', '← Prev page'));
    const pageBadge = el('b', { class: 'tiny', id: 'mfPageBadge' });
    const nextBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfNextBtn' }, t('الصفحة التالية ←', 'Next page →'));
    navRow.append(prevBtn, pageBadge, nextBtn);

    ctrl.append(row1, progWrap, activeBanner, sessCtrlRow, navRow);

    const bookBox = el('article', { class: 'mf-book-page', id: 'mfBookPage', 'aria-live': 'polite' });

    // Per-session Reading History Card
    const sessionsCard = el('section', { class: 'mf-sessions-card', id: 'mfSessionsCard' });

    pane.replaceChildren(ctrl, bookBox, sessionsCard);

    function getSelectedAyahInfo() {
      const idxStr = ayahSel.value;
      const picked = idxStr ? currentPageAyahs[Number(idxStr)] : null;
      const a = picked || currentPageAyahs[0];
      if (!a) return { page: pageNum, surah: 1, surahName: '', ayah: 1 };
      const meta = surahMetaByNum.get(Number(a.s));
      return {
        page: pageNum,
        surah: Number(a.s),
        surahName: ar ? (a.sn || meta?.ar || `سورة ${a.s}`) : (meta?.en || a.sn || `Surah ${a.s}`),
        ayah: Number(a.a)
      };
    }

    function updateProgressUI() {
      const sp = Math.min(604, Math.max(1, Number(bm.startPage) || 1));
      const ep = Math.min(604, Math.max(sp, Number(bm.endPage) || 604));
      const pct = computeReadingPct(pageNum, sp, ep, bm.completedEnd === true);
      progTxt.textContent = t(
        `بداية الختمة: ص ${fmtNum(sp, true)} · الموضع الحالي: ص ${fmtNum(pageNum, true)} · النهاية: ص ${fmtNum(ep, true)} (${fmtNum(pct, true)}٪)${pct === 100 ? ' — مبارك الختمة!' : ''}`,
        `Start: p.${sp} · Current: p.${pageNum} · End: p.${ep} (${pct}%)${pct === 100 ? ' — Completed!' : ''}`
      );
      progBar.setAttribute('value', String(pct));
    }

    function updateActiveBanner() {
      const act = opts.state.mushafActiveSession;
      if (!act || !act.startPage) {
        activeBanner.hidden = true;
        activeBanner.replaceChildren();
        return;
      }
      const meta = surahMetaByNum.get(Number(act.startSurah));
      const sLabel = ar ? (meta?.ar || act.startSurahName || `سورة ${act.startSurah}`) : (meta?.en || act.startSurahName || `Surah ${act.startSurah}`);
      activeBanner.hidden = false;
      activeBanner.replaceChildren(
        el('span', {}, t(
          `جلسة نشطة بدأت من: ${sLabel} · آية ${fmtNum(act.startAyah, true)} · ص ${fmtNum(act.startPage, true)}`,
          `Active session from: ${sLabel} · Ayah ${act.startAyah} · p.${act.startPage}`
        )),
        (() => {
          const c = el('button', { type: 'button', class: 'btn ghost sm' }, t('إلغاء', 'Cancel'));
          c.addEventListener('click', () => {
            opts.state.mushafActiveSession = null;
            opts.saveNow(false);
            updateActiveBanner();
          });
          return c;
        })()
      );
    }

    function renderSessionsLog() {
      /** @type {any[]} */
      const sessions = Array.isArray(opts.state.mushafSessions) ? opts.state.mushafSessions : [];
      const head = el('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px' });
      head.append(el('h3', { style: 'margin:0;font-size:.95rem' }, t(`سجل جلسات القراءة (${fmtNum(sessions.length, true)})`, `Reading Sessions Log (${sessions.length})`)));

      const lastSpotPage = sessions[0]?.endPage || Number(bm.currentPage) || 1;
      const resumeBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfResumeLastBtn' }, t(`متابعة من آخر موضع (ص ${fmtNum(lastSpotPage, true)})`, `Resume Last Spot (p.${lastSpotPage})`));
      resumeBtn.addEventListener('click', () => {
        void drawPage(lastSpotPage);
        bookBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      head.append(resumeBtn);

      const list = el('div', { class: 'mf-session-list' });
      if (!sessions.length) {
        list.append(el('p', { class: 'tiny muted', style: 'margin:0' }, t(
          'لا توجد جلسات محفوظة بعد. اضغطي «بدأتُ من هنا» عند بدء التلاوة و«انتهيتُ هنا — حفظ الجلسة» عند التوقف.',
          'No saved sessions yet. Tap "Start Here" when you begin and "Finish Here — Save Session" when you stop.'
        )));
      } else {
        for (const sess of sessions) {
          const sMeta = surahMetaByNum.get(Number(sess.startSurah));
          const eMeta = surahMetaByNum.get(Number(sess.endSurah));
          const sName = ar ? (sMeta?.ar || `سورة ${sess.startSurah}`) : (sMeta?.en || `Surah ${sess.startSurah}`);
          const eName = ar ? (eMeta?.ar || `سورة ${sess.endSurah}`) : (eMeta?.en || `Surah ${sess.endSurah}`);
          const span = Math.abs((Number(sess.endPage) || 1) - (Number(sess.startPage) || 1)) + 1;

          const item = el('div', { class: 'mf-session-item', 'data-session-id': String(sess.id) });
          const info = el('div', { style: 'display:grid;gap:2px' });
          info.append(
            el('div', {}, t(
              `من: ${sName} (آية ${fmtNum(sess.startAyah, true)} · ص ${fmtNum(sess.startPage, true)}) ← إلى: ${eName} (آية ${fmtNum(sess.endAyah, true)} · ص ${fmtNum(sess.endPage, true)})`,
              `From: ${sName} (v.${sess.startAyah} · p.${sess.startPage}) → To: ${eName} (v.${sess.endAyah} · p.${sess.endPage})`
            )),
            el('div', { class: 'tiny muted' }, `${fmtTime(sess.endedAt || sess.startedAt, ar)} · ${t(`${fmtNum(span, true)} ص`, `${span} p.`)}`)
          );
          const acts = el('div', { style: 'display:flex;gap:4px;flex:none' });
          const jump = el('button', { type: 'button', class: 'btn ghost sm', title: t('الانتقال إلى نهاية الجلسة', 'Jump to end page') }, '↩');
          jump.addEventListener('click', () => {
            void drawPage(Number(sess.endPage) || 1);
            bookBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
          const del = el('button', { type: 'button', class: 'btn ghost sm', 'aria-label': t('حذف الجلسة', 'Delete session') }, '✕');
          del.addEventListener('click', () => {
            opts.state.mushafSessions = sessions.filter(x => x.id !== sess.id);
            opts.saveNow(false);
            renderSessionsLog();
          });
          acts.append(jump, del);
          item.append(info, acts);
          list.append(item);
        }
      }
      sessionsCard.replaceChildren(head, list);
    }

    async function drawPage(target) {
      const rawNum = Number(target);
      const cleanInt = Number.isFinite(rawNum) ? Math.trunc(rawNum) : 1;
      const nextPage = Math.min(604, Math.max(1, cleanInt));
      const myToken = ++renderToken;
      pageNum = nextPage;
      pageIn.value = String(pageNum);
      pageBadge.textContent = t(`صفحة ${fmtNum(pageNum, true)} / 604`, `Page ${pageNum} / 604`);
      prevBtn.toggleAttribute('disabled', pageNum <= 1);
      nextBtn.toggleAttribute('disabled', pageNum >= 604);
      updateProgressUI();

      // Keep previous content gently dimmed rather than wiping to blank during fast page flips
      bookBox.classList.add('mf-loading');
      bookBox.setAttribute('aria-busy', 'true');
      if (!bookBox.childNodes.length) {
        bookBox.replaceChildren(el('p', { class: 'tiny muted', style: 'text-align:center' }, t('جارٍ فتح الصفحة…', 'Opening page…')));
      }

      const chunk = await loadMushafChunk(nextPage);
      if (myToken !== renderToken || myTabToken !== tabToken || !bookBox.isConnected || tab !== 'mushaf') return;

      bookBox.classList.remove('mf-loading');
      bookBox.removeAttribute('aria-busy');

      const ayahs = chunk?.pages?.[String(nextPage)];
      if (!Array.isArray(ayahs) || !ayahs.length) {
        bookBox.replaceChildren(el('p', { class: 'tiny muted', style: 'text-align:center' }, t('تعذّر تحميل هذه الصفحة. اضغطي انتقال لإعادة المحاولة.', 'Page unavailable. Tap Go to retry.')));
        return;
      }

      currentPageAyahs = ayahs;
      ayahSel.replaceChildren();
      ayahs.forEach((a, i) => {
        const meta = surahMetaByNum.get(Number(a.s));
        const lbl = ar ? `${a.sn} · آية ${fmtNum(a.a, true)}` : `${meta?.en || a.s}:${a.a}`;
        ayahSel.append(el('option', { value: String(i) }, lbl));
      });
      const firstSurahStart = surahMetaByNum.get(Number(ayahs[0].s))?.startPage;
      if (firstSurahStart) surahSel.value = String(firstSurahStart);

      const surahsOnPage = [...new Set(ayahs.map(a => a.sn))];
      const head = el('div', { class: 'mf-page-head' });
      head.append(
        el('span', {}, surahsOnPage.join(' · ')),
        el('span', {}, t(`الجزء ${fmtNum(ayahs[0].j, true)}`, `Juz ${ayahs[0].j}`))
      );

      const bodyWrap = el('div', { style: 'display:grid;gap:8px' });
      let currentSurah = 0;
      let flow = el('p', { class: 'mf-ayah-flow' });
      for (const a of ayahs) {
        if (a.s !== currentSurah) {
          if (flow.childNodes.length) {
            bodyWrap.append(flow);
            flow = el('p', { class: 'mf-ayah-flow' });
          }
          currentSurah = a.s;
          if (a.a === 1) {
            bodyWrap.append(el('div', { class: 'mf-surah-banner' }, a.sn));
          }
        }
        flow.append(document.createTextNode(a.t + ' '));
        flow.append(el('span', { class: 'mf-ayah-num' }, `﴿${fmtNum(a.a, ar)}﴾`));
        flow.append(document.createTextNode(' '));
      }
      if (flow.childNodes.length) bodyWrap.append(flow);
      const foot = el('div', { class: 'mf-page-foot' }, fmtNum(nextPage, ar));
      bookBox.replaceChildren(head, bodyWrap, foot);
    }

    surahSel.addEventListener('change', () => { void drawPage(Number(surahSel.value)); });
    goBtn.addEventListener('click', () => {
      const raw = String(pageIn.value ?? '').trim();
      const n = Number(raw);
      if (!raw || !Number.isInteger(n) || n < 1 || n > 604) {
        opts.toast?.(t('أدخلي رقم صفحة صحيحًا بين 1 و604.', 'Enter a valid whole page number between 1 and 604.'));
        pageIn.value = String(pageNum);
        return;
      }
      void drawPage(n);
    });
    prevBtn.addEventListener('click', () => { void drawPage(pageNum - 1); });
    nextBtn.addEventListener('click', () => { void drawPage(pageNum + 1); });

    startHereBtn.addEventListener('click', async () => {
      const info = getSelectedAyahInfo();
      const prevAct = opts.state.mushafActiveSession;
      const prevPage = bm.currentPage;
      const prevUpd = bm.updatedAt;
      opts.state.mushafActiveSession = {
        id: `s-${Date.now()}`,
        startedAt: Date.now(),
        startPage: info.page,
        startSurah: info.surah,
        startSurahName: info.surahName,
        startAyah: info.ayah
      };
      bm.currentPage = info.page;
      bm.updatedAt = Date.now();
      const saved = await opts.saveNow(false);
      if (saved === false) {
        opts.state.mushafActiveSession = prevAct;
        bm.currentPage = prevPage;
        bm.updatedAt = prevUpd;
        opts.toast?.(t('تعذّر حفظ موضع القراءة — لم يُعتمد التغيير.', 'Could not save reading position — storage error.'));
        return;
      }
      updateActiveBanner();
      updateProgressUI();
      opts.toast?.(t(
        `بدأتِ جلستكِ من ${info.surahName} آية ${fmtNum(info.ayah, true)} (ص ${fmtNum(info.page, true)}) ✓`,
        `Session started at ${info.surahName} v.${info.ayah} (p.${info.page}) ✓`
      ));
    });

    endHereBtn.addEventListener('click', async () => {
      const endInfo = getSelectedAyahInfo();
      const act = opts.state.mushafActiveSession;
      const prevSessions = opts.state.mushafSessions;
      const prevPage = bm.currentPage;
      const prevDone = bm.completedEnd;
      const prevUpd = bm.updatedAt;
      const now = Date.now();
      const sess = {
        id: act?.id || `s-${now}`,
        startedAt: act?.startedAt || now,
        endedAt: now,
        startPage: act?.startPage || Number(bm.currentPage) || endInfo.page,
        startSurah: act?.startSurah || endInfo.surah,
        startAyah: act?.startAyah || endInfo.ayah,
        endPage: endInfo.page,
        endSurah: endInfo.surah,
        endAyah: endInfo.ayah
      };
      opts.state.mushafSessions = [sess, ...(opts.state.mushafSessions || [])].slice(0, MAX_SESSIONS);
      opts.state.mushafActiveSession = null;
      bm.currentPage = endInfo.page;
      const ep = Math.min(604, Math.max(Number(bm.startPage) || 1, Number(bm.endPage) || 604));
      if (endInfo.page >= ep) bm.completedEnd = true;
      bm.updatedAt = now;
      const saved = await opts.saveNow(false);
      if (saved === false) {
        opts.state.mushafSessions = prevSessions;
        opts.state.mushafActiveSession = act;
        bm.currentPage = prevPage;
        bm.completedEnd = prevDone;
        bm.updatedAt = prevUpd;
        opts.toast?.(t('تعذّر حفظ الجلسة — تحقّقي من مساحة التخزين.', 'Could not save reading session — storage error.'));
        return;
      }
      updateActiveBanner();
      updateProgressUI();
      renderSessionsLog();
      opts.toast?.(t(
        `تم حفظ الجلسة عند ${endInfo.surahName} آية ${fmtNum(endInfo.ayah, true)} (ص ${fmtNum(endInfo.page, true)}) ✓`,
        `Session saved at ${endInfo.surahName} v.${endInfo.ayah} (p.${endInfo.page}) ✓`
      ));
    });

    setStartRangeBtn.addEventListener('click', async () => {
      const prev = { s: bm.startPage, c: bm.currentPage, d: bm.completedEnd, u: bm.updatedAt };
      bm.startPage = pageNum;
      bm.currentPage = pageNum;
      bm.completedEnd = false;
      bm.updatedAt = Date.now();
      const saved = await opts.saveNow(false);
      if (saved === false) {
        bm.startPage = prev.s; bm.currentPage = prev.c; bm.completedEnd = prev.d; bm.updatedAt = prev.u;
        opts.toast?.(t('تعذّر حفظ بداية الختمة.', 'Could not save khatmah start.'));
        return;
      }
      updateProgressUI();
      opts.toast?.(t(`تم تحديد بداية الختمة: ص ${fmtNum(pageNum, true)} ✓`, `Khatmah start set to p.${pageNum} ✓`));
    });

    setEndRangeBtn.addEventListener('click', async () => {
      const prev = { e: bm.endPage, d: bm.completedEnd, u: bm.updatedAt };
      bm.endPage = Math.max(Number(bm.startPage) || 1, pageNum);
      bm.completedEnd = false;
      bm.updatedAt = Date.now();
      const saved = await opts.saveNow(false);
      if (saved === false) {
        bm.endPage = prev.e; bm.completedEnd = prev.d; bm.updatedAt = prev.u;
        opts.toast?.(t('تعذّر حفظ نهاية الختمة.', 'Could not save khatmah end.'));
        return;
      }
      updateProgressUI();
      opts.toast?.(t(`تم تحديد نهاية الختمة: ص ${fmtNum(bm.endPage, true)} ✓`, `Khatmah end set to p.${bm.endPage} ✓`));
    });

    updateActiveBanner();
    renderSessionsLog();
    await drawPage(pageNum);
  }

  /** @param {any} it @param {'hadith'|'dua'} kind */
  function buildCard(it, kind) {
    const isQuran = kind === 'dua' && it.sourceType === 'quran';
    const card = el('article', { class: 'mf-hope-card', [`data-${kind}-id`]: String(it.id) });
    const head = el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' });
    const citeWrap = el('div', { style: 'display:grid;gap:2px' });
    const citeText = `${ar ? (it.grade || '') : (it.gradeEn || it.grade || '')}${it.takhrij ? ' · ' + (ar ? it.takhrij : (it.takhrijEn || it.takhrij)) : ''}`;
    citeWrap.append(el('span', { class: 'tiny muted' }, citeText));
    const srcUrl = ar ? it.urlAr : (it.urlEn || it.urlAr);
    if (srcUrl && /^https:\/\//.test(srcUrl)) {
      citeWrap.append(el('a', { class: 'mf-cite-link', href: srcUrl, target: '_blank', rel: 'noopener noreferrer' }, t('المصدر الموثق ↗', 'Verified source ↗')));
    }
    const favKey = `${kind}:${it.id}`;
    const favBtn = el('button', { type: 'button', class: 'btn ghost sm', 'aria-pressed': String(favs.has(favKey)) }, favs.has(favKey) ? '♥' : '♡');
    favBtn.addEventListener('click', () => {
      if (favs.has(favKey)) favs.delete(favKey); else favs.add(favKey);
      opts.state.faithFavorites = [...favs];
      opts.saveNow(false);
      favBtn.textContent = favs.has(favKey) ? '♥' : '♡';
      favBtn.setAttribute('aria-pressed', String(favs.has(favKey)));
    });
    head.append(citeWrap, favBtn);
    card.append(head);

    if (isQuran) {
      const b1 = el('div');
      b1.append(el('div', { class: 'mf-block-lbl' }, t('1 · الدعاء القرآني (آية موثقة)', '1 · Quranic Supplication')), el('p', { class: 'mf-ar-matn mf-quran-dua' }, it.textAr));
      card.append(b1);
      if (it.explanationAr) {
        const b2 = el('div');
        b2.append(el('div', { class: 'mf-block-lbl' }, t('2 · التفسير الميسّر', '2 · Al-Tafsir Al-Muyassar (AR)')), el('p', { class: 'mf-ar-exp' }, it.explanationAr));
        card.append(b2);
      }
      if (it.textEn) {
        const b3 = el('div');
        b3.append(el('div', { class: 'mf-block-lbl', dir: 'ltr' }, '3 · English Translation (Sahih International)'), el('p', { class: 'mf-en-matn' }, it.textEn));
        card.append(b3);
      }
    } else {
      const arText = kind === 'hadith' ? it.hadithAr : it.textAr;
      const enText = kind === 'hadith' ? it.hadithEn : it.textEn;
      const b1 = el('div', { class: 'mf-hadith-block is-ar-matn', dir: 'rtl' });
      b1.append(
        el('div', { class: 'mf-block-lbl' }, kind === 'hadith' ? 'نص الحديث الشريف' : 'الدعاء النبوي الصحيح'),
        el('p', { class: 'mf-ar-matn' }, arText)
      );
      const b2 = el('div', { class: 'mf-hadith-block is-ar-exp', dir: 'rtl' });
      b2.append(
        el('div', { class: 'mf-block-lbl' }, 'الشرح المبسط'),
        el('p', { class: 'mf-ar-exp' }, it.explanationAr)
      );
      const b3 = el('div', { class: 'mf-hadith-block is-en-matn', dir: 'ltr' });
      b3.append(
        el('div', { class: 'mf-block-lbl', dir: 'ltr' }, 'English Translation'),
        el('p', { class: 'mf-en-matn' }, enText)
      );
      card.append(b1, b2, b3);
      if (it.explanationEn) {
        const b4 = el('div', { class: 'mf-hadith-block is-en-exp', dir: 'ltr' });
        b4.append(
          el('div', { class: 'mf-block-lbl', dir: 'ltr' }, 'Simple English Explanation'),
          el('p', { class: 'mf-en-exp' }, it.explanationEn)
        );
        card.append(b4);
      }
    }
    return card;
  }

  /** @param {number} myTabToken */
  async function renderBukhariMuslim(myTabToken) {
    pane.replaceChildren(el('p', { class: 'tiny muted' }, t('جارٍ تحميل أحاديث صحيحي البخاري ومسلم…', 'Loading Sahih al-Bukhari & Sahih Muslim…')));
    const data = await loadFaithBukhariMuslim();
    if (myTabToken !== tabToken || !pane.isConnected || tab !== 'bukhari') return;
    if (!data?.items?.length) {
      pane.replaceChildren(el('p', { class: 'tiny muted' }, t('تعذّر تحميل المكتبة حاليًا.', 'Library unavailable right now.')));
      return;
    }

    const searchIn = /** @type {HTMLInputElement} */ (el('input', {
      class: 'inp', type: 'search', value: bmSearch,
      placeholder: t('ابحثي في أحاديث البخاري ومسلم…', 'Search Bukhari & Muslim hadiths…')
    }));
    const chips = el('div', { class: 'chips', style: 'margin:0' });
    const listHost = el('div', { style: 'display:grid;gap:10px' });
    const moreBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfBmMoreBtn' }, t('عرض المزيد', 'Show more'));

    const allCats = [
      { id: 'all', ar: `الكل (${data.total})`, en: `All (${data.total})` },
      { id: 'fav', ar: 'المفضلة', en: 'Saved' },
      ...(data.themes || [])
    ];

    /** @type {any[]} */
    let currentFiltered = [];
    let renderedCount = 0;

    function drawChips() {
      chips.replaceChildren();
      for (const c of allCats) {
        const b = el('button', { type: 'button', class: 'tab', 'aria-pressed': String(bmCat === c.id) }, ar ? c.ar : c.en);
        b.addEventListener('click', () => { bmCat = c.id; bmLimit = 12; drawChips(); drawList(true); });
        chips.append(b);
      }
    }

    /** @param {boolean} reset */
    function drawList(reset) {
      if (reset) {
        const q = bmSearch.trim().toLowerCase();
        currentFiltered = data.items.filter(it => {
          if (bmCat === 'fav' && !favs.has(`hadith:${it.id}`)) return false;
          if (bmCat !== 'all' && bmCat !== 'fav' && it.theme !== bmCat) return false;
          if (q && !`${it.titleAr} ${it.hadithAr} ${it.explanationAr} ${it.hadithEn} ${it.explanationEn} ${it.takhrij}`.toLowerCase().includes(q)) return false;
          return true;
        });
        listHost.replaceChildren();
        renderedCount = 0;
      }
      // Smooth append: only mount newly revealed cards so scroll position never jumps!
      const slice = currentFiltered.slice(renderedCount, bmLimit);
      const frag = document.createDocumentFragment();
      for (const it of slice) frag.append(buildCard(it, 'hadith'));
      listHost.append(frag);
      renderedCount += slice.length;

      if (!currentFiltered.length && reset) {
        listHost.replaceChildren(el('p', { class: 'tiny muted' }, t('لا توجد نتائج مطابقة.', 'No matching narrations.')));
      }
      moreBtn.hidden = currentFiltered.length <= renderedCount;
      moreBtn.textContent = t(
        `عرض المزيد (${fmtNum(currentFiltered.length - renderedCount, true)} متبقٍ)`,
        `Show more (${currentFiltered.length - renderedCount} left)`
      );
    }

    searchIn.addEventListener('input', () => { bmSearch = searchIn.value; bmLimit = 12; drawList(true); });
    moreBtn.addEventListener('click', () => { bmLimit += 15; drawList(false); });
    drawChips();
    drawList(true);
    pane.replaceChildren(
      el('p', { class: 'tiny muted' }, t(
        `${fmtNum(data.total, true)} حديثًا صحيحًا حرفيًا من صحيحي البخاري ومسلم (موسوعة الحديث النبوي HadeethEnc) دون أي تعديل.`,
        `${data.total} verified verbatim narrations from Sahih al-Bukhari & Sahih Muslim (HadeethEnc AR/EN) — zero AI modification.`
      )),
      searchIn, chips, listHost, moreBtn
    );
  }

  /** @param {number} myTabToken */
  async function renderDuas(myTabToken) {
    pane.replaceChildren(el('p', { class: 'tiny muted' }, t('جارٍ تحميل الأدعية القرآنية والنبوية المأثورة…', 'Loading authentic Quranic & Prophetic duas…')));
    const data = await loadFaithDuasAuthentic();
    if (myTabToken !== tabToken || !pane.isConnected || tab !== 'duas') return;
    if (!data?.items?.length) {
      pane.replaceChildren(el('p', { class: 'tiny muted' }, t('تعذّر تحميل الأدعية حاليًا.', 'Duas unavailable right now.')));
      return;
    }

    const searchIn = /** @type {HTMLInputElement} */ (el('input', {
      class: 'inp', type: 'search', value: duaSearch,
      placeholder: t('ابحثي في الأدعية المأثورة…', 'Search authentic duas…')
    }));
    const chips = el('div', { class: 'chips', style: 'margin:0' });
    const listHost = el('div', { style: 'display:grid;gap:10px' });
    const moreBtn = el('button', { type: 'button', class: 'btn soft sm', id: 'mfDuaMoreBtn' }, t('عرض المزيد', 'Show more'));

    const allCats = [
      { id: 'all', ar: `الكل (${data.total})`, en: `All (${data.total})` },
      { id: 'fav', ar: 'المفضلة', en: 'Saved' },
      ...(data.categories || [])
    ];

    /** @type {any[]} */
    let currentFiltered = [];
    let renderedCount = 0;

    function drawChips() {
      chips.replaceChildren();
      for (const c of allCats) {
        const b = el('button', { type: 'button', class: 'tab', 'aria-pressed': String(duaCat === c.id) }, ar ? c.ar : c.en);
        b.addEventListener('click', () => { duaCat = c.id; duaLimit = 12; drawChips(); drawList(true); });
        chips.append(b);
      }
    }

    /** @param {boolean} reset */
    function drawList(reset) {
      if (reset) {
        const q = duaSearch.trim().toLowerCase();
        currentFiltered = data.items.filter(it => {
          if (duaCat === 'fav' && !favs.has(`dua:${it.id}`)) return false;
          if (duaCat !== 'all' && duaCat !== 'fav' && it.category !== duaCat) return false;
          if (q && !`${it.refAr} ${it.textAr} ${it.explanationAr} ${it.textEn} ${it.explanationEn} ${it.takhrij}`.toLowerCase().includes(q)) return false;
          return true;
        });
        listHost.replaceChildren();
        renderedCount = 0;
      }
      const slice = currentFiltered.slice(renderedCount, duaLimit);
      const frag = document.createDocumentFragment();
      for (const it of slice) frag.append(buildCard(it, 'dua'));
      listHost.append(frag);
      renderedCount += slice.length;

      if (!currentFiltered.length && reset) {
        listHost.replaceChildren(el('p', { class: 'tiny muted' }, t('لا توجد أدعية مطابقة.', 'No matching duas.')));
      }
      moreBtn.hidden = currentFiltered.length <= renderedCount;
      moreBtn.textContent = t(
        `عرض المزيد (${fmtNum(currentFiltered.length - renderedCount, true)} متبقٍ)`,
        `Show more (${currentFiltered.length - renderedCount} left)`
      );
    }

    searchIn.addEventListener('input', () => { duaSearch = searchIn.value; duaLimit = 12; drawList(true); });
    moreBtn.addEventListener('click', () => { duaLimit += 15; drawList(false); });
    drawChips();
    drawList(true);
    pane.replaceChildren(
      el('p', { class: 'tiny muted' }, t(
        `${fmtNum(data.total, true)} دعاءً مأثورًا حرفيًا من القرآن الكريم والسنّة الصحيحة (البخاري ومسلم وأبي داود والترمذي).`,
        `${data.total} verbatim authentic supplications from the Holy Quran and Sahih Sunnah — zero AI modification.`
      )),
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
    const myTabToken = ++tabToken;
    if (tab === 'mushaf') return renderMushaf(myTabToken);
    if (tab === 'bukhari') return renderBukhariMuslim(myTabToken);
    if (tab === 'duas') return renderDuas(myTabToken);
    renderApps();
  }

  renderTabs();
  root.append(styleEl, tabBar, pane);
  container.replaceChildren(root);
  void renderPane();
  return { destroy() { tabToken++; root.remove(); } };
}
