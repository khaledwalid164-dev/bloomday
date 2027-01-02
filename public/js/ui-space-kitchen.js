// @ts-check
import {
  loadMenuDrafts, searchUsdaFoods, filterRecipes, scaleRecipe, scaleStepText, buildShoppingList,
  refineKitchenSession, resetKitchenPreferences, maskCalories, createKitchenSession, createMealLogEntry,
  getRecipeAllergenInfo,
} from './kitchen.js';
import { renderArabicUsdaTab, renderDietBuilderTab, buildSafeDietPlan, isDietPlanStaleForExclusions } from './ui-kitchen-nutrition.js';
import { resolveMediaUrl } from './asset-url.js';
/** @typedef {'ar'|'en'} Lang
 * @typedef {Record<Lang,string>} Label
 * @typedef {{mode:string,url:string,verified:boolean,diffNoteAr?:string,diffNoteEn?:string,durationLabel?:string}} Video
 * @typedef {{recipeId:string,title:Label,mealCategory:string,minutesEstimated:number,servings:number,
 * ingredients:{name:Label,grams:number}[],steps:Record<Lang,string[]>,allergenTags:string[],
 * curatedImagePath?:string,curatedImageAvailable?:boolean,imageMatchType:string,imageMatchMismatch:boolean,
 * imageAttribution?:{credit:string,license:string,licenseUrl:string,sourceUrl:string},videoAr:Video,videoEn:Video}} Recipe
 * @typedef {{showCalories?:boolean,allergensExclude?:string[],portions?:Record<string,number>,
 * shopping?:string[],mealLog?:ReturnType<typeof createMealLogEntry>[],activeSubTab?:string,
 * query?:string,category?:string}} Preferences
 * @typedef {{kitchenState?:Preferences|null,dietPlan?:any}} State
 * @typedef {{lang:string,esc:(s:string)=>string,toast:(s:string,label?:string,action?:()=>void)=>void,state:State,
 * saveNow:(triggerCloud?:boolean)=>unknown,onOpenAi?:(prompt:string)=>unknown,initialRecipeId?:string}} Context
 */

/** @param {string} name */
async function readData(name) {
  const response = await fetch('data/' + name + '.json');
  if (!response.ok) throw Error(name);
  return response.json();
}

/** @returns {Promise<Recipe[]>} */
async function recipes() {
  return (await readData('recipes-bilingual')).recipes;
}

const meals = {
  breakfast: { ar:'فطار', en:'Breakfast' },
  lunch: { ar:'غداء', en:'Lunch' },
  dinner: { ar:'عشاء', en:'Dinner' },
  mains: { ar:'غداء وعشاء', en:'Lunch & dinner' },
  stews_comfort: { ar:'أطباق رئيسية ودسمة', en:'Hearty mains' },
  rice_pasta: { ar:'أرز ومعكرونة', en:'Rice & pasta' },
  grills_roasts: { ar:'مشويات وطواجن', en:'Grills & roasts' },
  fast_food: { ar:'وجبات سريعة ومقرمشات', en:'Fast food' },
  pizzas: { ar:'بيتزات', en:'Pizzas' },
  crepes: { ar:'كريبات', en:'Crepes' },
  sandwiches: { ar:'سندوتشات', en:'Sandwiches' },
  seafood: { ar:'مأكولات بحرية', en:'Seafood' },
  asian_bowls: { ar:'أطباق آسيوية', en:'Asian bowls' },
  healthy_protein: { ar:'صحي وعالي البروتين', en:'High protein' },
  salads_soups: { ar:'سلطات وشوربات', en:'Salads & soups' },
  desserts_baking: { ar:'حلويات ومخبوزات', en:'Desserts & bakery' },
  snacks_sweets: { ar:'تحلية وسناكس', en:'Sweets & snacks' },
  drinks: { ar:'مشروبات', en:'Drinks' },
};

/** @param {Recipe} r @param {Lang} lang */
function photo(r, lang) {
  const src = r.curatedImagePath;
  const exact = r.curatedImageAvailable && r.imageMatchType === 'exact_dish' && !r.imageMatchMismatch
    && /^R\d{2,3}$/.test(r.recipeId) && src === 'images/dishes/' + r.recipeId + '.webp';
  return { photoSrc:exact ? resolveMediaUrl(src) : '', photoAlt:r.title[lang],
    badge:meals[/** @type {keyof typeof meals} */ (r.mealCategory)]?.[lang] || '' };
}

/** @param {Recipe[]} list @param {string[]} allergensExclude @param {number|null} [maxMinutes] @returns {Recipe[]} */
function allowed(list, allergensExclude, maxMinutes = null) {
  return filterRecipes(list, { allergensExclude, maxMinutes }).matched.map(m => m.recipe);
}

