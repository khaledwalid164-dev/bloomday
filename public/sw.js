'use strict';

// Immutable versioned cache name (BD-27).
// Never mutate an existing version's cache, never call skipWaiting() if any critical asset fails,
// and never delete the last-known-good cache until explicit BLOOM_APP_HEALTHY confirmation.
const CACHE_VERSION = '12.6.1';
const CACHE_PREFIX = 'bloomday-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v${CACHE_VERSION}`;
const MEDIA_CACHE_PREFIX = 'bloomday-media-';
const MEDIA_CACHE_NAME = `${MEDIA_CACHE_PREFIX}v${CACHE_VERSION}`;
const GALLERY_CACHE_PREFIX = 'bloomday-gallery-';
const GALLERY_CACHE_NAME = `${GALLERY_CACHE_PREFIX}v${CACHE_VERSION}`;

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
  './fonts/AmiriQuran-Regular.woff2',
  './js/storage-lock.js',
  './js/goal-timer-guard.js',
  './js/pdf-exporter.js',
  './js/play-games-engine.js',
  './js/ui-outfit-mannequin.js',
  './js/asset-url.js',
  './js/vault-crypto.js',
  './js/fx-converter.js',
  './js/travel-planner.js',
  './js/feature-flags.js',
  './js/i18n.js',
  './js/weather.js',
  './js/study.js',
  './js/study-rag.js',
  './js/sync-utils.js',
  './js/sync-merge.js',
  './js/ai-memory-privacy.js',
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
  './js/roadmap-core.js',
  './js/roadmap-plan.js',
  './js/roadmap-vault-vision.js',
  './js/roadmap-review-study.js',
  './js/roadmap-lifestyle.js',
  './js/roadmap-modules.js',
  './js/play-hobbies.js',
  './js/media-1100.js',
  './js/ui-nav-stack.js',
  './js/ui-privacy-reminders.js',
  './js/ui-habits-catalog.js',
  './js/ui-faith-mushaf.js',
  './js/ui-kitchen-nutrition.js',
  './js/ui-style-evaluator.js',
  './js/ui-printable-templates.js',
  './js/ai-app-index.js',
  './js/ui-achievements.js',
  './js/ui-space-travel.js',
  './js/ui-space-kitchen.js',
  './js/ui-space-money.js',
  './js/ui-space-style.js',
  './js/ui-space-play.js',
  './js/ui-space-style-play.js',
  './data/habits-catalog.json',
  './js/ui-goal-sheets.js',
  './js/ui-ai-actions.js',
  './js/ui-ai-companion.js',
  './js/ui-study-studio.js',
  './js/ui-studio-and-sheets.js',
  './js/ui-habits-and-modals.js',
  './js/ui-roadmap-bindings.js',
  './js/ui-settings-privacy.js',
  './js/catalog-counts.js',
  './js/ui-unified-composer.js',
  './js/badges-catalog.js',
  './js/app.js'
];

let precacheVerified = false;
let healthyBootConfirmed = false;

async function precacheCriticalShell() {
  precacheVerified = false;
  try {
    const cache = await caches.open(CACHE_NAME);
    // Cache.addAll commits one atomic batch only after every fetch succeeds.
    await cache.addAll(PRECACHE_URLS.map(url =>
      new Request(new URL(url, self.location.href), { cache: 'reload', credentials: 'omit' })));
    precacheVerified = true;
    return true;
  } catch (err) {
    precacheVerified = false;
    throw err;
  }
}

