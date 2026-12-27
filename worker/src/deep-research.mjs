// @ts-check
// BloomDay v5.2+ Local-First & Public-Only Deep Research Orchestrator.
// Pure Web-Standard ESM with injectable fetchFn so all lab tests stay 100% offline.
// Covers: Crossref, OpenAlex, Europe PMC, arXiv, Open Library, Gutendex, Wikipedia,
// Wikidata, Nager.Date, Open-Meteo, Art Institute of Chicago, The Met (isPublicDomain only),
// and Open Food Facts (barcode only, identifying User-Agent).

import { checkProviderEligibility, createCircuitBreaker, resolvePolicyFlags } from './provider-registry.mjs';

export const DEFAULT_RESEARCH_UA = 'BloomDay-Lab/5.2 (public-only research; +https://github.com/khaledwalid164-dev/bloomday)';
export const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;

export const RESEARCH_SOURCES = Object.freeze({
  crossref: Object.freeze({ id: 'crossref', topic: 'papers', license: 'Public metadata (does not imply full-text access)', url: 'https://api.crossref.org/works' }),
  openalex: Object.freeze({ id: 'openalex', topic: 'papers', license: 'CC0 metadata', url: 'https://api.openalex.org/works' }),
  europe_pmc: Object.freeze({ id: 'europe_pmc', topic: 'papers', license: 'Open metadata; verify article license (no medical advice)', url: 'https://www.ebi.ac.uk/europepmc/webservices/rest/search' }),
  arxiv: Object.freeze({ id: 'arxiv', topic: 'papers', license: 'Preprint metadata (verify arXiv license per work)', url: 'https://export.arxiv.org/api/query' }),
  open_library: Object.freeze({ id: 'open_library', topic: 'books', license: 'Open Library catalog metadata', url: 'https://openlibrary.org/search.json' }),
  gutendex: Object.freeze({ id: 'gutendex', topic: 'books', license: 'Verify public-domain status in user jurisdiction', url: 'https://gutendex.com/books/' }),
  wikipedia: Object.freeze({ id: 'wikipedia', topic: 'general', license: 'CC BY-SA 4.0', url: 'https://en.wikipedia.org/w/api.php' }),
  wikidata: Object.freeze({ id: 'wikidata', topic: 'general', license: 'CC0 1.0', url: 'https://www.wikidata.org/w/api.php' }),
  nager_date: Object.freeze({ id: 'nager_date', topic: 'holidays', license: 'Public holiday feed (verify movable holidays locally)', url: 'https://date.nager.at/api/v3/PublicHolidays' }),
  open_meteo: Object.freeze({ id: 'open_meteo', topic: 'weather', license: 'Open-Meteo non-commercial attribution required', url: 'https://api.open-meteo.com/v1/forecast' }),
  artic: Object.freeze({ id: 'artic', topic: 'art', license: 'CC0 (is_public_domain === true only)', url: 'https://api.artic.edu/api/v1/artworks/search' }),
  met_museum: Object.freeze({ id: 'met_museum', topic: 'art', license: 'CC0 (isPublicDomain === true only)', url: 'https://collectionapi.metmuseum.org/public/collection/v1' }),
  open_food_facts: Object.freeze({ id: 'open_food_facts', topic: 'barcode', license: 'ODbL (community data; verify package label)', url: 'https://world.openfoodfacts.org/api/v2/product' })
});

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const SYNC_ID_RE = /\bBD-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/i;
const PHONE_RE = /(?:^|[^\d])(?:\+?\d[\d\s\-().]{7,18}\d)(?:$|[^\d])/;
const COORD_RE = /-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/;
const PRIVATE_TOPIC_RE = /\b(my\s+(?:period|cycle|symptoms|cramps|medication|diagnosis|doctor|therapy|journal|diary|chat|history|location|address|home|mood|anxiety|depression)|menstrual\s+(?:log|history)|syncId|sync_id|password|secret|api[_-]?key|bearer\s+[a-z0-9._-]+|prayer\s+match|sect\s+match|faith\s+match|hijab\s+score|marriage\s+match)\b|(دورتي|أعراضي|اعراضي|مغصي|مذكراتي|يوميّاتي|يومياتي|عنوان\s+بيتي|موقع\s+سكني|معرّف\s+المزامنة|معرف\s+المزامنة|تحاليل[يى]|تشخيصي|علاجي|مطابقة\s+المذهب|مطابقة\s+العقيدة)/i;
const BARCODE_RE = /^\d{8,14}$/;
const ISO2_RE = /^[A-Z]{2}$/;

