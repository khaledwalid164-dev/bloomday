'use strict';

// Immutable versioned cache name (BD-27).
// Never mutate an existing version's cache, never call skipWaiting() if any critical asset fails,
// and never delete the last-known-good cache until explicit BLOOM_APP_HEALTHY confirmation.
const CACHE_VERSION = '7.1.0';
const CACHE_PREFIX = 'bloomday-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v${CACHE_VERSION}-usda`;

const PRECACHE_URLS = [
  './',
  './index.html',
  './install.html',
  './privacy.html',
  './css/styles.css',
  './manifest.json',
  './icons/icon-192.png',
  './images/bloomie-avatar.webp',
  './images/companion-male.webp',
  './images/study-hero.webp',
  './images/print-hero.webp',
  './images/calm-sanctuary.webp',
  './images/trophy-bloom.webp',
  './images/weather/sunny.webp',
  './images/weather/partly.webp',
  './images/weather/cloudy.webp',
  './images/weather/rain.webp',
  './images/weather/storm.webp',
  './images/weather/snow.webp',
  './images/weather/fog.webp',
  './images/weather/night.webp',
  './data/countries.js',
  './data/cities.js',
  './js/vault-crypto.js',
  './js/fx-converter.js',
  './js/travel-planner.js',
  './js/feature-flags.js',
  './js/i18n.js',
  './js/weather.js',
  './js/study.js',
  './js/study-rag.js',
  './js/sync-and-ai.js',
  './js/ota-updater.js',
  './js/wellness.js',
  './js/printable.js',
  './js/native-bridge.js',
  './js/habits-engine.js',
  './js/quantity-parser.js',
  './js/faith-reader.js',
  './js/kitchen.js',
  './js/spending-ledger.js',
  './js/outfit-style.js',
  './js/roadmap-modules.js',
  './js/play-hobbies.js',
  './js/app.js'
];

let precacheVerified = false;
let healthyBootConfirmed = false;

async function precacheCriticalShell() {
  precacheVerified = false;
  let cache;
  try {
    cache = await caches.open(CACHE_NAME);
    const fetched = await Promise.all(
      PRECACHE_URLS.map(async (url) => {
        const resolvedUrl = (self.location && (self.location.href || self.location.origin))
          ? new URL(url, self.location.href || `${self.location.origin}/`).href
          : url;
        const res = await fetch(resolvedUrl, { cache: 'reload' });
        if (!res || !res.ok) {
          throw new Error(`Precache failed for ${url}: HTTP ${res ? res.status : 'no-response'}`);
        }
        return { url, res };
      })
    );
    await Promise.all(fetched.map(({ url, res }) => cache.put(url, res.clone())));
    // Read-back verification for critical entry assets
    const checkHtml = await cache.match('./index.html');
    const checkApp = await cache.match('./js/app.js');
    if (!checkHtml || !checkApp) {
      throw new Error('Precache verification failed for critical shell entries');
    }
    precacheVerified = true;
    return true;
  } catch (err) {
    // Roll back ONLY the failed candidate cache; preserve last-known-good previous cache untouched!
    try {
      await caches.delete(CACHE_NAME);
    } catch { /* ignore cleanup error */ }
    precacheVerified = false;
    throw err;
  }
}

async function cleanupObsoleteBloomCaches() {
  if (!healthyBootConfirmed) return [];
  const keys = await caches.keys();
  const toDelete = keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME);
  await Promise.all(toDelete.map((k) => caches.delete(k)));
  return toDelete;
}

async function matchFromAnyBloomCache(req) {
  const current = await caches.open(CACHE_NAME);
  const direct = await current.match(req);
  if (direct) return direct;
  // Offline safety: fall back to last-known-good BloomDay shell cache if new cache hasn't been confirmed yet
  const keys = (await caches.keys()).filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).sort().reverse();
  for (const key of keys) {
    const oldCache = await caches.open(key);
    const hit = await oldCache.match(req);
    if (hit) return hit;
  }
  return undefined;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheCriticalShell().then(() => {
      // Only skipWaiting automatically if there is no existing active worker controlling clients.
      // When upgrading an active install, wait for safe activation so active inputs/voice/study sessions aren't disrupted.
      if (!self.registration || !self.registration.active) {
        return self.skipWaiting();
      }
      return undefined;
    })
  );
});

