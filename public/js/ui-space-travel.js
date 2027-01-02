// @ts-check
// BloomDay v11.0 — Travel Studio (Strictly gated to EG, DZ, IN, BD — 0 fetches for other countries!)
// 66 verified regional hubs, 200 physics-audited tour-guide programs (1-7 days, realistic 2026 local+USD budgets),
// zero credit links under photos, verified landmark hours (St. Catherine, Taj Mahal, Red Fort), accurate Google Maps travel modes.
import {
  filterTrips, buildMapsSearchUrl, buildDayDirectionsUrls, buildLegDirectionsUrl,
  buildPrintableTripSummary, formatStopTimeWindow
} from './travel-planner.js';

/** @typedef {import('./travel-planner.js').TravelPack} Pack
 * @typedef {Pack['trips'][number] & {coverSrc?:string,cover?:string,multiCity?:boolean,citiesCount?:number,stopCount?:number}} Trip
 * @typedef {Pack['places'][string] & {kindLabel_ar?:string,kindLabel_en?:string,tip_ar?:string,tip_en?:string,photoSrc?:string,cityAr?:string,cityEn?:string,hoursRecommended?:number,howToEnjoy_ar?:string,howToEnjoy_en?:string,activities_ar?:string[],activities_en?:string[]}} Place
 * @typedef {Trip['schedule'][number] & {badWeather?:string,badWeather_ar?:string,badWeather_en?:string,recommendedTravelMode?:string}} Day
 * @typedef {{lang:string,esc:(value:string)=>string,toast:(message:string)=>void,
 * findCountry:(code:string,lang:string)=>{name?:string}|null|undefined,
 * getCountryFlagHtml:(code:string,name:string,width:number)=>string,
 * printText:(text:string,title:string)=>unknown,onOpenAi:(prompt:string,trip:Trip)=>unknown,
 * onLogExpense?:(trip:Trip)=>unknown,userCountry?:string,initialCountry?:string,initialHub?:string,initialTripId?:string}} Context
 */

const supported = ['EG', 'DZ', 'IN', 'BD'];
/** @type {Map<string, Promise<Pack>>} */
const countryPackCache = new Map();
const travelViewState = {
  country: '',
  hub: '',
  cluster: '',
  tripType: 'all',
  days: 0,
  searchQ: '',
  limit: 12,
  activeTripId: '',
  activeDayIndex: 0
};

/** @param {string} cc */
function loadCountryTravelPack(cc) {
  const code = String(cc || '').trim().toUpperCase();
  if (!supported.includes(code)) return Promise.reject(new Error('unsupported'));
  let p = countryPackCache.get(code);
  if (!p) {
    p = fetch(`./data/travel-${code}.json`).then(r => {
      if (!r.ok) throw Error(`travel-${code}`);
      return r.json();
    });
    countryPackCache.set(code, p);
  }
  return p;
}

/** @param {Trip} trip @param {boolean} ar */
function titleOf(trip, ar) {
  return (ar ? trip.title_ar : trip.title_en) || trip.title_en || trip.title_ar || trip.id;
}

/** @param {Trip} trip @param {boolean} ar */
function stats(trip, ar) {
  const n = new Set(trip.schedule.flatMap(day => day.stopIds)).size;
  const days = trip.days;
  const out = ar
    ? [days === 1 ? 'يوم واحد' : days === 2 ? 'يومان' : days + ' أيام',
       n === 1 ? 'محطة واحدة' : n === 2 ? 'محطتان' : n + (n > 10 ? ' محطة' : ' محطات')]
    : [days + (days === 1 ? ' day' : ' days'), n + (n === 1 ? ' stop' : ' stops')];
  if (trip.multiCity && (trip.citiesCount || 0) >= 2) {
    out.push(ar ? `${trip.citiesCount} مدن` : `${trip.citiesCount} cities`);
  }
  return out;
}

/** @param {string} lang @param {string} [userCountry] */
export async function pickSpotlightTripCard(lang, userCountry) {
  if (!userCountry || !supported.includes(userCountry)) return null;
  const pack = await loadCountryTravelPack(userCountry).catch(() => null);
  if (!pack) return null;
  const trips = filterTrips(pack, { country: userCountry });
  if (!trips.length) return null;
  const now = new Date();
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  /** @type {Trip} */
  const trip = trips[(day * 59) % trips.length];
  const ar = lang === 'ar';
  return {
    id: trip.id, country: trip.country, hub: trip.hub, title: titleOf(trip, ar),
    subtitle: stats(trip, ar).join(' · '),
    photoSrc: trip.coverSrc || `images/travel/${trip.hub}.webp`,
    photoAlt: titleOf(trip, ar)
  };
}

