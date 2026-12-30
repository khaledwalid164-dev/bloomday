// @ts-check
import {
  loadTravelPack, filterTrips, buildMapsSearchUrl, buildDayDirectionsUrls, buildLegDirectionsUrl,
  buildPrintableTripSummary, formatStopTimeWindow,
} from './travel-planner.js';
import {
  loadUnifiedMediaCatalog, resolveAnyPhotoAsset, renderPhotoCardHtml,
} from './media-1100.js';

/** @typedef {import('./travel-planner.js').TravelPack} Pack
 * @typedef {Pack['trips'][number] & {cover?:string}} Trip
 * @typedef {Pack['places'][string] & {kindLabel_ar?:string,kindLabel_en?:string,tip_ar?:string,tip_en?:string}} Place
 * @typedef {Trip['schedule'][number] & {badWeather?:string,badWeather_ar?:string,badWeather_en?:string}} Day
 * @typedef {Awaited<ReturnType<typeof loadUnifiedMediaCatalog>>} Catalog
 * @typedef {ReturnType<typeof resolveAnyPhotoAsset>} Photo
 * @typedef {{lang:string,esc:(value:string)=>string,toast:(message:string)=>void,
 * findCountry:(code:string,lang:string)=>{name?:string}|null|undefined,
 * getCountryFlagHtml:(code:string,name:string,width:number)=>string,
 * printText:(text:string,title:string)=>unknown,onOpenAi:(prompt:string,trip:Trip)=>unknown,
 * onLogExpense?:(trip:Trip)=>unknown,userCountry?:string,initialCountry?:string,initialHub?:string,initialTripId?:string}} Context
 */

const supported = ['EG','DZ','IN','BD'];

/** @param {Trip} trip @param {boolean} ar */
function titleOf(trip, ar) {
  return (ar ? trip.title_ar : trip.title_en) || trip.title_en || trip.title_ar || trip.id;
}

/** @param {Trip} trip @param {boolean} ar */
function stats(trip, ar) {
  const n = new Set(trip.schedule.flatMap(day => day.stopIds)).size;
  const days = trip.days;
  return ar
    ? [days === 1 ? 'يوم واحد' : days === 2 ? 'يومان' : days + ' أيام',
       n === 1 ? 'محطة واحدة' : n === 2 ? 'محطتان' : n + (n > 10 ? ' محطة' : ' محطات')]
    : [days + (days === 1 ? ' day' : ' days'), n + (n === 1 ? ' stop' : ' stops')];
}

/** Rotate by local calendar date so language changes keep the same pick.
 * @param {string} lang @param {string} [userCountry] */
export async function pickSpotlightTripCard(lang, userCountry) {
  if (!userCountry || !supported.includes(userCountry)) return null;
  const [pack, catalog] = await Promise.all([loadTravelPack(), loadUnifiedMediaCatalog()]);
  const now = new Date();
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  const trips = filterTrips(pack,{country:userCountry});
  if (!trips.length) return null;
  /** @type {Trip} */
  const trip = trips[(day * 59) % trips.length];
  const ar = lang === 'ar';
  const photo = resolveAnyPhotoAsset(trip.cover, catalog);
  return {
    id:trip.id, country:trip.country, hub:trip.hub, title:titleOf(trip, ar),
    subtitle:stats(trip, ar).join(' · '), photoSrc:photo?.src ?? '',
    photoAlt:(ar ? photo?.altAr : photo?.altEn) ?? '',
  };
}

/** @param {string} value */
function normalize(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[\p{M}ـ]/gu, '')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
    .replace(/[^\p{L}\d]+/gu, ' ').trim();
}

