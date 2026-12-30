// @ts-check
import {
  loadWardrobePalettes, blurTopFaceRegionCanvas, evaluateOutfit,
  GARMENT_CATEGORIES, PATTERN_TYPES, OCCASION_PROFILES, COLOR_PALETTE
} from './outfit-style.js';
import {
  loadPlayPack, pickNextMicroActivity, GAME_CATALOG, createGameSession, applyGameAction,
  FIVE_MINUTE_HOBBIES, LOCAL_RECOMMENDATION_CATALOG, getRecommendations, recordRecommendationAction
} from './play-hobbies.js';

/** @typedef {{id:string,minutes:number,energy:string,group?:string,ar:string,en:string,photo?:string}} Activity */
/** @typedef {{id:string,ar:string,en:string,colors:string[],occasion:string,illustrativeReferences?:string[]}} Palette */
/** @typedef {{lang:string,esc:(s:string)=>string,toast:(s:string)=>void,saveNow:(triggerCloud?:boolean)=>unknown,
 * state:{recentActivityIds?:string[],recommendationState?:ReturnType<typeof recordRecommendationAction>,playAlternatives?:Record<string,number>},
 * getWeatherSummary?:()=>{temp?:number,tempC?:number,isRainy?:boolean}|null,onOpenAi?:(prompt:string)=>unknown}} Context */

const styles=`<style>
.bd-sp{display:grid;gap:1rem;color:var(--ink)}
.bd-sp .sp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:1rem}
.bd-sp article{min-width:0;background:var(--surface-2);border:1px solid var(--line);border-radius:18px;padding:14px;display:grid;gap:.6rem;align-content:start;box-shadow:var(--shadow-sm)}
.bd-sp article :is(h3,h4,p,figure){margin:0}
.bd-sp .sp-icon{display:block;width:100%;aspect-ratio:3/2;border-radius:14px;overflow:hidden;background:linear-gradient(135deg,var(--cream),var(--blush));border:1px solid var(--line)}
.bd-sp .sp-icon svg{display:block;width:100%;height:100%}
.bd-sp .sp-focus{max-width:30rem;margin:auto}
.bd-sp .sp-palette{gap:.75rem}
.bd-sp .sp-swatches{display:flex;gap:4px;border-radius:14px;overflow:hidden;border:1px solid var(--line);background:var(--surface-2)}
.bd-sp .sp-swatch{flex:1;min-width:0;display:grid;gap:2px;padding-bottom:8px;text-align:center}
.bd-sp .sp-swatch-chip{display:block;height:3.25rem;margin-bottom:4px;border-bottom:1px solid var(--line)}
.bd-sp .sp-swatch-name{font-size:.72rem;line-height:1.35;padding:0 3px;color:var(--ink);overflow-wrap:anywhere}
.bd-sp .sp-swatch-hex{font-size:.68rem;color:var(--muted);font-variant-numeric:tabular-nums;direction:ltr}
.bd-sp .sp-occasion{display:inline-flex;align-items:center;width:max-content;max-width:100%;padding:3px 10px;border-radius:99px;background:color-mix(in srgb,var(--primary) 20%,var(--surface-2));border:1px solid var(--line);color:var(--primary-strong);font-size:.75rem}
.bd-sp details{border:1px solid var(--line);border-radius:16px;padding:10px 12px;background:var(--surface-2)}
.bd-sp summary{cursor:pointer;color:var(--primary-strong);font-weight:600}
.bd-sp [data-preview] canvas{max-width:100%;border-radius:14px;border:1px solid var(--line)}
.bd-sp output{color:var(--muted)}
.bd-sp .sp-muted{color:var(--muted)}
.bd-sp [role=timer]{font-weight:700;color:var(--primary-strong);font-variant-numeric:tabular-nums}
</style>`;

