// ./js/admin-usuarios.js
// Gestión de usuarios y solicitudes de registro para el panel administrativo.

import { db } from './firebase-config.js';
import { setupInactivityTimeout } from './auth-timeout.js';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  updateDoc,
  where
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import { showAlert } from './showAlert.js';
import { gateAdminPage } from './role-guard.js';
import { isOculto } from './visibility-rules.js';
import { confirmDialog } from './modal-utils.js';
import { getUserMembership, formatCRC, getSedeOptions } from './business/sedes-config.js';
import { loadAcademySettings } from './config/branding-service.js';

await gateAdminPage();

/* ============================================================================
   Helpers DOM
============================================================================ */

const ready = (fn) => {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fn, { once: true });
    return;
  }

  fn();
};

const $ = (selector) => document.querySelector(selector);

const $pendingList = () => $('#pendingList');
const $pendingTotal = () => $('#pendingTotal');
const $pendingEmpty = () => $('#pendingEmpty');

const $usersList = () => $('#usersList');
const $usersTotal = () => $('#usersTotal');
const $empty = () => $('#empty');
const $filter = () => $('#filterState');
const $sort = () => $('#sortBy');
const $filterSede = () => $('#filterSede');
const $search = () => $('#searchText');
const $clear = () => $('#clearSearch');

const norm = (value) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim();

const debounce = (fn, ms = 160) => {
  let timeoutId;

  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), ms);
  };
};

function escapeHTML(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function getDisplayName(user) {
  const nombre = String(user?.nombre || '').trim();
  const apellidos = String(user?.apellidos || '').trim();
  const fullName = `${nombre} ${apellidos}`.trim();

  return fullName || user?.correo || 'Usuario sin nombre';
}

function getInitials(user) {
  const name = getDisplayName(user);
  const parts = name.split(/\s+/).filter(Boolean);

  if (!parts.length) return 'U';

  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function getUserStatus(user) {
  if (isOculto(user)) {
    return {
      label: 'Oculto',
      className: 'is-hidden-user'
    };
  }

  if (user?.autorizado) {
    return {
      label: 'Autorizado',
      className: 'is-authorized'
    };
  }

  return {
    label: 'No autorizado',
    className: 'is-not-authorized'
  };
}

function setLoadingState(isLoading) {
  document.body.classList.toggle('admin-users-loading', Boolean(isLoading));
}


function hydrateSedeFilter() {
  const select = $filterSede();
  if (!select) return;

  const currentValue = select.value || 'all';
  const sedes = getSedeOptions();

  select.innerHTML = [
    '<option value="all">Todas</option>',
    ...sedes.map((sede) => (
      `<option value="${escapeHTML(sede.id)}">${escapeHTML(sede.shortName || sede.name)}</option>`
    ))
  ].join('');

  select.value = sedes.some((sede) => sede.id === currentValue) ? currentValue : 'all';
}

/* ============================================================================
   Estado UI
============================================================================ */

let usersCache = [];
let pendingCache = [];

let USERS_PAGE = 1;
const USERS_PER_PAGE = 12;

/* ============================================================================
   Paginación
============================================================================ */

function ensureUsersPager() {
  let container = $('#users-pager');

  if (!container) {
    container = document.createElement('div');
    container.id = 'users-pager';
    container.className = 'admin-users-pager';
    $usersList()?.after(container);
  }

  return container;
}

function renderUsersPager(totalItems) {
  const totalPages = Math.max(1, Math.ceil(totalItems / USERS_PER_PAGE));
  USERS_PAGE = Math.min(Math.max(1, USERS_PAGE), totalPages);

  const container = ensureUsersPager();

  container.innerHTML = `
    <button class="admin-users-pager__btn" id="pg-prev" type="button" ${USERS_PAGE <= 1 ? 'disabled' : ''}>
      <i class="bi bi-chevron-left"></i>
      Anterior
    </button>

    <span class="admin-users-pager__count">Página ${USERS_PAGE} de ${totalPages}</span>

    <button class="admin-users-pager__btn" id="pg-next" type="button" ${USERS_PAGE >= totalPages ? 'disabled' : ''}>
      Siguiente
      <i class="bi bi-chevron-right"></i>
    </button>
  `;

  $('#pg-prev')?.addEventListener('click', () => {
    USERS_PAGE -= 1;
    renderUsers();
  });

  $('#pg-next')?.addEventListener('click', () => {
    USERS_PAGE += 1;
    renderUsers();
  });
}

/* ============================================================================
   Datos / Firestore
============================================================================ */

async function generateUniqueCode() {
  const randomCode = () => Math.floor(1000 + Math.random() * 9000).toString();
  let code;
  let exists = true;

  while (exists) {
    code = randomCode();
    const codeQuery = query(collection(db, 'users'), where('attendanceCode', '==', code));
    const snapshot = await getDocs(codeQuery);
    exists = !snapshot.empty;
  }

  return code;
}

async function loadPending() {
  const pendingQuery = query(collection(db, 'users'), where('approved', '==', false));
  const snapshot = await getDocs(pendingQuery);

  pendingCache = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data()
  }));

  renderPending();
}

