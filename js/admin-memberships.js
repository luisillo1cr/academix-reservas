// ./js/admin-memberships.js
// Administración de sede de matrícula y tipo de membresía por usuario.

import { db } from './firebase-config.js';
import { collection, doc, getDocs, serverTimestamp, updateDoc } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import { gateAdminPage } from './role-guard.js';
import { showAlert } from './showAlert.js';
import { loadAcademySettings } from './config/branding-service.js';
import {
  buildMembershipPatch,
  formatCRC,
  getMembershipPlanById,
  getMembershipPlanOptions,
  getSedeById,
  getSedeOptions,
  getUserMembership,
  normalizeMembershipPlanId,
  normalizeSedeId
} from './business/sedes-config.js';

await gateAdminPage();

const $ = (selector) => document.querySelector(selector);

const PAGE_SIZE = 8;

let usersCache = [];
let currentEditUser = null;
let sheetScrollY = 0;
let currentPage = 1;

function escapeHTML(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function norm(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function debounce(fn, ms = 160) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

function getDisplayName(user) {
  const full = `${user?.nombre || ''} ${user?.apellidos || ''}`.trim();
  return full || user?.correo || user?.email || 'Usuario sin nombre';
}

function getInitials(user) {
  const parts = getDisplayName(user).split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function getEmail(user) {
  return user?.correo || user?.email || 'Sin correo';
}

function updateSummary() {
  const summary = document.querySelector('.admin-memberships-summary');
  if (!summary) return;

  const plans = getMembershipPlanOptions();
  const countsByPlan = new Map(plans.map((plan) => [plan.id, 0]));

  usersCache.forEach((user) => {
    const membership = getUserMembership(user);
    countsByPlan.set(membership.planId, (countsByPlan.get(membership.planId) || 0) + 1);
  });

  const planCards = plans.slice(0, 3).map((plan) => `
    <article>
      <span>${escapeHTML(plan.name)}</span>
      <strong>${countsByPlan.get(plan.id) || 0}</strong>
      <small>${escapeHTML(formatCRC(plan.monthlyAmount))}</small>
    </article>
  `).join('');

  summary.innerHTML = `${planCards}
    <article>
      <span>Total</span>
      <strong id="summaryTotal">${usersCache.length}</strong>
      <small>usuarios</small>
    </article>
  `;
}

function buildOption(value, label, selectedValue = '') {
  const selected = String(value) === String(selectedValue) ? 'selected' : '';
  return `<option value="${escapeHTML(value)}" ${selected}>${escapeHTML(label)}</option>`;
}

function setSelectHtml(select, html, selectedValue = '') {
  if (!select) return;
  select.innerHTML = html;
  if (selectedValue !== '') select.value = selectedValue;
}

function renderMembershipControls() {
  const sedes = getSedeOptions();
  const plans = getMembershipPlanOptions();

  setSelectHtml(
    $('#membershipSedeFilter'),
    `${buildOption('all', 'Todas')}${sedes.map((sede) => buildOption(sede.id, sede.name)).join('')}`
  );

  setSelectHtml(
    $('#membershipPlanFilter'),
    `${buildOption('all', 'Todas')}${plans.map((plan) => buildOption(plan.id, `${plan.name} · ${formatCRC(plan.monthlyAmount)}`)).join('')}`
  );

  const defaultSede = sedes[0]?.id || '';
  const defaultPlan = plans[0]?.id || '';

  setSelectHtml(
    $('#membershipSedeSelect'),
    sedes.map((sede) => buildOption(sede.id, sede.name)).join(''),
    defaultSede
  );

  setSelectHtml(
    $('#membershipPlanSelect'),
    plans.map((plan) => buildOption(plan.id, `${plan.name} · ${formatCRC(plan.monthlyAmount)}`)).join(''),
    defaultPlan
  );
}

function getFilteredUsers() {
  const search = norm($('#membershipSearch')?.value || '');
  const sedeFilter = $('#membershipSedeFilter')?.value || 'all';
  const planFilter = $('#membershipPlanFilter')?.value || 'all';
  const statusFilter = $('#membershipStatusFilter')?.value || 'all';
  const tokens = search.split(/\s+/).filter(Boolean);

  return usersCache
    .map((user) => ({ ...user, __membership: getUserMembership(user) }))
    .filter((user) => {
      if (sedeFilter !== 'all' && user.__membership.sedeId !== sedeFilter) return false;
      if (planFilter !== 'all' && user.__membership.planId !== planFilter) return false;
      if (statusFilter === 'authorized' && user.autorizado !== true) return false;
      if (statusFilter === 'blocked' && user.autorizado === true) return false;

      if (!tokens.length) return true;

      const hay = norm(`${getDisplayName(user)} ${getEmail(user)} ${user.cedula || ''} ${user.__membership.sedeName} ${user.__membership.planName} ${user.__membership.monthlyAmount}`);
      return tokens.every((token) => hay.includes(token));
    })
    .sort((a, b) => norm(getDisplayName(a)).localeCompare(norm(getDisplayName(b))));
}

function resetPagination() {
  currentPage = 1;
}

function getPaginationState(totalItems) {
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, totalItems);

  return {
    totalPages,
    startIndex,
    endIndex,
    currentPage,
    hasPrevious: currentPage > 1,
    hasNext: currentPage < totalPages
  };
}

function renderPagination(totalItems) {
  const pagination = $('#membershipsPagination');
  if (!pagination) return;

  const state = getPaginationState(totalItems);

  if (totalItems <= PAGE_SIZE) {
    pagination.innerHTML = '';
    pagination.hidden = true;
    return;
  }

  pagination.hidden = false;
  pagination.innerHTML = `
    <button type="button" class="memberships-pagination__btn" data-page-action="previous" ${state.hasPrevious ? '' : 'disabled'} aria-label="Página anterior">
      <i class="bi bi-chevron-left" aria-hidden="true"></i>
    </button>

    <div class="memberships-pagination__meta">
      <strong>${state.startIndex + 1}-${state.endIndex}</strong>
      <span>de ${totalItems} usuarios</span>
      <small>Página ${state.currentPage} de ${state.totalPages}</small>
    </div>

    <button type="button" class="memberships-pagination__btn" data-page-action="next" ${state.hasNext ? '' : 'disabled'} aria-label="Página siguiente">
      <i class="bi bi-chevron-right" aria-hidden="true"></i>
    </button>
  `;
}

function renderUsers() {
  const list = $('#membershipsList');
  if (!list) return;

  const users = getFilteredUsers();
  const state = getPaginationState(users.length);
  const visibleUsers = users.slice(state.startIndex, state.endIndex);

  updateSummary();
  renderPagination(users.length);

  if (!users.length) {
    list.innerHTML = '<div class="admin-memberships-empty">Sin usuarios con los filtros actuales.</div>';
    return;
  }

  list.innerHTML = visibleUsers.map((user) => {
    const membership = user.__membership;
    const statusLabel = user.autorizado ? 'Autorizado' : 'No autorizado';
    const statusClass = user.autorizado ? 'is-authorized' : 'is-blocked';

    return `
      <article class="membership-user-card" data-user-id="${escapeHTML(user.id)}">
        <div class="membership-user-card__avatar">${escapeHTML(getInitials(user))}</div>

        <div class="membership-user-card__main">
          <div class="membership-user-card__header">
            <h2>${escapeHTML(getDisplayName(user))}</h2>
            <span class="membership-status ${statusClass}">${escapeHTML(statusLabel)}</span>
          </div>
          <p>${escapeHTML(getEmail(user))}</p>

          <div class="membership-user-card__meta">
            <span><i class="bi bi-geo-alt" aria-hidden="true"></i>${escapeHTML(membership.sedeName)}</span>
            <span><i class="bi bi-cash-coin" aria-hidden="true"></i>${escapeHTML(formatCRC(membership.monthlyAmount))}</span>
            <span><i class="bi bi-shield-check" aria-hidden="true"></i>${escapeHTML(membership.planName)}</span>
          </div>
        </div>

        <button type="button" class="membership-edit-button" data-action="edit" data-uid="${escapeHTML(user.id)}">
          Editar
        </button>
      </article>
    `;
  }).join('');
}

async function loadUsers() {
  const snap = await getDocs(collection(db, 'users'));
  usersCache = snap.docs
    .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }))
    .filter((user) => user.approved !== false);

  renderUsers();
}