/** @param {string} lang @param {State} state */
export async function pickSpotlightRecipeCard(lang, state) {
  const locale = lang === 'ar' ? 'ar' : 'en';
  const choices = allowed(await recipes(), state.kitchenState?.allergensExclude || [])
    .filter(r => photo(r,locale).photoSrc);
  if (!choices.length) return null;
  const now = new Date();
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const r = choices[day % choices.length];
  return { id:r.recipeId, title:r.title[locale], minutes:r.minutesEstimated, ...photo(r,locale) };
}

/** @param {Video} v */
function youtube(v) {
  return v?.mode === 'oembed_verified' && v.verified === true &&
    /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(v.url) ? v.url : '';
}

const styles = `<style>
.bd-kitchen{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;color:var(--ink);line-height:1.55;overflow-wrap:anywhere}
.bd-kitchen .k-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.bd-kitchen .k-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,305px),1fr));gap:16px;align-items:start}
.bd-kitchen [data-results]{display:grid;gap:14px}
.bd-kitchen :is(article,.k-box){min-width:0;background:var(--surface-2);border:1px solid var(--line);border-radius:22px;padding:16px;display:grid;gap:12px;box-shadow:var(--shadow-sm)}
.bd-kitchen :is(h3,h4,p,figure,ul){margin:0}
.bd-kitchen :is(button,a,summary,label){cursor:pointer}
.bd-kitchen :is(button,a.k-link,input){border:1px solid var(--line);border-radius:16px;background:var(--surface-2);color:inherit;font:inherit;padding:8px 13px;min-height:44px;min-width:44px}
.bd-kitchen input[type=checkbox]{width:24px;height:24px;min-width:24px;min-height:24px;accent-color:var(--primary-strong);vertical-align:middle}
.bd-kitchen input[type=search]{width:100%;min-width:0;padding:13px}
.bd-kitchen input[type=number]{width:7em}
.bd-kitchen :is([aria-pressed=true],.k-main){background:var(--primary-strong);color:var(--surface-2)}
.bd-kitchen button:disabled{opacity:.48;cursor:default}
.bd-kitchen figure img{display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;border-radius:15px}
.bd-kitchen figcaption{font-size:.76em;color:var(--muted);margin-top:5px;line-height:1.4}
.bd-kitchen figcaption a{color:inherit;text-underline-offset:2px}
.bd-kitchen .k-tab{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:5px;border-radius:20px;background:var(--blush);gap:4px}
.bd-kitchen .k-tab button{font-size:.9em;font-weight:600;line-height:1.35;padding:8px 4px;text-wrap:balance}
.bd-kitchen .k-category button{font-size:.9em;border-radius:24px;padding:6px 12px}
.bd-kitchen .k-link{display:flex;align-items:center;justify-content:center;flex:1 1 7em;text-decoration:none}
.bd-kitchen a.k-link{color:var(--primary-strong);background:var(--cream);border-color:var(--primary);font-weight:600}
.bd-kitchen .k-meta{justify-content:space-between;font-size:.9em;color:var(--primary-strong)}
.bd-kitchen :is(button,a.k-link):hover{border-color:var(--primary-strong)}
@media(max-width:480px){
  .bd-kitchen .k-tab{grid-template-columns:repeat(2,minmax(0,1fr))}
  .bd-kitchen :is(article,.k-box){padding:12px;gap:10px}
  .bd-kitchen .k-category{gap:6px}
  .bd-kitchen .k-category button,.bd-kitchen a.k-link{padding-inline:9px}
}
.bd-kitchen .k-tag,.bd-kitchen mark{background:var(--blush);color:var(--ink);border-radius:10px;padding:3px 8px}
.bd-kitchen .k-guide{grid-column:1/-1;background:var(--cream)}
.bd-kitchen .k-step{font-size:1.32em;font-weight:600}
.bd-kitchen [role=timer]{font:600 2rem monospace}
.bd-kitchen :is(:focus-visible,.k-picked){outline:3px solid var(--primary-strong);outline-offset:2px}
.bd-kitchen [tabindex]{scroll-margin-block:5rem}
.bd-kitchen .k-line{display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line);padding:7px 0}
</style>`;