async function loadUsers() {
  const snapshot = await getDocs(collection(db, 'users'));

  usersCache = snapshot.docs
    .map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data()
    }))
    .filter((user) => user.approved !== false);

  renderUsers();
}

/* ============================================================================
   Render: pendientes
============================================================================ */

function renderPending() {
  const list = $pendingList();
  const total = $pendingTotal();
  const empty = $pendingEmpty();

  if (!list || !total || !empty) return;

  list.innerHTML = '';
  total.textContent = `${pendingCache.length} pendiente${pendingCache.length === 1 ? '' : 's'}`;
  empty.hidden = pendingCache.length > 0;

  if (!pendingCache.length) return;

  pendingCache.forEach((user) => {
    const name = getDisplayName(user);
    const email = user.correo || 'Sin correo';

    const item = document.createElement('article');
    item.className = 'admin-pending-item';
    item.innerHTML = `
      <div class="admin-pending-item__avatar">${escapeHTML(getInitials(user))}</div>

      <div class="admin-pending-item__content">
        <strong title="${escapeHTML(name)}">${escapeHTML(name)}</strong>
        <span title="${escapeHTML(email)}">${escapeHTML(email)}</span>
      </div>

      <div class="admin-pending-item__actions">
        <button class="admin-icon-button admin-icon-button--success" type="button" data-action="approve" title="Aprobar solicitud" aria-label="Aprobar solicitud">
          <i class="bi bi-check-lg"></i>
        </button>
        <button class="admin-icon-button admin-icon-button--danger" type="button" data-action="reject" title="Rechazar solicitud" aria-label="Rechazar solicitud">
          <i class="bi bi-x-lg"></i>
        </button>
      </div>
    `;

    item.querySelector('[data-action="approve"]')?.addEventListener('click', () => approveUser(user));
    item.querySelector('[data-action="reject"]')?.addEventListener('click', () => rejectUser(user));

    list.appendChild(item);
  });
}

async function doApproveUser(user) {
  try {
    const patch = { approved: true };

    if (!user.attendanceCode) {
      patch.attendanceCode = await generateUniqueCode();
    }

    if (!Array.isArray(user.roles) || !user.roles.length) {
      patch.roles = ['student'];
    }

    await updateDoc(doc(db, 'users', user.id), patch);

    pendingCache = pendingCache.filter((item) => item.id !== user.id);
    usersCache.push({ ...user, ...patch });

    renderPending();
    renderUsers();
    showAlert('Usuario aprobado.', 'success');
  } catch (error) {
    console.error('[admin-usuarios] Error aprobando usuario:', error);
    showAlert('No se pudo aprobar la solicitud.', 'error');
  }
}

