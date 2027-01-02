// BloomDay v12.0 — Cached live catalog counts, Space card UX helpers & Suggestions carousel (zero circular deps).

export const DEFAULT_CATALOG_COUNTS = Object.freeze({
  recipes: 530,
  outfits: 100,
  movies: 300,
  hobbies: 26,
  habits: 196
});

/** @type {Promise<{recipes:number,outfits:number,movies:number,hobbies:number,habits:number}> | null} */
let countsPromise = null;

async function fetchArrayCount(url, key, fallback) {
  try {
    const res = await fetch(url);
    if (!res.ok) return fallback;
    const data = await res.json();
    if (Array.isArray(data?.[key])) return data[key].length;
    if (Array.isArray(data)) return data.length;
    const total = Number(data?.total);
    return Number.isFinite(total) && total > 0 ? total : fallback;
  } catch {
    return fallback;
  }
}

function positiveCount(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : fallback;
}

async function fetchCatalogMeta() {
  try {
    const res = await fetch('./data/catalog-meta.json');
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== 'object') return null;
    const hasAnyCount = ['recipes', 'outfits', 'movies', 'habits'].some(k => Number(data[k]) > 0);
    if (!hasAnyCount) return null;
    return {
      recipes: positiveCount(data.recipes, DEFAULT_CATALOG_COUNTS.recipes),
      outfits: positiveCount(data.outfits, DEFAULT_CATALOG_COUNTS.outfits),
      movies: positiveCount(data.movies, DEFAULT_CATALOG_COUNTS.movies),
      hobbies: positiveCount(data.hobbies, DEFAULT_CATALOG_COUNTS.hobbies),
      habits: positiveCount(data.habits, DEFAULT_CATALOG_COUNTS.habits)
    };
  } catch {
    return null;
  }
}

export function loadCatalogCounts() {
  if (countsPromise) return countsPromise;
  countsPromise = fetchCatalogMeta().then(meta => {
    if (meta) return meta;
    return Promise.all([
      fetchArrayCount('./data/recipes-bilingual.json', 'recipes', DEFAULT_CATALOG_COUNTS.recipes),
      fetchArrayCount('./data/outfits-v100.json', 'looks', DEFAULT_CATALOG_COUNTS.outfits),
      fetchArrayCount('./data/entertainment-v100.json', 'items', DEFAULT_CATALOG_COUNTS.movies),
      fetchArrayCount('./data/habits-catalog.json', 'habits', DEFAULT_CATALOG_COUNTS.habits)
    ]).then(([recipes, outfits, movies, habits]) => ({
      recipes,
      outfits,
      movies,
      hobbies: DEFAULT_CATALOG_COUNTS.hobbies,
      habits
    }));
  }).catch(() => ({ ...DEFAULT_CATALOG_COUNTS }));
  return countsPromise;
}

export function resetCatalogCountsCache() {
  countsPromise = null;
}

export function formatSpaceCountSub(id, counts, lang = 'ar') {
  const ar = lang === 'ar';
  if (id === 'kitchen') {
    return ar ? `${counts.recipes} وصفة وفيديو` : `${counts.recipes} recipes & videos`;
  }
  if (id === 'outfit') {
    return ar ? `${counts.outfits} إطلالة محتشمة كاملة` : `${counts.outfits} full-body modest looks`;
  }
  if (id === 'play') {
    return ar
      ? `(أفلام، هوايات، ألعاب) · ${counts.movies} عنوان`
      : `(Movies, Hobbies, Games) · ${counts.movies} titles`;
  }
  return '';
}

export function applySpaceCardCounts(page, lang = 'ar', onUpdated) {
  if (!page) return Promise.resolve();
  return loadCatalogCounts().then(counts => {
    for (const id of ['kitchen', 'outfit', 'play']) {
      const card = page.querySelector(`.bd-space-card[data-space-card="${id}"]`)
        || page.querySelector(`button[data-space-sec="${id}"]`)?.closest('.bd-space-card');
      const sub = card?.querySelector('small');
      const text = formatSpaceCountSub(id, counts, lang);
      if (sub && text) sub.textContent = text;
    }
    if (typeof onUpdated === 'function') onUpdated(counts);
  }).catch(() => {});
}

