// @ts-check
/**
 * @typedef {{optedIn?:boolean, localOnly?:boolean|null, externalMedia?:boolean|null, allowDirectFallback?:boolean, forceRefresh?:boolean, ttlMs?:number, lang?:string, city?:string}} WeatherOptions
 * @typedef {typeof globalThis & {__BLOOM_FLAGS__?: Record<string,unknown>, process?: {env?:Record<string,string|undefined>}}} WeatherGlobals
 * @typedef {{time:string[], [field:string]: (string|number)[]}} ForecastSeries
 * @typedef {{current:Record<string,unknown>, hourly: ForecastSeries|Record<string,unknown>[], daily:ForecastSeries|Record<string,unknown>[], fetchedAt?:number, tz?:string, timezone?:string}} ForecastInput
 * @typedef {ReturnType<typeof normalizeWeatherPayload>} Forecast
 * @typedef {{name:string, lat:number, lon:number, latitude:number, longitude:number, countryCode:string, country_code:string, admin1:string, tz:string, timezone:string}} City
 */

// City-level Weather & Geocoding adapter backed by optional Open-Meteo ($0 non-commercial free tier).
// Enforces fail-closed local-only & opt-in flags (BD-39, X19):
//   - BLOOM_LOCAL_ONLY=true (default) -> ZERO outbound network calls.
//   - BLOOM_EXTERNAL_MEDIA=false (default) -> local bundled icons only.
//   - City-level rounding (1 decimal ~11 km) -> never sends exact GPS coordinates.
//   - City-level cache with 30-minute TTL + graceful offline fallback + Open-Meteo attribution.
// 100% Node.js-safe (uses global fetch only when explicitly opted in and not local-only).

export const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CACHE_STORAGE_KEY = 'bloomday_weather_city_cache_v1';

export const WEATHER_ATTRIBUTION = Object.freeze({
  provider: 'Open-Meteo',
  tier: 'non-commercial free tier',
  url: 'https://open-meteo.com/',
  ar: 'بيانات الطقس: Open-Meteo (الباقة المجانية غير التجارية)',
  en: 'Weather data: Open-Meteo (non-commercial free tier)'
});

/** @type {Map<string,Forecast>} */
const memoryCache = new Map();
/** @type {WeatherOptions} */
const policyState = {
  optedIn: false,
  localOnly: null,
  externalMedia: null
};

/**
 * @param {unknown} value
 * @param {boolean} fallback
 */
function readBoolFlag(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    if (norm === 'true' || norm === '1' || norm === 'yes') return true;
    if (norm === 'false' || norm === '0' || norm === 'no') return false;
  }
  return fallback;
}

/** @param {string} name */
function readEnvFlag(name) {
  try {
    const runtime = /** @type {WeatherGlobals} */ (globalThis);
    if (typeof globalThis !== 'undefined' && runtime.__BLOOM_FLAGS__ && name in runtime.__BLOOM_FLAGS__) {
      return runtime.__BLOOM_FLAGS__[name];
    }
    if (typeof runtime.process !== 'undefined' && runtime.process?.env && name in runtime.process.env) {
      return runtime.process.env[name];
    }
  } catch { /* ignore */ }
  return undefined;
}

/** @param {WeatherOptions} consent */
export function setWeatherConsent({ optedIn, localOnly, externalMedia } = {}) {
  if (typeof optedIn === 'boolean') policyState.optedIn = optedIn;
  if (typeof localOnly === 'boolean' || localOnly === null) policyState.localOnly = localOnly;
  if (typeof externalMedia === 'boolean' || externalMedia === null) policyState.externalMedia = externalMedia;
  return getWeatherPolicy();
}

/** @param {WeatherOptions} options */
export function getWeatherPolicy(options = {}) {
  const localOnly = options.localOnly !== undefined
    ? readBoolFlag(options.localOnly, true)
    : (policyState.localOnly !== null
      ? policyState.localOnly
      : readBoolFlag(readEnvFlag('BLOOM_LOCAL_ONLY'), true));

  const externalMedia = options.externalMedia !== undefined
    ? readBoolFlag(options.externalMedia, false)
    : (policyState.externalMedia !== null
      ? policyState.externalMedia
      : readBoolFlag(readEnvFlag('BLOOM_EXTERNAL_MEDIA'), false));

  const optedIn = options.optedIn !== undefined
    ? Boolean(options.optedIn)
    : Boolean(policyState.optedIn);

  return {
    localOnly,
    externalMedia,
    optedIn,
    networkAllowed: !localOnly && optedIn
  };
}

