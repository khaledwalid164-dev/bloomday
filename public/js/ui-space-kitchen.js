// @ts-check
import {
  loadMenuDrafts, searchUsdaFoods, filterRecipes, scaleRecipe, buildShoppingList,
  refineKitchenSession, resetKitchenPreferences, maskCalories, createKitchenSession, createMealLogEntry,
} from './kitchen.js';
import {
  loadUnifiedMediaCatalog, resolveAnyPhotoAsset, getSectionPhotos, renderPhotoCardHtml,
} from './media-1100.js';

/** @typedef {'ar'|'en'} Lang
 * @typedef {Record<Lang,string>} Label
 * @typedef {{mode:string,url:string,verified:boolean,diffNoteAr?:string,diffNoteEn?:string}} Video
 * @typedef {{recipeId:string,title:Label,country:string,minutesEstimated:number,servings:number,
 * ingredients:{name:Label,grams:number}[],steps:Record<Lang,string[]>,allergenTags:string[],
 * imageId?:string,mediaPhotoId?:string,mediaImagePath?:string,curatedImagePath?:string,
 * imageMatchLabel:Label,imageMatchNote?:Label,imageMatchType:string,videoAr:Video,videoEn:Video}} Recipe
 * @typedef {Awaited<ReturnType<typeof loadUnifiedMediaCatalog>>} Catalog
 * @typedef {{showCalories?:boolean,allergensExclude?:string[],portions?:Record<string,number>,
 * shopping?:string[],mealLog?:ReturnType<typeof createMealLogEntry>[],activeSubTab?:string,
 * query?:string,category?:string}} Preferences
 * @typedef {{kitchenState?:Preferences|null}} State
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

/** @param {Recipe} r @param {Catalog} catalog @param {Lang} lang */
function photo(r, catalog, lang) {
  const media = resolveAnyPhotoAsset(r.mediaPhotoId || r.mediaImagePath?.split('/').pop()?.split('.')[0], catalog);
  const asset = media || resolveAnyPhotoAsset(r.imageId || r.curatedImagePath?.split('/').pop()?.split('.')[0], catalog);
  const badge = !asset ? '' : !media && r.mediaImagePath
    ? (lang === 'ar' ? 'صورة توضيحية' : 'Reference photo')
    : r.imageMatchLabel?.[lang] || r.imageMatchType;
  return { asset, badge };
}

/** @param {Recipe[]} list @param {string[]} allergensExclude @param {number|null} [maxMinutes] @returns {Recipe[]} */
function allowed(list, allergensExclude, maxMinutes = null) {
  return filterRecipes(list, { allergensExclude, maxMinutes }).matched.map(m => m.recipe);
}

/** @param {string} lang @param {State} state */
export async function pickSpotlightRecipeCard(lang, state) {
  const locale = lang === 'ar' ? 'ar' : 'en';
  const [list, catalog] = await Promise.all([recipes(), loadUnifiedMediaCatalog()]);
  const choices = allowed(list, state.kitchenState?.allergensExclude || []).filter(r => !r.imageMatchNote && photo(r,catalog,locale).asset);
  if (!choices.length) return null;
  const now = new Date();
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const r = choices[day % choices.length];
  const { asset, badge } = photo(r, catalog, locale);
  return { id:r.recipeId, title:r.title[locale], minutes:r.minutesEstimated,
    photoSrc:asset?.src || '', photoAlt:(locale === 'ar' ? asset?.altAr : asset?.altEn) || r.title[locale], badge };
}

