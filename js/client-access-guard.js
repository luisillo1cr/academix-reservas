// ./js/client-access-guard.js
import { auth, db } from './firebase-config.js';
import { appUrl } from './app-version.js';
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showAlert } from './showAlert.js';

/**
 * Espera la resolución inicial de autenticación.
 */
function waitForAuthState() {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      resolve(user);
    });
  });
}

/**
 * Devuelve la fecha actual ajustada a Costa Rica.
 */
function getCostaRicaNow() {
  return new Date(
    new Date().toLocaleString('en-US', { timeZone: 'America/Costa_Rica' })
  );
}

/**
 * Determina si la membresía debe considerarse vencida.
 */
function isExpiredUser(userData = {}) {
  if (userData.autorizado === false) return true;
  if (!userData.expiryDate) return false;

  const parts = String(userData.expiryDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return false;

  const [year, month, day] = parts;
  const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999);

  return endOfDay < getCostaRicaNow();
}

/**
 * Extrae roles del perfil.
 */
function getRoles(userData = {}) {
  return Array.isArray(userData.roles) ? userData.roles : [];
}

/**
 * Determina si el usuario tiene privilegios internos.
 * Profesor, admin y dev no deben quedar bloqueados por el mismo flujo del cliente.
 */
function isPrivilegedUser(userData = {}) {
  const roles = getRoles(userData);
  return (
    roles.includes('professor') ||
    roles.includes('admin') ||
    roles.includes('dev')
  );
}

/**
 * Cierra sesión de forma segura.
 */
async function safeSignOut() {
  try {
    await signOut(auth);
  } catch {}
}

/**
 * Muestra alerta, cierra sesión y redirige al login.
 */
async function blockAndRedirect(message, redirectTo) {
  showAlert(message, 'error');
  await safeSignOut();

  setTimeout(() => {
    location.replace(redirectTo);
  }, 650);
}

/**
 * Obtiene contexto autenticado y perfil del usuario actual.
 */
export async function getClientSessionContext() {
  const user = auth.currentUser || await waitForAuthState();

  if (!user) {
    return {
      user: null,
      userData: null,
      roles: [],
      isPrivileged: false
    };
  }

  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);
  const userData = userSnap.exists() ? userSnap.data() : null;

  return {
    user,
    userData,
    roles: getRoles(userData || {}),
    isPrivileged: isPrivilegedUser(userData || {}),
    profileExists: !!userData
  };
}

/**
 * Guard central para páginas cliente.
 * Bloquea:
 * - usuario sin sesión
 * - perfil inexistente
 * - perfil pendiente de aprobación
 * - usuario baneado
 * - usuario vencido o no autorizado
 */
export async function enforceClientPageAccess(options = {}) {
  const {
    redirectTo = appUrl('/index.html')
  } = options;

  const context = await getClientSessionContext();

  if (!context.user) {
    location.replace(redirectTo);
    return null;
  }

  if (!context.profileExists || !context.userData) {
    await blockAndRedirect('No se encontró tu perfil. Inicia sesión nuevamente.', redirectTo);
    return null;
  }

  if (context.userData.approved === false) {
    await blockAndRedirect('Tu cuenta está pendiente de aprobación.', redirectTo);
    return null;
  }

  if (context.userData.banned === true) {
    await blockAndRedirect('Tu cuenta no está autorizada para ingresar.', redirectTo);
    return null;
  }

  if (!context.isPrivileged && isExpiredUser(context.userData)) {
    await blockAndRedirect(
      'Tu mensualidad está vencida. Inicia sesión nuevamente para enviar el comprobante.',
      redirectTo
    );
    return null;
  }

  return context;
}