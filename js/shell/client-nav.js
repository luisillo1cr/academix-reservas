// ./js/shell/client-nav.js

import { appUrl } from '../app-version.js';

/**
 * Renderiza el bottom nav reutilizable del cliente.
 * La tab activa se controla con el parámetro activeTab.
 */
export function renderClientNav(activeTab = 'dashboard') {
  return `
    <nav class="client-bottom-nav client-bottom-nav--4" aria-label="Navegación principal cliente">
      <a
        href="${appUrl('/pages/client/client-dashboard.html')}"
        class="client-bottom-nav__item ${activeTab === 'dashboard' ? 'is-active' : ''}"
        ${activeTab === 'dashboard' ? 'aria-current="page"' : ''}
      >
        <i class="bi bi-calendar3"></i>
        <span>Calendario</span>
      </a>

      <a
        href="${appUrl('/pages/client/client-pagos.html')}"
        class="client-bottom-nav__item ${activeTab === 'pagos' ? 'is-active' : ''}"
        ${activeTab === 'pagos' ? 'aria-current="page"' : ''}
      >
        <i class="bi bi-receipt"></i>
        <span>Pagos</span>
      </a>

      <a
        href="${appUrl('/pages/client/client-profile.html')}"
        class="client-bottom-nav__item ${activeTab === 'perfil' ? 'is-active' : ''}"
        ${activeTab === 'perfil' ? 'aria-current="page"' : ''}
      >
        <i class="bi bi-person-circle"></i>
        <span>Perfil</span>
      </a>

      <button
        id="clientMoreBtn"
        class="client-bottom-nav__item client-bottom-nav__button"
        type="button"
        aria-expanded="false"
      >
        <i class="bi bi-three-dots"></i>
        <span>Más</span>
      </button>
    </nav>
  `;
}
