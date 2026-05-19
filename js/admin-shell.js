// ./js/admin-shell.js

import { renderAdminNav } from './shell/admin-nav.js';
import { renderAdminMoreSheet, bindAdminMoreSheetActions } from './shell/admin-more-sheet.js';

function initAdminShell() {
  const activeTab = document.body.dataset.adminTab || 'dashboard';
  const shellMount = document.getElementById('adminShellMount');

  if (!shellMount) return;

  shellMount.innerHTML = `
    ${renderAdminNav(activeTab)}
    ${renderAdminMoreSheet()}
  `;

  bindAdminMoreSheetActions();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminShell, { once: true });
} else {
  initAdminShell();
}