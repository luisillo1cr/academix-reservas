// ./js/app-version.js
// Fuente central de versión y rutas base del sistema.

export const APP_VERSION = '2026.05.18.academix.clean.8.3';
export const APP_LAST_UPDATE = 'Mayo de 2026';
export const APP_VERSION_LABEL = `Versión ${APP_VERSION}`;

/**
 * Detecta automáticamente si la app corre en GitHub Pages dentro de un repo.
 *
 * Ejemplo:
 * - Localhost: ""
 * - Cloudflare Pages: ""
 * - GitHub Pages proyecto: "/academix-reservas"
 */
export function getAppBasePath() {
  const hostname = window.location.hostname;
  const pathParts = window.location.pathname.split('/').filter(Boolean);

  if (hostname.endsWith('github.io') && pathParts.length > 0) {
    return `/${pathParts[0]}`;
  }

  return '';
}

/**
 * Construye rutas seguras para localhost, GitHub Pages y Cloudflare Pages.
 */
export function appUrl(path = '/') {
  const basePath = getAppBasePath();
  const normalizedPath = String(path || '/').startsWith('/')
    ? String(path || '/')
    : `/${path}`;

  return `${basePath}${normalizedPath}`;
}

export function goToAppUrl(path = '/') {
  window.location.href = appUrl(path);
}
