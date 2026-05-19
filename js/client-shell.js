// ./js/client-shell.js
import { renderClientNav } from './shell/client-nav.js';
import { renderClientMoreSheet, bindClientMoreSheetActions } from './shell/client-more-sheet.js';

/**
 * Inicializa la shell reutilizable del cliente.
 * Cada página define su tab activa con data-client-tab en <body>.
 */
function initClientShell() {
  const activeTab = document.body.dataset.clientTab || 'dashboard';
  const shellMount = document.getElementById('clientShellMount');

  if (!shellMount) return;

  shellMount.innerHTML = `
    ${renderClientNav(activeTab)}
    ${renderClientMoreSheet()}
  `;

  bindClientMoreSheetActions();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initClientShell, { once: true });
} else {
  initClientShell();
}