// ./js/client-pagos-boot.js

import { appUrl } from './app-version.js';
import { enforceClientPageAccess } from './client-access-guard.js';

/**
 * Boot de pagos de cliente.
 * Evita acceso por URL directa si la cuenta no puede operar.
 */
const context = await enforceClientPageAccess({
  redirectTo: appUrl('/index.html')
});

if (context) {
  await import('./client-pagos.js');
}