export function getWeatherOfflineMessage(lang = 'ar', reason = 'offline') {
  const isAr = lang !== 'en';
  if (reason === 'local-only' || reason === 'opt-in-required') {
    return isAr
      ? 'الطقس متوقف في الوضع المحلي لحماية خصوصيتك. يمكنكِ تفعيله اختياريًا بالمدينة فقط بدون إرسال موقعك الدقيق.'
      : 'Weather is paused in local-only mode for your privacy. You can opt in anytime using city-level lookup only (no exact GPS sent).';
  }
  return isAr
    ? 'الطقس غير متاح حاليًا بدون اتصال — تستمر عاداتكِ ومهامكِ بالعمل محليًا بشكل كامل.'
    : 'Weather is unavailable offline — your habits and tasks continue working locally.';
}

/** @param {string} code */
function makeWeatherError(code, lang = 'ar', status = 0) {
  /** @type {Error & {code?:string,status?:number,attribution?:typeof WEATHER_ATTRIBUTION}} */
  const err = new Error(getWeatherOfflineMessage(lang, code === 'WEATHER_LOCAL_ONLY' ? 'local-only' : (code === 'WEATHER_OPT_IN_REQUIRED' ? 'opt-in-required' : 'offline')));
  err.code = code;
  if (status) err.status = status;
  err.attribution = WEATHER_ATTRIBUTION;
  return err;
}

// Round coordinates to 1 decimal place (~11 km city-level granularity; zero exact GPS sent).
/**
 * @param {number} lat
 * @param {number} lon
 */
export function roundCityCoords(lat, lon) {
  const safeLat = Number(lat);
  const safeLon = Number(lon);
  if (!Number.isFinite(safeLat) || !Number.isFinite(safeLon) || safeLat < -90 || safeLat > 90 || safeLon < -180 || safeLon > 180) {
    throw new Error('Invalid coordinates');
  }
  return {
    lat: Math.round(safeLat * 10) / 10,
    lon: Math.round(safeLon * 10) / 10
  };
}

/**
 * @param {number} cityLat
 * @param {number} cityLon
 */
function cacheKeyForCity(cityLat, cityLon, tz = 'auto', cityLabel = '') {
  const label = String(cityLabel || '').trim().toLowerCase().replace(/\s+/g, '_');
  const zone = String(tz || 'auto').trim();
  return label ? `city:${label}:${cityLat},${cityLon}:${zone}` : `coord:${cityLat},${cityLon}:${zone}`;
}

/** @returns {Record<string,Forecast>} */
function loadPersistentCache() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * @param {string} key
 * @param {Forecast} entry
 */
function savePersistentCache(key, entry) {
  try {
    if (typeof localStorage === 'undefined') return;
    const all = loadPersistentCache();
    all[key] = entry;
    // Keep cache bounded to 20 cities
    const keys = Object.keys(all);
    if (keys.length > 20) {
      keys.sort((a, b) => Number(all[a]?.fetchedAt || 0) - Number(all[b]?.fetchedAt || 0));
      while (keys.length > 20) delete all[/** @type {string} */ (keys.shift())];
    }
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(all));
  } catch { /* ignore quota or private mode errors */ }
}

/** @param {string} key */
function readCachedWeather(key, ttlMs = WEATHER_CACHE_TTL_MS) {
  let entry = memoryCache.get(key) || null;
  if (!entry) {
    const persisted = loadPersistentCache();
    if (persisted[key]) {
      entry = persisted[key];
      memoryCache.set(key, entry);
    }
  }
  if (!entry || typeof entry !== 'object') return null;
  const age = Date.now() - Number(entry.fetchedAt || 0);
  if (!Number.isFinite(age) || age < 0 || age > ttlMs) return null;
  return { ...entry, cached: true, attribution: WEATHER_ATTRIBUTION };
}

/**
 * @param {string} key
 * @param {Forecast} payload
 */
function writeCachedWeather(key, payload) {
  const entry = { ...payload, fetchedAt: Number(payload.fetchedAt || Date.now()) };
  memoryCache.set(key, entry);
  savePersistentCache(key, entry);
}

export function clearWeatherCache() {
  memoryCache.clear();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(CACHE_STORAGE_KEY);
  } catch { /* ignore */ }
}

