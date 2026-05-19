// ./js/modal-utils.js
/**
 * Sistema global de modales premium para Academix Reservas.
 * No depende de Bootstrap ni de markup preexistente.
 *
 * API:
 * - confirmDialog({ title, message, confirmText, cancelText, variant })
 * - infoDialog({ title, message, okText, variant })
 */

const MODAL_ID = 'appPremiumModal';
const BODY_OPEN_CLASS = 'app-modal-open';
const BACKGROUND_LOCKED_CLASS = 'app-modal-background-locked';

const VARIANT_CONFIG = {
  info: {
    icon: 'bi-info-circle',
    eyebrow: 'Información'
  },
  success: {
    icon: 'bi-check-circle',
    eyebrow: 'Confirmación'
  },
  warning: {
    icon: 'bi-exclamation-triangle',
    eyebrow: 'Atención'
  },
  danger: {
    icon: 'bi-exclamation-octagon',
    eyebrow: 'Acción importante'
  }
};

let modalEl = null;
let activeCleanup = null;
let previousFocus = null;
let bodyScrollY = 0;
let lockedBackgroundNodes = [];

function getVariantConfig(variant = 'info') {
  return VARIANT_CONFIG[variant] || VARIANT_CONFIG.info;
}

function ensureModal() {
  if (modalEl) return modalEl;

  modalEl = document.getElementById(MODAL_ID);

  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = MODAL_ID;
    modalEl.className = 'app-modal';
    modalEl.setAttribute('aria-hidden', 'true');
    modalEl.setAttribute('data-variant', 'info');

    modalEl.innerHTML = `
      <div class="app-modal__backdrop" data-modal-close></div>

      <section
        class="app-modal__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="appPremiumModalTitle"
        aria-describedby="appPremiumModalMessage"
      >
        <div class="app-modal__handle"></div>

        <header class="app-modal__header">
          <div class="app-modal__icon" data-role="icon">
            <i class="bi bi-info-circle"></i>
          </div>

          <div class="app-modal__title-area">
            <p class="app-modal__eyebrow" data-role="eyebrow">Información</p>
            <h2 id="appPremiumModalTitle" class="app-modal__title" data-role="title">Información</h2>
          </div>

          <button class="app-modal__close" type="button" aria-label="Cerrar" data-role="close">
            <i class="bi bi-x-lg"></i>
          </button>
        </header>

        <div class="app-modal__body">
          <div id="appPremiumModalMessage" class="app-modal__message" data-role="message"></div>
        </div>

        <footer class="app-modal__footer">
          <button class="app-modal__button app-modal__button--neutral" type="button" data-role="cancel">
            Cancelar
          </button>
          <button class="app-modal__button app-modal__button--primary" type="button" data-role="confirm">
            Entendido
          </button>
        </footer>
      </section>
    `;

    document.body.appendChild(modalEl);
  }

  return modalEl;
}

function getElements() {
  const root = ensureModal();

  return {
    root,
    dialog: root.querySelector('.app-modal__dialog'),
    icon: root.querySelector('[data-role="icon"] i'),
    eyebrow: root.querySelector('[data-role="eyebrow"]'),
    title: root.querySelector('[data-role="title"]'),
    message: root.querySelector('[data-role="message"]'),
    close: root.querySelector('[data-role="close"]'),
    cancel: root.querySelector('[data-role="cancel"]'),
    confirm: root.querySelector('[data-role="confirm"]'),
    backdrop: root.querySelector('[data-modal-close]')
  };
}

function getBackgroundNodes(root) {
  return Array.from(document.body.children).filter((node) => {
    if (!(node instanceof HTMLElement)) return false;
    if (node === root) return false;
    if (node.id === MODAL_ID) return false;
    if (node.tagName === 'SCRIPT') return false;
    return true;
  });
}