function lockSheetBackground() {
  sheetScrollY = window.scrollY || 0;
  document.body.classList.add('modal-open', 'membership-sheet-open');
  document.body.style.position = 'fixed';
  document.body.style.top = `-${sheetScrollY}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';
}

function unlockSheetBackground() {
  document.body.classList.remove('modal-open', 'membership-sheet-open');
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.width = '';
  window.scrollTo(0, sheetScrollY);
}

function updateMembershipPreview() {
  const defaultSedeId = getSedeOptions()[0]?.id || '';
  const defaultPlanId = getMembershipPlanOptions()[0]?.id || '';
  const sedeId = normalizeSedeId($('#membershipSedeSelect')?.value || defaultSedeId);
  const planId = normalizeMembershipPlanId($('#membershipPlanSelect')?.value || defaultPlanId) || defaultPlanId;
  const sede = getSedeById(sedeId);
  const plan = getMembershipPlanById(planId);
  const preview = $('#membershipPreview');
  if (!preview) return;

  const accessLabel = plan.allowedSedes
    .map((id) => getSedeById(id).name)
    .filter(Boolean)
    .join(', ');

  preview.innerHTML = `
    <strong>${escapeHTML(plan.name)} · ${escapeHTML(formatCRC(plan.monthlyAmount))}</strong>
    <span>Sede de matrícula: ${escapeHTML(sede.name)}</span>
    <small>${escapeHTML(plan.description)}</small>
    <small>Acceso permitido: ${escapeHTML(accessLabel || 'Sin sedes configuradas')}.</small>
  `;
}

function openMembershipSheet(user) {
  currentEditUser = user;
  const membership = getUserMembership(user);

  $('#membershipUserId').value = user.id;
  $('#membershipSheetTitle').textContent = getDisplayName(user);
  $('#membershipSheetSubtitle').textContent = `${getEmail(user)} · ${user.cedula || 'sin cédula'}`;
  $('#membershipSedeSelect').value = membership.sedeId;
  $('#membershipPlanSelect').value = membership.planId || getMembershipPlanOptions()[0]?.id || '';
  if (!$('#membershipPlanSelect').value) $('#membershipPlanSelect').selectedIndex = 0;

  updateMembershipPreview();

  $('#membershipSheetBackdrop').hidden = false;
  $('#membershipSheet').hidden = false;
  $('#membershipSheet').setAttribute('aria-hidden', 'false');
  lockSheetBackground();
}

function closeMembershipSheet() {
  $('#membershipSheetBackdrop').hidden = true;
  $('#membershipSheet').hidden = true;
  $('#membershipSheet').setAttribute('aria-hidden', 'true');
  currentEditUser = null;
  unlockSheetBackground();
}

async function saveMembership() {
  const uid = $('#membershipUserId')?.value || '';
  const user = usersCache.find((item) => item.id === uid) || currentEditUser;
  if (!uid || !user) return;

  const sedeId = normalizeSedeId($('#membershipSedeSelect')?.value || getSedeOptions()[0]?.id || '');
  const planId = normalizeMembershipPlanId($('#membershipPlanSelect')?.value || getMembershipPlanOptions()[0]?.id || '') || getMembershipPlanOptions()[0]?.id || '';
  const plan = getMembershipPlanById(planId);
  const patch = buildMembershipPatch(sedeId, { planId, planName: plan.name });

  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      membershipUpdatedAt: serverTimestamp()
    });

    usersCache = usersCache.map((item) => item.id === uid ? { ...item, ...patch } : item);
    showAlert('Membresía actualizada.', 'success');
    closeMembershipSheet();
    renderUsers();
  } catch (error) {
    console.error('[admin-memberships] Error actualizando membresía:', error);
    showAlert('No se pudo actualizar la membresía.', 'error');
  }
}

function bindEvents() {
  const rerender = debounce(() => {
    resetPagination();
    renderUsers();
  }, 160);

  $('#membershipSearch')?.addEventListener('input', () => {
    const hasValue = Boolean($('#membershipSearch')?.value);
    if ($('#membershipClearSearch')) $('#membershipClearSearch').hidden = !hasValue;
    rerender();
  });

  $('#membershipClearSearch')?.addEventListener('click', () => {
    $('#membershipSearch').value = '';
    $('#membershipClearSearch').hidden = true;
    resetPagination();
    renderUsers();
  });

  ['#membershipSedeFilter', '#membershipPlanFilter', '#membershipStatusFilter'].forEach((selector) => {
    $(selector)?.addEventListener('change', () => {
      resetPagination();
      renderUsers();
    });
  });

  $('#membershipsList')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="edit"]');
    if (!button) return;

    const user = usersCache.find((item) => item.id === button.dataset.uid);
    if (user) openMembershipSheet(user);
  });

  $('#membershipsPagination')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page-action]');
    if (!button || button.disabled) return;

    const action = button.dataset.pageAction;
    if (action === 'previous') currentPage -= 1;
    if (action === 'next') currentPage += 1;

    renderUsers();
    document.querySelector('.admin-memberships-toolbar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  $('#membershipSedeSelect')?.addEventListener('change', updateMembershipPreview);
  $('#membershipPlanSelect')?.addEventListener('change', updateMembershipPreview);
  $('#closeMembershipSheet')?.addEventListener('click', closeMembershipSheet);
  $('#membershipSheetBackdrop')?.addEventListener('click', closeMembershipSheet);
  $('#saveMembershipBtn')?.addEventListener('click', saveMembership);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#membershipSheet')?.hidden) closeMembershipSheet();
  });
}

async function init() {
  await loadAcademySettings();
  renderMembershipControls();
  bindEvents();
  loadUsers().catch((error) => {
    console.error('[admin-memberships] Error cargando usuarios:', error);
    showAlert('No se pudieron cargar las membresías.', 'error');
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
