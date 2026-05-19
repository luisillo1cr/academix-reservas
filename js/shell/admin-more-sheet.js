// ./js/shell/admin-more-sheet.js
import { APP_VERSION, APP_LAST_UPDATE, appUrl } from '../app-version.js';
import { auth } from '../firebase-config.js';
import { signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { infoDialog, confirmDialog } from '../modal-utils.js';
import { getCachedAcademySettings } from '../config/branding-service.js';

const SYSTEM_VERSION = APP_VERSION;
const SYSTEM_LAST_UPDATE = APP_LAST_UPDATE;

function getSystemName() {
  return getCachedAcademySettings()?.systemName || 'Academix Reservas';
}

let lastScrollY = 0;

function lockBodyScroll() {
  lastScrollY = window.scrollY || 0;

  document.documentElement.classList.add('modal-open', 'more-sheet-open');
  document.body.classList.add('modal-open', 'more-sheet-open');
  document.body.style.position = 'fixed';
  document.body.style.top = `-${lastScrollY}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';
}

function unlockBodyScroll() {
  document.documentElement.classList.remove('modal-open', 'more-sheet-open');
  document.body.classList.remove('modal-open', 'more-sheet-open');
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.width = '';

  window.scrollTo(0, lastScrollY);
}


/**
 * Evita que el gesto de scroll del bottom sheet se escape al documento.
 * En Android/Chrome, cuando el sheet llega al borde superior, el navegador
 * puede interpretar el gesto como pull-to-refresh. Este guard permite el
 * scroll interno normal y bloquea únicamente el rebote de borde.
 */
function createSheetScrollGuard(sheet, backdrop) {
  let startY = 0;

  const getTouchY = (event) => event.touches?.[0]?.clientY ?? 0;
  const hasInternalScroll = () => sheet.scrollHeight > sheet.clientHeight + 1;

  function preventDocumentGesture(event) {
    event.preventDefault();
  }

  function handleTouchStart(event) {
    startY = getTouchY(event);
  }

  function handleTouchMove(event) {
    const target = event.target;

    if (!(target instanceof Node) || !sheet.contains(target)) {
      event.preventDefault();
      return;
    }

    if (!hasInternalScroll()) {
      event.preventDefault();
      return;
    }

    const currentY = getTouchY(event);
    const deltaY = currentY - startY;
    const atTop = sheet.scrollTop <= 0;
    const atBottom = Math.ceil(sheet.scrollTop + sheet.clientHeight) >= sheet.scrollHeight;

    if ((atTop && deltaY > 0) || (atBottom && deltaY < 0)) {
      event.preventDefault();
    }
  }

  function handleDocumentTouchMove(event) {
    const target = event.target;

    if (!(target instanceof Node) || !sheet.contains(target)) {
      event.preventDefault();
    }
  }

  sheet.addEventListener('touchstart', handleTouchStart, { passive: true });
  sheet.addEventListener('touchmove', handleTouchMove, { passive: false });
  backdrop?.addEventListener('touchmove', preventDocumentGesture, { passive: false });
  document.addEventListener('touchmove', handleDocumentTouchMove, { passive: false });

  return () => {
    sheet.removeEventListener('touchstart', handleTouchStart);
    sheet.removeEventListener('touchmove', handleTouchMove);
    backdrop?.removeEventListener('touchmove', preventDocumentGesture);
    document.removeEventListener('touchmove', handleDocumentTouchMove);
  };
}

function getDisplayModeLabel() {
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  return isStandalone ? 'Aplicación instalada' : 'Sistema web';
}

function getCurrentUserLabel() {
  const user = auth.currentUser;
  return user?.email || 'Sesión no identificada';
}

function getAdminSystemInfoHtml() {
  return `
    <p>
      <strong>${getSystemName()}</strong> es el panel administrativo para control de reservas, usuarios, mensualidades, asistencia y reportes de la academia.
    </p>

    <div class="app-modal-meta">
      <div class="app-modal-meta__row">
        <span class="app-modal-meta__label">Sistema</span>
        <span class="app-modal-meta__value">${getSystemName()}</span>
      </div>

      <div class="app-modal-meta__row">
        <span class="app-modal-meta__label">Versión</span>
        <span class="app-modal-meta__value">${SYSTEM_VERSION}</span>
      </div>

      <div class="app-modal-meta__row">
        <span class="app-modal-meta__label">Actualización</span>
        <span class="app-modal-meta__value">${SYSTEM_LAST_UPDATE}</span>
      </div>

      <div class="app-modal-meta__row">
        <span class="app-modal-meta__label">Modo</span>
        <span class="app-modal-meta__value">${getDisplayModeLabel()}</span>
      </div>

      <div class="app-modal-meta__row">
        <span class="app-modal-meta__label">Administrador</span>
        <span class="app-modal-meta__value">${getCurrentUserLabel()}</span>
      </div>
    </div>

    <div class="app-modal-section">
      <h3>Módulos disponibles</h3>
      <ul class="app-modal-list">
        <li>Calendario mensual de reservas.</li>
        <li>Gestión de usuarios y estados.</li>
        <li>Control de mensualidades, sedes y pagos.</li>
        <li>Reportes de asistencia y exportaciones.</li>
        <li>Configuración de horarios, roles y métricas.</li>
      </ul>
    </div>
  `;
}

async function clearBrowserCaches() {
  if (!('caches' in window)) return;

  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
}

async function unregisterServiceWorkers() {
  if (!('serviceWorker' in navigator)) return;

  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));
}

async function notifyServiceWorkerClearCaches() {
  if (!navigator.serviceWorker?.controller) return;

  try {
    navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_ALL_CACHES' });
  } catch {
    // Best-effort.
  }
}

function reloadWithCacheBuster() {
  const url = new URL(window.location.href);
  url.searchParams.set('refresh', String(Date.now()));
  window.location.replace(url.toString());
}

async function forceAdminHardReset() {
  if (typeof window.forceHardReset === 'function') {
    window.forceHardReset();
    return;
  }

  await notifyServiceWorkerClearCaches();
  await clearBrowserCaches();
  await unregisterServiceWorkers();

  reloadWithCacheBuster();
}

function runAfterSheetClose(closeSheet, callback) {
  closeSheet();
  window.setTimeout(callback, 190);
}

export function renderAdminMoreSheet() {
  return `
    <div id="adminMoreBackdrop" class="admin-more-backdrop" aria-hidden="true"></div>

    <section
      id="adminMoreSheet"
      class="admin-more-sheet"
      role="dialog"
      aria-modal="true"
      aria-hidden="true"
      aria-label="Más opciones admin"
    >
      <div class="admin-more-sheet__handle"></div>

      <div class="admin-more-sheet__header">
        <div>
          <p class="admin-more-sheet__eyebrow">Panel administrativo</p>
          <h2>Más opciones</h2>
        </div>

        <button
          id="adminMoreClose"
          class="admin-more-sheet__close"
          type="button"
          aria-label="Cerrar"
        >
          <i class="bi bi-x-lg"></i>
        </button>
      </div>

      <div class="admin-more-sheet__list">
        <button id="adminSystemInfoBtn" class="admin-more-card" type="button">
          <span class="admin-more-card__icon"><i class="bi bi-info-circle"></i></span>
          <span class="admin-more-card__content">
            <strong>Información del sistema</strong>
            <small>Versión, actualización y estado del panel.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>



        <a href="${appUrl('/pages/admin/admin-branding.html')}" class="admin-more-card">
          <span class="admin-more-card__icon"><i class="bi bi-palette-fill"></i></span>
          <span class="admin-more-card__content">
            <strong>Ajustes de academia</strong>
            <small>Logo, colores, tema y datos de pago.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </a>

        <a href="${appUrl('/pages/admin/admin-memberships.html')}" class="admin-more-card">
          <span class="admin-more-card__icon"><i class="bi bi-wallet2"></i></span>
          <span class="admin-more-card__content">
            <strong>Membresías</strong>
            <small>Asignar sede, plan y monto mensual.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </a>

        <a href="${appUrl('/pages/admin/admin-roles.html')}" class="admin-more-card">
          <span class="admin-more-card__icon"><i class="bi bi-person-rolodex"></i></span>
          <span class="admin-more-card__content">
            <strong>Roles</strong>
            <small>Administrar permisos y accesos.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </a>

        <a href="${appUrl('/pages/admin/admin-reportes.html')}" class="admin-more-card">
          <span class="admin-more-card__icon"><i class="bi bi-file-earmark-text-fill"></i></span>
          <span class="admin-more-card__content">
            <strong>Reportes</strong>
            <small>Ver y exportar reportes del sistema.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </a>

        <a href="${appUrl('/pages/admin/admin-metrics.html')}" class="admin-more-card">
          <span class="admin-more-card__icon"><i class="bi bi-pie-chart-fill"></i></span>
          <span class="admin-more-card__content">
            <strong>Métricas</strong>
            <small>Indicadores y estado operativo.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </a>

        <a href="${appUrl('/pages/admin/admin-calendario.html')}" class="admin-more-card">
          <span class="admin-more-card__icon"><i class="bi bi-calendar-event-fill"></i></span>
          <span class="admin-more-card__content">
            <strong>Configurar calendario</strong>
            <small>Horarios, excepciones y días especiales.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </a>

        <button id="adminForceUpdateBtn" class="admin-more-card" type="button">
          <span class="admin-more-card__icon"><i class="bi bi-arrow-repeat"></i></span>
          <span class="admin-more-card__content">
            <strong>Forzar actualización</strong>
            <small>Limpiar caché y cargar la última versión.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>

        <button id="adminLogoutBtn" class="admin-more-card admin-more-card--danger" type="button">
          <span class="admin-more-card__icon"><i class="bi bi-box-arrow-right"></i></span>
          <span class="admin-more-card__content">
            <strong>Cerrar sesión</strong>
            <small>Finalizar la sesión en este dispositivo.</small>
          </span>
          <span class="admin-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>
      </div>
    </section>
  `;
}

export function bindAdminMoreSheetActions() {
  const moreBtn = document.getElementById('adminMoreBtn');
  const moreSheet = document.getElementById('adminMoreSheet');
  const moreBackdrop = document.getElementById('adminMoreBackdrop');
  const closeBtn = document.getElementById('adminMoreClose');
  const logoutBtn = document.getElementById('adminLogoutBtn');
  const forceUpdateBtn = document.getElementById('adminForceUpdateBtn');
  const systemInfoBtn = document.getElementById('adminSystemInfoBtn');
  const bottomNav = document.querySelector('.admin-bottom-nav');

  if (!moreBtn || !moreSheet || !moreBackdrop) return;

  let removeSheetScrollGuard = null;

  function openSheet() {
    moreSheet.classList.add('active');
    moreBackdrop.classList.add('active');
    moreSheet.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    moreBtn.setAttribute('aria-expanded', 'true');
    bottomNav?.classList.add('is-sheet-open');
    lockBodyScroll();
    removeSheetScrollGuard?.();
    removeSheetScrollGuard = createSheetScrollGuard(moreSheet, moreBackdrop);
  }

  function closeSheet() {
    const active = document.activeElement;

    if (active instanceof HTMLElement && moreSheet.contains(active)) {
      try {
        moreBtn.focus({ preventScroll: true });
      } catch {
        active.blur();
      }
    }

    moreSheet.classList.remove('active');
    moreBackdrop.classList.remove('active');
    moreSheet.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    moreBtn.setAttribute('aria-expanded', 'false');
    bottomNav?.classList.remove('is-sheet-open');
    removeSheetScrollGuard?.();
    removeSheetScrollGuard = null;
    unlockBodyScroll();
    window.dispatchEvent(new CustomEvent('academix:more-sheet-close', { detail: { scope: 'admin' } }));
  }

  moreBtn.addEventListener('click', (event) => {
    event.preventDefault();

    const isOpen = moreSheet.classList.contains('active');

    if (isOpen) {
      closeSheet();
    } else {
      openSheet();
    }
  });

  closeBtn?.addEventListener('click', closeSheet);
  moreBackdrop.addEventListener('click', closeSheet);

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && moreSheet.classList.contains('active')) {
      closeSheet();
    }
  });

  moreSheet.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (link) closeSheet();
  });

  systemInfoBtn?.addEventListener('click', () => {
    runAfterSheetClose(closeSheet, () => {
      infoDialog({
        title: 'Información del sistema',
        message: getAdminSystemInfoHtml(),
        okText: 'Entendido',
        variant: 'info'
      });
    });
  });

  forceUpdateBtn?.addEventListener('click', () => {
    runAfterSheetClose(closeSheet, async () => {
      const accepted = await confirmDialog({
        title: 'Forzar actualización',
        message: `
          <p>Esta acción limpiará la caché local e intentará cargar la versión más reciente del panel administrativo.</p>
          <p>Úsala si notas datos viejos, errores visuales o cambios que no aparecen.</p>
        `,
        confirmText: 'Actualizar',
        cancelText: 'Volver',
        variant: 'warning'
      });

      if (!accepted) return;

      try {
        await forceAdminHardReset();
      } catch (error) {
        console.error('[admin-more-sheet] hard reset failed:', error);

        infoDialog({
          title: 'No se pudo actualizar',
          message: `
            <p>No se pudo limpiar la caché automáticamente.</p>
            <p>Cierra y vuelve a abrir la app. Si el problema continúa, limpia los datos del sitio desde el navegador.</p>
          `,
          okText: 'Entendido',
          variant: 'danger'
        });
      }
    });
  });

  logoutBtn?.addEventListener('click', async () => {
    runAfterSheetClose(closeSheet, async () => {
      const accepted = await confirmDialog({
        title: 'Cerrar sesión',
        message: `
          <p>Vas a cerrar la sesión administrativa actual en este dispositivo.</p>
          <p>Los listeners activos del panel se cerrarán antes de salir.</p>
        `,
        confirmText: 'Cerrar sesión',
        cancelText: 'Volver',
        variant: 'danger'
      });

      if (!accepted) return;

      try {
        window.dispatchEvent(new CustomEvent('app:before-signout'));

        await signOut(auth);

        setTimeout(() => {
          location.href = appUrl('/index.html');
        }, 200);
      } catch (error) {
        console.error('[admin-more-sheet] Error al cerrar sesión:', error);

        infoDialog({
          title: 'No se pudo cerrar sesión',
          message: 'Ocurrió un problema al intentar cerrar la sesión. Inténtalo nuevamente.',
          okText: 'Entendido',
          variant: 'danger'
        });
      }
    });
  });
}