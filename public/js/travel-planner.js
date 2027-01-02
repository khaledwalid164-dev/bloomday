// @ts-check
/** @typedef {{ar?:string,en?:string,name?:string,label?:string,id?:string,kind?:string,type?:string,cat?:string,kindLabel_ar?:string,kindLabel_en?:string,
 * hub?:string,mapsQuery?:string,cityEn?:string,cityAr?:string,countryEn?:string,countryAr?:string,transitMode?:string,photo?:string,private?:boolean,isPrivate?:boolean,isHome?:boolean,home?:boolean,privateHome?:boolean,isPrivateHome?:boolean,
 * verifyAR?:string,verifyEN?:string,activity_ar?:string,activity_en?:string}} Place */
/** @typedef {{stopId:string,transitMode?:string,timeRange:string,startMin:number,endMin:number,durationMin:number,transitNoteAr:string,transitNoteEn:string}} Stop */
/** @typedef {{ordinal:number,stopIds:string[],activityMinutesOnly:number,stopSchedule?:Stop[]}} Day */
/** @typedef {{id:string,country:string,hub:string,days:number,title_ar?:string,title_en?:string,schedule:Day[]}} Trip */
/** @typedef {{trips:Trip[],places:Record<string,Place>,hubs:Record<string,{ar:string,en:string,tz:string}>,countries:string[]}} TravelPack */

/** @type {Map<string, Promise<TravelPack>>} */
const travelCache = new Map();

/** @typedef {{p:string,w:number,h:number,a:string,t:string,cr:string,l:string,lu:string,su:string}} GalleryItem */
/** @typedef {{id:string,path:string,width:number,height:number,altAr:string,altEn:string,credit:string,license:string,licenseUrl:string,sourceUrl:string}} CuratedItem */
/** @typedef {{items:Record<string,GalleryItem>,curated:Record<string,string>,metadata?:Record<string,CuratedItem>}} GalleryCatalog */
/** @type {Map<string, Promise<GalleryCatalog>>} */
const galleryCache = new Map();

/** Curated entries in the gallery contain paths only. Join their sibling catalog on demand.
 * @param {string} [url] @param {typeof fetch} [fetchImpl] */
