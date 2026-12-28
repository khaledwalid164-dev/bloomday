// @ts-check
/** @typedef {{ar?:string,en?:string,name?:string,label?:string,id?:string,kind?:string,type?:string,
 * private?:boolean,isPrivate?:boolean,isHome?:boolean,home?:boolean,privateHome?:boolean,isPrivateHome?:boolean,
 * verifyAR?:string,verifyEN?:string,activity_ar?:string,activity_en?:string}} Place */
/** @typedef {{ordinal:number,stopIds:string[],activityMinutesOnly:number}} Day */
/** @typedef {{id:string,country:string,hub:string,days:number,title_ar?:string,title_en?:string,schedule:Day[]}} Trip */
/** @typedef {{trips:Trip[],places:Record<string,Place>,hubs:Record<string,{ar:string,en:string,tz:string}>,countries:string[]}} TravelPack */

/** @type {Map<string, Promise<TravelPack>>} */
const travelCache = new Map();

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
      if (!(start >= 0 && end <= 24 && end > start && (end - start) * 60 >= day.activityMinutesOnly)) {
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
  const sensitive = /(?:^|[^\p{L}])(?:home|private|house address|المنزل|منزلي|البيت|بيتي)(?:$|[^\p{L}])|^\s*(?:منزل|بيت)(?:\s|$)|privatehome|homeaddress|[-+]?\d+(?:\.\d+)?\s*[,،]\s*[-+]?\d/iu;
  if (labels.some(label => label && sensitive.test(label))) return '';
  return ((lang === 'ar' ? p.ar : p.en) || p.en || p.ar || p.name || p.label || '').trim();
}

/** @param {Place|string} place */
export function buildMapsSearchUrl(place) {
  const name = publicName(place);
  return name ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(name) : null;
}

/** @param {(Place|string)[]} stops */
export function buildDayDirectionsUrl(stops) {
  const names = stops.map(stop => publicName(stop)).filter(Boolean);
  if (names.length < 2) return null;
  const encode = encodeURIComponent;
  const waypoints = names.slice(1, -1).join('|');
  return 'https://www.google.com/maps/dir/?api=1&origin=' + encode(names[0]) +
    '&destination=' + encode(names[names.length - 1]) +
    (waypoints ? '&waypoints=' + encode(waypoints) : '');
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
      if (name) lines.push([name, ar ? place.activity_ar : place.activity_en,
        ar ? place.verifyAR : place.verifyEN].filter(Boolean).join(' — '));
    }
  }
  return lines.join('\n');
}
