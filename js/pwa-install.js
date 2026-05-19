// ./js/pwa-install.js
// Control profesional de instalación PWA y actualización forzada.
// Expone:
// - window.tryPWAInstall()
// - window.forceHardReset()
// - window.isPWAInstalled()

import { infoDialog, confirmDialog } from './modal-utils.js';

let deferredInstallPrompt = null;
let appInstalled = false;

function isIOS() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
}

function isAndroid() {
  return /android/i.test(window.navigator.userAgent || '');
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function getBrowserName() {
  const ua = window.navigator.userAgent || '';

  if (/CriOS|Chrome/i.test(ua) && !/Edg/i.test(ua)) return 'Chrome';
  if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) return 'Safari';
  if (/Edg/i.test(ua)) return 'Edge';
  if (/Firefox/i.test(ua)) return 'Firefox';

  return 'tu navegador';
}

function getInstallGuideHtml() {
  if (isStandalone()) {
    return `
      <p>La aplicación ya parece estar instalada o abierta en modo aplicación.</p>
      <div class="app-modal-meta">
        <div class="app-modal-meta__row">
          <span class="app-modal-meta__label">Estado</span>
          <span class="app-modal-meta__value">App instalada</span>
        </div>
      </div>
    `;
  }

  if (isIOS()) {
    return `
      <p>
        En iPhone o iPad la instalación se realiza desde Safari usando la opción de compartir.
      </p>

      <div class="app-modal-instructions">
        <p><strong>Pasos recomendados:</strong></p>
        <ol>
          <li>Abre esta página en <strong>Safari</strong>.</li>
          <li>Toca el botón <strong>Compartir</strong>.</li>
          <li>Selecciona <strong>Añadir a pantalla de inicio</strong>.</li>
          <li>Confirma con <strong>Añadir</strong>.</li>
        </ol>
      </div>
    `;
  }

  if (isAndroid()) {
    return `
      <p>
        La instalación automática no está disponible en este momento, pero puedes agregar la app manualmente.
      </p>

      <div class="app-modal-instructions">
        <p><strong>Pasos recomendados:</strong></p>
        <ol>
          <li>Abre el menú de <strong>${getBrowserName()}</strong>.</li>
          <li>Busca <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>.</li>
          <li>Confirma la instalación.</li>
        </ol>
      </div>
    `;
  }

  return `
    <p>
      Tu navegador no ofreció la instalación automática en este momento.
    </p>

    <div class="app-modal-instructions">
      <p><strong>Alternativa:</strong></p>
      <ol>
        <li>Abre el menú de <strong>${getBrowserName()}</strong>.</li>
        <li>Busca una opción como <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>.</li>
      </ol>
    </div>
  `;
}

async function showInstallGuide() {
  await infoDialog({
    title: isStandalone() ? 'Aplicación instalada' : 'Instalar aplicación',
    message: getInstallGuideHtml(),
    okText: 'Entendido',
    variant: 'info'
  });
}

async function tryPWAInstall() {
  if (isStandalone() || appInstalled) {
    await showInstallGuide();
    return true;
  }

  if (!deferredInstallPrompt) {
    await showInstallGuide();
    return false;
  }

  try {
    deferredInstallPrompt.prompt();

    const choiceResult = await deferredInstallPrompt.userChoice;
    const accepted = choiceResult?.outcome === 'accepted';

    deferredInstallPrompt = null;

    if (accepted) {
      appInstalled = true;

      await infoDialog({
        title: 'Instalación iniciada',
        message: `
          <p>La instalación de Academix Reservas fue aceptada.</p>
          <p>Cuando finalice, podrás abrir la app desde tu pantalla de inicio.</p>
        `,
        okText: 'Entendido',
        variant: 'success'
      });

      return true;
    }

    await infoDialog({
      title: 'Instalación cancelada',
      message: `
        <p>No se instaló la aplicación.</p>
        <p>Puedes intentarlo de nuevo desde el menú <strong>Más</strong>.</p>
      `,
      okText: 'Entendido',
      variant: 'info'
    });

    return false;
  } catch (error) {
    console.error('[PWA] Error al intentar instalar:', error);
    await showInstallGuide();
    return false;
  }
}

async function unregisterServiceWorkers() {
  if (!('serviceWorker' in navigator)) return;

  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));
}

async function clearAllCaches() {
  if (!('caches' in window)) return;

  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
}

async function forceHardReset() {
  const accepted = await confirmDialog({
    title: 'Forzar actualización',
    message: `
      <p>Esto limpiará la caché local y cargará nuevamente la versión más reciente del sistema.</p>
      <p>No elimina tu cuenta ni tus datos guardados en la nube.</p>
    `,
    confirmText: 'Actualizar',
    cancelText: 'Cancelar',
    variant: 'warning'
  });

  if (!accepted) return;

  try {
    await unregisterServiceWorkers();
    await clearAllCaches();

    const url = new URL(window.location.href);
    url.searchParams.set('refresh', String(Date.now()));

    window.location.replace(url.toString());
  } catch (error) {
    console.error('[PWA] Error al forzar actualización:', error);

    await infoDialog({
      title: 'No se pudo actualizar',
      message: `
        <p>No fue posible limpiar la caché automáticamente.</p>
        <p>Cierra y vuelve a abrir el navegador. Si el problema continúa, limpia los datos del sitio desde la configuración del navegador.</p>
      `,
      okText: 'Entendido',
      variant: 'warning'
    });
  }
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

window.addEventListener('appinstalled', () => {
  appInstalled = true;
  deferredInstallPrompt = null;
});

window.tryPWAInstall = tryPWAInstall;
window.forceHardReset = forceHardReset;
window.isPWAInstalled = isStandalone;