async function doRejectUser(user) {
  try {
    try {
      if (user.cedula) {
        await deleteDoc(doc(db, 'cedula_index', String(user.cedula)));
      }
    } catch (error) {
      console.warn('[admin-usuarios] No se pudo limpiar cedula_index:', error);
    }

    try {
      const reservationsSnapshot = await getDocs(
        query(collection(db, 'reservations'), where('userId', '==', user.id))
      );

      await Promise.all(
        reservationsSnapshot.docs.map((reservationDoc) => deleteDoc(doc(db, 'reservations', reservationDoc.id)))
      );
    } catch (error) {
      console.warn('[admin-usuarios] No se pudieron limpiar reservas del usuario:', error);
    }

    await deleteDoc(doc(db, 'users', user.id));

    try {
      await addDoc(collection(db, 'audit_logs'), {
        type: 'registration_reject',
        uid: user.id,
        correo: user.correo || null,
        at: Date.now()
      });
    } catch (error) {
      console.warn('[admin-usuarios] No se pudo guardar audit_log:', error);
    }

    pendingCache = pendingCache.filter((item) => item.id !== user.id);

    renderPending();
    showAlert('Solicitud rechazada y datos eliminados.', 'success');
  } catch (error) {
    console.error('[admin-usuarios] Error rechazando solicitud:', error);
    showAlert('No se pudo rechazar la solicitud.', 'error');
  }
}

async function approveUser(user) {
  const name = getDisplayName(user);
  const accepted = await confirmDialog({
    title: 'Aprobar solicitud',
    message: `
      <p>Vas a aprobar el registro de <strong>${escapeHTML(name)}</strong>.</p>
      <p>Si no tiene código de asistencia, se generará uno automáticamente.</p>
    `,
    confirmText: 'Aprobar',
    cancelText: 'Volver',
    variant: 'success'
  });

  if (accepted) {
    await doApproveUser(user);
  }
}

async function rejectUser(user) {
  const name = user.correo || getDisplayName(user);
  const accepted = await confirmDialog({
    title: 'Rechazar solicitud',
    message: `
      <p>Vas a eliminar la solicitud de <strong>${escapeHTML(name)}</strong>.</p>
      <p>Esta acción no se puede deshacer.</p>
    `,
    confirmText: 'Eliminar',
    cancelText: 'Volver',
    variant: 'danger'
  });

  if (accepted) {
    await doRejectUser(user);
  }
}

/* ============================================================================
   Render: usuarios registrados
============================================================================ */