export function loadGalleryCatalog(url = 'data/gallery-catalog.json', fetchImpl = fetch) {
  const cached = galleryCache.get(url);
  if (cached) return cached;
  const pending = (async () => {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error('Could not load gallery-catalog');
    /** @type {GalleryCatalog} */
    const catalog = await response.json();
    if (!Object.keys(catalog.curated).length) return catalog;
    const sibling = url.replace(/[^/?#]*(?:[?#].*)?$/, 'image-catalog.json');
    const images = await fetchImpl(sibling);
    if (!images.ok) throw new Error('Could not load image-catalog');
    /** @type {{items:CuratedItem[]}} */
    const data = await images.json();
    return { ...catalog, metadata: Object.fromEntries(data.items.map(item => [item.id, item])) };
  })().catch(error => {
    galleryCache.delete(url);
    throw error;
  });
  galleryCache.set(url, pending);
  return pending;
}

/** @param {string} value */
function httpsLink(value) {
  if (!/^https:\/\/[^/\s]/i.test(value)) return '';
  try { return new URL(value).protocol === 'https:' ? value : ''; }
  catch { return ''; }
}

/** @param {string|undefined} id @param {GalleryCatalog} catalog */
export function resolvePhotoAsset(id, catalog) {
  if (typeof id !== 'string') return null;
  if (/^BD-\d{4}$/.test(id)) {
    return {id, src:`images/media1100/${id}.webp`, source:'media1100',
      altAr:id, altEn:id, credit:'', license:'', licenseUrl:'', sourceUrl:'', width:0, height:0};
  }
  if (!id || id === 'BD130' || id === 'BD199' || !/^(?:BD|X)\d{3}$/.test(id)) return null;
  const curated = catalog?.curated?.[id];
  const item = catalog?.items?.[id];
  /** @type {'curated'|'gallery'} */
  const source = curated ? 'curated' : 'gallery';
  const src = curated || item?.p;
  if (src !== `images/${source}/${id}.webp`) return null;
  const meta = catalog?.metadata?.[id];
  const info = curated && meta?.path === src ? meta : undefined;
  return {
    id, src, source,
    altAr: info?.altAr || item?.a || id, altEn: info?.altEn || item?.t || id,
    credit: info?.credit || item?.cr || '', license: info?.license || item?.l || '',
    licenseUrl: httpsLink(info?.licenseUrl || item?.lu || ''),
    sourceUrl: httpsLink(info?.sourceUrl || item?.su || ''),
    width: info?.width || item?.w || 0, height: info?.height || item?.h || 0,
  };
}

/** @param {Place} place @param {GalleryCatalog} catalog */
export function resolvePlacePhoto(place, catalog) {
  return resolvePhotoAsset(place?.photo, catalog);
}

/** @param {string} hubCode @param {Record<string,Place>} placesById @param {GalleryCatalog} catalog */
export function getHubPreviewPhoto(hubCode, placesById, catalog) {
  for (const place of Object.values(placesById)) {
    if (place.hub !== hubCode) continue;
    const asset = resolvePlacePhoto(place, catalog);
    if (asset) return asset;
  }
  return null;
}

/** @param {string} text */
function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** @param {string} url @param {string} text */
function attribution(url, text) {
  return httpsLink(url) ? `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>` : escapeHtml(text);
}

/** @param {(NonNullable<ReturnType<typeof resolvePhotoAsset>> & {labelAr?:string,labelEn?:string})|null} asset
 * @param {{lang?:string,labelAr?:string,labelEn?:string}} [options] */
export function renderPhotoFigureHtml(asset, { lang = 'ar' } = {}) {
  if (!asset || !/^images\/(?:(?:gallery|curated)\/(?:BD|X)\d{3}|media1100\/BD-\d{4})\.webp$/.test(asset.src)
    || /\/BD(?:130|199)\.webp$/.test(asset.src)) return '';
  const { width, height, src } = asset;
  const dimensions = Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0
    ? ` width="${width}" height="${height}"` : '';
  return `<figure class="bd-photo-fig"><img loading="lazy" decoding="async"${dimensions} src="${escapeHtml(src)}" alt="${escapeHtml(lang === 'ar' ? asset.altAr : asset.altEn)}"></figure>`;
}

/** @param {string} [url] @param {typeof fetch} [fetchImpl] */
export function loadTravelPack(url = 'data/travel-pack.json', fetchImpl = fetch) {
  const cached = travelCache.get(url);
  if (cached) return cached;
  const pending = (async () => {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error('Could not load travel-pack');
    return response.json();
  })().catch(error => {
    travelCache.delete(url);
    throw error;
  });
  travelCache.set(url, pending);
  return pending;
}

/** Check local calendar days separately. Activity budgets exclude transit and breaks.
 * @param {Pick<TravelPack,'trips'>} pack
 * @param {{country?:string,hub?:string,days?:number,arrivalHour?:number|null,departureHour?:number|null}} options */
export function filterTrips(pack, { country, hub, days, arrivalHour = null, departureHour = null } = {}) {
  return pack.trips.filter(trip =>
    ['EG', 'DZ', 'IN', 'BD'].includes(trip.country) &&
    (country == null || trip.country === country) &&
    (hub == null || trip.hub === hub) && (days == null || trip.days === days)
  ).map(trip => {
    const warnings = [];
    for (const day of trip.schedule) {
      const start = day.ordinal === 1 ? arrivalHour ?? 0 : 0;
      const end = day.ordinal === trip.days ? departureHour ?? 24 : 24;
      const sched = Array.isArray(day.stopSchedule) && day.stopSchedule.length ? day.stopSchedule : null;
      const rawStartMin = sched ? sched[0].startMin : 0;
      const rawEndMin = sched ? sched[sched.length - 1].endMin : 0;
      const spanMin = sched ? (rawEndMin >= rawStartMin ? rawEndMin - rawStartMin : (rawEndMin + 1440) - rawStartMin) : day.activityMinutesOnly;
      const startOk = !(day.ordinal === 1 && arrivalHour != null && sched && rawStartMin < arrivalHour * 60);
      const endOk = !(day.ordinal === trip.days && departureHour != null && sched && rawEndMin > departureHour * 60);
      const fitsDuration = start >= 0 && end <= 24 && end > start && (end - start) * 60 >= Math.max(day.activityMinutesOnly, spanMin);
      if (!fitsDuration || !startOk || !endOk) {
        warnings.push('day_' + day.ordinal + '_insufficient_time');
      }
    }
    return { ...trip, warnings, feasible: warnings.length === 0 };
  });
}

// Only public names enter links. Never serialize coordinates, addresses or route metadata.
/** @param {Place|string} place @param {string} [lang] */
function publicName(place, lang = 'en') {
  const p = typeof place === 'string' ? { name: place } : place;
  if (!p || p.private || p.isPrivate || p.isHome || p.home || p.privateHome || p.isPrivateHome) return '';
  const labels = [p.kind, p.type, p.id, p.label, p.name, p.ar, p.en];
  const isPublicHeritage = p.cat === 'museum' || p.cat === 'heritage' || /(?:تراث|متحف|أثري|الأدبي|ثقافي|heritage|museum|literary|cultural)/i.test(String(p.ar || '') + ' ' + String(p.en || '') + ' ' + String(p.kindLabel_ar || '') + ' ' + String(p.kindLabel_en || ''));
  const sensitive = /(?:^|[^\p{L}])(?:home|private|house address|المنزل|منزلي|البيت|بيتي|بيت\s+خاص|منزل\s+خاص|بيت\s+العائلة|منزل\s+العائلة)(?:$|[^\p{L}])|privatehome|homeaddress|[-+]?\d+(?:\.\d+)?\s*[,،]\s*[-+]?\d/iu;
  const bareHomeStart = /^\s*(?:منزل|بيت)(?:\s|$)/u;
  if (labels.some(label => label && (sensitive.test(label) || (!isPublicHeritage && bareHomeStart.test(label))))) return '';
  return ((lang === 'ar' ? p.ar : p.en) || p.en || p.ar || p.name || p.label || '').trim();
}

/** @typedef {Record<string,{en:string,countryEn?:string}>} Hubs */
/** @type {Record<string,string>} */
const countries = {EG:'Egypt', DZ:'Algeria', IN:'India', BD:'Bangladesh'};

/** @param {Place|string} place @param {Hubs} [hubs] */
function mapName(place, hubs) {
  const name = publicName(place);
  if (!name || typeof place === 'string') return name;
  const code = place.hub || '';
  const hub = hubs?.[code];
  const city = place.cityEn || hub?.en;
  const country = place.countryEn || hub?.countryEn || countries[code.split('-')[0]];
  const query = place.mapsQuery || (city && country ? [name,city,country].join(', ') : name);
  return typeof query === 'string' && !query.includes('|') ? publicName(query) : '';
}

/** @param {Place|string} place @param {Hubs} [hubs] */
export function buildMapsSearchUrl(place, hubs) {
  // Legacy one-argument searches used the public label alone.
  const name = hubs ? mapName(place,hubs) : publicName(place);
  return name ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name) : null;
}

/** @param {string[]} names @param {string} [mode] */
function directions(names, mode = 'driving') {
  const via = names.slice(1,-1).join('|');
  return 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(names[0]) +
    '&destination=' + encodeURIComponent(names[names.length-1]) +
    (via ? '&waypoints=' + encodeURIComponent(via) : '') + '&travelmode=' + mode;
}

/** @param {(Place|string)[]} stops @param {Hubs} [hubs] @param {string} [defaultMode] */
export function buildDayDirectionsUrls(stops, hubs, defaultMode = '') {
  const names = stops.map(p=>mapName(p,hubs)).filter(Boolean);
  const legModes = stops.slice(1).map(s => typeof s === 'object' ? String(s?.transitMode || '') : '').filter(Boolean);
  let mode = defaultMode === 'walking' || defaultMode === 'transit' || defaultMode === 'driving' ? defaultMode : '';
  if (legModes.length && legModes.every(m => m === 'walk' || m === 'walking')) {
    mode = 'walking';
  } else if (!mode) {
    if (legModes.length && legModes.every(m => m === 'walk' || m === 'walking' || m === 'transit')) mode = 'transit';
    else mode = 'driving';
  }
  const urls = [];
  // Reuse the destination as the next origin, with at most ten stops per part (0 omitted stops).
  for (let i=0; i<names.length-1; i+=9) urls.push(directions(names.slice(i,i+10), mode));
  return urls;
}

/** @param {(Place|string)[]} stops @param {Hubs} [hubs] @param {string} [defaultMode] */
export function buildDayDirectionsUrl(stops, hubs, defaultMode = '') {
  return buildDayDirectionsUrls(stops,hubs,defaultMode)[0] ?? null;
}

/** @param {Place|string} fromStop @param {Place|string} toStop @param {Hubs} [hubs] */
export function buildLegDirectionsUrl(fromStop, toStop, hubs) {
  const from = mapName(fromStop,hubs), to = mapName(toStop,hubs);
  const rawMode = String((typeof toStop === 'object' ? toStop?.transitMode : '') || (typeof fromStop === 'object' ? fromStop?.transitMode : '') || '');
  const mode = rawMode === 'walk' || rawMode === 'walking' ? 'walking' : (rawMode === 'transit' ? 'transit' : 'driving');
  return from && to ? directions([from,to],mode) : null;
}

/** @param {{timeRange?:string,startMin?:number,endMin?:number}} entry @param {string} [lang] */
export function formatStopTimeWindow(entry, lang = 'en') {
  const {startMin:start, endMin:end} = entry ?? {};
  let range = entry?.timeRange ?? '';
  if (typeof start === 'number' && typeof end === 'number' && Number.isInteger(start) &&
      Number.isInteger(end) && start >= 0 && start < 1440 && end > start && end < 2880) {
    const clock = (/** @type {number} */ n) => {
      const m = ((n % 1440) + 1440) % 1440;
      return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    };
    const nextDay = end >= 1440 ? (lang === 'ar' ? ' (+1)' : ' (+1)') : '';
    range = clock(start) + '–' + clock(end) + nextDay;
  }
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d–(?:[01]\d|2[0-3]):[0-5]\d(?: \(\+1\))?$/.test(range)) return '';
  return range;
}

