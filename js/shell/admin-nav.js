// ./js/shell/admin-nav.js

import { appUrl } from '../app-version.js';

export function renderAdminNav(activeTab = 'dashboard') {
  const isActive = (key) => activeTab === key ? 'is-active' : '';
  const isCurrent = (key) => activeTab === key ? 'aria-current="page"' : '';

  return `
    <nav class="admin-bottom-nav" aria-label="Navegación principal admin">
      <a
        href="${appUrl('/pages/admin/admin-dashboard.html')}"
        class="admin-bottom-nav__item ${isActive('dashboard')}"
        ${isCurrent('dashboard')}
      >
        <i class="bi bi-calendar3"></i>
        <span>Calendario</span>
      </a>

      <a
        href="${appUrl('/pages/admin/admin-usuarios.html')}"
        class="admin-bottom-nav__item ${isActive('usuarios')}"
        ${isCurrent('usuarios')}
      >
        <i class="bi bi-people-fill"></i>
        <span>Usuarios</span>
      </a>

      <a
        href="${appUrl('/pages/admin/admin-mensualidades.html')}"
        class="admin-bottom-nav__item ${isActive('mensualidades')}"
        ${isCurrent('mensualidades')}
      >
        <i class="bi bi-cash-coin"></i>
        <span>Mensualidades</span>
      </a>

      <button
        id="adminMoreBtn"
        class="admin-bottom-nav__item admin-bottom-nav__button ${isActive('more')}"
        type="button"
        aria-expanded="false"
        ${isCurrent('more')}
      >
        <i class="bi bi-three-dots"></i>
        <span>Más</span>
      </button>
    </nav>
  `;
}