const FORBIDDEN_CONTEXT_KEYS = new Set([
  'syncid', 'sync_id', 'ownerid', 'owner_id', 'userid', 'user_id',
  'cycle', 'period', 'wellness', 'symptoms', 'health', 'diagnosis', 'medication',
  'recentchat', 'recent_chat', 'chat', 'privatechat', 'private_chat',
  'aimemories', 'ai_memories',
  'lat', 'lon', 'latitude', 'longitude', 'coords', 'coordinates', 'location', 'address',
  'email', 'phone',
  'faith', 'religion', 'prayer',
  'finance', 'spending', 'receipts', 'receipt', 'budget', 'income', 'bank',
  'journal', 'diary', 'mood',
  'password', 'secret', 'token', 'apikey', 'api_key'
]);

const MAX_CONTEXT_SCAN_DEPTH = 10;

/** @param {unknown} value @returns {string | null} */
function scanForbiddenContext(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (depth > MAX_CONTEXT_SCAN_DEPTH) {
    return 'context_max_depth_exceeded';
  }
  if (typeof value === 'string') {
    if (SYNC_ID_RE.test(value) || EMAIL_RE.test(value) || COORD_RE.test(value) || PRIVATE_TOPIC_RE.test(value)) {
      return 'forbidden_context_pii_or_private_topic';
    }
    return null;
  }
  if (typeof value !== 'object') return null;

  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = scanForbiddenContext(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }

  for (const key of Object.keys(value)) {
    const norm = key.trim().toLowerCase();
    const compact = norm.replace(/[_-]/g, '');
    if ((FORBIDDEN_CONTEXT_KEYS.has(norm) || FORBIDDEN_CONTEXT_KEYS.has(compact)) && /** @type {Record<string, unknown>} */ (value)[key] != null) {
      return `forbidden_context_field:${key}`;
    }
    const nestedHit = scanForbiddenContext(/** @type {Record<string, unknown>} */ (value)[key], depth + 1);
    if (nestedHit) return nestedHit;
  }
  return null;
}

/**
 * Reject any personal, private, PII, coordinate, syncId, health/cycle, or faith-matching query.
 * @param {{ query?: string, kind?: string, context?: Record<string, any> | null, barcode?: string, topic?: string, countryCode?: string, lat?: number | string, lon?: number | string }} input
 */