/** @param {string} apiBase */
function normalizeBase(apiBase) {
  return String(apiBase || '').trim().replace(/\/+$/, '');
}

/**
 * @param {ForecastInput} data
 * @param {number} cityLat
 * @param {number} cityLon
 */
function normalizeWeatherPayload(data, cityLat, cityLon, tz = 'auto') {
  const cur = data?.current || {};
  const isPreNormalized = cur && typeof cur.temp === 'number' && !('temperature_2m' in cur);

  const curHourPrefix = typeof cur?.time === 'string' && cur.time.length >= 13
    ? cur.time.slice(0, 13)
    : '';
  const findStartIdx = (/** @type {unknown[]} */ times) => {
    if (!curHourPrefix || !Array.isArray(times) || !times.length) return 0;
    const idx = times.findIndex(t => typeof t === 'string' && t.slice(0, 13) >= curHourPrefix);
    return idx >= 0 ? idx : Math.max(0, times.length - 18);
  };
  const hourly = Array.isArray(data?.hourly)
    ? (() => {
      const start = findStartIdx(data.hourly.map(h => h?.time));
      return data.hourly.slice(start, start + 18).map((h) => ({
        time: h.time,
        temp: Math.round(Number(h.temp ?? 0)),
        code: Number(h.code ?? 0),
        rainProb: Number(h.rainProb ?? 0)
      }));
    })()
    : (Array.isArray(data?.hourly?.time)
      ? (() => {
        const start = findStartIdx(data.hourly.time);
        return data.hourly.time.slice(start, start + 18).map((time, off) => {
          const i = start + off;
          return {
            time,
            temp: Math.round(Number(/** @type {ForecastSeries} */ (data.hourly).temperature_2m?.[i] ?? 0)),
            code: Number(/** @type {ForecastSeries} */ (data.hourly).weather_code?.[i] ?? 0),
            rainProb: Number(/** @type {ForecastSeries} */ (data.hourly).precipitation_probability?.[i] ?? 0)
          };
        });
      })()
      : []);

  const daily = Array.isArray(data?.daily)
    ? data.daily.slice(0, 5).map((d) => ({
      date: d.date,
      code: Number(d.code ?? 0),
      max: Math.round(Number(d.max ?? 0)),
      min: Math.round(Number(d.min ?? 0)),
      rainProb: Number(d.rainProb ?? 0)
    }))
    : (Array.isArray(data?.daily?.time)
      ? data.daily.time.slice(0, 5).map((date, i) => ({
        date,
        code: Number(/** @type {ForecastSeries} */ (data.daily).weather_code?.[i] ?? 0),
        max: Math.round(Number(/** @type {ForecastSeries} */ (data.daily).temperature_2m_max?.[i] ?? 0)),
        min: Math.round(Number(/** @type {ForecastSeries} */ (data.daily).temperature_2m_min?.[i] ?? 0)),
        rainProb: Number(/** @type {ForecastSeries} */ (data.daily).precipitation_probability_max?.[i] ?? 0)
      }))
      : []);

  return {
    fetchedAt: Number(data?.fetchedAt || Date.now()),
    lat: cityLat,
    lon: cityLon,
    precision: 'city',
    cached: false,
    tz: data?.tz || data?.timezone || (tz && tz !== 'auto' ? tz : 'UTC'),
    attribution: WEATHER_ATTRIBUTION,
    current: isPreNormalized
      ? {
        temp: Math.round(Number(cur.temp ?? 0)),
        feelsLike: Math.round(Number(cur.feelsLike ?? cur.temp ?? 0)),
        humidity: Math.round(Number(cur.humidity ?? 0)),
        wind: Math.round(Number(cur.wind ?? 0)),
        code: Number(cur.code ?? 0),
        isDay: cur.isDay === undefined ? true : Boolean(cur.isDay)
      }
      : {
        temp: Math.round(Number(cur.temperature_2m ?? 0)),
        feelsLike: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
        humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
        wind: Math.round(Number(cur.wind_speed_10m ?? 0)),
        code: Number(cur.weather_code ?? 0),
        isDay: cur.is_day === undefined ? true : Boolean(cur.is_day)
      },
    hourly,
    daily
  };
}

/**
 * @param {string} query
 * @param {WeatherOptions} options
 */