/** @param {HTMLElement} container @param {Context} ctx */
export async function renderKitchenStudio(container, ctx) {
  const { state, esc, toast, saveNow } = ctx;
  const lang = ctx.lang === 'ar' ? 'ar' : 'en';
  /** @param {string} ar @param {string} en */
  const t = (ar,en) => lang === 'ar' ? ar : en;
  const root = document.createElement('section');
  root.className = 'bd-kitchen';
  root.lang = lang;
  root.dir = t('rtl','ltr');
  root.textContent = t('جارٍ تجهيز المطبخ…','Loading kitchen…');
  container.replaceChildren(root);
  const ks = state.kitchenState ??= { ...createKitchenSession({ locale:lang }) };
  const portions = ks.portions ??= {};
  const logs = ks.mealLog ??= [];
  ks.shopping ??= [];
  ks.allergensExclude ??= [];
  ks.showCalories = ks.showCalories === true;
  ks.query ??= '';
  /** @type {Recipe[]} */
  let list = [];
  const getTabs = () => [['recipes',list.length ? t(`وصفات (${list.length})`,`Recipes (${list.length})`) : t('وصفات','Recipes')],['plans',t('خطط أسبوعية','Weekly Plans')],
    ['diet',t('نظامي الغذائي','My Diet Plan')],['usda',t('حاسبة السعرات','Calorie Lookup')]];
  const categories = [
    ['all',t('الكل','All')],
    ['pizzas',t('بيتزات','Pizzas')],
    ['crepes',t('كريبات','Crepes')],
    ['sandwiches',t('سندوتشات','Sandwiches')],
    ['grills_roasts',t('مشويات وطواجن','Grills & Roasts')],
    ['stews_comfort',t('أطباق رئيسية ودسمة','Hearty Mains')],
    ['rice_pasta',t('أرز ومعكرونة','Rice & Pasta')],
    ['fast_food',t('وجبات سريعة ومقرمشات','Fast Food')],
    ['asian_bowls',t('أطباق آسيوية','Asian Bowls')],
    ['healthy_protein',t('صحي وعالي البروتين','High Protein')],
    ['seafood',t('مأكولات بحرية','Seafood')],
    ['breakfast',meals.breakfast[lang]],
    ['salads_soups',meals.salads_soups[lang]],
    ['desserts_baking',t('حلويات ومخبوزات','Desserts & Bakery')],
    ['drinks',meals.drinks[lang]],
    ['quick',t('سريع (15 د)','Quick (15 min)')],
    ['veg',t('نباتي','Vegetarian')]
  ];
  if (!categories.some(([key]) => key === ks.category)) ks.category = 'all';
  const allergens = [['milk','حليب'],['egg','بيض'],['wheat','قمح'],['sesame','سمسم'],['fish','سمك'],
    ['peanuts','فول سوداني'],['tree_nuts','مكسرات'],['almonds','لوز'],['oats','شوفان'],['gluten_cross_contact','تلامس مع الغلوتين']];
  let picked = ctx.initialRecipeId || '';
  if (picked || !getTabs().some(([key]) => key === ks.activeSubTab)) ks.activeSubTab = 'recipes';
  if (picked) { ks.query = ''; ks.category = 'all'; }
  let limit = 12, plan = 0, grams = 100, food = '', offset = 0;
  let shoppingOpen = false, allergiesOpen = false;
  /** @type {Array<Record<string,string> & {days:Record<string,string>[]}>} */
  let menus = [];
  /** @type {Parameters<typeof searchUsdaFoods>[0]} */
  let index;
  /** @type {Recipe|undefined} */
  let cooking;
  let step = 0, duration = 300, left = duration, deadline = 0, interval = 0;
  /** @type {ReturnType<typeof createMealLogEntry>|undefined} */
  let undo;
  /** @param {string} action @param {string} label @param {string} [value] @param {string} [attrs] */
  const button = (action,label,value='',attrs='') => `<button type="button" data-k="${action}" value="${esc(value)}" ${attrs}>${esc(label)}</button>`;
  /** @param {string} action @param {string[][]} options @param {string|undefined} selected */
  const chips = (action,options,selected) => `<div class="k-row k-${action}">${options.map(([key,label]) =>
    button(action,label,key,`aria-pressed="${selected === key}"`)).join('')}</div>`;
  /** @param {Recipe} r */
  function servings(r) {
    const n = Number(portions[r.recipeId] ?? r.servings);
    return Number.isFinite(n) && n > 0 && n <= 50 ? Math.round(n * 100) / 100 : r.servings;
  }
  /** @param {Record<string,number|null>} nutrients @param {number} [factor] */
  function nutrition(nutrients,factor=1) {
    const values = maskCalories(nutrients,ks.showCalories === true);
    if (!values) return '';
    const names = [['kcal',t('سعرة','kcal')],['protein_g',t('بروتين','Protein')],['carbohydrate_g',t('كربوهيدرات','Carbs')],
      ['fat_g',t('دهون','Fat')],['fiber_g',t('ألياف','Fiber')],['sodium_mg',t('صوديوم','Sodium')]];
    return names.filter(([k]) => k in values).map(([k,name]) => {
      const n = values[k];
      return name+' '+(n == null ? '—' : Math.round(n*factor*10)/10 + (k==='kcal'?'':k==='sodium_mg'?' mg':' g'));
    }).join(' · ');
  }
  /** @param {{name:Label,grams:number}[]} items */
  function weights(items) {
    return items.map(i => `<div class="k-line">${esc(i.name[lang])}<mark dir="ltr">${Number(i.grams)} g</mark></div>`).join('');
  }

  /** @param {Recipe} r */
  function card(r) {
    const id = r.recipeId, n = servings(r);
    const scaled = scaleRecipe(r,n,{showCalories:ks.showCalories});
    const {photoSrc,photoAlt,badge} = photo(r,lang);
    const videos = [r.videoAr,r.videoEn].map((v,i) => {
      const url = youtube(v);
      const dur = v?.durationLabel ? ` (${esc(v.durationLabel)})` : '';
      return url ? `<a class="k-link" dir="${i?'ltr':'rtl'}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${i?'▶ EN':'▶ عربي'}${dur}</a>` : '';
    }).join('');
    const verified = [r.videoAr,r.videoEn].filter(youtube);
    const notes = [...new Set(verified.map(v => lang==='ar'?v.diffNoteAr:v.diffNoteEn).filter(Boolean))];
    const note = notes.join(' ');
    const stepsHtml = Array.isArray(r.steps?.[lang]) && r.steps[lang].length
      ? `<details class="k-steps"${picked===id?' open':''}><summary>👩‍🍳 ${t('طريقة التحضير السريعة','Preparation steps')} (${r.steps[lang].length}) ▾</summary><ol class="k-steps-list">${r.steps[lang].map(s => `<li>${esc(scaleStepText(s, r, n))}</li>`).join('')}</ol></details>` : '';
    const scaleRatio = n / Math.max(1, r.servings);
    const ps = /** @type {any} */ (r).perServing || null;
    const perIngBtn = ks.showCalories !== false ? `<details class="k-kcal-breakdown"><summary>📊 ${t('السعرات لكل مكوّن (عربي وإنجليزي)','Calories per ingredient (AR & EN)')} ▾</summary><div style="margin-top:6px;display:grid;gap:4px">
      ${scaled.ingredients.map((/** @type {any} */ i) => {
        const nameAr = i.name?.ar || '';
        const nameEn = i.name?.en || '';
        const biLabel = nameAr && nameEn && nameAr !== nameEn
          ? (lang === 'ar' ? `${esc(nameAr)} · ${esc(nameEn)}` : `${esc(nameEn)} · ${esc(nameAr)}`)
          : esc(nameAr || nameEn);
        const kcalTxt = i.kcal != null ? `${Math.round(Number(i.kcal) * scaleRatio)} kcal` : '—';
        return `<div class="k-line"><span class="tiny">${biLabel} · <small class="muted" dir="ltr" style="white-space:nowrap">${Number(i.grams)} g</small></span><mark class="tiny" dir="ltr" style="white-space:nowrap;flex-shrink:0">${kcalTxt}</mark></div>`;
      }).join('')}
      ${ps?.kcal != null ? `<div class="tiny" style="font-weight:700;color:var(--primary-strong);margin-top:4px">${t('إجمالي الحصة الواحدة:','Per serving:')} <span dir="ltr">${Math.round(Number(ps.kcal))} kcal</span> · ${t('بروتين','Protein')} <span dir="ltr">${ps.protein_g != null ? Math.round(Number(ps.protein_g) * 10) / 10 : '—'} g</span> · ${t('كربوهيدرات','Carbs')} <span dir="ltr">${ps.carbohydrate_g != null ? Math.round(Number(ps.carbohydrate_g) * 10) / 10 : '—'} g</span> · ${t('دهون','Fat')} <span dir="ltr">${ps.fat_g != null ? Math.round(Number(ps.fat_g) * 10) / 10 : '—'} g</span></div>` : ''}
    </div></details>` : '';
    const sTxt = String(n);
    return `<article tabindex="-1" data-recipe="${esc(id)}" class="${picked===id?'k-picked':''}">
      ${photoSrc?`<figure><img src="${esc(photoSrc)}" alt="${esc(photoAlt)}" width="800" height="500" loading="lazy" decoding="async"></figure>`:''}
      ${perIngBtn}
      <div class="k-row k-meta"><span class="k-tag">${esc(badge)}</span><b>${Number(r.minutesEstimated)} ${t('د','min')}</b></div>
      <h3>${esc(r.title[lang])}</h3>
      <div class="k-row">${button('minus','−',id,`aria-label="${t('تقليل الحصص','Fewer servings')}" ${n<=0.5?'disabled':''}`)}
        <b>${n} ${t('حصص','servings')}</b>${button('plus','+',id,`aria-label="${t('زيادة الحصص','More servings')}" ${n>=50?'disabled':''}`)}
        <small dir="ltr">${Math.round(scaled.ingredients.reduce((/** @type {number} */ sum,/** @type {{grams:number}} */ i) => sum+i.grams,0)*10)/10} g</small></div>
      <details data-weights="${esc(id)}"><summary>⚖️ ${t('المقادير بالجرام','Ingredient weights')} ▾</summary>${weights(scaled.ingredients)}</details>
      ${stepsHtml}
      ${ks.showCalories?`<small>USDA · ${t('الإجمالي','Total')} · ${nutrition(scaled.total)}</small>`:''}
      ${videos?`<div class="k-row">${videos}</div>`:''}
      ${videos && note?`<details><summary>${t('ما الفرق عن الفيديو؟','How the video may differ')}</summary>${esc(note)}</details>`:''}
      ${button('cook',t('اطبخيها خطوة بخطوة','Cook step-by-step'),id,'class="k-main"')}
      <div class="k-row">${button('log',t(`أكلتها (${sTxt} حصة)`,`Log meal (${sTxt} serv.)`),id)}
      ${undo?.recipeId===id?button('undo',t('تراجع','Undo')):''}</div>
      <label><input type="checkbox" data-shop="${esc(id)}" ${ks.shopping?.includes(id)?'checked':''}> ${t('أضيفي لقائمة التسوق','Add to shopping list')}</label>
    </article>`;
  }

  function guide() {
    if (!cooking) return '';
    const steps = cooking.steps[lang];
    return `<section class="k-box k-guide" tabindex="-1" aria-label="${esc(cooking.title[lang])}">
      <div class="k-row"><h3>${esc(cooking.title[lang])}</h3>${button('close',t('إغلاق','Close'))}</div>
      <p class="k-step" aria-live="polite">${step+1} / ${steps.length} · ${esc(scaleStepText(steps[step], cooking, servings(cooking)))}</p>
      <div class="k-row">${button('prev',t('السابق','Previous'),'',step?'':'disabled')}
      ${button('next',t('التالي','Next'),'',step+1===steps.length?'disabled':'')}</div>
      <div class="k-row"><label>${t('دقائق','Minutes')} <input data-min type="number" min="1" max="480" value="${duration/60}" ${deadline?'disabled':''}></label>
      <span role="timer" dir="ltr">${clock()}</span>
      ${button('timer',deadline?t('إيقاف مؤقت','Pause'):t('ابدأ','Start'))}${button('restart',t('إعادة ضبط','Reset'))}</div>
      <div>${weights(scaleRecipe(cooking,servings(cooking)).ingredients)}</div></section>`;
  }
  function clock() {
    return [Math.floor(left/60),left%60].map(n => String(n).padStart(2,'0')).join(':');
  }
  function pause() {
    if (deadline) left = Math.max(0,Math.ceil((deadline-Date.now())/1000));
    window.clearInterval(interval);
    deadline = 0;
  }
  function tick() {
    if (!root.isConnected) { pause(); return; }
    left = Math.max(0,Math.ceil((deadline-Date.now())/1000));
    const timer = root.querySelector('[role=timer]');
    if (timer) timer.textContent = clock();
    if (!left) { pause(); draw(); toast(t('انتهى الوقت','Time’s up')); }
  }

  function results() {
    const query = (ks.query || '').trim().toLowerCase();
    const session = createKitchenSession({locale:lang,allergensExclude:ks.allergensExclude});
    const refined = refineKitchenSession(session,query,list);
    const { parsed } = refined;
    if (parsed.dietBlocked) return esc(refined.safetyNotices[0]);
    const quick = ks.category==='quick' || /سريع|\bquick\b/.test(query);
    const max = quick ? Math.min(15,parsed.maxMinutes ?? 15) : parsed.maxMinutes;
    const normalized = parsed.normalized.toLowerCase();
    const positive = parsed.allergensExclude.length ? normalized.replace(/(?:\b(?:no|without|avoid|free of|allergic to)|من غير|بدون|بلا|دون)\s+(?:any\s+)?(?:tree\s+)?[\p{L}]+|[a-z]+[- ]free\b/gu,' ') : normalized;
    const terms = positive
      .replace(/و?ربع\s*ساع[ةه]|و?(?:نص|نصف)\s*ساع[ةه]|\d+\s*(?:minutes?|mins?|دقائق|دقيقة|دقايق)|سريع[ةه]?|عندي|لدي|وصفة|وجبة/g,' ')
      .replace(/\b(?:i|have|with|a|an|and|in|meal|quick|recipe|for|minutes?|make|it|servings?|people)\b|\d+/g,' ')
      .split(/[^\p{L}]+/u).filter(Boolean);
    const matches = allowed(list,refined.session.allergensExclude,max).filter(r => {
      if (ks.category==='veg') {
        const meatReEn = /\b(?:beef|chicken|lamb|meat|tilapia|tuna|salmon|shrimp|prawn|thigh|breast|drumstick|wing|steak|sirloin|ribeye|brisket|veal|pork|bacon|ham|anchov\w*|sardine|mackerel|cod|crab|lobster|clam|mussel|squid|calamari|octopus|liver|turkey|duck|quail|mutton|goat|mince|kebab|kabab|pastrami|mortadella|hot ?dog|frankfurter|pepperoni|salami|sujuk|sausage|burger|kofta|shawarma|tawook|zinger|gelatin|chicken broth|beef broth|bone broth)\b/i;
        const meatReAr = /(?:دجاج|فراخ|لحم|لحمة|كفتة|كباب|شاورما|ستيك|برجر|سمك|تونة|سلمون|جمبري|روبيان|كابوريا|كاليماري|سبيط|كبدة|سجق|بسطرمة|لانشون|سلامي|بيبروني|رومي|(?<![\p{L}])(?:[وفبلك]?ال|[وفبلك])?بط(?:ة|ات)?(?![\p{L}])|سمان|جيلاتين|مرق\s*دجاج|مرق\s*لحم|شوربة\s*دجاج|شوربة\s*لحم)/u;
        const vegHayEn = [r.title.en, ...r.ingredients.map(i => i.name.en)].join(' ');
        const vegHayAr = [r.title.ar, ...r.ingredients.map(i => i.name.ar)].join(' ');
        const tags = /** @type {string[]} */ (getRecipeAllergenInfo(r).tags);
        if (tags.includes('fish') || tags.includes('shellfish') || meatReEn.test(vegHayEn) || meatReAr.test(vegHayAr)) return false;
      }
      if (!['all','quick','veg',r.mealCategory].includes(ks.category || 'all')) return false;
      const hay = [r.title.en,r.title.ar,...r.ingredients.flatMap(i => [i.name.en,i.name.ar])].join(' ').toLowerCase();
      return terms.every(word => hay.includes(word));
    });
    if (picked) matches.sort((a,b) => Number(b.recipeId===picked)-Number(a.recipeId===picked));
    const missing = picked && !matches.some(r => r.recipeId===picked);
    return `<p role="status">${missing?t('الوصفة غير متاحة بالمرشحات الحالية.','Recipe unavailable with these filters. '):''}
      ${matches.length} ${t('وصفة','recipes')}</p>
      <div class="k-grid">${matches.slice(0,limit).map(r => card(r)+(cooking===r?guide():'')).join('')}</div>
      ${matches.length>limit?button('more',t('عرض المزيد','Show more')):''}`;
  }

  function recipeView() {
    const selected = allowed(list,ks.allergensExclude || []).filter(r => ks.shopping?.includes(r.recipeId));
    const items = buildShoppingList(selected.map(recipe => ({recipe,servings:servings(recipe)}))).items;
    return `<div class="k-box">
      <input type="search" data-query aria-label="${t('ابحثي عن وصفة','Search recipes')}" placeholder="${t('عندي عدس وربع ساعة','quick lentil meal')}" value="${esc(ks.query || '')}">
      ${chips('category',categories,ks.category)}
      <details data-allergies ${allergiesOpen?'open':''}><summary>${t('استبعاد مسببات الحساسية','Exclude allergens')} (${ks.allergensExclude?.length})</summary>
      <p>${t('راجعي المكونات والملصقات لاحتمال التلامس العرضي.','Check ingredients and labels for possible cross-contact.')}</p>
      <div class="k-row">${allergens.map(([key,ar]) => button('exclude',t(ar,key.replaceAll('_',' ')),key,`aria-pressed="${ks.allergensExclude?.includes(key)}"`)).join('')}</div></details>
      <div class="k-row">${button('reset',t('مسح عوامل التصفية','Reset filters'))}
      ${ctx.onOpenAi?button('ask',t('اسألي المساعد','Ask AI')):''}</div></div>
      ${ks.shopping?.length?`<details class="k-box" data-basket ${shoppingOpen?'open':''}><summary>${t('قائمة التسوق','Shopping list')} · ${items.length}</summary>
      ${weights(items)}${button('clear',t('إفراغ القائمة','Clear list'))}</details>`:''}
      <div data-results>${results()}</div>`;
  }

  function weekly() {
    const safe = new Set(allowed(list,ks.allergensExclude || []).map(r => r.recipeId));
    const meals = [['breakfast',t('فطور','Breakfast')],['lunch',t('غداء','Lunch')],['dinner',t('عشاء','Dinner')],['optional',t('وجبة خفيفة اختيارية','Optional snack')]];
    return `<p>${t('أفكار وجبات مرنة غير علاجية','Flexible meal ideas for non-therapeutic use')}</p>
      ${chips('plan',menus.map((m,i) => [String(i),m['name_'+lang]]),String(plan))}
      ${menus[plan]['aim_'+lang]?`<p class="tiny muted">${esc(menus[plan]['aim_'+lang])}</p>`:''}
      <div class="k-grid">${menus[plan].days.map(day => `<article><h3>${t('اليوم','Day')} ${Number(day.day)}</h3>
        ${meals.map(([key,label]) => {
          const id = day[key+'RecipeId'];
          return id?`<div class="k-line"><div><small>${label}</small><br>${safe.has(id)?esc(day[key+'_'+lang]):t('مستبعدة','Excluded')}</div>
          ${safe.has(id)?button('open',t('افتحي الوصفة','Open recipe'),id):''}</div>`:'';
        }).join('')}${day['rationale_'+lang]?`<p class="tiny muted" style="margin-top:4px">💡 ${esc(day['rationale_'+lang])}</p>`:''}</article>`).join('')}</div>`;
  }

  function foods() {
    const page = searchUsdaFoods(index,food,{limit:12,offset});
    return `<p role="status">${page.totalMatches} ${t('نتيجة','matches')} · ${grams} g</p>
      <div class="k-grid">${page.results.map(row => `<article><b dir="ltr">${esc(row.description)}</b>
        <small>USDA #${row.fdcId} · ${nutrition(row.nutrients,grams/100)}</small></article>`).join('')}</div>
      <div class="k-row">${offset?button('back',t('السابق','Previous')):''}
      ${offset+12<page.totalMatches?button('forward',t('التالي','Next')):''}</div>`;
  }
  function lookup() {
    return `<div class="k-box"><input data-food type="search" aria-label="USDA" placeholder="${t('اسم بالإنجليزية أو رقم USDA','Food name or USDA ID')}" value="${esc(food)}">
      <label>${t('وزن الحصة','Serving weight')} <input data-grams type="number" min="1" max="10000" value="${grams}"> g</label>
      <small>USDA SR Legacy · ${t('القيم الأساسية لكل','Source values per')} 100 g</small></div><div data-results>${foods()}</div>`;
  }
  /** @param {string} [focus] @param {string} [value] */
  function draw(focus='',value='') {
    const expanded = Array.from(root.querySelectorAll('details[open][data-weights]'),el => el.getAttribute('data-weights'));
    const tab = ks.activeSubTab;
    const isCustomTab = tab === 'usda' || tab === 'diet';
    const body = tab==='plans'?weekly():isCustomTab?'<div id="kCustomHost"></div>':recipeView();
    root.innerHTML = styles + chips('tab',getTabs(),tab) +
      (tab==='recipes' ? `<label><input data-cal type="checkbox" role="switch" ${ks.showCalories?'checked':''}> ${t('إظهار السعرات الحرارية','Show calories')}</label>` : '') + body;
    if (tab==='usda') {
      const host = /** @type {HTMLElement} */ (root.querySelector('#kCustomHost'));
      void renderArabicUsdaTab(host, { lang, esc, index, state, saveNow: () => saveNow(), toast });
    } else if (tab==='diet') {
      const host = /** @type {HTMLElement} */ (root.querySelector('#kCustomHost'));
      renderDietBuilderTab(host, { lang, esc, recipes: list, state, saveNow: () => saveNow(), toast, onOpenRecipe: (id, scale) => {
        if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
          portions[id] = Math.max(0.5, Math.min(50, Math.round(scale * 100) / 100));
        }
        picked = id; ks.activeSubTab = 'recipes'; ks.category = 'all'; ks.query = ''; limit = 12; draw('picked', id);
      } });
    }
    for (const el of root.querySelectorAll('details[data-weights]')) {
      if (expanded.includes(el.getAttribute('data-weights'))) el.setAttribute('open','');
    }
    const target = focus==='guide'?root.querySelector('.k-guide'):focus==='picked'?root.querySelector('.k-picked'):
      focus==='basket'?root.querySelector('[data-basket] summary'):
      Array.from(root.querySelectorAll('button,input')).find(el => el.getAttribute('data-k')===focus && el.getAttribute('value')===value || el.hasAttribute('data-'+focus));
    if (focus && target instanceof HTMLElement) target.focus();
  }

  async function showTab() {
    const tab = ks.activeSubTab;
    root.textContent = t('جارٍ التحميل…','Loading…');
    try {
      if (tab==='plans' && !menus.length) menus = await loadMenuDrafts();
      if (tab==='usda' && !index) index = await readData('usda-index');
      if (container.contains(root) && tab===ks.activeSubTab) {
        draw(picked?'picked':'tab',tab);
        // Wait for async Arabic catalog draw if on usda tab
      }
    } catch {
      root.innerHTML = button('retry',t('تعذّر التحميل، حاولي مجددًا','Couldn’t load. Retry')) + button('tab',getTabs()[0][1],'recipes');
    }
  }
  function closeGuide() {
    pause();
    cooking = undefined;
    step = 0;
    left = duration;
  }
  function rememberDetails() {
    allergiesOpen = !!root.querySelector('[data-allergies][open]');
    shoppingOpen = !!root.querySelector('[data-basket][open]');
  }
  root.addEventListener('input',event => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement)) return;
    const area = root.querySelector('[data-results]');
    if (!area) return;
    if (el.hasAttribute('data-query')) {
      closeGuide();
      picked = '';
      limit = 12;
      ks.query = el.value;
      area.innerHTML = results();
      void saveNow(false);
    } else if (el.hasAttribute('data-food') || el.hasAttribute('data-grams')) {
      if (el.hasAttribute('data-food')) food = el.value;
      else if (el.value && el.validity.valid) grams = Number(el.value);
      else { area.textContent = t('أدخلي وزنًا صحيحًا','Enter a valid weight'); return; }
      offset = 0;
      area.innerHTML = foods();
    }
  });
  root.addEventListener('change',event => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement)) return;
    rememberDetails();
    if (el.hasAttribute('data-min')) {
      if (el.validity.valid && el.value && !deadline) left = duration = Number(el.value)*60;
      el.value = String(duration/60);
      const timer = root.querySelector('[role=timer]');
      if (timer) timer.textContent = clock();
      return;
    }
    if (el.hasAttribute('data-cal')) ks.showCalories = el.checked;
    else if (el.dataset.shop) {
      const ids = new Set(ks.shopping);
      if (el.checked) ids.add(el.dataset.shop);
      else ids.delete(el.dataset.shop);
      ks.shopping = [...ids];
      shoppingOpen = ids.size>0;
    } else return;
    void saveNow();
    draw(el.dataset.shop?'basket':'cal');
  });
  root.addEventListener('click',event => {
    const el = event.target instanceof Element && event.target.closest('button[data-k]');
    if (!(el instanceof HTMLButtonElement)) return;
    rememberDetails();
    const action = el.dataset.k, value = el.value;
    const r = list.find(x => x.recipeId===value);
    let focus = action;
    switch (action) {
      case 'retry': void renderKitchenStudio(container,ctx); return;
      case 'tab':
        closeGuide(); ks.activeSubTab = value; limit = 12; picked = '';
        void saveNow(); void showTab(); return;
      case 'category': case 'exclude': case 'reset':
        closeGuide(); picked = ''; limit = 12;
        if (action==='category') ks.category = value;
        if (action==='exclude') {
          const ids = new Set(ks.allergensExclude);
          if (ids.has(value)) ids.delete(value); else ids.add(value);
          ks.allergensExclude = [...ids];
        }
        if (action==='reset') Object.assign(ks,resetKitchenPreferences({...createKitchenSession({locale:lang}),...ks}),
          {query:'',category:'all',maxMinutes:null,allergensExclude:[]});
        if ((action==='exclude' || action==='reset') && state.dietPlan?.days?.length && isDietPlanStaleForExclusions(state.dietPlan, ks.allergensExclude, list)) {
          state.dietPlan = buildSafeDietPlan({
            goalId: state.dietPlan.goalId || 'clean',
            mealsPerDay: state.dietPlan.mealsPerDay || 4,
            activity: state.dietPlan.activity || 'mid',
            recipes: list,
            excludeAllergens: ks.allergensExclude
          });
        }
        break;
      case 'ask': ctx.onOpenAi?.(ks.query || t('اقترحي وصفة','Suggest a recipe')); return;
      case 'more': {
        const y = window.scrollY;
        const prev = limit;
        limit += 12;
        const area = root.querySelector('[data-results]');
        if (area && ks.activeSubTab === 'recipes') {
          area.innerHTML = results();
          const newCards = area.querySelectorAll('.k-grid > article');
          for (let i = prev; i < newCards.length; i++) newCards[i].classList.add('bd-reveal-in');
          window.scrollTo({ top: y, behavior: 'auto' });
          toast(t(`تم عرض ${Math.min(limit, newCards.length)} وصفة`, `Showing ${Math.min(limit, newCards.length)} recipes`));
          return;
        }
        break;
      }
      case 'plan': plan = Number(value); break;
      case 'back': offset -= 12; break;
      case 'forward': offset += 12; break;
      case 'open':
        picked = value; ks.activeSubTab = 'recipes'; ks.category = 'all'; ks.query = ''; limit = 12; focus = 'picked'; break;
      case 'minus': case 'plus':
        if (r) {
          const cur = servings(r);
          portions[value] = Number.isInteger(cur)
            ? Math.max(1, Math.min(50, cur + (action === 'plus' ? 1 : -1)))
            : Math.max(0.5, Math.min(50, Math.round((cur + (action === 'plus' ? 1 : -1)) * 100) / 100));
        }
        break;
      case 'log': {
        if (!r) return;
        const entry = createMealLogEntry(r,{servings:servings(r),eatenAt:new Date().toISOString(),showCalories:ks.showCalories});
        logs.push(entry);
        undo = entry;
        toast(t('تم تسجيل الوجبة','Meal logged'),t('تراجع','Undo'),() => {
          if (!logs.includes(entry)) return;
          logs.splice(logs.indexOf(entry),1);
          if (undo===entry) undo = undefined;
          void saveNow(false);
          if (root.isConnected && ks.activeSubTab==='recipes') draw('log',value);
        });
        break;
      }
      case 'undo':
        if (undo && logs.includes(undo)) logs.splice(logs.indexOf(undo),1);
        undo = undefined; toast(t('تم التراجع','Meal removed')); break;
      case 'clear': ks.shopping = []; shoppingOpen = false; break;
      case 'cook': closeGuide(); cooking = r; focus = 'guide'; break;
      case 'close': {
        const id = cooking?.recipeId;
        closeGuide(); draw('cook',id); return;
      }
      case 'prev': case 'next': step += action==='next'?1:-1; focus = 'guide'; break;
      case 'timer':
        if (deadline) pause();
        else {
          if (!left) left = duration;
          deadline = Date.now()+left*1000;
          interval = window.setInterval(tick,250);
        }
        break;
      case 'restart': pause(); left = duration; break;
      default: return;
    }
    if (action==='log' || action==='undo') void saveNow(false);
    else if (['category','exclude','reset','open','minus','plus','clear'].includes(action || '')) void saveNow();
    draw(focus,value);
  });

  try {
    list = await recipes();
  } catch {
    root.innerHTML = button('retry',t('إعادة تحميل الوصفات','Retry loading recipes'));
    return;
  }
  if (container.contains(root)) await showTab();
}
