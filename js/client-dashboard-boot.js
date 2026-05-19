// ./js/client-dashboard-boot.js

import { appUrl } from './app-version.js';
import { enforceClientPageAccess } from './client-access-guard.js';

/**
 * Boot de la vista cliente.
 * Aplica el guard antes de cargar la agenda visual del dashboard.
 */
const context = await enforceClientPageAccess({
  redirectTo: appUrl('/index.html')
});

if (context) {
  await import('./client-agenda.js');
}