/** @param {string} value @param {Pack} pack @param {string} country */
function parseQuery(value, pack, country) {
  const text = ' ' + normalize(value) + ' ';
  /** @param {string} word */
  const has = word => text.includes(' ' + normalize(word) + ' ');
  const hub = Object.keys(pack.hubs).find(code => {
    if (!code.startsWith(country + '-')) return false;
    const {ar, en} = pack.hubs[code];
    return has(ar) || has(en) || has(ar.replace(/^ال/, '')) ||
      (code === 'EG-CAI' && ['Cairo','Giza','القاهرة','الجيزة','قاهرة','جيزة'].some(has)) ||
      (code === 'BD-CGP' && has('Chittagong'));
  });
  const digit = text.match(/ ([1-7])(?= |days? |ايام |يوم )/u);
  const words = ['one واحد', 'two يومين يومان', 'three ثلاثة ثلاث', 'four أربعة أربع',
    'five خمسة خمس', 'six ستة ست', 'seven سبعة سبع'];
  const numberWord = words.findIndex(row => row.split(' ').some(has)) + 1;
  const days = digit ? Number(digit[1]) : numberWord || (has('يوم') || has('a day') ? 1 : 0);
  return {hub, days};
}

const styles = `
.bd-trv-root{display:grid;gap:1rem;color:var(--ink);background:var(--surface-2);padding:clamp(12px,3vw,28px);border-radius:22px;line-height:1.55;overflow-wrap:anywhere}
.bd-trv-root :is(h2,h3,p,figure,ol){margin:0}
.bd-trv-root :is(button,input,a){font:inherit;color:inherit}
.bd-trv-root button,.bd-trv-link{cursor:pointer;border:1px solid var(--line);border-radius:24px;background:var(--cream);padding:.48rem .9rem;min-height:42px;width:auto;text-decoration:none}
.bd-trv-root :is(.bd-trv-primary,[aria-pressed=true],.bd-trv-link){background:var(--primary-strong);color:var(--cream);border-color:var(--primary-strong)}
.bd-trv-root :focus-visible{outline:3px solid var(--primary-strong);outline-offset:3px}
.bd-trv-root button:hover{box-shadow:0 0 0 2px var(--primary)}
.bd-trv-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center}
.bd-trv-grid{display:grid;gap:.85rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr))}
.bd-trv-stack{container-type:inline-size}
.bd-trv-card,.bd-trv-stop{display:flex;flex-direction:column;gap:.65rem;min-width:0;padding:.75rem;border-radius:18px;box-shadow:var(--shadow-sm);background:var(--cream);border:1px solid var(--line)}
.bd-trv-card button{margin-block-start:auto}
.bd-trv-photo img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:12px}
.bd-trv-photo figcaption,.bd-trv-muted{font-size:.78rem;color:var(--ink);line-height:1.4}
.bd-trv-photo figcaption{margin-top:.3rem;font-size:.7rem}
.bd-trv-badge,.bd-trv-note{background:var(--blush);color:var(--ink);border-radius:12px;padding:.28rem .65rem;font-size:.9rem}
.bd-trv-note{padding:.75rem 1rem}
.bd-trv-root input{width:100%;box-sizing:border-box;padding:.85rem 1rem;background:var(--cream);border:1px solid var(--line);border-radius:14px}
.bd-trv-stack,.bd-trv-timeline{display:grid;gap:.85rem;min-width:0;padding:0;list-style:none}
.bd-trv-stop{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));align-items:start}
.bd-trv-route-strip{display:flex;align-items:center;flex-wrap:wrap;gap:.6rem;list-style:none;padding:.9rem;background:var(--cream);border-radius:16px}
.bd-trv-route-strip li{display:flex;align-items:center;gap:.45rem}
.bd-trv-route-strip li+li:before{content:"→";color:var(--primary-strong)}
.bd-trv-root[dir=rtl] .bd-trv-route-strip li+li:before{content:"←"}
.bd-trv-route-strip b{background:var(--blush);border-radius:50%;min-width:1.8em;text-align:center}
.bd-trv-routes{display:grid;gap:.5rem;text-align:center}
.bd-trv-routes .bd-trv-link{display:grid;place-items:center;font-weight:700;box-shadow:var(--shadow-sm)}
.bd-trv-transfer{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;border-inline-start:2px dashed var(--primary);padding:.8rem;margin-inline-start:1.5rem;color:var(--ink)}
.bd-trv-root .bd-trv-transfer .bd-trv-link{background:transparent;border:none;color:var(--primary-strong);min-height:auto;text-decoration:underline}
@media(prefers-reduced-motion:no-preference){.bd-trv-card,.bd-trv-stop{animation:bd-trv-in .2s ease-out}@keyframes bd-trv-in{from{opacity:.4;transform:translateY(4px)}}}
`;