export function bindSpaceCardClicks(page, onOpen) {
  if (!page || typeof onOpen !== 'function') return;
  for (const card of page.querySelectorAll('.bd-space-card')) {
    const id = card.getAttribute('data-space-card') || card.querySelector('button[data-space-sec]')?.getAttribute('data-space-sec');
    if (!id) continue;
    card.addEventListener('click', ev => {
      const target = /** @type {Element|null} */ (ev.target instanceof Element ? ev.target : null);
      if (target?.closest('a, button[data-space-sec]')) return;
      onOpen(id);
    });
  }
}

export function mountSpaceCardCovers(cards, { lang, photoSections, esc, loadUnifiedMediaCatalog, getSectionPhotos, renderPhotoCardHtml }) {
  const coversPromise = fetch('./data/space-covers.json').then(r => r.ok ? r.json() : null).catch(() => null);
  return Promise.all([loadUnifiedMediaCatalog().catch(() => null), coversPromise]).then(([catalog, rawCovers]) => {
    const coverMap = rawCovers && typeof rawCovers === 'object'
      ? (rawCovers.covers && typeof rawCovers.covers === 'object' ? rawCovers.covers : rawCovers) : {};
    const used = new Set();
    const normalizeCoverSrc = value => String(value || '').trim().replace(/^\.?\//, '');
    const coverAsset = id => {
      const cover = coverMap[id];
      if (!cover) return null;
      const src = normalizeCoverSrc(typeof cover === 'string' ? cover : cover.src);
      if (!/^images\/(?:covers|curated|gallery|media1100)\/[A-Za-z0-9._-]+\.(?:webp|png|jpe?g|avif)$/i.test(src) || used.has(src)) return null;
      return { src, altAr: cover.altAr || cover.alt || '', altEn: cover.altEn || cover.alt || '' };
    };
    for (const card of cards) {
      const id = card.dataset?.spaceCard || card.querySelector('button')?.dataset.spaceSec;
      if (!id) continue;
      let asset = coverAsset(id);
      let html = asset
        ? `<figure class="bd-photo-fig"><img loading="lazy" decoding="async" src="${esc(asset.src)}" alt="${esc(lang === 'ar' ? asset.altAr : asset.altEn)}"></figure>`
        : '';
      if (!html && catalog) {
        const fallback = getSectionPhotos(photoSections[id], catalog, 64).find(p => !used.has(p.src));
        if (fallback) { asset = fallback; html = renderPhotoCardHtml(fallback, { lang }); }
      }
      if (!html || !asset) continue;
      used.add(asset.src);
      card.insertAdjacentHTML('afterbegin', html);
    }
  }).catch(() => {});
}

export function ensureSugCarousel(strip, lang = 'ar') {
  if (!strip || !strip.parentElement) return null;
  let wrap = strip.closest('.sug-carousel-wrap');
  const syncArrows = () => {
    if (!wrap) return;
    const prev = wrap.querySelector('.sug-nav.prev');
    const next = wrap.querySelector('.sug-nav.next');
    const isRtl = lang === 'ar' || getComputedStyle(strip).direction === 'rtl';
    if (prev) {
      prev.textContent = isRtl ? '›' : '‹';
      prev.setAttribute('aria-label', isRtl ? 'السابق' : 'Previous');
    }
    if (next) {
      next.textContent = isRtl ? '‹' : '›';
      next.setAttribute('aria-label', isRtl ? 'التالي' : 'Next');
    }
    const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const pos = Math.abs(strip.scrollLeft);
    if (prev) prev.disabled = maxScroll <= 2 || pos <= 2;
    if (next) next.disabled = maxScroll <= 2 || pos >= maxScroll - 2;
  };
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'sug-carousel-wrap';
    strip.parentElement.insertBefore(wrap, strip);
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'sug-nav prev';
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'sug-nav next';
    const scrollStep = sign => {
      const isRtl = (wrap.dataset.lang || lang) === 'ar' || getComputedStyle(strip).direction === 'rtl';
      const dir = isRtl ? -sign : sign;
      strip.scrollBy({ left: dir * 240, behavior: 'smooth' });
    };
    prev.addEventListener('click', () => scrollStep(-1));
    next.addEventListener('click', () => scrollStep(1));
    wrap.append(prev, strip, next);
    strip.addEventListener('scroll', syncArrows, { passive: true });
    if (typeof window !== 'undefined') window.addEventListener('resize', syncArrows, { passive: true });
  }
  wrap.dataset.lang = lang;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncArrows);
  else syncArrows();
  return wrap;
}