export async function searchCities(query, countryCode = '', lang = 'ar', apiBase = '', options = {}) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const policy = getWeatherPolicy(options);
  // BD-39 / X19: Zero outbound geocoding calls in local-only mode or without explicit opt-in.
  if (!policy.networkAllowed) return [];

  const L = lang === 'en' ? 'en' : 'ar';
  const cc = String(countryCode || '').trim().toUpperCase();
  const base = normalizeBase(apiBase);

  const useProxy = Boolean(base) || (typeof window !== 'undefined' && /^https?:$/.test(window.location?.protocol || ''));
  if (useProxy) {
    try {
      const proxyUrl = `${base}/api/geocode?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(cc)}&lang=${L}`;
      const res = await fetch(proxyUrl, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.results)) {
          return data.results.slice(0, 10).map(/** @param {City} c */ (c) => {
            const rounded = roundCityCoords(c.lat ?? c.latitude, c.lon ?? c.longitude);
            return {
              name: c.name || q,
              admin1: c.admin1 || '',
              countryCode: String(c.countryCode || c.country_code || cc || '').toUpperCase(),
              lat: rounded.lat,
              lon: rounded.lon,
              tz: c.tz || c.timezone || 'UTC',
              attribution: WEATHER_ATTRIBUTION
            };
          });
        }
      }
    } catch { /* fall back to direct Open-Meteo only when opted in */ }
  }

  if (options.allowDirectFallback === false) return [];

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=15&language=${L}&format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!res.ok) return [];
    const data = await res.json();
    let list = Array.isArray(data?.results) ? data.results : [];
    if (cc) {
      const filtered = list.filter(/** @param {City} c */ (c) => String(c.country_code || '').toUpperCase() === cc);
      if (filtered.length) list = filtered;
    }
    return list.slice(0, 10).map(/** @param {City} c */ (c) => {
      const rounded = roundCityCoords(c.latitude, c.longitude);
      return {
        name: c.name || q,
        admin1: c.admin1 || '',
        countryCode: String(c.country_code || cc || '').toUpperCase(),
        lat: rounded.lat,
        lon: rounded.lon,
        tz: c.timezone || 'UTC',
        attribution: WEATHER_ATTRIBUTION
      };
    });
  } catch {
    return [];
  }
}

/**
 * @param {number} lat
 * @param {number} lon
 * @param {WeatherOptions} options
 */
export async function fetchWeather(lat, lon, tz = 'auto', apiBase = '', options = {}) {
  const { lat: cityLat, lon: cityLon } = roundCityCoords(lat, lon);
  const lang = options.lang === 'en' ? 'en' : 'ar';
  const ttlMs = Number.isFinite(Number(options.ttlMs)) ? Math.max(0, Number(options.ttlMs)) : WEATHER_CACHE_TTL_MS;
  const cacheKey = cacheKeyForCity(cityLat, cityLon, tz, options.city || '');

  // Return valid city-level cache before checking network (TTL 30 min default).
  if (!options.forceRefresh) {
    const cached = readCachedWeather(cacheKey, ttlMs);
    if (cached) return cached;
  }

  const policy = getWeatherPolicy(options);
  if (policy.localOnly) {
    throw makeWeatherError('WEATHER_LOCAL_ONLY', lang);
  }
  if (!policy.optedIn) {
    throw makeWeatherError('WEATHER_OPT_IN_REQUIRED', lang);
  }

  const base = normalizeBase(apiBase);
  const useProxy = Boolean(base) || (typeof window !== 'undefined' && /^https?:$/.test(window.location?.protocol || ''));
  if (useProxy) {
    try {
      const proxyUrl = `${base}/api/weather?lat=${encodeURIComponent(cityLat)}&lon=${encodeURIComponent(cityLon)}&tz=${encodeURIComponent(tz || 'auto')}`;
      const res = await fetch(proxyUrl, { signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined });
      if (res.ok) {
        const data = await res.json();
        const normalized = normalizeWeatherPayload(data, cityLat, cityLon, tz);
        writeCachedWeather(cacheKey, normalized);
        return normalized;
      }
    } catch { /* fall back to direct Open-Meteo only when opted in */ }
  }

  if (options.allowDirectFallback === false) {
    throw makeWeatherError('WEATHER_OFFLINE', lang);
  }

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(cityLat)}&longitude=${encodeURIComponent(cityLon)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined });
  } catch {
    throw makeWeatherError('WEATHER_OFFLINE', lang);
  }
  if (!res.ok) {
    throw makeWeatherError('WEATHER_HTTP_ERROR', lang, res.status);
  }
  const data = await res.json();
  const normalized = normalizeWeatherPayload(data, cityLat, cityLon, tz);
  writeCachedWeather(cacheKey, normalized);
  return normalized;
}

