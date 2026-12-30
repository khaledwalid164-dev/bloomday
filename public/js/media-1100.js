// @ts-check
/** @typedef {{p?:string,w?:number,h?:number,s?:string,ar?:string,cap?:string,a?:string,t?:string,
 * cr?:string,l?:string,lu?:string,su?:string,id?:string,path?:string,altAr?:string,altEn?:string,
 * credit?:string,license?:string,licenseUrl?:string,sourceUrl?:string,width?:number,height?:number}} Photo */
/** @typedef {{items?:Record<string,Photo>|Photo[],sections?:Record<string,{en:string,ids:string[]}>,curated?:Record<string,string>}} Pack */
/** @typedef {{media?:Pack,gallery?:Pack,curated?:Pack}} Catalog */
/** @typedef {NonNullable<ReturnType<typeof resolveAnyPhotoAsset>>} Asset */

const worker = 'https://bloomday-api.khaledwalid164.workers.dev';
const pathPattern = /^images\/(?:curated|gallery|media1100)\/(?:BD-\d{4}|(?:BD|X)\d{3})\.webp$/;
/** @type {WeakMap<typeof fetch, Map<string,Promise<Pack | undefined>>>} */
const caches = new WeakMap();

/** Cache requests separately so a missing offline catalog can be retried.
 * @param {{fetchImpl?:typeof fetch}} [options] @returns {Promise<Catalog>} */
export async function loadUnifiedMediaCatalog({ fetchImpl = fetch } = {}) {
  /** @type {Map<string,Promise<Pack | undefined>>} */
  const cache = caches.get(fetchImpl) ?? new Map();
  caches.set(fetchImpl, cache);
  /** @param {string} name */
  function read(name) {
    if (!cache.has(name)) {
      const request = Promise.resolve().then(() => fetchImpl('data/' + name + '.json'))
        .then(async response => {
          if (!response.ok) throw new Error(name);
          /** @type {Pack} */
          const pack = await response.json();
          if (!pack?.items) throw new Error(name);
          if (Array.isArray(pack.items)) {
            pack.items = Object.fromEntries(pack.items.map(row => [row.id, row]));
          }
          return pack;
        }).catch(() => { cache.delete(name); return undefined; });
      cache.set(name, request);
    }
    return cache.get(name);
  }
  const [media, gallery, curated] = await Promise.all(['media-1100', 'gallery-catalog', 'image-catalog'].map(read));
  return { media, gallery, curated };
}

/** @param {string | undefined} value */
function https(value) {
  if (!value || !/^https:\/\/[^/\s]/i.test(value)) return '';
  try { return new URL(value).protocol === 'https:' ? value : ''; }
  catch { return ''; }
}

/** @param {string} src */
function validPath(src) {
  return typeof src === 'string' && pathPattern.test(src) && !/\/BD(?:130|199)\.webp$/.test(src);
}

/** @param {Pack | undefined} pack @param {string} id */
function lookup(pack, id) {
  const rows = pack?.items;
  return Array.isArray(rows) ? rows.find(row => row.id === id) : rows?.[id];
}

/** @param {string | undefined} id @param {Catalog} catalog */
export function resolveAnyPhotoAsset(id, catalog) {
  if (typeof id !== 'string' || !/^(?:BD-\d{4}|(?:BD|X)\d{3})$/.test(id) || id === 'BD130' || id === 'BD199') return null;
  const media = id.startsWith('BD-');
  const row = media ? lookup(catalog?.media, id) :
    lookup(catalog?.curated, id) ?? lookup(catalog?.gallery, id);
  const src = row?.p ?? row?.path ?? catalog?.gallery?.curated?.[id];
  if (!src || !validPath(src) || (!media && !src.endsWith('/' + id + '.webp'))) return null;
  const section = catalog?.media?.sections?.[row?.s ?? ''];
  const licenseUrl = row?.licenseUrl || row?.lu || '';
  return {
    id, src, source: src.split('/')[1],
    altAr: row?.altAr || row?.cap || row?.ar || row?.a || id,
    altEn: row?.altEn || row?.t || section?.en || id,
    credit: row?.credit || row?.cr || '', license: row?.license || row?.l || '',
    licenseUrl: media && /^\/(licenses|publicdomain)\//.test(licenseUrl)
      ? https('https://creativecommons.org' + licenseUrl) : https(licenseUrl),
    sourceUrl: https(row?.sourceUrl || row?.su),
    width: row?.width || row?.w || 0, height: row?.height || row?.h || 0,
  };
}

/** @param {string} secCode @param {Catalog} catalog @param {number} [limit] */
export function getSectionPhotos(secCode, catalog, limit = 12) {
  /** @type {Asset[]} */
  const photos = [];
  if (!/^(?:0[1-9]|[12]\d|30)$/.test(secCode) || !Number.isFinite(limit)) return photos;
  for (const id of catalog?.media?.sections?.[secCode]?.ids ?? []) {
    if (photos.length >= Math.floor(limit)) break;
    const asset = resolveAnyPhotoAsset(id, catalog);
    if (asset) photos.push(asset);
  }
  return photos;
}

/** Call on local image failure. Never forward a path to an arbitrary host.
 * @param {string} src @param {string} [origin] */
export function getPhotoFallbackUrl(src, origin = '') {
  if (!validPath(src)) return '';
  return !origin || origin === worker ? src : worker + '/' + src;
}

/** @param {string} text */
function escapeHtml(text) {
  return String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** @param {string} url @param {string} label */
function link(url, label) {
  return https(url) ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>` : escapeHtml(label);
}

/** @param {Asset|null} asset @param {{lang?:string}} [options] */
export function renderPhotoCardHtml(asset, { lang = 'ar' } = {}) {
  if (!asset || !validPath(asset.src)) return '';
  const { width, height, src, credit, license, licenseUrl, sourceUrl } = asset;
  const dimensions = Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0
    ? ` width="${width}" height="${height}"` : '';
  const caption = [escapeHtml(credit), license && link(licenseUrl, license),
    https(sourceUrl) && link(sourceUrl, 'Wikimedia Commons')].filter(Boolean).join(' · ');
  const alt = escapeHtml(lang === 'ar' ? asset.altAr : asset.altEn);
  return `<figure class="bd-photo-fig"><img loading="lazy" decoding="async"${dimensions} src="${escapeHtml(src)}" alt="${alt}"><figcaption>${caption}</figcaption></figure>`;
}
