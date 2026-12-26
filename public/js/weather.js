// Live Geocoding & 5-Day Forecast powered by free, keyless Open-Meteo API ($0).
// 100% Node.js-safe (uses global fetch).

function normalizeBase(apiBase) {
  return String(apiBase || '').trim().replace(/\/+$/, '');
}

function normalizeWeatherPayload(data, safeLat, safeLon, tz = 'auto') {
  const cur = data?.current || {};
  const isPreNormalized = cur && typeof cur.temp === 'number' && !('temperature_2m' in cur);

  const hourly = Array.isArray(data?.hourly)
    ? data.hourly.slice(0, 18).map(h => ({
      time: h.time,
      temp: Math.round(Number(h.temp ?? 0)),
      code: Number(h.code ?? 0),
      rainProb: Number(h.rainProb ?? 0)
    }))
    : (Array.isArray(data?.hourly?.time)
      ? data.hourly.time.slice(0, 18).map((time, i) => ({
        time,
        temp: Math.round(Number(data.hourly.temperature_2m?.[i] ?? 0)),
        code: Number(data.hourly.weather_code?.[i] ?? 0),
        rainProb: Number(data.hourly.precipitation_probability?.[i] ?? 0)
      }))
      : []);

  const daily = Array.isArray(data?.daily)
    ? data.daily.slice(0, 5).map(d => ({
      date: d.date,
      code: Number(d.code ?? 0),
      max: Math.round(Number(d.max ?? 0)),
      min: Math.round(Number(d.min ?? 0)),
      rainProb: Number(d.rainProb ?? 0)
    }))
    : (Array.isArray(data?.daily?.time)
      ? data.daily.time.slice(0, 5).map((date, i) => ({
        date,
        code: Number(data.daily.weather_code?.[i] ?? 0),
        max: Math.round(Number(data.daily.temperature_2m_max?.[i] ?? 0)),
        min: Math.round(Number(data.daily.temperature_2m_min?.[i] ?? 0)),
        rainProb: Number(data.daily.precipitation_probability_max?.[i] ?? 0)
      }))
      : []);

  return {
    fetchedAt: Number(data?.fetchedAt || Date.now()),
    lat: safeLat,
    lon: safeLon,
    tz: data?.tz || data?.timezone || (tz && tz !== 'auto' ? tz : 'UTC'),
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

export async function searchCities(query, countryCode = '', lang = 'ar', apiBase = '') {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const L = lang === 'en' ? 'en' : 'ar';
  const cc = String(countryCode || '').trim().toUpperCase();
  const base = normalizeBase(apiBase);

  if (base) {
    try {
      const proxyUrl = `${base}/api/geocode?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(cc)}&lang=${L}`;
      const res = await fetch(proxyUrl, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.results)) {
          return data.results.slice(0, 10).map(c => ({
            name: c.name || q,
            admin1: c.admin1 || '',
            countryCode: String(c.countryCode || c.country_code || cc || '').toUpperCase(),
            lat: Number(c.lat ?? c.latitude),
            lon: Number(c.lon ?? c.longitude),
            tz: c.tz || c.timezone || 'UTC'
          }));
        }
      }
    } catch { /* fall back to direct Open-Meteo */ }
  }

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=15&language=${L}&format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!res.ok) return [];
    const data = await res.json();
    let list = Array.isArray(data?.results) ? data.results : [];
    if (cc) {
      const filtered = list.filter(c => String(c.country_code || '').toUpperCase() === cc);
      if (filtered.length) list = filtered;
    }
    return list.slice(0, 10).map(c => ({
      name: c.name || q,
      admin1: c.admin1 || '',
      countryCode: String(c.country_code || cc || '').toUpperCase(),
      lat: Number(c.latitude),
      lon: Number(c.longitude),
      tz: c.timezone || 'UTC'
    }));
  } catch {
    return [];
  }
}

export async function fetchWeather(lat, lon, tz = 'auto', apiBase = '') {
  const safeLat = Number(lat);
  const safeLon = Number(lon);
  if (!Number.isFinite(safeLat) || !Number.isFinite(safeLon) || safeLat < -90 || safeLat > 90 || safeLon < -180 || safeLon > 180) {
    throw new Error('Invalid coordinates');
  }
  const base = normalizeBase(apiBase);

  if (base) {
    try {
      const proxyUrl = `${base}/api/weather?lat=${encodeURIComponent(safeLat)}&lon=${encodeURIComponent(safeLon)}&tz=${encodeURIComponent(tz || 'auto')}`;
      const res = await fetch(proxyUrl, { signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined });
      if (res.ok) {
        const data = await res.json();
        return normalizeWeatherPayload(data, safeLat, safeLon, tz);
      }
    } catch { /* fall back to direct Open-Meteo */ }
  }

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(safeLat)}&longitude=${encodeURIComponent(safeLon)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,weather_code,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5`;
  const res = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined });
  if (!res.ok) throw new Error(`Weather HTTP ${res.status}`);
  const data = await res.json();
  return normalizeWeatherPayload(data, safeLat, safeLon, tz);
}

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

export function weatherInsights(weather, hour = 12, lang = 'ar') {
  const isAr = lang !== 'en';
  if (!weather || !weather.current) {
    return {
      summary: isAr ? 'طقس متاح عند الاتصال بالإنترنت' : 'Connect to load live weather tips',
      outfitTip: '',
      outlookTips: [],
      suggestedGoals: []
    };
  }

  const cur = weather.current;
  const info = describeWeather(cur.code, cur.isDay, lang);
  const today = weather.daily?.[0] || null;
  const rainToday = Math.max(Number(today?.rainProb || 0), info.iconId === 'w-rain' || info.iconId === 'w-storm' ? 70 : 0);
  const outlookTips = [];
  const suggestedGoals = [];

  let summary = isAr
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

  // Upcoming 3-4 day forecast insights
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

  return { summary, outfitTip, outlookTips, suggestedGoals };
}
