// ./service-worker.js
// Service Worker compatible con GitHub Pages en subcarpeta y Cloudflare Pages en raíz.

const APP_VERSION = '2026.05.18.academix.clean.1';
const CACHE_NAME = `academix-reservas-${APP_VERSION}`;

const SCOPE_PATH = new URL(self.registration.scope).pathname.replace(/\/$/, '');
const BASE_PATH = SCOPE_PATH === '' ? '' : SCOPE_PATH;

function appAsset(path) {
  const normalizedPath = String(path || '/').startsWith('/')
    ? String(path || '/')
    : `/${path}`;

  return `${BASE_PATH}${normalizedPath}`;
}

const STATIC_ASSETS = [
  appAsset('/'),
  appAsset('/index.html'),
  appAsset('/manifest.webmanifest'),
  appAsset('/css/style.css'),
  appAsset('/css/base/academix-theme.css'),
  appAsset('/css/pages/auth.css'),
  appAsset('/assets/favicon-32x32.png'),
  appAsset('/assets/android-chrome-192x192.png'),
  appAsset('/assets/android-chrome-512x512.png'),
  appAsset('/js/app-version.js'),
  appAsset('/js/sw-register.js'),
  appAsset('/js/login-version.js'),
  appAsset('/js/pwa-install.js'),
  appAsset('/js/modal-utils.js'),
  appAsset('/js/toast.js'),
  appAsset('/js/showAlert.js')
];

function isSameOrigin(request) {
  try {
    return new URL(request.url).origin === self.location.origin;
  } catch {
    return false;
  }
}

function belongsToAppScope(request) {
  const url = new URL(request.url);

  if (!BASE_PATH) return true;

  return url.pathname === `${BASE_PATH}/` || url.pathname.startsWith(`${BASE_PATH}/`);
}

function isNavigationRequest(request) {
  return request.mode === 'navigate' || request.destination === 'document';
}

function isStaticAsset(request) {
  return ['style', 'script', 'image', 'font', 'manifest'].includes(request.destination);
}

async function cacheStaticAssets() {
  const cache = await caches.open(CACHE_NAME);

  await Promise.allSettled(
    STATIC_ASSETS.map(async (asset) => {
      try {
        const response = await fetch(asset, { cache: 'reload' });

        if (response.ok) {
          await cache.put(asset, response);
        }
      } catch {
        // Best-effort.
      }
    })
  );
}

async function deleteOldCaches() {
  const keys = await caches.keys();

  await Promise.all(
    keys
      .filter((key) => key !== CACHE_NAME)
      .map((key) => caches.delete(key))
  );
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const response = await fetch(request);

    if (response && response.ok) {
      cache.put(request, response.clone());
    }

    return response;
  } catch {
    const cached = await cache.match(request);

    if (cached) return cached;

    if (isNavigationRequest(request)) {
      return cache.match(appAsset('/index.html'));
    }

    throw new Error('Network failed and no cache entry was found.');
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone());
      }

      return response;
    })
    .catch(() => cached);

  return cached || fetchPromise;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(cacheStaticAssets());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      deleteOldCaches(),
      self.clients.claim()
    ])
  );
});

self.addEventListener('message', (event) => {
  const type = event.data?.type || event.data;

  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (type === 'CLEAR_ALL_CACHES' || type === 'CLEAR_APP_CACHE') {
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .then(() => self.clients.matchAll({ type: 'window' }))
        .then((clients) => {
          clients.forEach((client) => {
            client.postMessage({ type: 'CACHES_CLEARED' });
          });
        })
    );
  }

  if (type === 'GET_VERSION') {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({ version: APP_VERSION });
    } else if (event.source && event.source.postMessage) {
      event.source.postMessage({ type: 'VERSION', version: APP_VERSION });
    }
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;
  if (!isSameOrigin(request)) return;
  if (!belongsToAppScope(request)) return;

  const url = new URL(request.url);

  if (url.pathname.includes('/__/auth/')) return;

  if (isNavigationRequest(request)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (isStaticAsset(request)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  event.respondWith(networkFirst(request));
});