/** @param {HTMLElement} container @param {Context} ctx */
function studio(container,ctx) {
  /** @type {'ar'|'en'} */
  const lang=ctx.lang==='ar'?'ar':'en';
  const {esc}=ctx;
  /** @param {string} ar @param {string} en */
  const t=(ar,en)=>lang==='ar'?ar:en;
  const root=document.createElement('section');
  root.className='space-panel space-stack bd-sp';
  root.dir=lang==='ar'?'rtl':'ltr';
  root.innerHTML=styles+'<nav class="btn-row-wrap"></nav><div class="space-stack"></div>';
  container.replaceChildren(root);
  const panel=/** @type {HTMLElement} */(root.lastElementChild);
  /** @param {string} id @param {string} label */
  const button=(id,label)=>`<button type="button" class="btn soft sm" data-action="${esc(id)}">${esc(label)}</button>`;
  /** @param {string} id */
  const btn=id=>/** @type {HTMLButtonElement} */(root.querySelector(`[data-action="${id}"]`));
  /** @param {string} name */
  const field=name=>/** @type {HTMLInputElement} */(panel.querySelector(`[name="${name}"]`));
  /** @param {string} name @param {string} label @param {readonly string[]} values @param {string} [selected] @param {string[]} [labels] */
  const select=(name,label,values,selected='',labels=[])=>`<label>${esc(label)} <select name="${name}">${values.map((v,i)=>
    `<option value="${esc(v)}"${selected===v?' selected':''}>${esc(labels[i]||v.replaceAll('_',' '))}</option>`).join('')}</select></label>`;
  /** @param {string} url @param {string} label */
  const link=(url,label)=>/^https:\/\/[^/\s]/i.test(url)?
    `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:esc(label);
  let cleanup=()=>{};
  /** @param {Record<string,[string,()=>void|(()=>void)]>} pages */
  function tabs(pages) {
    const keys=Object.keys(pages);
    /** @type {string} */
    let current='';
    /** @param {string} key */
    function open(key) {
      if (current===key) return;
      cleanup();
      current=key;
      panel.replaceChildren();
      for (const id of keys) {
        btn(id).className=id===key?'btn sm':'btn soft sm';
        btn(id).setAttribute('aria-pressed',String(id===key));
      }
      cleanup=pages[key][1]()||(()=>{});
    }
    const nav=root.querySelector('nav');
    if (nav) nav.innerHTML=keys.map(key=>button(key,pages[key][0])).join('');
    keys.forEach(key=>{btn(key).onclick=()=>open(key);});
    open(keys[0]);
  }
  return {lang,t,panel,button,btn,field,select,tabs,esc,link};
}

/** @param {File} file */
async function protectedPreview(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || !file.size || file.size>10*1024*1024) throw Error();
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  try {
    const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.round(bitmap.width*scale);
    canvas.height=Math.round(bitmap.height*scale);
    canvas.style.maxWidth='100%';
    const pen=canvas.getContext('2d');
    if (!pen) throw Error();
    pen.drawImage(bitmap,0,0,canvas.width,canvas.height);
    if (blurTopFaceRegionCanvas(canvas,0.28)!==true) throw Error();
    return canvas;
  } catch (error) {
    canvas.width=0;
    throw error;
  } finally { bitmap.close(); }
}

/** @param {string} hex @returns {[string,string]} */
function colorName(hex) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const max=Math.max(r,g,b), min=Math.min(r,g,b), d=max-min;
  if (d<24) return max<60?['أسود','Black']:max>220?['أبيض','White']:['رمادي','Grey'];
  const h=((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)+6)%6*60;
  if (h<16 || h>=345) return min>130?['وردي','Pink']:['أحمر','Red'];
  if (h<50) return min>145?['بيج','Beige']:max<195?['بني','Brown']:['برتقالي','Orange'];
  if (h<70) return ['أصفر','Yellow'];
  if (h<160) return ['أخضر','Green'];
  if (h<195) return ['فيروزي','Teal'];
  if (h<255) return ['أزرق','Blue'];
  return h<310?['بنفسجي','Purple']:['وردي','Pink'];
}

const ICONS={
  spark:`<path d="M48 24l6 14 15 3-11 10 3 15-13-7-13 7 3-15-11-10 15-3 6-14Z" fill="#D99AA8"/>`,
  palette:`<circle cx="36" cy="42" r="12" fill="#D99AA8"/><circle cx="57" cy="35" r="12" fill="#B8C49A"/><circle cx="59" cy="56" r="12" fill="#D8C1E8"/><path d="M38 68c9 6 21 4 28-3" fill="none" stroke="#E6B77A" stroke-width="4" stroke-linecap="round"/>`,
  story:`<path d="M26 30h34a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8H44l-10 9V60h-8a8 8 0 0 1-8-8V38a8 8 0 0 1 8-8Z" fill="#F3DCE2" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M34 42h16M34 50h10" stroke="#6B4A55" stroke-width="3" stroke-linecap="round"/><path d="M64 24l10 12" stroke="#E6B77A" stroke-width="4" stroke-linecap="round"/>`,
  game:`<rect x="28" y="28" width="40" height="40" rx="9" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3"/><circle cx="39" cy="39" r="3" fill="#6B4A55"/><circle cx="57" cy="57" r="3" fill="#6B4A55"/><circle cx="48" cy="48" r="3.5" fill="#D99AA8"/>`,
  camera:`<path d="M36 32l4-7h16l4 7" fill="#E6B77A" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><rect x="22" y="32" width="52" height="34" rx="9" fill="#B8C49A" stroke="#6B4A55" stroke-width="3"/><circle cx="48" cy="49" r="11" fill="#FCECEC" stroke="#6B4A55" stroke-width="3"/><circle cx="48" cy="49" r="5" fill="#D99AA8"/>`,
  craft:`<circle cx="35" cy="35" r="7" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3"/><circle cx="35" cy="61" r="7" fill="#D99AA8" stroke="#6B4A55" stroke-width="3"/><path d="M41 39l32 28M41 57l32-28" fill="none" stroke="#6B4A55" stroke-width="3.5" stroke-linecap="round"/>`,
  reading:`<path d="M20 32c10-4 20-4 28 2 8-6 18-6 28-2v36c-10-4-20-4-28 2-8-6-18-6-28-2V32Z" fill="#FCECEC" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M48 34v36M30 42h10M56 42h10" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/><path d="M64 23v14l-5-3-5 3V23" fill="#D99AA8"/>`,
  rest:`<path d="M28 40h38v12a17 17 0 0 1-17 17h-4a17 17 0 0 1-17-17V40Z" fill="#F3DCE2" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M66 45h5a8 8 0 0 1 0 16h-5" fill="none" stroke="#E6B77A" stroke-width="3.5" stroke-linecap="round"/><path d="M38 31c0-5 4-5 4-10M50 31c0-5 4-5 4-10" fill="none" stroke="#D99AA8" stroke-width="3" stroke-linecap="round"/><path d="M24 76h46" stroke="#6B4A55" stroke-width="3" stroke-linecap="round"/>`,
  explore:`<circle cx="48" cy="48" r="25" fill="#B8C49A" stroke="#6B4A55" stroke-width="3"/><path d="M60 36 52 52 36 60l8-16 16-8Z" fill="#E6B77A" stroke="#6B4A55" stroke-width="2.5" stroke-linejoin="round"/><circle cx="48" cy="48" r="3" fill="#6B4A55"/>`,
  '20_questions':`<path d="M28 24h40a10 10 0 0 1 10 10v18a10 10 0 0 1-10 10H48L34 74V62h-6a10 10 0 0 1-10-10V34a10 10 0 0 1 10-10Z" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M42 40a6 6 0 1 1 10 4c-2 2-4 3-4 6" fill="none" stroke="#6B4A55" stroke-width="3.5" stroke-linecap="round"/><circle cx="48" cy="56" r="2" fill="#6B4A55"/>`,
  word_guess:`<rect x="20" y="32" width="16" height="24" rx="4" fill="#D99AA8"/><rect x="40" y="32" width="16" height="24" rx="4" fill="#B8C49A"/><rect x="60" y="32" width="16" height="24" rx="4" fill="#E6B77A"/><path d="M27 44h3M47 44h3M67 44h3M26 68h44" fill="none" stroke="#6B4A55" stroke-width="3.5" stroke-linecap="round"/>`,
  logic_puzzle:`<rect x="22" y="24" width="20" height="20" rx="4" fill="#D99AA8"/><rect x="46" y="24" width="20" height="20" rx="4" fill="#B8C49A"/><rect x="22" y="48" width="20" height="20" rx="4" fill="#D8C1E8"/><rect x="46" y="48" width="20" height="20" rx="4" fill="#FCECEC" stroke="#6B4A55" stroke-width="2.5" stroke-dasharray="4 4"/><path d="M56 58h8M60 54v8" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/>`,
  story_together:`<path d="M18 28h30a8 8 0 0 1 8 8v8a8 8 0 0 1-8 8H34l-8 7v-7h-8a8 8 0 0 1-8-8v-8a8 8 0 0 1 8-8Z" fill="#F3DCE2" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M50 46h28a8 8 0 0 1 8 8v8a8 8 0 0 1-8 8h-6v7l-8-7H50a8 8 0 0 1-8-8v-8a8 8 0 0 1 8-8Z" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/>`,
  drawing_challenge:`<path d="M24 68l6-14 28-30 11 11-30 30-15 3Z" fill="#E6B77A" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M58 24l11 11M48 44l11 11M26 71l6-4-4-4-2 8Z" fill="#D99AA8" stroke="#6B4A55" stroke-width="2.5" stroke-linejoin="round"/><path d="M26 78c14 4 28 3 44-4" fill="none" stroke="#D99AA8" stroke-width="3" stroke-linecap="round"/>`,
  quiz_battle:`<rect x="26" y="24" width="44" height="48" rx="8" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3"/><rect x="38" y="18" width="20" height="10" rx="4" fill="#E6B77A" stroke="#6B4A55" stroke-width="2.5"/><path d="M35 40l4 4 7-7M35 54l4 4 7-7M52 42h10M52 56h10" fill="none" stroke="#6B4A55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  quick_maths:`<rect x="28" y="20" width="40" height="54" rx="8" fill="#B8C49A" stroke="#6B4A55" stroke-width="3"/><rect x="36" y="28" width="24" height="10" rx="3" fill="#FCECEC" stroke="#6B4A55" stroke-width="2"/><path d="M37 47h8M41 43v8M53 47h8M37 61h8M53 57v8M53 61h8" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/>`,
  odd_one_out:`<circle cx="27" cy="48" r="9" fill="#D99AA8"/><circle cx="47" cy="48" r="9" fill="#B8C49A"/><rect x="60" y="39" width="18" height="18" rx="5" fill="#D8C1E8"/><path d="M23 68h50" fill="none" stroke="#E6B77A" stroke-width="3.5" stroke-linecap="round"/>`,
  pattern_maker:`<circle cx="24" cy="40" r="8" fill="#D99AA8"/><rect x="40" y="32" width="16" height="16" rx="4" fill="#B8C49A"/><circle cx="72" cy="40" r="8" fill="#D8C1E8"/><path d="M22 60h12M40 60h16M64 60h12" fill="none" stroke="#E6B77A" stroke-width="4" stroke-linecap="round"/><path d="M72 68l7 7M79 68l-7 7" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/>`,
  watercolor:`<path d="M48 18s18 18 18 30a18 18 0 0 1-36 0c0-12 18-30 18-30Z" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M38 52c2 7 7 10 13 10" fill="none" stroke="#FCECEC" stroke-width="3.5" stroke-linecap="round"/><path d="M26 78c8-4 16-4 24 0s16 4 24 0" fill="none" stroke="#D99AA8" stroke-width="3" stroke-linecap="round"/>`,
  pencils:`<path d="M24 68l5-14 30-30 10 10-30 30-15 4Z" fill="#E6B77A" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M49 24l10 10M30 54l10 10M24 68l7-2-5-5-2 7Z" fill="#D99AA8" stroke="#6B4A55" stroke-width="2.5" stroke-linejoin="round"/><path d="M54 64l16-16 8 8-16 16-10 2 2-10Z" fill="#B8C49A" stroke="#6B4A55" stroke-width="2.5" stroke-linejoin="round"/>`,
  fountain_pen:`<path d="M48 18l16 34-16 12-16-12 16-34Z" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M48 36v18" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/><circle cx="48" cy="54" r="3" fill="#D99AA8"/><path d="M28 76c12-4 28-4 40 0" fill="none" stroke="#E6B77A" stroke-width="3.5" stroke-linecap="round"/>`,
  origami:`<path d="M20 56l24-24 10 14 22-14-12 28-20 12-24-16Z" fill="#F3DCE2" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M44 32l10 14-24 10M76 32 54 46l-20 12" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 62l-12 8M64 56l6 14" fill="none" stroke="#D99AA8" stroke-width="3" stroke-linecap="round"/>`,
  clay:`<path d="M24 46h48c0 16-10 28-24 28S24 62 24 46Z" fill="#E6B77A" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M32 38c4-6 10-8 16-8s12 2 16 8" fill="none" stroke="#D99AA8" stroke-width="3" stroke-linecap="round"/><path d="M38 48c2 10 6 16 10 20" fill="none" stroke="#FCECEC" stroke-width="3.5" stroke-linecap="round"/>`,
  knitting:`<circle cx="42" cy="54" r="20" fill="#D99AA8" stroke="#6B4A55" stroke-width="3"/><path d="M28 44c10 2 20 8 26 18M30 64c8-8 18-12 28-12M38 36c8 6 12 14 14 23" fill="none" stroke="#FCECEC" stroke-width="2.5" stroke-linecap="round"/><path d="M58 22l16 38M70 18l-10 42" fill="none" stroke="#6B4A55" stroke-width="3" stroke-linecap="round"/><path d="M64 62l10 10" fill="none" stroke="#E6B77A" stroke-width="3.5" stroke-linecap="round"/>`,
  crochet:`<path d="M28 68L64 24a7 7 0 1 1 5 5L33 73" fill="none" stroke="#6B4A55" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 48c10-8 18-8 26 0s16 8 26 0" fill="none" stroke="#D99AA8" stroke-width="3.5" stroke-linecap="round"/><path d="M26 62c10-8 18-8 26 0s14 8 22 2" fill="none" stroke="#D8C1E8" stroke-width="3.5" stroke-linecap="round"/><circle cx="32" cy="74" r="6" fill="#B8C49A" stroke="#6B4A55" stroke-width="2.5"/>`,
  framing:`<path d="M24 34V24h12M72 34V24H60M24 62v10h12M72 62v10H60" fill="none" stroke="#6B4A55" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="48" cy="48" r="13" fill="#E6B77A" stroke="#6B4A55" stroke-width="3"/><circle cx="48" cy="48" r="6" fill="#FCECEC"/><path d="M28 38l8-8" fill="none" stroke="#D99AA8" stroke-width="3" stroke-linecap="round"/>`,
  jigsaw:`<path d="M32 28h12a6 6 0 1 1 11 0h11v12a6 6 0 1 1 0 11v11H55a6 6 0 1 0-11 0H32V50a6 6 0 1 1 0-11V28Z" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M32 40h4M60 50v4" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/>`,
  reading_nook:`<path d="M20 30c10-4 20-4 28 2 8-6 18-6 28-2v36c-10-4-20-4-28 2-8-6-18-6-28-2V30Z" fill="#F3DCE2" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M48 32v36M30 42h10M56 42h10" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/><path d="M60 22l7 7-13 13-7 2 2-7 11-15Z" fill="#B8C49A" stroke="#6B4A55" stroke-width="2" stroke-linejoin="round"/>`,
  beading:`<path d="M18 50c10-12 20 12 30 0s20 12 30 0" fill="none" stroke="#6B4A55" stroke-width="3" stroke-linecap="round"/><circle cx="30" cy="50" r="7" fill="#D99AA8" stroke="#6B4A55" stroke-width="2.5"/><circle cx="48" cy="50" r="7" fill="#B8C49A" stroke="#6B4A55" stroke-width="2.5"/><circle cx="66" cy="50" r="7" fill="#D8C1E8" stroke="#6B4A55" stroke-width="2.5"/><circle cx="30" cy="68" r="4" fill="#E6B77A"/><circle cx="67" cy="33" r="4" fill="#F3DCE2"/>`,
  sewing:`<rect x="26" y="26" width="24" height="32" rx="4" fill="#D99AA8" stroke="#6B4A55" stroke-width="3"/><path d="M26 34h24M26 50h24" fill="none" stroke="#FCECEC" stroke-width="3"/><path d="M52 40c16 4 20 16 8 24-6 4-12 2-14-2" fill="none" stroke="#6B4A55" stroke-width="3" stroke-linecap="round"/><path d="M60 58l14-26" fill="none" stroke="#B8C49A" stroke-width="3.5" stroke-linecap="round"/><circle cx="75" cy="30" r="2.5" fill="#6B4A55"/>`,
  floristry:`<path d="M38 52c0 12 2 18 4 26h12c2-8 4-14 4-26" fill="#D8C1E8" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M48 52V28M48 40c-8-4-12-12-12-18M48 44c8-4 12-10 14-18" fill="none" stroke="#B8C49A" stroke-width="3" stroke-linecap="round"/><circle cx="36" cy="22" r="6" fill="#D99AA8"/><circle cx="62" cy="26" r="6" fill="#E6B77A"/><circle cx="48" cy="20" r="6" fill="#F3DCE2"/>`,
  collage:`<rect x="22" y="24" width="28" height="34" rx="3" fill="#F3DCE2" stroke="#6B4A55" stroke-width="3" transform="rotate(-8 22 24)"/><rect x="38" y="34" width="30" height="32" rx="3" fill="#B8C49A" stroke="#6B4A55" stroke-width="3" transform="rotate(9 38 34)"/><path d="M52 44l10 4-8 8Z" fill="#D99AA8"/><circle cx="32" cy="42" r="4" fill="#E6B77A"/>`,
  weaving:`<rect x="24" y="28" width="48" height="40" rx="6" fill="#F3DCE2"/><path d="M40 30v36M56 30v36" fill="none" stroke="#D99AA8" stroke-width="7"/><path d="M26 40h20M42 52h20M58 40h12M26 64h20" fill="none" stroke="#B8C49A" stroke-width="6"/><rect x="24" y="28" width="48" height="40" rx="6" fill="none" stroke="#6B4A55" stroke-width="3"/>`,
  printmaking:`<path d="M48 20c16 8 20 24 12 36-8 4-18 2-24-6-8-12-2-26 12-30Z" fill="#B8C49A" stroke="#6B4A55" stroke-width="3" stroke-linejoin="round"/><path d="M48 26v34M38 40l10 6 10-8M36 50l12 6" fill="none" stroke="#6B4A55" stroke-width="2.5" stroke-linecap="round"/><rect x="22" y="64" width="52" height="10" rx="5" fill="#E6B77A" stroke="#6B4A55" stroke-width="2.5"/>`
};

