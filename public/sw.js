'use strict';

const CACHE_NAME = 'bloomday-shell-v5.0.1';
const PRECACHE_URLS = [
  './',
  './index.html',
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
  './js/i18n.js',
  './js/weather.js',
  './js/study.js',
  './js/sync-and-ai.js',
  './js/wellness.js',
  './js/printable.js',
  './js/native-bridge.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Network-first for API & live weather / geocoding
  if (url.pathname.startsWith('/api/') || url.hostname.endsWith('open-meteo.com')) {
    event.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  // Stale-while-revalidate for crisp real country flags from flagcdn.com
  if (url.hostname === 'flagcdn.com') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const network = fetch(req)
            .then((res) => {
              if (res && (res.ok || res.type === 'opaque')) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached);
          return cached || network;
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Bloomie ♡', body: 'Checking in gently on you ✨', tag: 'bloomday-nudge', url: './?open=ai' };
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
  const targetUrl = event.notification.data?.url || './?open=ai';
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