function getFilteredUsers() {
  const state = $filter()?.value || 'all';
  const order = $sort()?.value || 'az';
  const sedeFilter = $filterSede()?.value || 'all';
  const queryText = norm($search()?.value || '');
  const tokens = queryText.split(/\s+/).filter(Boolean);

  const filtered = usersCache.filter((user) => {
    const oculto = isOculto(user);

    if (state === 'ocultos') {
      if (!oculto) return false;
    } else {
      if (oculto) return false;
      if (state === 'auth' && !user.autorizado) return false;
      if (state === 'noauth' && user.autorizado) return false;
    }

    const membership = getUserMembership(user);
    if (sedeFilter !== 'all' && membership.sedeId !== sedeFilter) return false;

    if (tokens.length) {
      const searchableText = norm(`${getDisplayName(user)} ${user.correo || ''} ${user.attendanceCode || ''} ${membership.sedeName}`);
      if (!tokens.every((token) => searchableText.includes(token))) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    const nameA = norm(getDisplayName(a));
    const nameB = norm(getDisplayName(b));
    const compare = nameA.localeCompare(nameB);

    return order === 'za' ? -compare : compare;
  });

  return filtered;
}

function renderUsers() {
  const listContainer = $usersList();
  const total = $usersTotal();
  const empty = $empty();

  if (!listContainer || !total || !empty) return;

  const filteredUsers = getFilteredUsers();
  total.textContent = `${filteredUsers.length} usuario${filteredUsers.length === 1 ? '' : 's'}`;

  renderUsersPager(filteredUsers.length);

  const start = (USERS_PAGE - 1) * USERS_PER_PAGE;
  const pageItems = filteredUsers.slice(start, start + USERS_PER_PAGE);

  listContainer.innerHTML = '';
  empty.hidden = pageItems.length > 0;

  pageItems.forEach((user) => {
    const name = getDisplayName(user);
    const email = user.correo || 'Sin correo';
    const code = user.attendanceCode || '—';
    const status = getUserStatus(user);
    const membership = getUserMembership(user);

    const item = document.createElement('article');
    item.className = 'admin-user-item';
    item.id = `row-${user.id}`;
    item.innerHTML = `
      <div class="admin-user-item__avatar">${escapeHTML(getInitials(user))}</div>

      <div class="admin-user-item__main">
        <div class="admin-user-item__header">
          <strong title="${escapeHTML(name)}">${escapeHTML(name)}</strong>
          <span class="admin-user-status ${status.className}">${escapeHTML(status.label)}</span>
        </div>

        <span class="admin-user-item__email" title="${escapeHTML(email)}">${escapeHTML(email)}</span>

        <div class="admin-user-item__meta">
          <span class="admin-code-pill" id="code-${escapeHTML(user.id)}">
            <i class="bi bi-upc-scan"></i>
            ${escapeHTML(code)}
          </span>
          <span class="admin-code-pill admin-code-pill--sede">
            <i class="bi bi-geo-alt"></i>
            ${escapeHTML(membership.sedeShortName)} · ${escapeHTML(formatCRC(membership.monthlyAmount))}
          </span>
        </div>
      </div>

      <div class="admin-user-item__actions">
        <button class="admin-icon-button admin-icon-button--neutral code-btn" type="button" data-uid="${escapeHTML(user.id)}" title="Generar nuevo código" aria-label="Generar nuevo código">
          <i class="bi bi-shuffle"></i>
        </button>
      </div>
    `;

    item.querySelector('.code-btn')?.addEventListener('click', () => regenerateAttendanceCode(user));

    listContainer.appendChild(item);
  });
}

async function regenerateAttendanceCode(user) {
  const accepted = await confirmDialog({
    title: 'Generar nuevo código',
    message: `
      <p>Vas a generar un nuevo código de asistencia para <strong>${escapeHTML(getDisplayName(user))}</strong>.</p>
      <p>El código anterior dejará de ser el vigente.</p>
    `,
    confirmText: 'Generar',
    cancelText: 'Volver',
    variant: 'warning'
  });

  if (!accepted) return;

  try {
    const newCode = await generateUniqueCode();

    await updateDoc(doc(db, 'users', user.id), {
      attendanceCode: newCode
    });

    usersCache = usersCache.map((item) => (
      item.id === user.id
        ? { ...item, attendanceCode: newCode }
        : item
    ));

    renderUsers();
    showAlert(`Código actualizado: ${newCode}`, 'success');
  } catch (error) {
    console.error('[admin-usuarios] Error generando código:', error);
    showAlert('Error al generar el código.', 'error');
  }
}

/* ============================================================================
   Init
============================================================================ */

function bindUIEvents() {
  $filter()?.addEventListener('change', () => {
    USERS_PAGE = 1;
    renderUsers();
  });

  $sort()?.addEventListener('change', () => {
    USERS_PAGE = 1;
    renderUsers();
  });

  $filterSede()?.addEventListener('change', () => {
    USERS_PAGE = 1;
    renderUsers();
  });

  const debouncedRender = debounce(() => {
    USERS_PAGE = 1;
    renderUsers();
  }, 160);

  $search()?.addEventListener('input', () => {
    const hasValue = Boolean($search()?.value);

    if ($clear()) {
      $clear().hidden = !hasValue;
    }

    debouncedRender();
  });

  $clear()?.addEventListener('click', () => {
    if ($search()) {
      $search().value = '';
    }

    if ($clear()) {
      $clear().hidden = true;
    }

    USERS_PAGE = 1;
    renderUsers();
  });
}

async function init() {
  setupInactivityTimeout?.();
  await loadAcademySettings();
  hydrateSedeFilter();
  bindUIEvents();
  setLoadingState(true);

  try {
    await Promise.all([loadPending(), loadUsers()]);
  } catch (error) {
    console.error('[admin-usuarios] Error inicializando página:', error);
    showAlert('No se pudo cargar la gestión de usuarios.', 'error');
  } finally {
    setLoadingState(false);
  }
}

ready(init);