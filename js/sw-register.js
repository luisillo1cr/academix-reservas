// ./js/sw-register.js
// Registro único del Service Worker compatible con:
// - localhost
// - GitHub Pages en subcarpeta
// - Cloudflare Pages en raíz

import { APP_VERSION, getAppBasePath } from './app-version.js';
import { showAlert } from './showAlert.js';

const isLocalhost =
  location.hostname === 'localhost' ||
  location.hostname === '127.0.0.1' ||
  location.hostname === '[::1]';

async function clearLocalServiceWorkersAndCaches() {
  if (!('serviceWorker' in navigator)) return;

  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));

    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }

    console.info('[PWA] Desarrollo local: service workers y cachés limpiados.');
  } catch (error) {
    console.warn('[PWA] No se pudo limpiar el service worker local:', error);
  }
}

async function clearAllCaches() {
  if (!('caches' in window)) return;

  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
}

async function unregisterServiceWorkers() {
  if (!('serviceWorker' in navigator)) return;

  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));
}

async function forceHardResetFallback() {
  try {
    await unregisterServiceWorkers();
    await clearAllCaches();

    const url = new URL(window.location.href);
    url.searchParams.set('refresh', String(Date.now()));

    window.location.replace(url.toString());
  } catch (error) {
    console.error('[PWA] Error al forzar actualización:', error);
    showAlert('No se pudo limpiar la caché automáticamente. Intenta recargar la página.', 'error');
  }
}

async function registerProductionServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  const basePath = getAppBasePath();
  const serviceWorkerUrl = `${basePath}/service-worker.js?v=${encodeURIComponent(APP_VERSION)}`;
  const serviceWorkerScope = `${basePath}/`;

  try {
    const registration = await navigator.serviceWorker.register(serviceWorkerUrl, {
      scope: serviceWorkerScope,
    });

    console.info('[PWA] Service worker registrado:', registration.scope);

    if (registration.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }

    registration.addEventListener('updatefound', () => {
      const installingWorker = registration.installing;

      if (!installingWorker) return;

      installingWorker.addEventListener('statechange', () => {
        if (
          installingWorker.state === 'installed' &&
          navigator.serviceWorker.controller
        ) {
          registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const reloadKey = `academix-sw-reloaded-${APP_VERSION}`;

      if (sessionStorage.getItem(reloadKey)) return;

      sessionStorage.setItem(reloadKey, '1');
      window.location.reload();
    });
  } catch (error) {
    console.error('[PWA] Error registrando service worker:', error);
  }
}

function initServiceWorker() {
  window.APP_VERSION = APP_VERSION;
  window.getAppVersion = () => APP_VERSION;

  if (!window.forceHardReset) {
    window.forceHardReset = forceHardResetFallback;
  }

  window.addEventListener(
    'load',
    async () => {
      if (isLocalhost) {
        await clearLocalServiceWorkersAndCaches();
        return;
      }

      await registerProductionServiceWorker();
    },
    { once: true }
  );
}

initServiceWorker();