/** @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag @param {string} cls @param {string} [text] */
function el(tag, cls, text = '') {
  const node = document.createElement(tag);
  node.className = 'bd-trv-' + cls;
  node.textContent = text;
  return node;
}

/** @param {string} label @param {()=>unknown} action @param {boolean} [pressed] */
function button(label, action, pressed) {
  const node = el('button', pressed === undefined ? 'primary' : 'chip', label);
  node.type = 'button';
  node.onclick = action;
  if (pressed !== undefined) node.setAttribute('aria-pressed', String(pressed));
  return node;
}

/** @param {HTMLElement} parent @param {string|null} url @param {string} label */
function maps(parent, url, label) {
  if (!url?.startsWith('https://www.google.com/maps/')) return;
  const link = el('a', 'link', label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  parent.append(link);
}

/** @param {HTMLElement} container @param {Context} ctx */
export async function renderTravelStudio(container, ctx) {
  const {lang} = ctx;
  const ar = lang === 'ar';
  /** @param {string} arabic @param {string} english */
  const t = (arabic, english) => ar ? arabic : english;
  const root = el('section', 'root', t('جارٍ تحميل الرحلات…','Loading trips…'));
  root.dir = ar ? 'rtl' : 'ltr';
  root.lang = ar ? 'ar' : 'en';
  container.replaceChildren(root);
  const country = ('userCountry' in ctx ? ctx.userCountry : ctx.initialCountry) || '';
  if (!country || !supported.includes(country)) {
    root.textContent = t('لا توجد برامج سفر لبلدك حاليًا.','No travel programs are available for your country yet.');
    return;
  }
  const loaded = await Promise.all([loadTravelPack(), loadUnifiedMediaCatalog()]).catch(() => null);
  if (root.parentNode !== container) return;
  if (!loaded) {
    const message = t('تعذر تحميل الرحلات. تحققي من الاتصال.','Could not load trips. Check your connection.');
    root.replaceChildren(el('p','note',message), button(t('حاولي مجددًا','Retry'), () => renderTravelStudio(container, ctx)));
    ctx.toast(message);
    return;
  }
  /** @type {[Pack, Catalog]} */
  const [pack, catalog] = loaded;
  const localTrips = filterTrips(pack,{country});
  const initial = localTrips.find(trip => trip.id === ctx.initialTripId);
  const selected = initial ?? localTrips.find(trip => trip.hub === ctx.initialHub);
  let hub = selected?.hub || '';
  let days = 0;
  let limit = 8;
  const style = el('style','styles',styles);
  const browse = el('div','stack');
  const input = el('input','query');
  input.type = 'search';
  input.placeholder = t('اسم المدينة أو عدد الأيام','City or number of days');
  input.setAttribute('aria-label',t('ابحثي بالمدينة أو المدة','Search by city or duration'));
  const cities = el('div','row');
  const durations = el('div','row');
  const count = el('p','muted');
  count.setAttribute('role','status');
  const grid = el('div','grid');
  const more = button(t('عرض المزيد','Show more'), () => {
    limit += 8;
    showResults();
    grid.querySelectorAll('button')[limit - 8]?.focus();
  });
  browse.append(el('h2','title',t('استوديو السفر','Travel Studio')),input,cities,durations,count,grid,more);
  root.replaceChildren(style,browse);

  /** The media renderer validates local paths, escapes captions and restricts links to HTTPS.
   * @param {Photo} asset */
  function photo(asset) {
    const box = el('div','photo');
    if (!asset) return box;
    const template = document.createElement('template');
    template.innerHTML = renderPhotoCardHtml(asset,{lang});
    box.append(template.content);
    const image = box.querySelector('img');
    if (image) image.onerror = () => box.replaceChildren();
    return box;
  }

  /** @param {Trip} trip */
  function badges(trip) {
    const row = el('div','row');
    row.append(...stats(trip,ar).map(value => el('span','badge',value)));
    return row;
  }

  function showResults() {
    const trips = filterTrips(pack,{country,hub:hub || undefined,days:days || undefined});
    count.textContent = t('عدد البرامج','Programs') + ' · ' + trips.length;
    grid.replaceChildren();
    for (const trip of trips.slice(0,limit)) {
      const card = el('article','card');
      const open = button(t('افتح البرنامج','Open program'), () => detail(trip,open));
      open.setAttribute('aria-label',open.textContent + ' · ' + titleOf(trip, ar));
      card.append(photo(cover(trip)),badges(trip),el('h3','title',titleOf(trip, ar)),open);
      grid.append(card);
    }
    more.hidden = trips.length <= limit;
    if (!trips.length) grid.append(el('p','note',t('جرّبي مدة أخرى','Try a different duration')));
  }

  /** @param {Trip} trip */
  function cover(trip) { return resolveAnyPhotoAsset(trip.cover, catalog); }

  /** @param {HTMLElement} row */
  function focusSelected(row) {
    Array.from(row.querySelectorAll('button')).find(b => b.getAttribute('aria-pressed') === 'true')?.focus();
  }

  function refresh(fromQuery = false) {
    if (!fromQuery) input.value = '';
    limit = 8;
    const all = t('الكل','All');
    /** @param {string} code */
    function chooseCity(code) { hub = code; refresh(); focusSelected(cities); }
    cities.replaceChildren(el('strong','label',t('المدينة','City')),button(all, () => chooseCity(''), !hub));
    for (const [code,city] of Object.entries(pack.hubs)) {
      if (code.startsWith(country + '-')) cities.append(button(t(city.ar,city.en), () => chooseCity(code), hub === code));
    }
    durations.replaceChildren(el('strong','label',t('عدد الأيام','Days')));
    for (let n = 0; n <= 7; n++) {
      durations.append(button(n ? String(n) : all, () => {
        days = n;
        refresh();
        focusSelected(durations);
      }, days === n));
    }
    showResults();
  }
  input.oninput = () => {
    const parsed = parseQuery(input.value,pack,country);
    hub = parsed.hub || '';
    days = parsed.days;
    refresh(true);
  };

  /** @param {Trip} trip @param {HTMLButtonElement} [opener] */
  function detail(trip, opener) {
    const title = titleOf(trip,ar);
    const back = button(t('← رجوع للبرامج','← Back to programs'), () => {
      root.replaceChildren(style,browse);
      (opener ?? input).focus();
    });
    const actions = el('div','row');
    const summary = buildPrintableTripSummary(trip,pack.places,lang);
    actions.append(button(t('طباعة','Print'), () => ctx.printText(summary,title)),
      button(t('اسأل المساعد عن الرحلة','Ask AI'), () => ctx.onOpenAi(
        t('ساعديني في مراجعة هذه الرحلة','Help me review this itinerary') + '\n' + summary,trip)));
    if (ctx.onLogExpense) actions.append(button(t('سجّلي مصروف الرحلة','Log trip expense'), () => ctx.onLogExpense?.(trip)));
    const tabs = el('div','row');
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label',t('أيام الرحلة','Trip days'));
    const panel = el('div','stack');
    root.replaceChildren(style,back,el('h2','title',title),badges(trip),
      el('p','note',t('جدول مقترح — تحققي من المواعيد والتذاكر قبل الزيارة',
        'Suggested schedule — check opening hours and tickets before visiting.')),actions,tabs,panel);
    trip.schedule.forEach((day,i) => {
      tabs.append(button(t('اليوم ','Day ') + day.ordinal, () => selectDay(day,i), i === 0));
    });
    /** @param {Day} day @param {number} index */
    function selectDay(day,index) {
      Array.from(tabs.children).forEach((tab,i) => tab.setAttribute('aria-pressed',String(index === i)));
      panel.replaceChildren();
      const places = day.stopIds.map(id => pack.places[id]).filter(Boolean);
      const strip = el('ol','route-strip');
      const number = new Intl.NumberFormat(ar ? 'ar-EG' : 'en');
      places.forEach((place,i) => {
        const point = el('li','point');
        point.append(el('b','number',number.format(i+1)),el('span','name',(ar ? place.ar : place.en) || place.en));
        strip.append(point);
      });
      const routes = el('div','routes');
      if (places.length === 1) maps(routes,buildMapsSearchUrl(places[0],pack.hubs),t('محطة اليوم على الخريطة ↗','Today’s stop on Google Maps ↗'));
      const urls = buildDayDirectionsUrls(places,pack.hubs);
      urls.forEach((url,i) => {
        const part = urls.length > 1 ? t(' · الجزء ',' · Part ') + number.format(i+1) : '';
        maps(routes,url,t('افتح خط السير كاملًا على Google Maps','Full day route on Google Maps') + part + ' ↗');
      });
      panel.append(strip,routes);
      const weather = ar ? day.badWeather_ar || day.badWeather : day.badWeather_en || day.badWeather;
      if (weather) panel.append(el('aside','note',t('في حالة سوء الطقس · ','Bad weather · ') + weather));
      const timeline = el('ol','timeline');
      day.stopIds.forEach((id,i) => {
        /** @type {Place} */
        const place = pack.places[id];
        if (!place) return;
        const stop = day.stopSchedule?.find(entry => entry.stopId === id);
        const item = el('li','item');
        const card = el('article','stop');
        const body = el('div','stack');
        const meta = el('div','row');
        if (stop) {
          const transit = ar ? stop.transitNoteAr : stop.transitNoteEn;
          if (i && transit) {
            const connector = el('div','transfer');
            connector.append(el('span','badge',transit));
            const prev = pack.places[day.stopIds[i-1]];
            if (prev) maps(connector,buildLegDirectionsUrl({...prev,transitMode:stop.transitMode},place,pack.hubs),
              t('الاتجاهات ← ↗','Directions → ↗'));
            item.append(connector);
          }
          const time = el('bdi','badge',formatStopTimeWindow(stop,'en'));
          time.dir = 'ltr';
          meta.append(time,el('span','badge',stop.durationMin + t(' دقيقة',' min')));
        }
        const kind = ar ? place.kindLabel_ar : place.kindLabel_en;
        if (kind) meta.append(el('span','muted',kind));
        const name = (ar ? place.ar : place.en) || place.en || place.ar || '';
        body.append(meta,el('h3','title',(i + 1) + ' · ' + name));
        const activity = ar ? place.activity_ar : place.activity_en;
        const tip = ar ? place.tip_ar : place.tip_en;
        const verify = ar ? place.verifyAR : place.verifyEN;
        if (activity) body.append(el('p','activity',activity));
        if (tip) body.append(el('p','note',t('نصيحة · ','Tip · ') + tip));
        if (verify) body.append(el('p','muted',verify));
        const links = el('div','row');
        maps(links,buildMapsSearchUrl(place,pack.hubs),t('المكان على الخريطة ↗','Place on Google Maps ↗'));
        body.append(links);
        card.append(photo(resolveAnyPhotoAsset(place.photo,catalog)),body);
        item.append(card);
        timeline.append(item);
      });
      panel.append(timeline);
    }
    if (trip.schedule.length) selectDay(trip.schedule[0],0);
    back.focus();
  }
  refresh();
  if (initial) detail(initial);
}