/** @param {number} code */
export function getWeatherHeroMood(code, isDay = true) {
  const c = Number(code ?? 0);
  void isDay;
  if (c >= 95 && c <= 99) return 'storm';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if (c === 45 || c === 48) return 'fog';
  if (c === 2 || c === 3) return 'cloudy';
  return 'clear';
}

const WEATHER_IMG = {
  'w-sun': './images/weather/sunny.webp',
  'w-partly': './images/weather/partly.webp',
  'w-cloud': './images/weather/cloudy.webp',
  'w-rain': './images/weather/rain.webp',
  'w-storm': './images/weather/storm.webp',
  'w-snow': './images/weather/snow.webp',
  'w-fog': './images/weather/fog.webp',
  'w-night': './images/weather/night.webp'
};

/** @param {number} code */
export function describeWeather(code, isDay = true, lang = 'ar') {
  const c = Number(code ?? 0);
  const isAr = lang !== 'en';
  if (c === 0) {
    const iconId = isDay ? 'w-sun' : 'w-night';
    return {
      label: isDay ? (isAr ? 'صافٍ ومشمس' : 'Clear & sunny') : (isAr ? 'سماء صافية' : 'Clear night'),
      iconId,
      img: WEATHER_IMG[iconId],
      moodTag: isDay ? 'sunny' : 'calm'
    };
  }
  if (c === 1 || c === 2) {
    const iconId = isDay ? 'w-partly' : 'w-night';
    return {
      label: isAr ? 'غائم جزئيًا' : 'Partly cloudy',
      iconId,
      img: WEATHER_IMG[iconId],
      moodTag: 'mild'
    };
  }
  if (c === 3) {
    return { label: isAr ? 'غائم' : 'Cloudy', iconId: 'w-cloud', img: WEATHER_IMG['w-cloud'], moodTag: 'cozy' };
  }
  if (c === 45 || c === 48) {
    return { label: isAr ? 'ضبابي' : 'Foggy', iconId: 'w-fog', img: WEATHER_IMG['w-fog'], moodTag: 'cozy' };
  }
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) {
    return { label: isAr ? 'ممطر' : 'Rainy', iconId: 'w-rain', img: WEATHER_IMG['w-rain'], moodTag: 'rainy' };
  }
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) {
    return { label: isAr ? 'ثلوج' : 'Snowy', iconId: 'w-snow', img: WEATHER_IMG['w-snow'], moodTag: 'cold' };
  }
  if (c >= 95 && c <= 99) {
    return { label: isAr ? 'عاصفة رعدية' : 'Thunderstorm', iconId: 'w-storm', img: WEATHER_IMG['w-storm'], moodTag: 'storm' };
  }
  const iconId = isDay ? 'w-partly' : 'w-night';
  return {
    label: isAr ? 'معتدل' : 'Mild',
    iconId,
    img: WEATHER_IMG[iconId],
    moodTag: 'mild'
  };
}