export function rejectPrivateResearchQuery({
  query = '',
  kind = 'public',
  context = null,
  barcode = '',
  topic = '',
  countryCode = '',
  lat = undefined,
  lon = undefined
} = {}) {
  if (String(kind || 'public').trim().toLowerCase() !== 'public') {
    return { ok: false, reason: 'non_public_query_kind' };
  }
  if (context !== null && context !== undefined) {
    const contextViolation = scanForbiddenContext(context, 0);
    if (contextViolation) {
      return { ok: false, reason: contextViolation };
    }
  }
  const text = String(query || '').trim();
  if (barcode && !BARCODE_RE.test(String(barcode).trim())) {
    return { ok: false, reason: 'invalid_barcode_format' };
  }
  const normalizedTopic = String(topic || '').trim().toLowerCase();
  const hasValidHolidayParams =
    normalizedTopic === 'holidays' && ISO2_RE.test(String(countryCode || '').trim().toUpperCase());
  const rLat = lat !== undefined && lat !== null && lat !== '' ? Math.round(Number(lat) * 10) / 10 : NaN;
  const rLon = lon !== undefined && lon !== null && lon !== '' ? Math.round(Number(lon) * 10) / 10 : NaN;
  const hasValidWeatherParams =
    normalizedTopic === 'weather' &&
    Number.isFinite(rLat) && Number.isFinite(rLon) &&
    rLat >= -90 && rLat <= 90 &&
    rLon >= -180 && rLon <= 180;

  if (!text && !barcode && !hasValidHolidayParams && !hasValidWeatherParams) {
    return { ok: false, reason: 'empty_query' };
  }
  if (SYNC_ID_RE.test(text)) return { ok: false, reason: 'pii_sync_id_detected' };
  if (EMAIL_RE.test(text)) return { ok: false, reason: 'pii_email_detected' };
  if (COORD_RE.test(text)) return { ok: false, reason: 'pii_coordinates_detected' };
  if (!barcode && PHONE_RE.test(text)) return { ok: false, reason: 'pii_phone_detected' };
  if (PRIVATE_TOPIC_RE.test(text)) return { ok: false, reason: 'private_health_or_faith_matching_query' };
  return { ok: true };
}

/** @param {string} text */
function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(tok => tok.length >= 2);
}

/**
 * Local-first study knowledge lookup against caller-supplied local index/notes.
 * Zero network calls.
 * @param {{ query: string, localIndex?: Array<{ id?: string, title?: string, text?: string, url?: string, license?: string, updatedAt?: string }> }} input
 */
export function lookupLocalStudyKnowledge({ query, localIndex = [] }) {
  const qTokens = [...new Set(tokenize(query))];
  if (!qTokens.length || !Array.isArray(localIndex) || !localIndex.length) {
    return { ok: true, items: [], strongMatch: false };
  }
  const scored = [];
  for (const doc of localIndex) {
    if (!doc || typeof doc !== 'object') continue;
    const hay = `${doc.title || ''} ${doc.text || ''}`;
    const docTokens = new Set(tokenize(hay));
    let hits = 0;
    for (const tok of qTokens) {
      if (docTokens.has(tok)) hits++;
    }
    if (hits > 0) {
      const score = hits / qTokens.length;
      scored.push({
        id: doc.id || '',
        title: String(doc.title || '').slice(0, 180),
        snippet: String(doc.text || '').slice(0, 320),
        sourceUrl: doc.url ? String(doc.url) : 'local://study-index',
        license: doc.license || 'User local copy',
        score
      });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 5);
  return {
    ok: true,
    items: top,
    strongMatch: Boolean(top[0] && top[0].score >= 0.5)
  };
}

/** @param {Map<string, { value: { retrievedAt: string }, expiresAt: number }> | null | undefined} cache
 * @param {string} key
 * @param {number} nowMs */
function cacheGet(cache, key, nowMs) {
  if (!cache || typeof cache.get !== 'function') return null;
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= nowMs) {
    if (typeof cache.delete === 'function') cache.delete(key);
    return null;
  }
  return entry.value;
}

/** @param {Map<string, { value: { retrievedAt: string }, expiresAt: number }> | null | undefined} cache
 * @param {string} key
 * @param {{ retrievedAt: string }} value
 * @param {number} nowMs */
function cacheSet(cache, key, value, nowMs, ttlMs = DEFAULT_CACHE_TTL_MS) {
  if (!cache || typeof cache.set !== 'function') return;
  cache.set(key, { value, expiresAt: nowMs + ttlMs });
}

/** @param {string} block
 * @param {string} tag */
