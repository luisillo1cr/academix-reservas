// ./js/config/branding-boot.js
// Aplica branding por defecto inmediatamente y luego lo sincroniza desde Firestore.

import { applyAcademyBranding, loadAcademySettings } from './branding-service.js';

function bootBranding() {
  applyAcademyBranding();
  loadAcademySettings().then(applyAcademyBranding).catch(() => {
    // El servicio ya hace fallback; no bloqueamos la UI.
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootBranding, { once: true });
} else {
  bootBranding();
}