/** @param {Forecast|null} weather */
export function weatherInsights(weather, hour = 12, lang = 'ar') {
  const isAr = lang !== 'en';
  if (!weather || !weather.current) {
    return {
      summary: getWeatherOfflineMessage(lang, 'local-only'),
      outfitTip: '',
      outlookTips: [],
      suggestedGoals: [],
      offline: true,
      attribution: WEATHER_ATTRIBUTION
    };
  }

  const cur = weather.current;
  const info = describeWeather(cur.code, cur.isDay, lang);
  const today = weather.daily?.[0] || null;
  const rainToday = Math.max(Number(today?.rainProb || 0), info.iconId === 'w-rain' || info.iconId === 'w-storm' ? 70 : 0);
  const outlookTips = [];
  const suggestedGoals = [];

  const summary = isAr
    ? `${info.label} · ${cur.temp}° (تشعر كأنها ${cur.feelsLike}°)`
    : `${info.label} · ${cur.temp}° (feels like ${cur.feelsLike}°)`;
  let outfitTip = '';

  if (info.iconId === 'w-storm') {
    outfitTip = isAr
      ? 'خليكي في مكان دافئ وآمن اليوم، وأجّلي أي مشوار غير ضروري.'
      : 'Stay cozy and safe indoors today; postpone non-essential errands.';
    suggestedGoals.push({
      t: isAr ? 'جلسة مذاكرة أو قراءة دافئة' : 'Cozy indoor reading session',
      cat: 'read', kind: 'time', target: 25, unit: isAr ? 'دقيقة' : 'minute', time: hour < 17 ? 'noon' : 'evening',
      why: isAr ? 'طقس عاصف' : 'Stormy outside'
    });
  } else if (rainToday >= 45 || info.iconId === 'w-rain') {
    outfitTip = isAr
      ? 'خدي مظلة وجاكيت خفيف ضد المطر، واختاري حذاء مريح.'
      : 'Pack an umbrella, light rain layer, and comfy shoes.';
    suggestedGoals.push({
      t: isAr ? 'مشروب دافئ واستراحة' : 'Warm tea & quiet break',
      cat: 'selfcare', kind: 'time', target: 15, unit: isAr ? 'دقيقة' : 'minute', time: 'evening',
      why: isAr ? 'جو ممطر ولطيف' : 'Rainy cozy mood'
    });
  } else if (info.iconId === 'w-snow' || cur.temp <= 13) {
    outfitTip = isAr
      ? 'الجو بارد — البسي طبقات دافئة ووشاح لطيف واشربي شيء دافئ.'
      : 'Chilly today — layer up warmly and keep a cozy drink handy.';
    suggestedGoals.push({
      t: isAr ? 'مشروب دافئ ووقت هادئ' : 'Warm drink & stretch',
      cat: 'selfcare', kind: 'time', target: 10, unit: isAr ? 'دقيقة' : 'minute', time: 'evening',
      why: isAr ? 'الجو بارد' : 'Cold weather'
    });
  } else if (cur.temp >= 30) {
    outfitTip = isAr
      ? 'الجو حار — ملابس قطنية فاتحة، واقي شمس، وكثّفي شرب الماء.'
      : 'Warm day — wear light cotton, sunscreen, and hydrate extra well.';
    suggestedGoals.push({
      t: isAr ? 'شرب الماء' : 'Drink water',
      cat: 'water', kind: 'count', target: 10, unit: isAr ? 'كوب' : 'cup', time: 'noon',
      why: isAr ? 'الجو حار اليوم' : 'Extra hydration today'
    });
  } else if (info.iconId === 'w-fog') {
    outfitTip = isAr
      ? 'رؤية ضبابية قليلًا — كوني حذرة في المشاوير الصباحية.'
      : 'Slightly foggy — take extra care on morning commutes.';
  } else {
    outfitTip = isAr
      ? 'جو لطيف ومثالي! مناسب لمشوار خفيف أو مشي 20 دقيقة.'
      : 'Lovely weather! Perfect for a light breeze walk or fresh-air break.';
    suggestedGoals.push({
      t: isAr ? 'مشي في الهواء الطلق' : 'Fresh-air walk',
      cat: 'fitness', kind: 'time', target: 20, unit: isAr ? 'دقيقة' : 'minute', time: hour < 15 ? 'morning' : 'evening',
      why: isAr ? 'جو معتدل جميل' : 'Nice weather'
    });
  }

  const daily = weather.daily || [];
  for (let i = 1; i < Math.min(daily.length, 5); i++) {
    const d = daily[i];
    if (d.rainProb >= 50) {
      outlookTips.push(isAr
        ? `توقعات مطر (${d.rainProb}%) يوم ${d.date} — جهّزي مظلتك مسبقًا.`
        : `Rain expected (${d.rainProb}%) on ${d.date} — plan indoor tasks or bring an umbrella.`);
      break;
    }
  }
  if (today && daily[1]) {
    const diff = daily[1].max - today.max;
    if (diff <= -5) {
      outlookTips.push(isAr
        ? `انخفاض متوقّع في الحرارة غدًا بحوالي ${Math.abs(diff)}° — حضّري طبقة أدفا.`
        : `Cooling down by ~${Math.abs(diff)}° tomorrow — keep a warmer layer ready.`);
    } else if (diff >= 5) {
      outlookTips.push(isAr
        ? `ارتفاع متوقّع في الحرارة غدًا بحوالي ${diff}° — خطّطي للخروج باكرًا.`
        : `Warming up by ~${diff}° tomorrow — schedule outdoor errands earlier.`);
    }
  }

  return {
    summary,
    outfitTip,
    outlookTips,
    suggestedGoals,
    offline: false,
    cached: Boolean(weather.cached),
    attribution: WEATHER_ATTRIBUTION
  };
}