function extractXmlTag(block, tag) {
  const m = String(block || '').match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

/** @param {string} xmlText */
function parseArxivAtom(xmlText) {
  const entries = String(xmlText || '').match(/<entry>[\s\S]*?<\/entry>/gi) || [];
  return entries.slice(0, 5).map(block => {
    const idUrl = extractXmlTag(block, 'id');
    const verMatch = idUrl.match(/v(\d+)$/);
    return {
      title: extractXmlTag(block, 'title'),
      summary: extractXmlTag(block, 'summary').slice(0, 360),
      sourceUrl: idUrl,
      published: extractXmlTag(block, 'published'),
      preprint: true,
      version: verMatch ? `v${verMatch[1]}` : 'v1'
    };
  });
}

/** @param {{ provider: string, query: string, barcode: string, countryCode: string, year: number, lat?: number, lon?: number, lang: string, fetchFn: typeof fetch, crossrefMailto?: string, userAgent: string, signal?: AbortSignal }} request */
async function fetchPublicSource({ provider, query, barcode, countryCode, year, lat, lon, lang, fetchFn, crossrefMailto, userAgent, signal }) {
  const q = encodeURIComponent(query);
  const headers = { 'User-Agent': userAgent || DEFAULT_RESEARCH_UA };

  if (provider === 'crossref') {
    const mailParam = crossrefMailto ? `&mailto=${encodeURIComponent(crossrefMailto)}` : '';
    const url = `https://api.crossref.org/works?query=${q}&rows=5${mailParam}`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {{ title?: string | string[], DOI?: string, URL?: string, published?: { "date-parts"?: number[][] } }[]} */
    const rawItems = Array.isArray(data?.message?.items) ? data.message.items : [];
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: rawItems.slice(0, 5).map(it => ({
        title: Array.isArray(it.title) ? String(it.title[0] || '') : String(it.title || ''),
        doi: String(it.DOI || ''),
        sourceUrl: it.URL || (it.DOI ? `https://doi.org/${it.DOI}` : url),
        published: it.published?.['date-parts']?.[0]?.join('-') || '',
        metadataOnly: true
      }))
    };
  }

  if (provider === 'openalex') {
    const url = `https://api.openalex.org/works?search=${q}&per-page=5`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {Record<string, unknown>[]} */
    const rawItems = Array.isArray(data?.results) ? data.results : [];
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: rawItems.slice(0, 5).map(it => ({
        title: String(it.display_name || it.title || ''),
        doi: String(it.doi || ''),
        sourceUrl: String(it.id || it.doi || url),
        year: it.publication_year || null
      }))
    };
  }

  if (provider === 'europe_pmc') {
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${q}&format=json&pageSize=5`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {Record<string, unknown>[]} */
    const list = Array.isArray(data?.resultList?.result) ? data.resultList.result : [];
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: list.slice(0, 5).map(it => ({
        title: String(it.title || ''),
        pubDate: String(it.firstPublicationDate || it.pubYear || ''),
        pubType: String(it.pubType || ''),
        isRetracted: /retract/i.test(String(it.pubType || '')),
        sourceUrl: it.doi ? `https://doi.org/${it.doi}` : `https://europepmc.org/article/${it.source || 'MED'}/${it.id || ''}`,
        medicalAdviceDisclaimer: 'Informational metadata only; not medical advice.'
      }))
    };
  }

  if (provider === 'arxiv') {
    const url = `https://export.arxiv.org/api/query?search_query=all:${q}&start=0&max_results=5`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const xml = await res.text();
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: parseArxivAtom(xml)
    };
  }

  if (provider === 'open_library') {
    const url = `https://openlibrary.org/search.json?q=${q}&limit=5`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {Record<string, unknown>[]} */
    const docs = Array.isArray(data?.docs) ? data.docs : [];
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: docs.slice(0, 5).map(d => ({
        title: String(d.title || ''),
        authors: Array.isArray(d.author_name) ? d.author_name.slice(0, 3) : [],
        firstPublishYear: d.first_publish_year || null,
        isbn: Array.isArray(d.isbn) ? d.isbn[0] || '' : '',
        sourceUrl: d.key ? `https://openlibrary.org${d.key}` : url
      }))
    };
  }

  if (provider === 'gutendex') {
    const url = `https://gutendex.com/books/?search=${q}`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {{ title?: string, authors?: { name: string }[], languages?: string[], id?: number }[]} */
    const results = Array.isArray(data?.results) ? data.results : [];
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: results.slice(0, 5).map(b => ({
        title: String(b.title || ''),
        authors: Array.isArray(b.authors) ? b.authors.map(a => a.name).slice(0, 3) : [],
        languages: Array.isArray(b.languages) ? b.languages : [],
        sourceUrl: b.id ? `https://www.gutenberg.org/ebooks/${b.id}` : url,
        verifyPublicDomainInCountry: true
      }))
    };
  }

  if (provider === 'wikipedia') {
    const wikiLang = lang === 'ar' ? 'ar' : 'en';
    const url = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&utf8=1&format=json&srlimit=5`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {{ title?: string, snippet?: string, pageid?: number }[]} */
    const hits = Array.isArray(data?.query?.search) ? data.query.search : [];
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: hits.slice(0, 5).map(h => ({
        title: String(h.title || ''),
        snippet: String(h.snippet || '').replace(/<[^>]+>/g, ''),
        sourceUrl: `https://${wikiLang}.wikipedia.org/?curid=${encodeURIComponent(h.pageid || '')}`
      }))
    };
  }

  if (provider === 'wikidata') {
    const wdLang = lang === 'ar' ? 'ar' : 'en';
    const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${q}&language=${wdLang}&format=json&limit=5`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {{ id?: string, label?: string, description?: string, concepturi?: string }[]} */
    const hits = Array.isArray(data?.search) ? data.search : [];
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: hits.slice(0, 5).map(h => ({
        id: String(h.id || ''),
        label: String(h.label || ''),
        description: String(h.description || ''),
        sourceUrl: h.concepturi || `https://www.wikidata.org/wiki/${encodeURIComponent(h.id || '')}`
      }))
    };
  }

  if (provider === 'nager_date') {
    const cc = String(countryCode || '').trim().toUpperCase();
    const yr = Number(year || new Date().getUTCFullYear());
    if (!ISO2_RE.test(cc) || !Number.isInteger(yr) || yr < 1970 || yr > 2100) {
      return { ok: false, status: 400 };
    }
    const url = `https://date.nager.at/api/v3/PublicHolidays/${yr}/${cc}`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const list = await res.json();
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: (Array.isArray(list) ? list : []).slice(0, 30).map(h => ({
        date: String(h.date || ''),
        name: String(h.localName || h.name || ''),
        countryCode: cc,
        coverageNote: 'Verify movable holidays locally before scheduling.'
      }))
    };
  }

  if (provider === 'open_meteo') {
    // Round to 1 decimal place (~11 km city-level precision only, never exact user GPS!).
    const rLat = Math.round(Number(lat) * 10) / 10;
    const rLon = Math.round(Number(lon) * 10) / 10;
    if (!Number.isFinite(rLat) || !Number.isFinite(rLon) || rLat < -90 || rLat > 90 || rLon < -180 || rLon > 180) {
      return { ok: false, status: 400 };
    }
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(rLat)}&longitude=${encodeURIComponent(rLon)}&current=temperature_2m,weather_code,is_day&timezone=auto&forecast_days=3`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: [{
        temp: data?.current?.temperature_2m ?? null,
        code: data?.current?.weather_code ?? null,
        cityLevelLat: rLat,
        cityLevelLon: rLon,
        attribution: 'Weather data by Open-Meteo.com (non-commercial)'
      }]
    };
  }

  if (provider === 'artic') {
    const url = `https://api.artic.edu/api/v1/artworks/search?q=${q}&query[term][is_public_domain]=true&fields=id,title,artist_display,date_display,is_public_domain,image_id&limit=5`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    /** @type {{ id: number, title?: string, artist_display?: string, date_display?: string }[]} */
    const list = (Array.isArray(data?.data) ? data.data : []).filter(/** @param {Record<string, unknown>} a */ a => a && a.is_public_domain === true);
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: list.slice(0, 5).map(a => ({
        id: a.id,
        title: String(a.title || ''),
        artist: String(a.artist_display || ''),
        date: String(a.date_display || ''),
        isPublicDomain: true,
        sourceUrl: `https://www.artic.edu/artworks/${encodeURIComponent(a.id || '')}`
      }))
    };
  }

  if (provider === 'met_museum') {
    const searchUrl = `https://collectionapi.metmuseum.org/public/collection/v1/search?hasImages=true&isPublicDomain=true&q=${q}`;
    const res = await fetchFn(searchUrl, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    const ids = Array.isArray(data?.objectIDs) ? data.objectIDs.slice(0, 5) : [];
    const items = [];
    for (const id of ids) {
      const objRes = await fetchFn(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${encodeURIComponent(id)}`, { headers, signal });
      if (!objRes.ok) continue;
      const obj = await objRes.json();
      // Strict public-domain filter — reject anything where isPublicDomain !== true!
      if (!obj || obj.isPublicDomain !== true) continue;
      items.push({
        id: obj.objectID,
        title: String(obj.title || ''),
        artist: String(obj.artistDisplayName || ''),
        date: String(obj.objectDate || ''),
        isPublicDomain: true,
        imageUrl: String(obj.primaryImageSmall || obj.primaryImage || ''),
        sourceUrl: String(obj.objectURL || `https://www.metmuseum.org/art/collection/search/${encodeURIComponent(obj.objectID || id)}`)
      });
    }
    return {
      ok: true,
      status: 200,
      sourceUrl: searchUrl,
      items
    };
  }

  if (provider === 'open_food_facts') {
    const cleanBarcode = String(barcode || query || '').trim();
    if (!BARCODE_RE.test(cleanBarcode)) {
      return { ok: false, status: 400 };
    }
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanBarcode)}.json`;
    const res = await fetchFn(url, { headers, signal });
    if (!res.ok) return { ok: false, status: res.status, headers: res.headers };
    const data = await res.json();
    const p = data?.product || null;
    return {
      ok: true,
      status: res.status,
      sourceUrl: url,
      items: p ? [{
        barcode: cleanBarcode,
        productName: String(p.product_name || ''),
        brands: String(p.brands || ''),
        nutriscore: String(p.nutriscore_grade || ''),
        sourceUrl: `https://world.openfoodfacts.org/product/${encodeURIComponent(cleanBarcode)}`,
        licenseNote: 'ODbL community data — verify physical package label.'
      }] : []
    };
  }

  return { ok: false, status: 400 };
}

