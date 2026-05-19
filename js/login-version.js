// ./js/login-version.js
// Muestra la versión del sistema en el login.

import { APP_VERSION_LABEL } from './app-version.js';

const VERSION_LABEL_ID = 'appVersionLabel';

function renderAppVersion() {
  const label = document.getElementById(VERSION_LABEL_ID);
  if (!label) return;

  label.textContent = APP_VERSION_LABEL;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', renderAppVersion, { once: true });
} else {
  renderAppVersion();
}