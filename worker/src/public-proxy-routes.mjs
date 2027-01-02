// BloomDay Wave 38 — Edge-cached public read proxy routes extracted from worker/src/index.mjs.
// Zero circular imports: leaf route module for /api/weather, /api/geocode, /api/research/public, and /api/fx.

import { resolvePolicyFlags } from './provider-registry.mjs';
import { researchPublicPlanAZ } from './deep-research.mjs';
import { withEdgeCache, hashCacheKey } from './cf-quota-shield.mjs';
import { json } from './push-admin-routes.mjs';

async function fetchJsonWithTimeout(url, timeoutMs = 9000) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function roundCoord1(n) {
  const r = Number(Number(n).toFixed(1));
  return Object.is(r, -0) ? 0 : r;
}

function checkExternalMediaPolicy(env = {}) {
  const policyFlags = resolvePolicyFlags(env);
  if (policyFlags.BLOOM_LOCAL_ONLY || !policyFlags.BLOOM_EXTERNAL_MEDIA) {
    return json({
      ok: false,
      blocked: true,
      error: policyFlags.BLOOM_LOCAL_ONLY
        ? 'External weather/geocoding blocked in local-only mode'
        : 'External media/weather disabled by policy',
      localOnly: policyFlags.BLOOM_LOCAL_ONLY,
      externalMedia: policyFlags.BLOOM_EXTERNAL_MEDIA,
    }, 403);
  }
  return null;
}