function lockBackground(root) {
  bodyScrollY = window.scrollY || 0;

  document.body.classList.add(BODY_OPEN_CLASS);
  document.body.style.position = 'fixed';
  document.body.style.top = `-${bodyScrollY}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';

  lockedBackgroundNodes = getBackgroundNodes(root).map((node) => ({
    node,
    hadInert: node.hasAttribute('inert'),
    previousAriaHidden: node.getAttribute('aria-hidden'),
    hadAriaHidden: node.hasAttribute('aria-hidden')
  }));

  lockedBackgroundNodes.forEach(({ node }) => {
    node.classList.add(BACKGROUND_LOCKED_CLASS);
    node.setAttribute('inert', '');
    node.setAttribute('aria-hidden', 'true');
  });
}

function unlockBackground() {
  lockedBackgroundNodes.forEach(({ node, hadInert, hadAriaHidden, previousAriaHidden }) => {
    node.classList.remove(BACKGROUND_LOCKED_CLASS);

    if (!hadInert) {
      node.removeAttribute('inert');
    }

    if (hadAriaHidden) {
      node.setAttribute('aria-hidden', previousAriaHidden || 'true');
    } else {
      node.removeAttribute('aria-hidden');
    }
  });

  lockedBackgroundNodes = [];

  document.body.classList.remove(BODY_OPEN_CLASS);
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.width = '';

  window.scrollTo(0, bodyScrollY);
}

function setButtonVariant(button, variant) {
  button.classList.remove(
    'app-modal__button--primary',
    'app-modal__button--success',
    'app-modal__button--danger',
    'app-modal__button--neutral'
  );

  if (variant === 'success') {
    button.classList.add('app-modal__button--success');
    return;
  }

  if (variant === 'danger') {
    button.classList.add('app-modal__button--danger');
    return;
  }

  if (variant === 'warning' || variant === 'info') {
    button.classList.add('app-modal__button--primary');
    return;
  }

  button.classList.add('app-modal__button--primary');
}

function normalizeMessage(message) {
  if (message === null || message === undefined) return '';
  return String(message);
}

function restoreFocus(root) {
  const active = document.activeElement;

  if (active instanceof HTMLElement && root.contains(active)) {
    active.blur();
  }

  if (
    previousFocus instanceof HTMLElement &&
    document.body.contains(previousFocus) &&
    !root.contains(previousFocus)
  ) {
    try {
      previousFocus.focus({ preventScroll: true });
      return;
    } catch {
      // Best-effort. Si no se puede enfocar, se continúa.
    }
  }

  if (!document.body.hasAttribute('tabindex')) {
    document.body.setAttribute('tabindex', '-1');
  }

  try {
    document.body.focus({ preventScroll: true });
  } catch {
    // Best-effort.
  }
}

function openModal({
  title = 'Información',
  message = '',
  confirmText = 'Entendido',
  cancelText = 'Cancelar',
  variant = 'info',
  showCancel = false,
  closeOnBackdrop = true
} = {}) {
  const els = getElements();
  const config = getVariantConfig(variant);

  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }

  previousFocus = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;

  els.root.setAttribute('data-variant', variant);
  els.eyebrow.textContent = config.eyebrow;
  els.title.textContent = title;
  els.message.innerHTML = normalizeMessage(message);
  els.icon.className = `bi ${config.icon}`;

  els.confirm.textContent = confirmText;
  els.cancel.textContent = cancelText;

  setButtonVariant(els.confirm, variant);
  els.cancel.classList.add('app-modal__button--neutral');

  if (showCancel) {
    els.cancel.classList.remove('is-hidden');
  } else {
    els.cancel.classList.add('is-hidden');
  }

  lockBackground(els.root);
  els.root.setAttribute('aria-hidden', 'false');

  requestAnimationFrame(() => {
    els.root.classList.add('is-open');
    els.confirm.focus({ preventScroll: true });
  });

  return new Promise((resolve) => {
    let settled = false;

    function finish(value) {
      if (settled) return;
      settled = true;

      els.root.classList.remove('is-open');

      window.setTimeout(() => {
        els.root.setAttribute('aria-hidden', 'true');
        unlockBackground();
        restoreFocus(els.root);
      }, 180);

      cleanup();
      resolve(value);
    }

    function onConfirm() {
      finish(true);
    }

    function onCancel() {
      finish(false);
    }

    function onBackdrop() {
      if (closeOnBackdrop) finish(false);
    }

    function onKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      }
    }

    function cleanup() {
      els.confirm.removeEventListener('click', onConfirm);
      els.cancel.removeEventListener('click', onCancel);
      els.close.removeEventListener('click', onCancel);
      els.backdrop.removeEventListener('click', onBackdrop);
      window.removeEventListener('keydown', onKeydown);
      activeCleanup = null;
    }

    activeCleanup = cleanup;

    els.confirm.addEventListener('click', onConfirm);
    els.cancel.addEventListener('click', onCancel);
    els.close.addEventListener('click', onCancel);
    els.backdrop.addEventListener('click', onBackdrop);
    window.addEventListener('keydown', onKeydown);
  });
}

export function confirmDialog({
  title = 'Confirmar',
  message = '¿Desea continuar?',
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  variant = 'danger'
} = {}) {
  return openModal({
    title,
    message,
    confirmText,
    cancelText,
    variant,
    showCancel: true,
    closeOnBackdrop: true
  });
}

export async function infoDialog({
  title = 'Información',
  message = '',
  okText = 'Entendido',
  variant = 'info'
} = {}) {
  await openModal({
    title,
    message,
    confirmText: okText,
    cancelText: 'Cancelar',
    variant,
    showCancel: false,
    closeOnBackdrop: true
  });
}