self.addEventListener('activate', (event) => {
  // Keep previous last-known-good cache untouched until explicit BLOOM_APP_HEALTHY confirmation!
  event.waitUntil(
    self.clients && typeof self.clients.claim === 'function'
      ? self.clients.claim()
      : Promise.resolve()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'BLOOM_APP_HEALTHY') {
    const versionMatches = !data.version || String(data.version) === CACHE_VERSION || String(data.version) === CACHE_NAME;
    event.waitUntil(
      (async () => {
        if (!versionMatches) return;
        const current = await caches.open(CACHE_NAME);
        const hasIndex = await current.match('./index.html');
        if (!hasIndex) return;
        healthyBootConfirmed = true;
        const removed = await cleanupObsoleteBloomCaches();
        const reply = { type: 'BLOOM_APP_HEALTHY_ACK', cacheName: CACHE_NAME, removed };
        if (event.ports && event.ports[0] && typeof event.ports[0].postMessage === 'function') {
          event.ports[0].postMessage(reply);
        } else if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage(reply);
        }
      })()
    );
    return;
  }

  if (data.type === 'SKIP_WAITING') {
    // NEVER force-activate/reload mid-input, mid-voice, or mid-study session, or before precache succeeded!
    if (!precacheVerified) return;
    if (data.hasActiveInput === true || data.activeSession === true || data.unsafeToReload === true) return;
    event.waitUntil(self.skipWaiting());
  }
});

// Serialize writes so concurrent image requests cannot race the FIFO limit.
let galleryWrites = Promise.resolve();
async function galleryResponse(req) {
  const cache = await caches.open('bloomday-gallery-v7.1').catch(() => null);
  const hit = await cache?.match(req).catch(() => null);
  if (hit) return hit;
  const res = await fetch(req);
  if (cache && res.status === 200 && res.type === 'basic' && !res.redirected &&
      !/private|no-store/i.test(res.headers.get('cache-control') || '')) {
    const copy = res.clone();
    galleryWrites = galleryWrites.then(async () => {
      await cache.put(req, copy);
      const keys = await cache.keys();
      for (const key of keys.slice(0, -200)) await cache.delete(key);
    }).catch(() => {});
    await galleryWrites;
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // NEVER cache OTA manifest/bundles — always hit network directly!
  if (url.pathname.startsWith('/ota/') || url.pathname === '/api/ota/manifest') {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // NEVER cache /api/* responses (BD-27) — strict network-only no-store!
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // Pass through third-party origins without caching in SW (no CDN caching / no Open-Meteo caching)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-first for HTML navigations so users get new releases on safe refresh;
  // offline falls back to verified shell cache (or last-known-good previous cache).
  const isNav = req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html';
  if (isNav) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .catch(() => matchFromAnyBloomCache(req).then((c) => c || matchFromAnyBloomCache('./index.html')))
    );
    return;
  }

  // Cache only packaged assets, never user-specific URLs.
  const root = new URL('./', self.location.href).href;
  const relative = url.href.slice(root.length);
  if (url.href.startsWith(root) && /^images\/gallery\/[\w-]+\.webp$/.test(relative) &&
      !req.headers?.has('authorization')) {
    event.respondWith(galleryResponse(req));
    return;
  }
  const publicPack = /^data\/(?:gallery-catalog|image-catalog|recipes-bilingual|usda-index|ingredients-per-100g|menu-drafts|palettes|play-pack|travel-pack)\.json$/.test(relative);
  const publicImage = /^images\/curated\/[A-Za-z0-9_-]+\.webp$/.test(relative);
  if (!url.href.startsWith(root) || url.search || req.headers?.has('authorization') ||
      !(publicPack || publicImage || PRECACHE_URLS.includes('./' + relative))) return;

  // Immutable shell assets: serve verified cache first, then network (updating cache only if healthy & basic)
  event.respondWith(
    matchFromAnyBloomCache(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then(async (res) => {
        if (res && res.ok && res.type === 'basic' && !res.redirected && !/private|no-store/i.test(res.headers.get('cache-control') || '') && (precacheVerified || publicPack || publicImage)) {
          const copy = res.clone();
          await caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

self.addEventListener('push', (event) => {
  // Neutral lock-screen text (privacy-safe: never expose private cycle/mood/health content)
  let payload = { title: 'BloomDay', body: 'You have a reminder ready.', tag: 'bloomday-nudge', url: './?open=today' };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: parsed.title || payload.title,
          body: parsed.body || payload.body,
          tag: parsed.tag || payload.tag,
          url: parsed.url || payload.url
        };
      }
    } catch {
      const txt = event.data.text();
      if (txt) payload.body = txt;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || './?open=today';
  let openTarget = '';
  try {
    openTarget = new URL(targetUrl, self.location.origin).searchParams.get('open') || '';
  } catch { openTarget = ''; }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          if (openTarget && client.postMessage) {
            client.postMessage({ type: 'BLOOMDAY_OPEN', open: openTarget });
          }
          return client;
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      return undefined;
    })
  );
});