export async function handleWeather(url, env = {}, ctx = null) {
  const blockedRes = checkExternalMediaPolicy(env);
  if (blockedRes) return blockedRes;

  const rawLat = url.searchParams.get('lat');
  const rawLon = url.searchParams.get('lon');
  if (rawLat === null || rawLon === null || rawLat.trim() === '' || rawLon.trim() === '') {
    return json({ ok: false, error: 'Missing lat/lon coordinates' }, 400);
  }
  const latNum = Number(rawLat);
  const lonNum = Number(rawLon);
  if (!Number.isFinite(latNum) || !Number.isFinite(lonNum) || latNum < -90 || latNum > 90 || lonNum < -180 || lonNum > 180) {
    return json({ ok: false, error: 'Invalid lat/lon coordinates' }, 400);
  }
  const safeLat = roundCoord1(latNum);
  const safeLon = roundCoord1(lonNum);
  const reqTz = String(url.searchParams.get('tz') || 'auto').trim();
  const edgeKey = `https://cache.bloomday.internal/weather?lat=${safeLat}&lon=${safeLon}&tz=${encodeURIComponent(reqTz || 'auto')}`;
  return withEdgeCache(edgeKey, 600, async () => {
    const apiUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(safeLat)}&longitude=${encodeURIComponent(safeLon)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`;
    try {
      const data = await fetchJsonWithTimeout(apiUrl, 9000);
      const cur = data?.current || {};
      const hr = data?.hourly || {};
      const dy = data?.daily || {};
      const hourly = Array.isArray(hr.time)
        ? hr.time.slice(0, 48).map((time, i) => ({
          time,
          temp: Math.round(Number(hr.temperature_2m?.[i] ?? 0)),
          code: Number(hr.weather_code?.[i] ?? 0),
          rainProb: Number(hr.precipitation_probability?.[i] ?? 0),
        }))
        : [];
      const daily = Array.isArray(dy.time)
        ? dy.time.slice(0, 5).map((date, i) => ({
          date,
          code: Number(dy.weather_code?.[i] ?? 0),
          max: Math.round(Number(dy.temperature_2m_max?.[i] ?? 0)),
          min: Math.round(Number(dy.temperature_2m_min?.[i] ?? 0)),
          rainProb: Number(dy.precipitation_probability_max?.[i] ?? 0),
        }))
        : [];
      return json({
        ok: true,
        fetchedAt: Date.now(),
        lat: safeLat,
        lon: safeLon,
        tz: data?.timezone || (reqTz && reqTz !== 'auto' ? reqTz : 'UTC'),
        current: {
          temp: Math.round(Number(cur.temperature_2m ?? 0)),
          feelsLike: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
          humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
          wind: Math.round(Number(cur.wind_speed_10m ?? 0)),
          code: Number(cur.weather_code ?? 0),
          isDay: cur.is_day === undefined ? true : Boolean(cur.is_day),
        },
        hourly,
        daily,
      }, 200, { 'Cache-Control': 'public, max-age=600' });
    } catch {
      return json({ ok: false, error: 'Weather upstream unavailable' }, 502);
    }
  }, ctx);
}

export async function handleGeocode(url, env = {}, ctx = null) {
  const blockedRes = checkExternalMediaPolicy(env);
  if (blockedRes) return blockedRes;

  const q = String(url.searchParams.get('q') || '').trim();
  if (q.length < 2) {
    return json({ ok: false, error: 'Query must be at least 2 characters' }, 400);
  }
  const cc = String(url.searchParams.get('cc') || '').trim().toUpperCase().slice(0, 2);
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ar';
  const edgeKey = `https://cache.bloomday.internal/geocode?q=${encodeURIComponent(q.toLowerCase())}&cc=${encodeURIComponent(cc)}&lang=${lang}`;
  return withEdgeCache(edgeKey, 3600, async () => {
    const apiUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=15&language=${lang}&format=json`;
    try {
      const data = await fetchJsonWithTimeout(apiUrl, 8000);
      let list = Array.isArray(data?.results) ? data.results : [];
      if (cc) {
        const filtered = list.filter(c => String(c.country_code || '').toUpperCase() === cc);
        if (filtered.length) list = filtered;
      }
      const results = list.slice(0, 10).map(c => {
        const latNum = Number(c.latitude);
        const lonNum = Number(c.longitude);
        return {
          name: c.name || q,
          admin1: c.admin1 || '',
          countryCode: String(c.country_code || cc || '').toUpperCase(),
          lat: Number.isFinite(latNum) ? roundCoord1(latNum) : null,
          lon: Number.isFinite(lonNum) ? roundCoord1(lonNum) : null,
          tz: c.timezone || 'UTC',
        };
      });
      return json({ ok: true, results }, 200, { 'Cache-Control': 'public, max-age=3600' });
    } catch {
      return json({ ok: false, error: 'Geocoding upstream unavailable' }, 502);
    }
  }, ctx);
}

export async function handleResearchPublic(request, env, ctx = null) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }
  const hasLocalIndex = Array.isArray(body?.localIndex) && body.localIndex.length > 0;
  const runResearch = async () => {
    const result = await researchPublicPlanAZ({
      topic: body?.topic || 'general',
      query: body?.query || '',
      barcode: body?.barcode || '',
      countryCode: body?.countryCode || '',
      year: body?.year,
      lat: body?.lat,
      lon: body?.lon,
      lang: body?.lang === 'ar' ? 'ar' : 'en',
      kind: body?.kind || 'public',
      context: body?.context || null,
      localIndex: Array.isArray(body?.localIndex) ? body.localIndex : [],
      env,
      fetchFn: fetch,
    });
    if (result.rejectedReason) {
      return json({ ok: false, ...result }, 400);
    }
    return json(result, 200, { 'Cache-Control': 'public, max-age=1800' });
  };
  if (hasLocalIndex || body?.context) return runResearch();
  const keyHash = await hashCacheKey(JSON.stringify({
    topic: body?.topic || 'general',
    query: String(body?.query || '').trim().toLowerCase(),
    barcode: body?.barcode || '',
    countryCode: String(body?.countryCode || '').toUpperCase(),
    year: body?.year ?? null,
    lat: body?.lat != null ? roundCoord1(body.lat) : null,
    lon: body?.lon != null ? roundCoord1(body.lon) : null,
    lang: body?.lang === 'ar' ? 'ar' : 'en',
  }));
  return withEdgeCache(`https://cache.bloomday.internal/research/${keyHash}`, 1800, runResearch, ctx);
}

export async function handleFx(url, env, ctx = null) {
  const blocked = checkExternalMediaPolicy(env);
  if (blocked) return blocked;
  const base = (url.searchParams.get('base') || 'USD').toUpperCase();
  const symbols = [...new Set((url.searchParams.get('symbols') || 'EGP,EUR,SAR,INR').toUpperCase().split(','))];
  const sortedSymbols = [...symbols].sort();
  const unavailable = () => json({ ok: false, available: false, rates: {} });
  if (symbols.length > 32 || ![base, ...symbols].every(code => /^[A-Z]{3}$/.test(code))) return unavailable();
  const edgeKey = `https://cache.bloomday.internal/fx?base=${base}&symbols=${sortedSymbols.join(',')}`;
  return withEdgeCache(edgeKey, 3600, async () => {
    try {
      const data = await fetchJsonWithTimeout('https://api.frankfurter.dev/v2/rates?base=' + base + '&quotes=' + symbols.join(','));
      if (!Array.isArray(data)) return unavailable();
      const map = {};
      let date = '';
      for (const row of data) {
        if (!row || row.base !== base || !symbols.includes(row.quote)) continue;
        if (!Number.isFinite(row.rate) || row.rate <= 0) return unavailable();
        map[row.quote] = row.rate;
        if (!date && typeof row.date === 'string') date = row.date;
      }
      if (symbols.some(code => !Number.isFinite(map[code]) || map[code] <= 0)) return unavailable();
      const rates = Object.fromEntries(symbols.map(code => [code, map[code]]));
      return json({ ok: true, available: true, base, date, rates }, 200, { 'Cache-Control': 'public, max-age=3600' });
    } catch { return unavailable(); }
  }, ctx);
}