const TOPIC_PLANS = Object.freeze({
  papers: ['crossref', 'openalex', 'europe_pmc', 'arxiv'],
  books: ['open_library', 'gutendex'],
  general: ['wikipedia', 'wikidata'],
  holidays: ['nager_date'],
  weather: ['open_meteo'],
  art: ['artic', 'met_museum'],
  barcode: ['open_food_facts']
});

/**
 * Local-first public-only Plan A->Z research orchestrator.
 * Rejects personal/private queries before any lookup or network call.
 * @param {{
 *   topic?: 'papers'|'books'|'general'|'holidays'|'weather'|'art'|'barcode',
 *   query?: string,
 *   barcode?: string,
 *   countryCode?: string,
 *   year?: number,
 *   lat?: number,
 *   lon?: number,
 *   lang?: 'ar'|'en',
 *   kind?: string,
 *   context?: Record<string, any> | null,
 *   localIndex?: Array<any>,
 *   env?: Record<string, any>,
 *   flags?: Record<string, any>,
 *   consent?: Record<string, any> | boolean | null,
 *   commercial?: boolean,
 *   fetchFn?: typeof fetch,
 *   cache?: Map<string, any> | null,
 *   now?: number,
 *   crossrefMailto?: string,
 *   userAgent?: string,
 *   circuitBreaker?: ReturnType<typeof createCircuitBreaker>
 * }} input
 */