/** @param {string} value */
function normalize(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[\p{M}ـ]/gu, '')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
    .replace(/[^\p{L}\d]+/gu, ' ').trim();
}

const styles = `
.bd-trv-root{display:grid;gap:.9rem;color:var(--ink);background:var(--surface-2);padding:clamp(10px,2.5vw,22px);border-radius:22px;line-height:1.55;overflow-wrap:anywhere}
.bd-trv-root :is(h2,h3,p,figure,ol){margin:0}
.bd-trv-root :is(button,input,a){font:inherit;color:inherit}
.bd-trv-root button,.bd-trv-link{cursor:pointer;border:1px solid var(--line);border-radius:24px;background:var(--cream);padding:.44rem .85rem;min-height:40px;width:auto;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:4px}
.bd-trv-root :is(.bd-trv-primary,[aria-pressed=true],.bd-trv-link){background:var(--primary-strong);color:#fff;border-color:var(--primary-strong)}
.bd-trv-root :focus-visible{outline:3px solid var(--primary-strong);outline-offset:2px}
.bd-trv-row{display:flex;gap:.45rem;flex-wrap:wrap;align-items:center}
.bd-trv-cities-scroll{display:flex;gap:.4rem;overflow-x:auto;padding-bottom:6px;scrollbar-width:thin}
.bd-trv-cities-scroll button{flex:0 0 auto;white-space:nowrap}
.bd-trv-grid{display:grid;gap:.85rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,245px),1fr))}
.bd-trv-card,.bd-trv-stop{display:flex;flex-direction:column;gap:.6rem;min-width:0;padding:.75rem;border-radius:18px;box-shadow:var(--shadow-sm);background:var(--cream);border:1px solid var(--line)}
.bd-trv-card button{margin-block-start:auto}
.bd-trv-photo img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:12px;background:var(--blush)}
.bd-trv-badge,.bd-trv-note{background:var(--blush);color:var(--ink);border-radius:12px;padding:.24rem .62rem;font-size:.82rem}
.bd-trv-note{padding:.7rem .9rem}
.bd-trv-root input{width:100%;box-sizing:border-box;padding:.75rem .95rem;background:var(--cream);border:1px solid var(--line);border-radius:14px}
.bd-trv-stack,.bd-trv-timeline{display:grid;gap:.8rem;min-width:0;padding:0;list-style:none}
.bd-trv-stop{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));align-items:start}
.bd-trv-route-strip{display:flex;align-items:center;flex-wrap:wrap;gap:.5rem;list-style:none;padding:.8rem;background:var(--cream);border-radius:16px}
.bd-trv-route-strip li{display:flex;align-items:center;gap:.4rem}
.bd-trv-route-strip li+li:before{content:"→";color:var(--primary-strong)}
.bd-trv-root[dir=rtl] .bd-trv-route-strip li+li:before{content:"←"}
.bd-trv-route-strip b{background:var(--blush);border-radius:50%;min-width:1.7em;text-align:center}
.bd-trv-routes{display:grid;gap:.45rem}
.bd-trv-transfer{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;border-inline-start:2px dashed var(--primary);padding:.5rem .75rem;margin-inline-start:1rem;color:var(--ink)}
.bd-trv-root .bd-trv-transfer .bd-trv-link{background:transparent;border:none;color:var(--primary-strong);min-height:auto;text-decoration:underline;padding:0}
.bd-trv-act-chip{background:var(--surface-2);border:1px solid var(--line);border-radius:999px;padding:2px 9px;font-size:.76rem}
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

/** @param {string|undefined} src @param {string} alt */
function safePhoto(src, alt) {
  const box = el('div', 'photo');
  if (!src || !/^images\/travel\/[A-Za-z0-9_-]+\.webp$/.test(src)) return box;
  const fig = document.createElement('figure');
  const img = document.createElement('img');
  img.src = `./${src}`;
  img.alt = alt;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.onerror = () => box.replaceChildren();
  fig.append(img);
  box.append(fig);
  return box;
}

/** @param {HTMLElement} container @param {Context} ctx */
export async function renderTravelStudio(container, ctx) {
  const { lang } = ctx;
  const ar = lang === 'ar';
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const root = el('section', 'root', t('جارٍ تحميل الرحلات…', 'Loading trips…'));
  root.dir = ar ? 'rtl' : 'ltr';
  root.lang = ar ? 'ar' : 'en';
  container.replaceChildren(root);

  const country = String(('userCountry' in ctx ? ctx.userCountry : ctx.initialCountry) || '').trim().toUpperCase();
  if (!country || !supported.includes(country)) {
    root.textContent = t('لا توجد برامج سفر لبلدكِ حاليًا.', 'No travel programs are available for your country yet.');
    return;
  }

  const loadedPack = await loadCountryTravelPack(country).catch(() => null);
  if (root.parentNode !== container) return;
  if (!loadedPack) {
    const message = t('تعذر تحميل الرحلات. تحققي من الاتصال.', 'Could not load trips. Check your connection.');
    root.replaceChildren(el('p', 'note', message), button(t('حاولي مجددًا', 'Retry'), () => renderTravelStudio(container, ctx)));
    ctx.toast(message);
    return;
  }
  const pack = loadedPack;

  const allTrips = /** @type {Trip[]} */ (filterTrips(pack, { country }));
  if (travelViewState.country !== country) {
    travelViewState.country = country;
    travelViewState.hub = '';
    travelViewState.cluster = '';
    travelViewState.tripType = 'all';
    travelViewState.days = 0;
    travelViewState.searchQ = '';
    travelViewState.limit = 12;
    travelViewState.activeTripId = '';
    travelViewState.activeDayIndex = 0;
  }
  const initial = ctx.initialTripId
    ? allTrips.find(trip => trip.id === ctx.initialTripId)
    : (travelViewState.activeTripId ? allTrips.find(trip => trip.id === travelViewState.activeTripId) : undefined);
  if (ctx.initialTripId) {
    travelViewState.activeTripId = initial?.id || '';
    travelViewState.activeDayIndex = 0;
  }
  if (ctx.initialHub) travelViewState.hub = ctx.initialHub;
  else if (ctx.initialTripId && initial?.hub) travelViewState.hub = initial.hub;
  let hub = travelViewState.hub;
  let cluster = travelViewState.cluster;
  let tripType = travelViewState.tripType; // 'all' | 'multi' | 'city'
  let days = travelViewState.days;
  let searchQ = travelViewState.searchQ;
  let limit = travelViewState.limit;

  const style = el('style', 'styles', styles);
  const browse = el('div', 'stack');
  const input = el('input', 'query');
  input.type = 'search';
  input.value = searchQ;
  input.placeholder = t('ابحثي باسم المدينة أو المنطقة السياحية…', 'Search city or regional cluster…');
  const clusterRow = el('div', 'cities-scroll');
  const typeRow = el('div', 'row');
  const citiesRow = el('div', 'cities-scroll');
  const durRow = el('div', 'row');
  const countEl = el('p', 'muted');
  countEl.setAttribute('role', 'status');
  const grid = el('div', 'grid');
  let renderedCount = 0;
  /** @type {Trip[]} */
  let lastFilteredTrips = [];
  const more = button(t('عرض المزيد', 'Show more'), () => {
    const prev = renderedCount;
    limit += 12;
    travelViewState.limit = limit;
    appendResults(prev);
    const added = Math.min(limit, lastFilteredTrips.length) - prev;
    if (added > 0 && typeof ctx?.toast === 'function') {
      ctx.toast(t(`+${added} برنامجًا جديدًا`, `+${added} more trips loaded`));
    }
  });

  browse.append(
    el('h2', 'title', t(`استوديو السفر (${Object.keys(pack.hubs).length} مدينة سياحية · ${allTrips.length} برنامجًا)`, `Travel Studio (${Object.keys(pack.hubs).length} tourist cities · ${allTrips.length} trips)`)),
    input, clusterRow, typeRow, citiesRow, durRow, countEl, grid, more
  );
  root.replaceChildren(style, browse);

  /** @param {Trip} trip */
  function badges(trip) {
    const row = el('div', 'row');
    row.append(...stats(trip, ar).map(v => el('span', 'badge', v)));
    return row;
  }

  function showResults() {
    const q = normalize(searchQ);
    const trips = allTrips.filter(tr => {
      const trCluster = /** @type {any} */ (tr).clusterId || /** @type {any} */ (tr).cluster || '';
      if (cluster && trCluster !== cluster) return false;
      if (tripType === 'multi' && !tr.multiCity) return false;
      if (tripType === 'city' && tr.multiCity) return false;
      if (hub) {
        const hitsHub = tr.hub === hub || tr.schedule.some(d => d.stopIds.some(sid => pack.places[sid]?.hub === hub));
        if (!hitsHub) return false;
      }
      if (days && tr.days !== days) return false;
      if (q) {
        const hay = normalize(`${tr.title_ar} ${tr.title_en} ${pack.hubs[tr.hub]?.ar || ''} ${pack.hubs[tr.hub]?.en || ''}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    countEl.textContent = `${t('البرامج المتاحة', 'Matching programs')} · ${trips.length}`;
    lastFilteredTrips = trips;
    renderedCount = 0;
    grid.replaceChildren();
    appendResults(0);
    if (!trips.length) grid.append(el('p', 'note', t('جرّبي مدينة أخرى أو إزالة التصفية.', 'Try another city or reset filters.')));
  }

  /** @param {number} startIdx */
  function appendResults(startIdx) {
    const slice = lastFilteredTrips.slice(startIdx, limit);
    for (const trip of slice) {
      const card = el('article', startIdx > 0 ? 'card bd-reveal-in' : 'card');
      const open = button(t('افتحي البرنامج', 'Open program'), () => detail(trip, open));
      const coverSrc = trip.coverSrc || `images/travel/${trip.hub}.webp`;
      const est = /** @type {any} */ (trip).budgetEstimate;
      const budgetBadge = est?.usdApproxMin ? el('span', 'badge', ar ? `~$${est.usdApproxMin}–$${est.usdApproxMax}` : `~$${est.usdApproxMin}–$${est.usdApproxMax}`) : null;
      const row = badges(trip);
      if (budgetBadge) row.append(budgetBadge);
      card.append(safePhoto(coverSrc, titleOf(trip, ar)), row, el('h3', 'title', titleOf(trip, ar)), open);
      grid.append(card);
    }
    renderedCount = Math.min(limit, lastFilteredTrips.length);
    const left = Math.max(0, lastFilteredTrips.length - renderedCount);
    more.hidden = left <= 0;
    if (left > 0) more.textContent = t(`عرض المزيد (${left})`, `Show more (${left})`);
  }

  function refreshFilters() {
    travelViewState.hub = hub;
    travelViewState.cluster = cluster;
    travelViewState.tripType = tripType;
    travelViewState.days = days;
    travelViewState.searchQ = searchQ;
    travelViewState.limit = limit;
    const clusters = Array.isArray(/** @type {any} */ (pack).clusters) ? /** @type {any} */ (pack).clusters : [];
    clusterRow.replaceChildren();
    if (clusters.length) {
      clusterRow.append(button(t('كل المناطق', 'All regions'), () => { cluster = ''; limit = 12; refreshFilters(); }, !cluster));
      for (const cl of clusters) {
        clusterRow.append(button(ar ? cl.ar : cl.en, () => { cluster = cl.id; limit = 12; refreshFilters(); }, cluster === cl.id));
      }
    }
    typeRow.replaceChildren(
      button(t('الكل', 'All'), () => { tripType = 'all'; limit = 12; refreshFilters(); }, tripType === 'all'),
      button(t('رحلات إقليمية متقاربة (عدّة مدن)', 'Nearby Regional Loops'), () => { tripType = 'multi'; limit = 12; refreshFilters(); }, tripType === 'multi'),
      button(t('برامج مدينة واحدة', 'City escapes'), () => { tripType = 'city'; limit = 12; refreshFilters(); }, tripType === 'city')
    );
    citiesRow.replaceChildren(button(t('كل المدن', 'All cities'), () => { hub = ''; limit = 12; refreshFilters(); }, !hub));
    for (const [code, city] of Object.entries(pack.hubs)) {
      if (!code.startsWith(country + '-')) continue;
      citiesRow.append(button(t(city.ar, city.en), () => { hub = code; limit = 12; refreshFilters(); }, hub === code));
    }
    durRow.replaceChildren(el('strong', 'label', t('الأيام', 'Days')), button(t('الكل', 'All'), () => { days = 0; limit = 12; refreshFilters(); }, days === 0));
    for (let n = 1; n <= 7; n++) {
      durRow.append(button(String(n), () => { days = n; limit = 12; refreshFilters(); }, days === n));
    }
    showResults();
  }

  input.oninput = () => { searchQ = input.value; limit = 12; travelViewState.searchQ = searchQ; travelViewState.limit = limit; showResults(); };

  /** @param {Trip} trip @param {HTMLButtonElement} [opener] */
  function detail(trip, opener) {
    const isSameTrip = travelViewState.activeTripId === trip.id;
    travelViewState.activeTripId = trip.id;
    if (!isSameTrip) travelViewState.activeDayIndex = 0;
    const title = titleOf(trip, ar);
    const back = button(t('← رجوع للبرامج', '← Back to programs'), () => {
      travelViewState.activeTripId = '';
      travelViewState.activeDayIndex = 0;
      root.replaceChildren(style, browse);
      (opener ?? input).focus();
    });
    const actions = el('div', 'row');
    const summary = buildPrintableTripSummary(trip, pack.places, lang);
    actions.append(
      button(t('طباعة', 'Print'), () => ctx.printText(summary, title)),
      button(t('اسألي المساعد عن الرحلة', 'Ask AI'), () => ctx.onOpenAi(t('ساعديني في تخصيص هذه الرحلة:\n', 'Help me tailor this itinerary:\n') + summary, trip))
    );
    if (ctx.onLogExpense) actions.append(button(t('سجّلي مصروف الرحلة', 'Log expense'), () => ctx.onLogExpense?.(trip)));

    const tabs = el('div', 'row');
    const panel = el('div', 'stack');
    const bud = /** @type {any} */ (trip).budgetEstimate;
    let budgetNode = /** @type {HTMLElement|null} */ (null);
    if (bud && bud.currency) {
      budgetNode = el('section', 'note');
      budgetNode.style.display = 'grid';
      budgetNode.style.gap = '6px';
      /** @param {number} n */
      const fmt = n => Number.isFinite(n) ? n.toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-US').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776)).replace(/٫/g, '.') : '—';
      /** @param {number|{min?:number,max?:number}|null|undefined} v */
      function fmtRange(v) {
        if (typeof v === 'number') return fmt(v);
        const lo = v?.min;
        const hi = v?.max;
        if (typeof lo !== 'number' || typeof hi !== 'number' || !Number.isFinite(lo) || !Number.isFinite(hi)) return '—';
        return lo === hi ? fmt(lo) : fmt(lo) + '–' + fmt(hi);
      }
      budgetNode.append(
        el('b', 'budget-title', t(`💰 التكلفة التقريبية للفرد: ${fmt(bud.totalMin)} – ${fmt(bud.totalMax)} ${bud.currency}`, `💰 Est. budget per person: ${fmt(bud.totalMin)} – ${fmt(bud.totalMax)} ${bud.currency}`)),
        el('div', 'tiny', t(`إقامة: ${fmtRange(bud.breakdown?.stay)} · طعام: ${fmtRange(bud.breakdown?.food)} · مواصلات: ${fmtRange(bud.breakdown?.transport)} · تذاكر: ${fmtRange(bud.breakdown?.tickets)} (${bud.currency})`, `Stay: ${fmtRange(bud.breakdown?.stay)} · Food: ${fmtRange(bud.breakdown?.food)} · Transport: ${fmtRange(bud.breakdown?.transport)} · Tickets: ${fmtRange(bud.breakdown?.tickets)} (${bud.currency})`)),
        el('small', 'muted', ar ? (bud.rationaleAr || '') : (bud.rationaleEn || ''))
      );
    }
    root.replaceChildren(
      style, back, el('h2', 'title', title), badges(trip),
      ...(budgetNode ? [budgetNode] : []),
      el('p', 'note', t('خطة مقترحة متكاملة — تحقّقي من مواعيد الفتح والتذاكر قبل الزيارة.', 'Suggested detailed itinerary — verify opening hours and tickets before visiting.')),
      actions, tabs, panel
    );

    const startIdx = Math.min(Math.max(0, travelViewState.activeDayIndex), Math.max(0, trip.schedule.length - 1));
    trip.schedule.forEach((day, i) => {
      tabs.append(button(t('اليوم ', 'Day ') + day.ordinal, () => selectDay(day, i), i === startIdx));
    });

    /** @param {Day} day @param {number} index */
    function selectDay(day, index) {
      travelViewState.activeDayIndex = index;
      Array.from(tabs.children).forEach((tb, i) => tb.setAttribute('aria-pressed', String(index === i)));
      panel.replaceChildren();
      const places = /** @type {Place[]} */ (day.stopIds.map(id => pack.places[id]).filter(Boolean));
      const strip = el('ol', 'route-strip');
      places.forEach((p, i) => {
        const pt = el('li', 'point');
        pt.append(el('b', 'number', String(i + 1)), el('span', 'name', (ar ? p.ar : p.en) || p.en));
        strip.append(pt);
      });
      const routes = el('div', 'routes');
      if (places.length === 1) maps(routes, buildMapsSearchUrl(places[0], pack.hubs), t('محطة اليوم على الخريطة ↗', 'Stop on Google Maps ↗'));
      buildDayDirectionsUrls(places, pack.hubs, day.recommendedTravelMode || '').forEach((url, i, arr) => {
        maps(routes, url, t('افتحي خط السير كاملًا على Google Maps', 'Full day route on Google Maps') + (arr.length > 1 ? ` (${i + 1})` : '') + ' ↗');
      });
      panel.append(strip, routes);
      const weather = ar ? day.badWeather_ar : day.badWeather_en;
      if (weather) panel.append(el('aside', 'note', t('خطة بديلة للطقس: ', 'Weather backup: ') + weather));

      const timeline = el('ol', 'timeline');
      day.stopIds.forEach((id, i) => {
        const place = /** @type {Place|undefined} */ (pack.places[id]);
        if (!place) return;
        const stop = day.stopSchedule?.find(entry => entry.stopId === id);
        const item = el('li', 'item');
        if (i && stop) {
          const transit = ar ? stop.transitNoteAr : stop.transitNoteEn;
          if (transit) {
            const connector = el('div', 'transfer');
            connector.append(el('span', 'badge', transit));
            const prev = pack.places[day.stopIds[i - 1]];
            if (prev) maps(connector, buildLegDirectionsUrl({ ...prev, transitMode: stop.transitMode }, place, pack.hubs), t('الاتجاهات ↗', 'Directions ↗'));
            item.append(connector);
          }
        }
        const card = el('article', 'stop');
        const body = el('div', 'stack');
        const meta = el('div', 'row');
        if (stop) {
          const time = el('bdi', 'badge', formatStopTimeWindow(stop, 'en'));
          time.dir = 'ltr';
          meta.append(time);
        }
        const hrs = place.hoursRecommended ?? (stop ? Number((stop.durationMin / 60).toFixed(1)) : 2);
        meta.append(el('span', 'badge', ar ? `${hrs} ساعة مقترحة` : `${hrs}h recommended`));
        const cityLbl = ar ? place.cityAr : place.cityEn;
        if (cityLbl) meta.append(el('span', 'badge', cityLbl));
        const kind = ar ? place.kindLabel_ar : place.kindLabel_en;
        if (kind) meta.append(el('span', 'muted', kind));
        body.append(meta, el('h3', 'title', `${i + 1} · ${(ar ? place.ar : place.en) || place.en}`));
        const act = ar ? place.activity_ar : place.activity_en;
        if (act) body.append(el('p', 'activity', act));
        const enjoy = ar ? place.howToEnjoy_ar : place.howToEnjoy_en;
        if (enjoy) body.append(el('p', 'note', t('كيف تستمتعين بها: ', 'How to enjoy: ') + enjoy));
        const acts = (ar ? place.activities_ar : place.activities_en) || [];
        if (acts.length) {
          const chipRow = el('div', 'row');
          acts.forEach(a => chipRow.append(el('span', 'act-chip', a)));
          body.append(chipRow);
        }
        const tip = ar ? place.tip_ar : place.tip_en;
        if (tip) body.append(el('p', 'muted', t('نصيحة: ', 'Tip: ') + tip));
        const links = el('div', 'row');
        maps(links, buildMapsSearchUrl(place, pack.hubs), t('المكان على Google Maps ↗', 'Open on Google Maps ↗'));
        body.append(links);
        card.append(safePhoto(place.photoSrc || `images/travel/${place.hub}.webp`, (ar ? place.ar : place.en) || place.en || ''), body);
        item.append(card);
        timeline.append(item);
      });
      panel.append(timeline);
    }
    if (trip.schedule.length) selectDay(trip.schedule[startIdx], startIdx);
    back.focus();
  }

  refreshFilters();
  if (initial) detail(initial);
}
