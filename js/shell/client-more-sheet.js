// ./js/shell/client-more-sheet.js
import { APP_VERSION, APP_LAST_UPDATE, appUrl } from '../app-version.js';
import { auth } from '../firebase-config.js';
import { signOut } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { infoDialog, confirmDialog } from '../modal-utils.js';
import { getCachedAcademySettings } from '../config/branding-service.js';


const SYSTEM_VERSION = APP_VERSION;
const SYSTEM_LAST_UPDATE = APP_LAST_UPDATE;

function getSystemName() {
  return getCachedAcademySettings()?.systemName || 'Academix Reservas';
}

function getAcademyName() {
  return getCachedAcademySettings()?.academyName || 'la academia';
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

function getSystemInfoHtml() {
  return `
    <p>
      <strong>${getSystemName()}</strong> es el sistema privado de reservas, pagos y gestión de asistencia utilizado por la academia.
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
        <span class="app-modal-meta__label">Usuario</span>
        <span class="app-modal-meta__value">${getCurrentUserLabel()}</span>
      </div>
    </div>

    <div class="app-modal-section">
      <h3>Funciones principales</h3>
      <ul class="app-modal-list">
        <li>Consulta de fechas y clases disponibles.</li>
        <li>Reserva y cancelación de cupos según disponibilidad.</li>
        <li>Envío de comprobantes de pago para revisión administrativa.</li>
        <li>Consulta básica del perfil, membresía y estado de cuenta.</li>
      </ul>
    </div>
  `;
}

function getTermsHtml() {
  return `
    <p>
      Estos términos establecen las condiciones básicas de uso del sistema de reservas de ${getAcademyName()}.
      Al utilizar la aplicación, el usuario acepta usarla de forma responsable y conforme a las reglas internas de ${getAcademyName()}.
    </p>

    <div class="app-modal-section">
      <h3>Reservas y asistencia</h3>
      <ul class="app-modal-list">
        <li>Las reservas están sujetas a cupos disponibles, horarios activos y configuración vigente del calendario.</li>
        <li>La academia puede modificar horarios, fechas especiales o disponibilidad por motivos administrativos, operativos o de fuerza mayor.</li>
        <li>El usuario debe cancelar una reserva cuando no pueda asistir, para liberar el cupo a otra persona.</li>
        <li>Reservar un cupo no exime al usuario del cumplimiento de las normas internas de la academia.</li>
      </ul>
    </div>

    <div class="app-modal-section">
      <h3>Mensualidades y pagos</h3>
      <ul class="app-modal-list">
        <li>Para reservar clases, la membresía debe estar activa o autorizada por la administración.</li>
        <li>El envío de un comprobante no confirma automáticamente el pago; la administración debe revisarlo y validarlo.</li>
        <li>Los comprobantes deben corresponder al monto, mes y usuario indicados.</li>
        <li>En caso de inconsistencias, la academia puede solicitar información adicional antes de activar o renovar la membresía.</li>
      </ul>
    </div>

    <div class="app-modal-section">
      <h3>Uso del sistema y datos</h3>
      <ul class="app-modal-list">
        <li>El usuario es responsable de mantener actualizada su información personal básica.</li>
        <li>Los datos registrados se utilizan para control de reservas, asistencia, membresías, pagos y comunicación administrativa.</li>
        <li>No se debe compartir el acceso personal con terceros ni utilizar el sistema para registrar información falsa.</li>
        <li>La academia puede suspender el acceso si detecta uso indebido, errores graves de información o incumplimiento de normas.</li>
      </ul>
    </div>

    <p>
      Estos términos pueden actualizarse conforme evolucione el sistema o cambien los procesos administrativos de la academia.
    </p>
  `;
}

function getHelpHtml() {
  return `
    <p>
      La sección de soporte se integrará próximamente con el sistema de tickets de Moonforge Digital.
    </p>

    <div class="app-modal-section">
      <h3>Mientras tanto</h3>
      <ul class="app-modal-list">
        <li>Si la agenda no carga correctamente, utiliza la opción <strong>Forzar actualización</strong>.</li>
        <li>Si tienes problemas con pagos o membresía, contacta a la administración de la academia.</li>
        <li>Si la app no se actualiza, limpia caché desde esta misma sección y vuelve a ingresar.</li>
      </ul>
    </div>
  `;
}

function getIOSInstallHtml() {
  return `
    <p>Para instalar la app en iPhone o iPad:</p>

    <div class="app-modal-section">
      <h3>Pasos</h3>
      <ul class="app-modal-list">
        <li>Abre esta página desde Safari.</li>
        <li>Toca el botón <strong>Compartir</strong>.</li>
        <li>Selecciona <strong>Añadir a pantalla de inicio</strong>.</li>
        <li>Confirma el nombre de la app y toca <strong>Añadir</strong>.</li>
      </ul>
    </div>
  `;
}

function runAfterSheetClose(closeMoreSheet, callback) {
  closeMoreSheet();
  window.setTimeout(callback, 190);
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

async function forceClientHardReset() {
  if (typeof window.forceHardReset === 'function') {
    window.forceHardReset();
    return;
  }

  await notifyServiceWorkerClearCaches();
  await clearBrowserCaches();
  await unregisterServiceWorkers();

  reloadWithCacheBuster();
}

export function renderClientMoreSheet() {
  return `
    <div id="clientMoreBackdrop" class="client-more-backdrop" aria-hidden="true"></div>

    <section
      id="clientMoreSheet"
      class="client-more-sheet"
      role="dialog"
      aria-modal="true"
      aria-hidden="true"
      aria-label="Más opciones"
    >
      <div class="client-more-sheet__handle"></div>

      <div class="client-more-sheet__header">
        <div>
          <p class="client-more-sheet__eyebrow">${getSystemName()}</p>
          <h2>Más</h2>
        </div>

        <button
          id="clientMoreClose"
          class="client-more-sheet__close"
          type="button"
          aria-label="Cerrar"
        >
          <i class="bi bi-x-lg"></i>
        </button>
      </div>

      <div class="client-more-sheet__list">
        <button id="clientNavSystemInfo" class="client-more-card" type="button">
          <span class="client-more-card__icon"><i class="bi bi-info-circle"></i></span>
          <span class="client-more-card__content">
            <strong>Información del sistema</strong>
            <small>Versión, actualización y estado de la app.</small>
          </span>
          <span class="client-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>

        <button id="clientNavTerms" class="client-more-card" type="button">
          <span class="client-more-card__icon"><i class="bi bi-shield-check"></i></span>
          <span class="client-more-card__content">
            <strong>Términos y condiciones</strong>
            <small>Normas básicas de uso, reservas y pagos.</small>
          </span>
          <span class="client-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>

        <button id="clientNavHelp" class="client-more-card" type="button">
          <span class="client-more-card__icon"><i class="bi bi-question-circle"></i></span>
          <span class="client-more-card__content">
            <strong>Ayuda</strong>
            <small>Soporte y asistencia técnica.</small>
          </span>
          <span class="client-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>

        <button id="clientNavInstall" class="client-more-card" type="button">
          <span class="client-more-card__icon"><i class="bi bi-download"></i></span>
          <span class="client-more-card__content">
            <strong>Instalar app</strong>
            <small>Agregar la app a tu pantalla de inicio.</small>
          </span>
          <span class="client-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>

        <button id="clientNavInstallIOS" class="client-more-card" type="button">
          <span class="client-more-card__icon"><i class="bi bi-apple"></i></span>
          <span class="client-more-card__content">
            <strong>¿iPhone?</strong>
            <small>Ver cómo instalar la app en iOS.</small>
          </span>
          <span class="client-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>

        <button id="clientNavHardReset" class="client-more-card" type="button">
          <span class="client-more-card__icon"><i class="bi bi-arrow-repeat"></i></span>
          <span class="client-more-card__content">
            <strong>Forzar actualización</strong>
            <small>Limpiar caché y cargar la versión más reciente.</small>
          </span>
          <span class="client-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>

        <button id="clientNavLogout" class="client-more-card client-more-card--danger" type="button">
          <span class="client-more-card__icon"><i class="bi bi-box-arrow-right"></i></span>
          <span class="client-more-card__content">
            <strong>Cerrar sesión</strong>
            <small>Finalizar la sesión en este dispositivo.</small>
          </span>
          <span class="client-more-card__arrow"><i class="bi bi-chevron-right"></i></span>
        </button>
      </div>
    </section>
  `;
}

export function bindClientMoreSheetActions() {
  const moreBtn = document.getElementById('clientMoreBtn');
  const moreSheet = document.getElementById('clientMoreSheet');
  const moreBackdrop = document.getElementById('clientMoreBackdrop');
  const closeBtn = document.getElementById('clientMoreClose');
  const bottomNav = document.querySelector('.client-bottom-nav');

  const navSystemInfo = document.getElementById('clientNavSystemInfo');
  const navTerms = document.getElementById('clientNavTerms');
  const navHelp = document.getElementById('clientNavHelp');
  const navInstall = document.getElementById('clientNavInstall');
  const navInstallIOS = document.getElementById('clientNavInstallIOS');
  const navHardReset = document.getElementById('clientNavHardReset');
  const navLogout = document.getElementById('clientNavLogout');

  if (!moreBtn || !moreSheet || !moreBackdrop) return;

  let removeSheetScrollGuard = null;

  function openMoreSheet() {
    moreSheet.classList.add('active');
    moreBackdrop.classList.add('active');
    moreSheet.setAttribute('aria-hidden', 'false');
    moreBtn.setAttribute('aria-expanded', 'true');
    bottomNav?.classList.add('is-sheet-open');
    lockBodyScroll();
    removeSheetScrollGuard?.();
    removeSheetScrollGuard = createSheetScrollGuard(moreSheet, moreBackdrop);
  }

  function closeMoreSheet() {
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
    moreBtn.setAttribute('aria-expanded', 'false');
    bottomNav?.classList.remove('is-sheet-open');
    removeSheetScrollGuard?.();
    removeSheetScrollGuard = null;
    unlockBodyScroll();
    window.dispatchEvent(new CustomEvent('academix:more-sheet-close', { detail: { scope: 'client' } }));
  }

  moreBtn.addEventListener('click', (event) => {
    event.preventDefault();

    if (moreSheet.classList.contains('active')) {
      closeMoreSheet();
    } else {
      openMoreSheet();
    }
  });

  closeBtn?.addEventListener('click', closeMoreSheet);
  moreBackdrop.addEventListener('click', closeMoreSheet);

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && moreSheet.classList.contains('active')) {
      closeMoreSheet();
    }
  });

  navSystemInfo?.addEventListener('click', () => {
    runAfterSheetClose(closeMoreSheet, () => {
      infoDialog({
        title: 'Información del sistema',
        message: getSystemInfoHtml(),
        okText: 'Entendido',
        variant: 'info'
      });
    });
  });

  navTerms?.addEventListener('click', () => {
    runAfterSheetClose(closeMoreSheet, () => {
      infoDialog({
        title: 'Términos y condiciones',
        message: getTermsHtml(),
        okText: 'Acepto',
        variant: 'warning'
      });
    });
  });

  navHelp?.addEventListener('click', () => {
    runAfterSheetClose(closeMoreSheet, () => {
      infoDialog({
        title: 'Ayuda',
        message: getHelpHtml(),
        okText: 'Entendido',
        variant: 'info'
      });
    });
  });

  navInstall?.addEventListener('click', (event) => {
    event.preventDefault();

    runAfterSheetClose(closeMoreSheet, () => {
      let handled = false;

      try {
        if (typeof window.tryPWAInstall === 'function') {
          window.tryPWAInstall();
          handled = true;
        }
      } catch {
        handled = false;
      }

      if (!handled) {
        infoDialog({
          title: 'Instalación no disponible',
          message: `
            <p>La instalación automática no está disponible en este momento.</p>
            <div class="app-modal-section">
              <h3>Alternativa</h3>
              <ul class="app-modal-list">
                <li>En Android, abre el menú del navegador y busca <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>.</li>
                <li>En iPhone, usa la opción <strong>Compartir → Añadir a pantalla de inicio</strong>.</li>
              </ul>
            </div>
          `,
          okText: 'Entendido',
          variant: 'warning'
        });
      }
    });
  });

  navInstallIOS?.addEventListener('click', (event) => {
    event.preventDefault();

    runAfterSheetClose(closeMoreSheet, () => {
      infoDialog({
        title: 'Instalar en iPhone',
        message: getIOSInstallHtml(),
        okText: 'Entendido',
        variant: 'info'
      });
    });
  });

  navHardReset?.addEventListener('click', (event) => {
    event.preventDefault();

    runAfterSheetClose(closeMoreSheet, async () => {
      const accepted = await confirmDialog({
        title: 'Forzar actualización',
        message: `
          <p>Esta acción limpiará la caché local e intentará cargar la versión más reciente del sistema.</p>
          <p>Úsala si notas datos viejos, errores visuales o cambios que no aparecen.</p>
        `,
        confirmText: 'Actualizar',
        cancelText: 'Volver',
        variant: 'warning'
      });

      if (!accepted) return;

      try {
        await forceClientHardReset();
      } catch (error) {
        console.error('[client-more-sheet] hard reset failed:', error);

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

  navLogout?.addEventListener('click', (event) => {
    event.preventDefault();

    runAfterSheetClose(closeMoreSheet, async () => {
      const accepted = await confirmDialog({
        title: 'Cerrar sesión',
        message: `
          <p>Vas a cerrar la sesión actual en este dispositivo.</p>
          <p>Para volver a ingresar necesitarás tu correo y contraseña.</p>
        `,
        confirmText: 'Cerrar sesión',
        cancelText: 'Volver',
        variant: 'danger'
      });

      if (!accepted) return;

      try {
        await signOut(auth);
        location.href = appUrl('/index.html');
      } catch (error) {
        console.error(error);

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