/** Plain text for printing via textContent.
 * @param {Trip} trip @param {Record<string,Place>} placesById @param {string} [lang] */
export function buildPrintableTripSummary(trip, placesById, lang = 'ar') {
  const ar = lang === 'ar';
  const lines = [(ar ? trip.title_ar : trip.title_en) || trip.id,
    ar ? 'الأوقات للأنشطة فقط. تحققي من المداخل والمواعيد قبل الزيارة.' :
      'Activity times exclude travel. Verify entrances and opening hours before visiting.'];
  for (const day of trip.schedule) {
    lines.push('', (ar ? 'اليوم ' : 'Day ') + day.ordinal + ' · ' + day.activityMinutesOnly + (ar ? ' دقيقة' : ' min'));
    for (const id of day.stopIds) {
      const place = placesById[id];
      const name = publicName(place, lang);
      const stop = day.stopSchedule?.find(s => s.stopId === id);
      if (!name) continue;
      const transfer = ar ? stop?.transitNoteAr : stop?.transitNoteEn;
      if (transfer) lines.push(transfer);
      const location = [name, ar ? place.cityAr : place.cityEn, ar ? place.countryAr : place.countryEn]
        .filter(Boolean).join(ar ? '، ' : ', ');
      lines.push([stop && formatStopTimeWindow(stop, lang), location, ar ? place.activity_ar : place.activity_en,
        ar ? place.verifyAR : place.verifyEN].filter(Boolean).join(' — '));
    }
  }
  return lines.join('\n');
}