const ACTIVITY_ICONS={
  'ألوان':'palette','colors':'palette',
  'حكاية':'story','story':'story',
  'لعبة':'game','game':'game','games':'game',
  'تصوير':'camera','photography':'camera',
  'حرفة':'craft','craft':'craft',
  'قراءة':'reading','reading':'reading',
  'راحة':'rest','rest':'rest',
  'استكشاف':'explore','explore':'explore'
};

const HOBBY_ICONS={
  watercolor_mini:'watercolor',colored_pencil_shade:'pencils',fountain_pen_notes:'fountain_pen',
  origami_fold:'origami',clay_pinch:'clay',knitting_swatch:'knitting',crochet_stitch:'crochet',
  photo_framing:'framing',jigsaw_pause:'jigsaw',five_min_reading:'reading_nook'
};

/** @param {HTMLElement} container @param {Context} ctx */
export function renderStyleStudio(container,ctx) {
  const {lang,t,panel,button,btn,field,select,tabs,esc}=studio(container,ctx);
  tabs({evaluate:[t('تقييم إطلالة','Evaluate Outfit'),evaluate],palettes:[t('٢٤ لوحة ألوان','24 Palettes'),palettes]});
  function evaluate() {
    const weather=ctx.getWeatherSummary?.();
    const temp=Number(weather?.tempC??weather?.temp);
    panel.innerHTML=`<label><input name="blur" type="checkbox" checked> ${t('تمويه أعلى ٢٨٪ من الصورة','Blur top 28% of photo')}</label>
      <p>${t('التمويه لا يكتشف الوجوه. الصورة محلية والتقييم يعتمد على اختياراتك فقط.','Band blur cannot detect faces. The photo stays here. Feedback uses your selections only.')}</p>
      <label>${t('صورة الإطلالة كاملة','Full outfit photo')} <input name="photo" type="file" accept="image/*" capture="environment"></label>
      <div data-preview role="status"></div>${button('clear',t('إزالة الصورة','Remove photo'))}
      <div data-pieces class="space-stack"></div>${button('add',t('قطعة أخرى','Add piece'))}
      <div class="btn-row-wrap">${select('occasion',t('المناسبة','Occasion'),Object.keys(OCCASION_PROFILES),'casual',
        lang==='ar'?['جامعة','عمل','رسمي','يومي','رياضة','طريق ممطر','منزل']:[])}
      <label>${t('الحرارة','Temperature')} °C <input name="temp" type="number" min="-60" max="60" value="${Number.isFinite(temp)?temp:''}"></label>
      <label><input type="checkbox" name="rain" ${weather?.isRainy?'checked':''}> ${t('مطر','Rain')}</label></div>
      <output aria-live="polite"></output>${button('ask',t('مناقشة مع المساعد','Ask AI'))}`;
    const pieces=/** @type {HTMLElement} */(panel.querySelector('[data-pieces]'));
    const preview=/** @type {HTMLElement} */(panel.querySelector('[data-preview]'));
    const output=/** @type {HTMLOutputElement} */(panel.querySelector('output'));
    const file=field('photo'), blur=field('blur'), ask=btn('ask');
    let blocked=false, generation=0;
    function garments() {
      return Array.from(pieces.children,row=>{
        const [category,color,pattern]=row.querySelectorAll('select');
        return {category:category.value,color:color.value,pattern:pattern.value};
      });
    }
    function feedback() {
      ask.disabled=blocked || !ctx.onOpenAi;
      output.textContent='';
      if (blocked) return;
      const result=evaluateOutfit({garments:garments(),occasion:field('occasion').value,locale:lang,
        weatherTempC:field('temp').value===''?null:Number(field('temp').value),isRainy:field('rain').checked});
      output.innerHTML=`<p>${esc(result.strengths[0]?.[lang]||result.summary[lang])}</p><strong>${esc(result.gentleTweak[lang])}</strong>`;
    }
    /** @param {string} category @param {string} color */
    function piece(category,color) {
      const row=document.createElement('div');
      row.className='btn-row-wrap';
      row.innerHTML=select('piece',t('قطعة','Piece'),GARMENT_CATEGORIES,category,
        lang==='ar'?'بلوزة بنطال فستان معطف حجاب حذاء حقيبة إكسسوار زيّ تريكو رياضة'.split(' '):[])+
        select('color',t('لون','Color'),Object.keys(COLOR_PALETTE),color,
          lang==='ar'?'أسود أبيض سكري عاجي رمادي رمادي فحمي بيج كريمي جملي عسلي بني كحلي جينز أزرق سماوي فيروزي أخضر زيتوني مريمي نبيتي أحمر مرجاني وردي زهري لافندر بنفسجي خردلي أصفر برتقالي ذهبي فضي'.split(' '):[])+
        select('pattern',t('نقشة','Pattern'),PATTERN_TYPES,'solid',lang==='ar'?'سادة مخطط كاروهات زهور هندسي منقّط بارز مطبوع'.split(' '):[])+button('remove',t('إزالة','Remove'));
      row.querySelector('button')?.addEventListener('click',()=>{if(pieces.childElementCount>1) row.remove(); feedback();});
      pieces.append(row);
    }
    function clear() {
      generation++;
      file.value='';
      const canvas=preview.querySelector('canvas');
      if (canvas) canvas.width=0;
      preview.replaceChildren();
    }
    btn('clear').onclick=()=>{clear(); blocked=false; feedback();};
    blur.onchange=()=>{
      clear();
      file.disabled=!blur.checked;
      blocked=!blur.checked;
      if (blocked) preview.textContent=t('فعّلي التمويه لاستخدام الصور','Enable blur to use photos');
      feedback();
    };
    file.onchange=async()=>{
      const image=file.files?.[0];
      clear();
      const token=generation;
      blocked=true;
      feedback();
      try {
        if (!image || !blur.checked) throw Error();
        const canvas=await protectedPreview(image);
        if (token!==generation || !blur.checked || !panel.contains(preview)) {canvas.width=0; return;}
        preview.append(canvas);
        blocked=false;
        feedback();
      } catch {
        if (token===generation) {
          blocked=true;
          preview.textContent=t('تعذر التمويه بأمان. تم حظر المعاينة والتقييم. أزيلي الصورة للمتابعة يدويًا.',
            'Blur failed. Preview and review blocked. Remove the photo to continue manually.');
          feedback();
        }
      }
    };
    ask.onclick=()=>{if(!blocked) ctx.onOpenAi?.(t('اقترحي تغييرًا واحدًا لتنسيق ألوان الملابس فقط ','Suggest one clothing color adjustment only ')+JSON.stringify({garments:garments()}));};
    btn('add').onclick=()=>{piece('accessory','camel'); feedback();};
    piece('top','ivory');
    piece('bottom','navy');
    const edit=/** @param {Event} e */ e=>{if(e.target!==file && e.target!==blur) feedback();};
    panel.addEventListener('input',edit);
    feedback();
    return ()=>{clear(); panel.removeEventListener('input',edit);};
  }

  function palettes() {
    let active=true;
    panel.textContent=t('تحميل اللوحات…','Loading palettes…');
    loadWardrobePalettes().then(data=>{
      /** @type {Palette[]} */
      const all=data;
      if (!active) return;
      const occasions=[...new Set(all.map(p=>p.occasion))];
      const names=['Work','Campus','Evening','Picnic','Everyday','Meetup','Cold','Meeting','Travel','Walk','Event','Visit','Morning','Lecture','Autumn','Lunch','Commute','Winter','Night out'];
      panel.innerHTML=`<div class="btn-row-wrap">${select('occasion',t('المناسبة','Occasion'),['',...occasions],'',[t('الكل','All'),...(lang==='ar'?occasions:names)])}
        ${select('mood',t('المزاج','Mood'),['','light','deep'],'',[t('الكل','All'),t('فاتح','Light'),t('عميق','Deep')])}</div><div class="sp-grid"></div>`;
      function draw() {
        const cards=all.map(p=>{
          const colors=p.colors.filter(c=>/^#[0-9a-f]{6}$/i.test(c));
          const mood=colors.reduce((n,c)=>n+[1,3,5].reduce((v,k)=>v+parseInt(c.slice(k,k+2),16),0),0)>=colors.length*420?'light':'deep';
          if ((field('mood').value && field('mood').value!==mood) || (field('occasion').value && field('occasion').value!==p.occasion)) return '';
          return `<article class="sp-palette"><h3>${esc(p[lang])}</h3>
            <div class="sp-swatches">${colors.map(c=>{const [arName,enName]=colorName(c);return `<div class="sp-swatch">
              <span class="sp-swatch-chip" style="background:${c}"></span>
              <span class="sp-swatch-name">${esc(arName)} · ${esc(enName)}</span>
              <small class="sp-swatch-hex">${esc(c)}</small></div>`;}).join('')}</div>
            <small class="sp-occasion">${esc(p.occasion)}</small></article>`;
        }).join('');
        if (panel.lastElementChild) panel.lastElementChild.innerHTML=cards||esc(t('لا توجد لوحات مطابقة','No matching palettes'));
      }
      field('occasion').onchange=field('mood').onchange=draw;
      draw();
    }).catch(()=>{if(active) panel.textContent=t('تعذر تحميل اللوحات','Palettes unavailable');});
    return ()=>{active=false;};
  }
}


/** @param {HTMLElement} container @param {Context} ctx */
export async function renderPlayStudio(container,ctx) {
  const {lang,t,panel,button,btn,field,select,tabs,esc,link}=studio(container,ctx);
  const {state}=ctx;
  panel.textContent=t('تحميل الأفكار…','Loading ideas…');
  /** @type {Activity[]} */
  const activities=await loadPlayPack().catch(()=>[]);
  /** @param {string} key @param {string} [label] */
  const icon=(key,label='')=>`<span class="sp-icon"><svg viewBox="0 0 96 96" role="img" aria-label="${esc(label)}" focusable="false"><rect x="10" y="10" width="76" height="76" rx="24" fill="#FCECEC"/>${ICONS[key]||ICONS.spark}</svg></span>`;
  tabs({
    five:[t('عندي 5 دقايق','5-Min Break'),five],
    games:[t('ألعاب وهوايات','Games & Hobbies'),games],
    recs:[t('كتب وأفلام','Books & Movies'),recs]
  });

  function five() {
    /** @param {Activity} a */
    function card(a) {
      const group=String(a.group||'');
      const key=ACTIVITY_ICONS[group]||ACTIVITY_ICONS[group.toLowerCase()]||'spark';
      return `<article class="sp-focus-card">${icon(key,a[lang])}
        <h3>${esc(a[lang])}</h3><small class="sp-muted">${esc(String(a.minutes))} ${t('دقائق','min')}</small></article>`;
    }
    panel.innerHTML=`<div class="sp-focus"></div><div class="btn-row-wrap">${button('swap',t('غيريها','Swap'))}
      ${button('timer',t('ابدئي مؤقت 5 د','Start 5-min timer'))}<output role="timer"></output></div>
      <details><summary>${t('كل الأفكار','All ideas')} (${activities.length})</summary><div class="sp-grid">${activities.map(card).join('')}</div></details>`;
    const clock=/** @type {HTMLOutputElement} */(panel.querySelector('output'));
    let timer=0;
    function stop() {window.clearInterval(timer); timer=0; clock.textContent=''; btn('timer').textContent=t('ابدئي مؤقت 5 د','Start 5-min timer');}
    function swap() {
      stop();
      const recentIds=state.recentActivityIds||[];
      const item=pickNextMicroActivity(activities,{maxMinutes:5,recentIds});
      if (!container.contains(panel)) return;
      if (!item) {panel.textContent=t('الأفكار غير متاحة','Ideas unavailable');return;}
      state.recentActivityIds=[...recentIds,item.id].slice(-7);
      if(panel.firstElementChild) panel.firstElementChild.innerHTML=card(item);
      ctx.saveNow(false);
    }
    btn('swap').onclick=swap;
    btn('timer').onclick=()=>{
      if(timer) return stop();
      const end=Date.now()+300000;
      btn('timer').textContent=t('إيقاف','Stop');
      function tick() {
        if (!clock.isConnected) {window.clearInterval(timer); return;}
        const left=Math.max(0,Math.ceil((end-Date.now())/1000));
        if (!left) {stop(); ctx.toast(t('انتهت الدقائق الخمس','Five minutes are up')); return;}
        clock.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
      }
      timer=window.setInterval(tick,1000);
      tick();
    };
    swap();
    return ()=>window.clearInterval(timer);
  }

  function games() {
    // The base catalog has six engines. Use the quiz engine for three extra local decks.
    const extras=[
      {icon:'quick_maths',title:t('حساب سريع','Quick maths'),pairs:[['7 + 8','15'],['12 × 3','36'],['45 − 17','28']]},
      {icon:'odd_one_out',title:t('الرقم المختلف','Odd one out'),pairs:[['2 · 4 · 7 · 8','7'],['5 · 10 · 12 · 15','12'],['1 · 4 · 9 · 12','12']]},
      {icon:'pattern_maker',title:t('أكملي النمط','Pattern maker'),pairs:[['A B A B …','A'],['X Y Y X Y …','Y'],['C B A C B …','A']]}
    ];
    /** @type {Array<{title:string,summary:string,id:Parameters<typeof createGameSession>[0],icon:string,cards?:{question:string,answer:string,hint:string}[]}>} */
    const choices=GAME_CATALOG.map(g=>({title:g.title[lang],summary:g.summary[lang],id:g.id,icon:g.id}));
    for (const extra of extras) choices.push({title:extra.title,summary:t('ثلاث جولات قصيرة','Three short rounds'),id:'quiz_battle',icon:extra.icon,
      cards:extra.pairs.map(([question,answer])=>({question,answer,hint:t('راجعي النمط أو العملية','Check the sequence or operation')}))});
    /** @type {Array<{title:string,exercise:string,icon:string}>} */
    const hobbies=FIVE_MINUTE_HOBBIES.map(h=>({title:h.title[lang],exercise:h.exercise[lang],icon:HOBBY_ICONS[h.id]||'craft'}));
    hobbies.push(
      {title:t('الخرز','Beading'),exercise:t('رتّبي ست خرزات في نمط متكرر.','Lay six beads in a repeating pattern.'),icon:'beading'},
      {title:t('الخياطة','Sewing'),exercise:t('جرّبي صف غرز على قصاصة قماش.','Sew a short running stitch on scrap cloth.'),icon:'sewing'},
      {title:t('الزهور','Floristry'),exercise:t('نسّقي ثلاثة سيقان بأطوال مختلفة.','Arrange three stems at different heights.'),icon:'floristry'},
      {title:t('الكولاج','Collage'),exercise:t('كوّني منظرًا من ثلاث قصاصات.','Make a landscape from three paper scraps.'),icon:'collage'},
      {title:t('النسيج','Weaving'),exercise:t('انسجي أربعة أشرطة ورقية.','Weave four strips of paper together.'),icon:'weaving'},
      {title:t('الطباعة','Printmaking'),exercise:t('اطبعي ملمس ورقة شجر بقلم رصاص.','Make a pencil rubbing of a leaf.'),icon:'printmaking'}
    );
    panel.innerHTML=`<div data-session tabindex="-1" class="space-stack"></div><div class="sp-grid">${choices.map((g,i)=>
      `<article>${icon(g.icon,g.title)}<h3>${esc(g.title)}</h3><p>${esc(g.summary)}</p>${button('game'+i,t('ابدئي','Start'))}</article>`).join('')}</div>
      <h3>${t('هوايات','Hobbies')} · ${hobbies.length}</h3><div class="sp-grid">${hobbies.map(h=>
      `<article>${icon(h.icon,h.title)}<h4>${esc(h.title)}</h4><p>${esc(h.exercise)}</p></article>`).join('')}</div>`;
    const box=/** @type {HTMLElement} */(panel.firstElementChild);
    /** @type {Record<string,string>} */
    const prompts={seq_fib:'2, 3, 5, 8, 13, …',seq_double:'3, 6, 12, 24, …',
      order_cups:t('B قبل A وC بعد A. ما الأول؟','B before A, C after A. Which comes first?'),
      draw_leaf:t('ارسمي ورقة بظل جانبي','Draw a leaf shaded on one side'),
      draw_mug:t('ارسمي كوبًا بثلاثة خطوط','Draw a mug in three strokes'),
      draw_window:t('ارسمي منظر النافذة بمربعات','Sketch a window view using boxes')};
    choices.forEach((game,i)=>{btn('game'+i).onclick=()=>{
      const {id,cards,title}=game;
      let session=createGameSession(id,{locale:lang,cards,maxRounds:cards?.length});
      /** @param {Parameters<typeof applyGameAction>[1]} action */
      function move(action) {
        const result=applyGameAction(session,action);
        session=result.session;
        draw(result.hint?.[lang] ?? ('answer' in result && typeof result.answer==='boolean'? (result.answer?t('نعم','Yes'):t('لا','No')):
          'correct' in result && typeof result.correct==='boolean'?(result.correct?t('صحيح','Correct'):t('إجابة غير صحيحة','Incorrect')):''));
      }
      function draw(message='') {
        const s=session.state, active=session.status==='active';
        const quiz=s.deck?.[s.currentIndex];
        const prompt=quiz?[quiz.question[lang],...quiz.options].join(' · '):
          s.lines?s.lines.map(/** @param {{text:string|{ar:string,en:string}}} l */ l=>typeof l.text==='string'?l.text:l.text[lang]).join(' '):
          prompts[s.promptId||s.puzzleOrder?.[s.currentIndex]]||game.summary;
        box.innerHTML=`<h3>${esc(title)}</h3><p role="status">${esc(session.a11y.liveAnnouncement)} ${esc(message)}</p>
          <p>${esc(prompt)}</p>${active?`<form class="btn-row-wrap"><label>${t('دورك','Your turn')} <input name="move" maxlength="300" required></label>
          <button type="submit" class="btn sm">${t('تأكيد','Submit')}</button></form>
          ${id==='20_questions'?select('attr',t('هل هو','Is it'),['living','indoor','handheld','kitchen','round','edible'],'',
            lang==='ar'?['حي','بالمنزل','محمول','بالمطبخ','مستدير','يؤكل']:[])+button('question',t('اسألي','Ask')):''}
          ${button('hint',t('تلميح','Hint'))}`:''}
          <div class="btn-row-wrap">${button('back',t('تراجع','Undo'))}${button('ai',t('العب مع المساعد','Play with AI'))}</div>`;
        btn('back').disabled=!session.canUndo;
        btn('back').onclick=()=>move({type:'undo'});
        btn('ai').disabled=!ctx.onOpenAi;
        btn('ai').onclick=()=>ctx.onOpenAi?.(t('العبي معي جولة من ','Play one round with me of ')+title);
        if (!active) return;
        btn('hint').onclick=()=>move({type:'hint'});
        if(id==='20_questions') btn('question').onclick=()=>move({type:'ask',attr:field('attr').value});
        box.querySelector('form')?.addEventListener('submit',e=>{
          e.preventDefault();
          const value=field('move').value.trim();
          if (value) move({type:id==='story_together'?'turn':id==='drawing_challenge'?'complete':
            id==='20_questions'||id==='word_guess'?'guess':'answer',value});
        });
      }
      if(id==='word_guess') move({type:'hint'}); else draw();
      box.focus();
    };});
  }

  function recs() {
    panel.innerHTML=`<div class="btn-row-wrap">${select('kind',t('النوع','Type'),['book','movie'],'book',[t('كتب','Books'),t('أفلام','Movies')])}
      ${select('rating',t('التصنيف الأقصى','Maximum rating'),['G','PG','PG-13'],'PG-13')}</div><article></article>`;
    const box=/** @type {HTMLElement} */(panel.lastElementChild);
    function refresh() {
      const category=field('kind').value==='book'?'book':'movie';
      const ageRatingMax=field('rating').value;
      const prefs=state.recommendationState;
      const key=category+'-'+ageRatingMax;
      const positions=state.playAlternatives??={};
      const found=getRecommendations({category,ageRatingMax,locale:lang,catalog:[...LOCAL_RECOMMENDATION_CATALOG],
        seenIds:prefs?.seenIds,excludedIds:prefs?.excludedIds});
      const count=found.items.length;
      const index=count?(positions[key]||0)%count:0;
      const item=found.items[index];
      if(!item) {box.textContent=t('لا توجد اقتراحات أخرى بهذا التصنيف','No more matches for this rating');return;}
      const m=item.metadata;
      box.innerHTML=`<h3>${link(item.sourceLink||'',item.title[lang])}</h3>
        <small>${esc(m.ageRating)} · ${esc(String(m.pages||m.runtimeMin))} ${m.pages?t('صفحة','pages'):t('دقيقة','min')}</small>
        <p>${esc(item.reason[lang])} · ${esc((m.subgenre||'').replaceAll('_',' '))}</p>
        <div class="btn-row-wrap">${button('seen',t('شاهدته بالفعل','Already seen'))}${button('not_my_taste',t('مش ذوقي','Not my taste'))}
        ${button('alternative',t('بديل','Alternative'))}</div>`;
      for(const action of /** @type {const} */(['seen','not_my_taste'])) btn(action).onclick=()=>{
        state.recommendationState=recordRecommendationAction(prefs||{},{itemId:item.id,action});
        positions[key]=0;
        refresh(); ctx.saveNow(false);
      };
      btn('alternative').disabled=count<2;
      btn('alternative').onclick=()=>{positions[key]=(index+1)%count; refresh(); ctx.saveNow(false);};
    }
    field('kind').onchange=field('rating').onchange=refresh;
    refresh();
  }
}

/** @returns {Promise<Record<string,unknown>|unknown[]|null>} */
async function loadSpaceCovers() {
  try {
    const response=await fetch('./data/space-covers.json');
    if(!response.ok) return null;
    const data=await response.json();
    return data&&typeof data==='object'?data:null;
  } catch { return null; }
}

/** @param {unknown} value @returns {{src:string,altAr:string,altEn:string}|null} */
function coverEntry(value) {
  if (typeof value==='string') return value.trim()?{src:value.trim(),altAr:'',altEn:''}:null;
  if (Array.isArray(value)) {
    for (const entry of value) {const found=coverEntry(entry); if(found) return found;}
    return null;
  }
  if (!value||typeof value!=='object') return null;
  const row=/** @type {Record<string,unknown>} */(value);
  const src=row.photoSrc??row.src??row.image??row.photo??row.path??row.url??row.cover;
  if (typeof src!=='string'||!src.trim()) return null;
  const alt=typeof row.photoAlt==='string'?row.photoAlt:typeof row.alt==='string'?row.alt:typeof row.title==='string'?row.title:'';
  return {src:src.trim(),
    altAr:typeof row.altAr==='string'?row.altAr:alt,
    altEn:typeof row.altEn==='string'?row.altEn:alt};
}

/** @param {unknown} value @param {string} id @param {number} day @returns {{src:string,altAr:string,altEn:string}|null} */
function selectCover(value,id,day) {
  if (Array.isArray(value)) {
    const exact=value.find(entry=>entry&&typeof entry==='object'&&/** @type {Record<string,unknown>} */(entry).id===id);
    if (exact) return coverEntry(exact);
    if (!value.length) return null;
    return coverEntry(value[Math.abs(Math.trunc(day))%value.length]);
  }
  if (value&&typeof value==='object') {
    const map=/** @type {Record<string,unknown>} */(value);
    if (typeof map.src==='string'||typeof map.photoSrc==='string'||typeof map.image==='string'||typeof map.cover==='string') return coverEntry(map);
    if (Object.hasOwn(map,id)) {const found=coverEntry(map[id]); if(found) return found;}
    if (Object.hasOwn(map,'default')) {const found=coverEntry(map.default); if(found) return found;}
    if (map.items) return selectCover(map.items,id,day);
    if (Array.isArray(map.list)) return selectCover(map.list,id,day);
    const entries=Object.values(map).map(coverEntry).filter(Boolean);
    if (entries.length) return entries[Math.abs(Math.trunc(day))%entries.length];
  }
  return coverEntry(value);
}

/** @param {unknown} data @param {'outfit'|'play'} kind @param {string} id @param {number} day */
function findSpaceCover(data,kind,id,day) {
  if (!data) return null;
  const keys=kind==='outfit'?['outfit','outfits','style','outfitStyle','outfit-style']:['play','plays','games','play-studio'];
  let root=/** @type {unknown} */(data);
  if (root&&!Array.isArray(root)&&typeof root==='object') {
    const wrapped=/** @type {Record<string,unknown>} */(root).covers;
    if (wrapped&&typeof wrapped==='object') root=wrapped;
  }
  if (Array.isArray(root)) {
    const matching=root.filter(entry=>{
      if (!entry||typeof entry!=='object') return true;
      const row=/** @type {Record<string,unknown>} */(entry);
      const tag=row.kind??row.section??row.space;
      return tag===undefined||tag===null||keys.includes(String(tag));
    });
    return selectCover(matching.length?matching:root,id,day);
  }
  if (root&&typeof root==='object') {
    const map=/** @type {Record<string,unknown>} */(root);
    for (const key of keys) {
      if (Object.hasOwn(map,key)) {const found=selectCover(map[key],id,day); if(found) return found;}
    }
    if (Object.hasOwn(map,id)) {const found=coverEntry(map[id]); if(found) return found;}
    if (map.items) {const found=selectCover(map.items,id,day); if(found) return found;}
  }
  return null;
}

/** @param {string} lang @param {boolean} style */
async function spotlight(lang,style) {
  const kind=style?'outfit':'play';
  const [items,covers]=await Promise.all([style?loadWardrobePalettes():loadPlayPack(),loadSpaceCovers()]);
  if(!items.length) throw Error('Empty spotlight pack');
  const now=new Date();
  const day=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
  const item=items[day%items.length], ar=lang==='ar';
  const title=ar?item.ar:item.en;
  const cover=findSpaceCover(covers,kind,item.id,day);
  const photoSrc=cover?.src||(style?'images/covers/outfit.webp':'images/covers/play.webp');
  const coverAlt=cover?(ar?cover.altAr:cover.altEn):'';
  const photoAlt=coverAlt||title;
  return {id:item.id,title,subtitle:'minutes' in item?item.minutes+(ar?' دقائق':' min'):item.colors.join(' · '),
    photoSrc,photoAlt};
}

/** @param {string} lang */
export function pickSpotlightStyleCard(lang) {return spotlight(lang,true);}
/** @param {string} lang */
export function pickSpotlightPlayCard(lang) {return spotlight(lang,false);}