export async function researchPublicPlanAZ({
  topic = 'general',
  query = '',
  barcode = '',
  countryCode = '',
  year = new Date().getUTCFullYear(),
  lat,
  lon,
  lang = 'en',
  kind = 'public',
  context = null,
  localIndex = [],
  env = {},
  flags = {},
  consent = null,
  commercial = false,
  fetchFn = fetch,
  cache = null,
  now = Date.now(),
  crossrefMailto = '',
  userAgent = DEFAULT_RESEARCH_UA,
  circuitBreaker = undefined
}) {
  const retrievedAt = new Date(now).toISOString();
  const guard = rejectPrivateResearchQuery({ query, kind, context, barcode, topic, countryCode, lat, lon });
  if (!guard.ok) {
    return {
      ok: false,
      mode: 'local',
      planUsed: null,
      provider: null,
      items: [],
      sourceUrl: '',
      license: '',
      retrievedAt,
      cached: false,
      howPrepared: 'rejected_private_query',
      blockedReasons: [{ provider: 'all', reasons: [guard.reason] }],
      rejectedReason: guard.reason
    };
  }

  // Step 1: Local-first lookup always runs before considering any external API.
  const local = lookupLocalStudyKnowledge({ query: query || barcode, localIndex });
  const effectiveFlags = resolvePolicyFlags(env, flags);
  const effectiveConsent = consent ?? flags?.consent ?? null;
  if (local.strongMatch) {
    return {
      ok: true,
      mode: 'local',
      planUsed: 'A',
      provider: 'local_study_index',
      items: local.items,
      sourceUrl: 'local://study-index',
      license: 'User local copy',
      retrievedAt,
      cached: false,
      howPrepared: 'plan_A:local_study_index',
      blockedReasons: []
    };
  }

  const candidateIds = /** @type {Record<string, string[]>} */ (TOPIC_PLANS)[topic];
  if (!candidateIds) {
    return {
      ok: false,
      mode: 'local',
      planUsed: null,
      provider: null,
      items: local.items,
      sourceUrl: '',
      license: '',
      retrievedAt,
      cached: false,
      howPrepared: 'unsupported_topic',
      blockedReasons: [{ provider: 'all', reasons: [`unsupported_topic:${topic}`] }]
    };
  }

  const cacheKey = JSON.stringify({
    topic,
    q: String(query || '').trim().toLowerCase(),
    barcode: String(barcode || '').trim(),
    cc: String(countryCode || '').trim().toUpperCase(),
    year: Number(year || 0),
    lat: lat == null ? null : Math.round(Number(lat) * 10) / 10,
    lon: lon == null ? null : Math.round(Number(lon) * 10) / 10,
    lang: lang === 'ar' ? 'ar' : 'en'
  });
  const cachedHit = cacheGet(cache, cacheKey, now);
  if (cachedHit) {
    return { ...cachedHit, cached: true, retrievedAt: cachedHit.retrievedAt || retrievedAt };
  }

  const breaker = circuitBreaker || createCircuitBreaker();
  const blockedReasons = [];
  let externalAttempts = 0;

  for (let i = 0; i < candidateIds.length; i++) {
    const providerId = candidateIds[i];
    const planLetter = String.fromCharCode(66 + i); // B, C, D... (A is local)
    const eligibility = checkProviderEligibility({
      provider: providerId,
      dataClass: 'public',
      audienceAge: env?.BLOOM_AUDIENCE_AGE ?? flags?.audienceAge ?? 'minor_or_unknown',
      env,
      flags,
      consent: effectiveConsent && typeof effectiveConsent === 'object' ? effectiveConsent : null,
      distributionMode: flags?.distributionMode || env?.BLOOM_DISTRIBUTION_MODE || 'public_store',
      commercial
    });
    if (!eligibility.allowed) {
      blockedReasons.push({ provider: providerId, plan: planLetter, reasons: eligibility.reasons });
      continue;
    }
    if ((providerId === 'open_meteo' || topic === 'weather' || topic === 'art') && !effectiveFlags.BLOOM_EXTERNAL_MEDIA) {
      blockedReasons.push({ provider: providerId, plan: planLetter, reasons: ['bloom_external_media_disabled'] });
      continue;
    }
    if (providerId === 'open_meteo' || topic === 'weather') {
      const hasWeatherConsent = Boolean(
        effectiveConsent &&
        typeof effectiveConsent === 'object' &&
        (effectiveConsent.publicResearch === true || effectiveConsent.weather === true || effectiveConsent.externalMedia === true)
      );
      if (!hasWeatherConsent) {
        blockedReasons.push({ provider: providerId, plan: planLetter, reasons: ['explicit_consent_required'] });
        continue;
      }
    } else if (effectiveConsent !== null || flags?.strictConsent === true) {
      const hasTopicConsent = Boolean(
        effectiveConsent &&
        typeof effectiveConsent === 'object' &&
        (effectiveConsent.publicResearch === true ||
          (topic === 'holidays' && effectiveConsent.holidays === true) ||
          (topic === 'art' && effectiveConsent.externalMedia === true))
      );
      if (!hasTopicConsent) {
        blockedReasons.push({ provider: providerId, plan: planLetter, reasons: ['explicit_consent_required'] });
        continue;
      }
    }
    if (externalAttempts >= 2) {
      blockedReasons.push({ provider: providerId, plan: planLetter, reasons: ['max_external_attempts_reached'] });
      continue;
    }
    const gate = breaker.canAttempt(providerId, now);
    if (!gate.ok) {
      blockedReasons.push({ provider: providerId, plan: planLetter, reasons: [gate.reason] });
      continue;
    }

    try {
      externalAttempts++;
      const res = await fetchPublicSource({
        provider: providerId,
        query: String(query || '').trim(),
        barcode: String(barcode || '').trim(),
        countryCode,
        year,
        lat,
        lon,
        lang,
        fetchFn,
        crossrefMailto: crossrefMailto || env?.CROSSREF_MAILTO || '',
        userAgent
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          breaker.recordAuthFailure(providerId, res.status);
          blockedReasons.push({ provider: providerId, plan: planLetter, reasons: [`http_${res.status}_halted`] });
        } else if (res.status === 429) {
          breaker.recordRateLimit(providerId, 5000, now);
          blockedReasons.push({ provider: providerId, plan: planLetter, reasons: ['http_429_rate_limited'] });
        } else {
          breaker.recordFailure(providerId, now);
          blockedReasons.push({ provider: providerId, plan: planLetter, reasons: [`http_${res.status}`] });
        }
        continue;
      }
      breaker.recordSuccess(providerId);
      const spec = /** @type {Record<string, any>} */ (RESEARCH_SOURCES)[providerId];
      const out = {
        ok: true,
        mode: 'public_cloud',
        planUsed: planLetter,
        provider: providerId,
        items: res.items || [],
        sourceUrl: res.sourceUrl || spec?.url || '',
        license: spec?.license || '',
        retrievedAt,
        cached: false,
        howPrepared: `plan_${planLetter}:public_cloud:${providerId}`,
        blockedReasons
      };
      cacheSet(cache, cacheKey, out, now);
      return out;
    } catch {
      breaker.recordFailure(providerId, now);
      blockedReasons.push({ provider: providerId, plan: planLetter, reasons: ['network_error'] });
    }
  }

  return {
    ok: local.items.length > 0,
    mode: 'local',
    planUsed: local.items.length > 0 ? 'A' : null,
    provider: local.items.length > 0 ? 'local_study_index' : null,
    items: local.items,
    sourceUrl: local.items.length > 0 ? 'local://study-index' : '',
    license: local.items.length > 0 ? 'User local copy' : '',
    retrievedAt,
    cached: false,
    howPrepared: effectiveFlags.BLOOM_LOCAL_ONLY
      ? 'local_only_no_network'
      : 'public_research_fallback_local',
    blockedReasons
  };
}