async function cleanupObsoleteBloomCaches() {
  if (!healthyBootConfirmed) return [];
  const keys = await caches.keys();
  const toDelete = keys.filter(k =>
    (k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME) ||
    (k.startsWith(MEDIA_CACHE_PREFIX) && k !== MEDIA_CACHE_NAME) ||
    (k.startsWith(GALLERY_CACHE_PREFIX) && k !== GALLERY_CACHE_NAME));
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

// Serialize promotions and inserts so parallel gallery loads respect the cap.
const imageWrites = new Map();
const mediaOrigin = 'https://bloomday-api.khaledwalid164.workers.dev';
const catalogPhoto = /^images\/(?:dishes|outfits|posters|hobbies|travel)\/[\w-]+\.webp$/;
function hasAuthOrCookie(req) {
  return Boolean(req?.headers?.has('authorization') || req?.headers?.has('cookie'));
}
function cacheable(req, res, allowCloud = false) {
  return !hasAuthOrCookie(req) && res.status === 200 &&
    (res.type === 'basic' || (allowCloud && res.type === 'cors')) &&
    !res.redirected && !res.headers.has('set-cookie') &&
    !/(?:^|,)\s*\*\s*(?:,|$)/.test(res.headers.get('vary') || '') &&
    !/private|no-store/i.test(res.headers.get('cache-control') || '');
}

async function galleryResponse(req, name, limit, cloud = false) {
  if (hasAuthOrCookie(req)) return fetch(req);
  const cache = await caches.open(name).catch(() => null);
  const hit = await cache?.match(req).catch(() => null);
  if (hit && name !== MEDIA_CACHE_NAME) return hit;
  const cleanReq = new Request(req.url, { method: 'GET', credentials: 'omit' });
  const res = hit || await fetch(cleanReq).catch(err => {
    if (cloud) return fetch(req); // Older hosts without CORS can still display images.
    throw err;
  });
  if (cache && cacheable(cleanReq, res, cloud)) {
    const copy = res.clone();
    const write = (imageWrites.get(name) || Promise.resolve()).then(async () => {
      if (hit) await cache.delete(req);
      await cache.put(req, copy);
      const keys = await cache.keys();
      for (const key of keys.slice(0, -limit)) await cache.delete(key);
    }).catch(() => {});
    imageWrites.set(name, write);
    await write;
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

  // Only the production catalog may cross the app origin.
  if (url.origin !== self.location.origin) {
    if (url.origin === mediaOrigin && !url.search && !hasAuthOrCookie(req) &&
        catalogPhoto.test(url.pathname.slice(1))) {
      event.respondWith(galleryResponse(req, MEDIA_CACHE_NAME, 250, true));
    }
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
  if (!url.search && !hasAuthOrCookie(req)) {
    if (url.href.startsWith(root) && (relative.startsWith('images/media1100/') || catalogPhoto.test(relative))) {
      event.respondWith(galleryResponse(req, MEDIA_CACHE_NAME, 250));
      return;
    }
    if (url.href.startsWith(root) && /^images\/(?:gallery|covers|flags|apps)\/[\w-]+\.webp$/.test(relative)) {
      event.respondWith(galleryResponse(req, GALLERY_CACHE_NAME, 420));
      return;
    }
  }
  const publicPack = /^data\/(?:(?:media-1100|gallery-catalog|image-catalog|recipes-bilingual|usda-index|usda-ar-catalog|ingredients-per-100g|menu-drafts|palettes|play-pack|travel-pack|travel-(?:EG|DZ|IN|BD)|space-covers|faith-verbatim-starter|faith-100-hope|faith-bukhari-muslim|faith-duas-authentic|entertainment-v90|entertainment-v100|outfits-v100|habits-catalog)\.json|mushaf\/(?:index|p\d{2})\.json)$/.test(relative);
  const publicImage = /^images\/curated\/[A-Za-z0-9_-]+\.webp$/.test(relative);
  const gameBank = /^data\/games\/(?:emoji|maths|odd|pattern|trivia|word)\.json$/.test(relative);
  if (!url.href.startsWith(root) || url.search || hasAuthOrCookie(req) ||
      !(publicPack || publicImage || gameBank || PRECACHE_URLS.includes('./' + relative))) return;

  // Immutable shell assets: serve verified cache first, then credential-free network fetch.
  event.respondWith(
    matchFromAnyBloomCache(req).then((cached) => {
      if (cached) return cached;
      const cleanReq = new Request(req.url, { method: 'GET', credentials: 'omit' });
      const onDemand = (gameBank || publicImage) && self.location.origin !== mediaOrigin;
      return fetch(cleanReq).catch(err => {
        if (!onDemand) throw err;
        return null;
      }).then(async (res) => {
        if (onDemand && (!res?.ok || res.headers.get('content-type')?.includes('text/html'))) {
          res = await fetch(mediaOrigin + '/' + relative, { credentials: 'omit' });
        }
        if (res && cacheable(cleanReq, res, onDemand) && (precacheVerified || publicPack || publicImage || gameBank)) {
          const copy = res.clone();
          await caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});

function safePushUrl(raw) {
  try {
    if (typeof raw !== 'string') return './';
    const u = new URL(raw, self.location.origin);
    if (u.origin !== self.location.origin || u.protocol !== self.location.protocol ||
        u.pathname !== '/' || u.hash || !/^(?:\.)?\/(?:\?open=[a-z0-9_-]{1,32})?$/i.test(raw)) return './';
    return '/' + u.search;
  } catch { return './'; }
}

self.addEventListener('push', (event) => {
  let payload;
  try { payload = event.data?.json(); } catch { /* Ignore raw push text. */ }
  event.waitUntil(self.registration.showNotification('BloomDay', {
    body: payload?.lang === 'en' ? 'You have a reminder from BloomDay' : 'عندك تذكير من BloomDay',
    icon: './icons/icon-192.png', badge: './icons/icon-192.png',
    tag: 'bloomday-nudge', renotify: true, data: { url: safePushUrl(payload?.url) }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = safePushUrl(event.notification.data?.url);
  const openTarget = new URL(targetUrl, self.location.origin).searchParams.get('open');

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