/** @param {Video} v */
function youtube(v) {
  if (!/^https:\/\//.test(v?.url)) return '';
  try {
    const u = new URL(v.url);
    if (!['www.youtube.com','youtube.com','m.youtube.com'].includes(u.host) || u.username || u.password) return '';
    if (v.mode === 'oembed_verified' && v.verified && u.pathname === '/watch' && /^[\w-]{11}$/.test(u.searchParams.get('v') || '')) return u.href;
    if (v.mode === 'verified_search' && u.pathname === '/results' && u.searchParams.get('search_query')) return u.href;
  } catch { return ''; }
  return '';
}

const styles = `<style>
.bd-kitchen{display:grid;gap:16px;color:var(--ink);line-height:1.55;overflow-wrap:anywhere}
.bd-kitchen .k-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.bd-kitchen .k-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,305px),1fr));gap:16px;align-items:start}
.bd-kitchen [data-results]{display:grid;gap:14px}
.bd-kitchen :is(article,.k-box){min-width:0;background:var(--surface-2);border:1px solid var(--line);border-radius:22px;padding:16px;display:grid;gap:12px;box-shadow:var(--shadow-sm)}
.bd-kitchen :is(h3,h4,p,figure,ul){margin:0}
.bd-kitchen :is(button,a,summary,label){cursor:pointer}
.bd-kitchen :is(button,a.k-link,input){border:1px solid var(--line);border-radius:16px;background:var(--surface-2);color:inherit;font:inherit;padding:8px 13px;min-height:42px}
.bd-kitchen input[type=checkbox]{min-height:0;width:18px;height:18px;accent-color:var(--primary-strong);vertical-align:middle}
.bd-kitchen input[type=search]{width:100%;min-width:0;padding:13px}
.bd-kitchen input[type=number]{width:7em}
.bd-kitchen :is([aria-pressed=true],.k-main){background:var(--ink);color:var(--surface-2)}
.bd-kitchen button:disabled{opacity:.48;cursor:default}
.bd-kitchen figure img{display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;border-radius:15px}
.bd-kitchen figcaption{font-size:.76em;color:var(--muted);margin-top:5px;max-height:4em;overflow:auto}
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
  ks.category ??= 'all';
  const tabs = [['recipes',t('وصفات (60)','Recipes (60)')],['plans',t('خطط أسبوعية (3)','Weekly Plans (3)')],
    ['usda',t('حاسبة USDA (7,793)','USDA Lookup (7,793)')],['gallery',t('معرض المطبخ','Kitchen Gallery')]];
  const categories = [['all',t('الكل','All')],['quick',t('سريع','Quick')+' · 15′'],['EG',t('مصري','EG')],
    ['DZ',t('جزائري','DZ')],['IN',t('هندي','IN')],['BD',t('بنغلاديشي','BD')],['GL',t('عالمي','GL')],
    ['veg',t('نباتي','Veg')],['drinks',t('مشروبات','Drinks')]];
  const allergens = [['milk','حليب'],['egg','بيض'],['wheat','قمح'],['sesame','سمسم'],['fish','سمك'],
    ['peanuts','فول سوداني'],['tree_nuts','مكسرات'],['almonds','لوز'],['oats','شوفان'],['gluten_cross_contact','تلامس مع الغلوتين']];
  let picked = ctx.initialRecipeId || '';
  if (picked || !tabs.some(([key]) => key === ks.activeSubTab)) ks.activeSubTab = 'recipes';
  if (picked) { ks.query = ''; ks.category = 'all'; }
  let limit = 12, plan = 0, section = '01', grams = 100, food = '', offset = 0;
  let shoppingOpen = false, allergiesOpen = false;
  /** @type {Recipe[]} */
  let list = [];
  /** @type {Catalog} */
  let catalog = {};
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
  const chips = (action,options,selected) => `<div class="k-row">${options.map(([key,label]) =>
    button(action,label,key,`aria-pressed="${selected === key}"`)).join('')}</div>`;
  /** @param {Recipe} r */
  function servings(r) {
    const n = portions[r.recipeId] ?? r.servings;
    return Number.isInteger(n) && n > 0 && n <= 50 ? n : r.servings;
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
    const {asset,badge} = photo(r,catalog,lang);
    const videos = [r.videoAr,r.videoEn].map((v,i) => {
      const url = youtube(v);
      const label = v?.mode === 'verified_search' ? t('بحث وصفات YouTube','YouTube recipe search') : t('فيديو موثّق','Verified video');
      return url ? `<a class="k-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${i?'EN':'عربي'} · ${label} ↗</a>` : '';
    }).join('');
    const note = t(r.videoAr?.diffNoteAr || '',r.videoEn?.diffNoteEn || '');
    return `<article tabindex="-1" data-recipe="${esc(id)}" class="${picked===id?'k-picked':''}">
      ${renderPhotoCardHtml(asset,{lang})}
      <div class="k-row"><span class="k-tag">${esc(r.country)}</span><b>${Number(r.minutesEstimated)} ${t('د','min')}</b><small>${esc(badge)}</small></div>
      ${r.imageMatchNote?`<small>${esc(r.imageMatchNote[lang])}</small>`:''}
      <h3>${esc(r.title[lang])}</h3>
      <div class="k-row">${button('minus','−',id,`aria-label="${t('تقليل الحصص','Fewer servings')}" ${n===1?'disabled':''}`)}
        <b>${n} ${t('حصص','servings')}</b>${button('plus','+',id,`aria-label="${t('زيادة الحصص','More servings')}" ${n===50?'disabled':''}`)}
        <small dir="ltr">${Math.round(scaled.ingredients.reduce((/** @type {number} */ sum,/** @type {{grams:number}} */ i) => sum+i.grams,0)*10)/10} g</small></div>
      <details data-weights="${esc(id)}"><summary>${t('المقادير بالجرام','Ingredient weights')}</summary>${weights(scaled.ingredients)}</details>
      ${ks.showCalories?`<small>USDA · ${t('الإجمالي','Total')} · ${nutrition(scaled.total)}</small>`:''}
      <div class="k-row">${videos}</div>
      ${videos && note?`<details><summary>${t('ما الفرق عن الفيديو؟','How the video may differ')}</summary>${esc(note)}</details>`:''}
      ${button('cook',t('اطبخيها خطوة بخطوة','Cook step-by-step'),id,'class="k-main"')}
      <div class="k-row">${button('log',t('أكلتها','Log meal'),id)}
      ${undo?.recipeId===id?button('undo',t('تراجع','Undo')):''}</div>
      <label><input type="checkbox" data-shop="${esc(id)}" ${ks.shopping?.includes(id)?'checked':''}> ${t('أضيفي لقائمة التسوق','Add to shopping list')}</label>
    </article>`;
  }

  function guide() {
    if (!cooking) return '';
    const steps = cooking.steps[lang];
    return `<section class="k-box k-guide" tabindex="-1" aria-label="${esc(cooking.title[lang])}">
      <div class="k-row"><h3>${esc(cooking.title[lang])}</h3>${button('close',t('إغلاق','Close'))}</div>
      <p class="k-step" aria-live="polite">${step+1} / ${steps.length} · ${esc(steps[step])}</p>
      <div class="k-row">${button('prev',t('السابق','Previous'),'',step?'':'disabled')}
      ${button('next',t('التالي','Next'),'',step+1===steps.length?'disabled':'')}</div>
      <div class="k-row"><label>${t('دقائق','Minutes')} <input data-min type="number" min="1" max="180" value="${duration/60}" ${deadline?'disabled':''}></label>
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
      if (ks.category==='veg' && (r.allergenTags.includes('fish') || r.ingredients.some(i => /beef|chicken|lamb|meat|tilapia/i.test(i.name.en)))) return false;
      if (ks.category==='drinks' && !/smoothie|lassi|chai|mint tea|banana cinnamon milk/i.test(r.title.en)) return false;
      if (!['all','quick','veg','drinks',r.country].includes(ks.category || 'all')) return false;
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
      <div class="k-grid">${menus[plan].days.map(day => `<article><h3>${t('اليوم','Day')} ${Number(day.day)}</h3>
        ${meals.map(([key,label]) => {
          const id = day[key+'RecipeId'];
          return id?`<div class="k-line"><div><small>${label}</small><br>${safe.has(id)?esc(day[key+'_'+lang]):t('مستبعدة','Excluded')}</div>
          ${safe.has(id)?button('open',t('افتحي الوصفة','Open recipe'),id):''}</div>`:'';
        }).join('')}</article>`).join('')}</div>`;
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
  function gallery() {
    const photos = getSectionPhotos(section,catalog,limit+1);
    return chips('section',[['01',t('المطبخ والوصفات','Kitchen & recipes')],['02',t('التغذية والمكونات','Nutrition & ingredients')],
      ['03',t('الماء والمشروبات','Water & drinks')]],section) +
      `<div class="k-grid">${photos.slice(0,limit).map(a => renderPhotoCardHtml(a,{lang})).join('')}</div>` +
      (photos.length>limit?button('more',t('عرض المزيد','Show more')):'');
  }

  /** @param {string} [focus] @param {string} [value] */
  function draw(focus='',value='') {
    const expanded = Array.from(root.querySelectorAll('details[open][data-weights]'),el => el.getAttribute('data-weights'));
    const tab = ks.activeSubTab;
    const body = tab==='gallery'?gallery():tab==='plans'?weekly():tab==='usda'?lookup():recipeView();
    root.innerHTML = styles + chips('tab',tabs,tab) +
      `<label><input data-cal type="checkbox" role="switch" ${ks.showCalories?'checked':''}> ${t('إظهار السعرات الحرارية','Show calories')}</label>` + body;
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
      if (tab==='gallery' && !catalog.media) catalog = await loadUnifiedMediaCatalog();
      if (tab==='gallery' && !catalog.media) throw Error('media');
      if (container.contains(root) && tab===ks.activeSubTab) draw(picked?'picked':'tab',tab);
    } catch {
      root.innerHTML = button('retry',t('تعذّر التحميل، حاولي مجددًا','Couldn’t load. Retry')) + button('tab',tabs[0][1],'recipes');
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
        break;
      case 'ask': ctx.onOpenAi?.(ks.query || t('اقترحي وصفة','Suggest a recipe')); return;
      case 'more': limit += 12; break;
      case 'plan': plan = Number(value); break;
      case 'section': section = value; limit = 12; break;
      case 'back': offset -= 12; break;
      case 'forward': offset += 12; break;
      case 'open':
        picked = value; ks.activeSubTab = 'recipes'; ks.category = 'all'; ks.query = ''; limit = 12; focus = 'picked'; break;
      case 'minus': case 'plus':
        if (r) portions[value] = Math.max(1,Math.min(50,servings(r)+(action==='plus'?1:-1)));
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
    [list,catalog] = await Promise.all([recipes(),loadUnifiedMediaCatalog()]);
  } catch {
    root.innerHTML = button('retry',t('إعادة تحميل الوصفات','Retry loading recipes'));
    return;
  }
  if (container.contains(root)) await showTab();
}
