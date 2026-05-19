// ./js/client-profile-boot.js

import { appUrl } from './app-version.js';
import { enforceClientPageAccess } from './client-access-guard.js';

/**
 * Boot de perfil de cliente.
 * Bloquea acceso indebido antes de cargar la lógica de la pantalla.
 */
const context = await enforceClientPageAccess({
  redirectTo: appUrl('/index.html')
});

if (context) {
  await import('./client-profile.js');
}
