// ./js/admin-mensualidades.js
import { db } from './firebase-config.js';
import {
  collection,
  getDocs,
  updateDoc,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showAlert } from './showAlert.js';
import { gateAdminPage } from './role-guard.js';
import { isOculto } from './visibility-rules.js';
import { getUserMembership, formatCRC, getSedeOptions, getMembershipPlanOptions } from './business/sedes-config.js';
import { loadAcademySettings } from './config/branding-service.js';

const ready = (fn) =>
  (document.readyState === 'loading')
    ? document.addEventListener('DOMContentLoaded', fn, { once: true })
    : fn();

const MONTHS_ES = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' }
];

const MENS_PER_PAGE = 10;

let usersCache = [];
let MENS_PAGE = 1;
let monthlySheetScrollY = 0;
let monthlySheetPreviousFocus = null;

const $ = (selector) => document.querySelector(selector);
const $list = () => $('#mensualidadesList');
const $filter = () => $('#filterState');
const $sort = () => $('#sortBy');
const $filterSede = () => $('#filterSede');
const $filterAmount = () => $('#filterAmount');
const $search = () => $('#searchText');
const $clear = () => $('#clearSearch');
const $pager = () => $('#mensu-pager');

const norm = (s) =>
  (s ?? '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const debounce = (fn, ms = 180) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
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

function todayCRDate() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Costa_Rica' }));
}

function getCRYearMonth() {
  const now = todayCRDate();
  return { y: now.getFullYear(), m: now.getMonth() + 1 };
}

function currentYearMonthStr() {
  const { y, m } = getCRYearMonth();
  return `${y}-${String(m).padStart(2, '0')}`;
}

function parseISODate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day, 23, 59, 59);
}

function daysUntil(expiryDateStr) {
  const expiry = parseISODate(expiryDateStr);
  if (!expiry) return -9999;
  return Math.floor((expiry - todayCRDate()) / 86400000);
}

function getDisplayName(user) {
  const composed = `${user.nombres || user.nombre || ''} ${user.apellidos || ''}`.trim();
  return composed || user.displayName || 'Sin nombre';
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

function getEmail(user) {
  return user.correo || user.email || 'Sin correo';
}

function getMembershipType(user) {
  return user.tipoMembresia || user.membershipType || 'General';
}

function getMembershipState(user) {
  if (!user.autorizado) return 'Vencida';

  if (!user.expiryDate) return 'Vencida';

  const left = daysUntil(user.expiryDate);
  if (left < 0) return 'Vencida';
  if (left <= 5) return 'Próxima a vencer';
  return 'Activo';
}

function stateToClass(state, hidden) {
  if (hidden) return 'is-oculta';
  if (state === 'Activo') return 'is-activo';
  if (state === 'Próxima a vencer') return 'is-proxima';
  return 'is-vencida';
}

function stateToCardClass(state, hidden) {
  if (hidden) return 'is-oculta';
  if (state === 'Activo') return 'is-activo';
  if (state === 'Próxima a vencer') return 'is-proxima';
  return 'is-vencida';
}

function isCurrentMonth(ym) {
  const { y, m } = getCRYearMonth();
  if (!ym) return false;

  const [yy, mm] = ym.split('-').map(Number);
  return yy === y && mm === m;
}

function isNextMonth(ym) {
  const { y, m } = getCRYearMonth();
  if (!ym) return false;

  const [yy, mm] = ym.split('-').map(Number);
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  return yy === nextY && mm === nextM;
}

function addMonthsToYearMonth(ym, monthsToAdd) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return '';

  const [year, month] = ym.split('-').map(Number);
  const date = new Date(year, month - 1 + monthsToAdd, 1);

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function getCoverageEndMonth(startYm, monthsCount) {
  const normalizedCount = Math.min(Math.max(Number(monthsCount) || 1, 1), 3);
  return addMonthsToYearMonth(startYm, normalizedCount - 1);
}

function lastDayOfMonth(ym) {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return '';

  const [yy, mm] = ym.split('-').map(Number);
  const last = new Date(yy, mm, 0);
  const year = last.getFullYear();
  const month = String(last.getMonth() + 1).padStart(2, '0');
  const day = String(last.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateLabel(dateStr) {
  if (!dateStr) return 'Sin fecha';
  const date = parseISODate(dateStr);
  if (!date) return 'Sin fecha';

  return new Intl.DateTimeFormat('es-CR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

function formatMonthLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return 'Sin mes';
  const [year, month] = ym.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat('es-CR', {
    month: 'long',
    year: 'numeric'
  }).format(date);
}

function buildYearOptions() {
  const { y } = getCRYearMonth();
  return [y - 1, y, y + 1, y + 2];
}

function setSelectOptions(select, options, selectedValue) {
  if (!select) return;

  select.innerHTML = options
    .map((option) => {
      const value = String(option.value);
      const selected = value === String(selectedValue) ? 'selected' : '';
      return `<option value="${escapeHTML(value)}" ${selected}>${escapeHTML(option.label)}</option>`;
    })
    .join('');
}

function refreshDynamicFilters() {
  const sedeFilter = $filterSede();
  const amountFilter = $filterAmount();

  if (sedeFilter) {
    sedeFilter.innerHTML = [
      { value: 'all', label: 'Todas' },
      ...getSedeOptions().map((sede) => ({ value: sede.id, label: sede.name }))
    ].map((option) => `<option value="${escapeHTML(option.value)}">${escapeHTML(option.label)}</option>`).join('');
  }

  if (amountFilter) {
    amountFilter.innerHTML = [
      { value: 'all', label: 'Todas' },
      ...getMembershipPlanOptions().map((plan) => ({
        value: String(plan.monthlyAmount),
        label: `${plan.name} · ${formatCRC(plan.monthlyAmount)}`
      }))
    ].map((option) => `<option value="${escapeHTML(option.value)}">${escapeHTML(option.label)}</option>`).join('');
  }
}

async function enforceAuthByExpiry(list) {
  const updates = [];
  const now = todayCRDate();

  for (const user of list) {
    const expiry = parseISODate(user?.expiryDate);
    if (!expiry) continue;

    if (expiry < now && user.autorizado === true) {
      updates.push(
        updateDoc(doc(db, 'users', user.id), {
          autorizado: false,
          autoRevokedAt: serverTimestamp()
        })
      );
    }
  }

  if (!updates.length) return false;

  await Promise.allSettled(updates);
  return true;
}

async function loadMensualidades() {
  try {
    const snap = await getDocs(collection(db, 'users'));
    usersCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const changed = await enforceAuthByExpiry(usersCache);
    if (changed) {
      const snap2 = await getDocs(collection(db, 'users'));
      usersCache = snap2.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    renderMensualidades();
  } catch (error) {
    console.error('Error cargando mensualidades:', error);
    showAlert('No se pudieron cargar los datos de mensualidades.', 'error');
  }
}

async function handleSavePayment(uid, ym, monthsCount = 1) {
  if (!uid || !ym) {
    showAlert('Selecciona un mes válido.', 'error');
    return;
  }

  const normalizedMonths = Math.min(Math.max(Number(monthsCount) || 1, 1), 3);
  const endYm = getCoverageEndMonth(ym, normalizedMonths);
  const expiryStr = lastDayOfMonth(endYm);

  if (!expiryStr) {
    showAlert('El período seleccionado no es válido.', 'error');
    return;
  }

  const shouldAuthorize = daysUntil(expiryStr) >= 0;

  try {
    await updateDoc(doc(db, 'users', uid), {
      expiryDate: expiryStr,
      autorizado: shouldAuthorize,
      lastPaymentAt: serverTimestamp(),
      lastPaymentStartMonth: ym,
      lastPaymentEndMonth: endYm,
      lastPaymentMonths: normalizedMonths,
      cancelledAt: null
    });

    showAlert(
      `Pago registrado. Cobertura hasta ${formatDateLabel(expiryStr)}.`,
      'success'
    );

    closeAllSheets();
    await loadMensualidades();
  } catch (error) {
    console.error('Error al guardar pago:', error);
    showAlert('Error al guardar pago.', 'error');
  }
}

async function handleCancelMembership(uid) {
  if (!uid) return;

  try {
    await updateDoc(doc(db, 'users', uid), {
      autorizado: false,
      cancelledAt: serverTimestamp()
    });

    showAlert('Mensualidad anulada correctamente.', 'success');
    closeAllSheets();
    await loadMensualidades();
  } catch (error) {
    console.error('Error al anular mensualidad:', error);
    showAlert('Error al anular mensualidad.', 'error');
  }
}

async function handleToggleAuthorized(uid, checked, toggle) {
  try {
    await updateDoc(doc(db, 'users', uid), { autorizado: checked });
    showAlert('Autorización actualizada.', 'success');
    await loadMensualidades();
  } catch (error) {
    console.error('Error al actualizar autorización:', error);
    showAlert('Error al actualizar autorización.', 'error');
    if (toggle) toggle.checked = !checked;
  }
}

function getFilteredUsers() {
  const stateFilter = $filter()?.value || 'all';
  const order = $sort()?.value || 'az';
  const sedeFilter = $filterSede()?.value || 'all';
  const amountFilter = $filterAmount()?.value || 'all';
  const queryText = norm($search()?.value || '');
  const tokens = queryText.split(/\s+/).filter(Boolean);

  const list = usersCache
    .map((user) => {
      const hidden = isOculto(user);
      const membership = getUserMembership(user);
      return {
        ...user,
        __hidden: hidden,
        __state: getMembershipState(user),
        __membership: membership
      };
    })
    .filter((user) => {
      if (stateFilter === 'ocultos') {
        if (!user.__hidden) return false;
      } else if (user.__hidden) {
        return false;
      }

      if (stateFilter === 'activo' && user.__state !== 'Activo') return false;
      if (stateFilter === 'proxima' && user.__state !== 'Próxima a vencer') return false;
      if (stateFilter === 'vencida' && user.__state !== 'Vencida') return false;

      if (sedeFilter !== 'all' && user.__membership.sedeId !== sedeFilter) return false;
      if (amountFilter !== 'all' && Number(user.__membership.monthlyAmount) !== Number(amountFilter)) return false;

      if (!tokens.length) return true;

      const hay = norm(`${getDisplayName(user)} ${getEmail(user)} ${user.cedula || ''} ${user.__membership.sedeName} ${user.__membership.monthlyAmount}`);
      return tokens.every((token) => hay.includes(token));
    });

  list.sort((a, b) => {
    const cmp = norm(getDisplayName(a)).localeCompare(norm(getDisplayName(b)));
    return order === 'za' ? -cmp : cmp;
  });

  return list;
}

function renderMensPager(total) {
  const pager = $pager();
  if (!pager) return;

  if (total <= MENS_PER_PAGE) {
    pager.innerHTML = '';
    return;
  }

  const totalPages = Math.max(1, Math.ceil(total / MENS_PER_PAGE));
  MENS_PAGE = Math.min(Math.max(1, MENS_PAGE), totalPages);

  pager.innerHTML = `
    <button type="button" data-page-action="prev" ${MENS_PAGE <= 1 ? 'disabled' : ''}>
      <i class="bi bi-chevron-left" aria-hidden="true"></i>
      Anterior
    </button>
    <span class="count">Página ${MENS_PAGE} de ${totalPages}</span>
    <button type="button" data-page-action="next" ${MENS_PAGE >= totalPages ? 'disabled' : ''}>
      Siguiente
      <i class="bi bi-chevron-right" aria-hidden="true"></i>
    </button>
  `;
}

function renderMemberCard(user) {
  const uid = escapeHTML(user.id);
  const name = escapeHTML(getDisplayName(user));
  const email = escapeHTML(getEmail(user));
  const initials = escapeHTML(getInitials(user));
  const state = user.__hidden ? 'Oculto' : user.__state;
  const stateClass = stateToClass(user.__state, user.__hidden);
  const cardStateClass = stateToCardClass(user.__state, user.__hidden);
  const expiry = escapeHTML(formatDateLabel(user.expiryDate));
  const membershipInfo = user.__membership || getUserMembership(user);
  const membership = escapeHTML(membershipInfo.planName || getMembershipType(user));
  const checked = user.autorizado ? 'checked' : '';

  return `
    <article class="monthly-member-card ${cardStateClass}" data-user-id="${uid}">
      <div class="monthly-member-card__top">
        <div class="monthly-member-avatar">${initials}</div>

        <div class="monthly-member-main">
          <h2 title="${name}">${name}</h2>
          <p title="${email}">${email}</p>
        </div>

        <span class="monthly-state-badge ${stateClass}">${escapeHTML(state)}</span>
      </div>

      <div class="monthly-member-card__meta">
        <div class="monthly-meta-item">
          <span>Membresía</span>
          <strong>${membership}</strong>
        </div>

        <div class="monthly-meta-item">
          <span>Vencimiento</span>
          <strong>${expiry}</strong>
        </div>

        <div class="monthly-meta-item">
          <span>Sede</span>
          <strong>${escapeHTML(membershipInfo.sedeShortName)}</strong>
        </div>

        <div class="monthly-meta-item">
          <span>Monto</span>
          <strong>${escapeHTML(formatCRC(membershipInfo.monthlyAmount))}</strong>
        </div>
      </div>

      <div class="monthly-member-card__actions">
        <label class="monthly-auth-toggle">
          <span>Autorizado</span>
          <span class="monthly-switch">
            <input type="checkbox" data-action="toggle-auth" data-uid="${uid}" ${checked} />
            <span aria-hidden="true"></span>
          </span>
        </label>

        <div class="monthly-action-row">
          <button class="monthly-card-button monthly-card-button--primary" type="button" data-action="open-payment" data-uid="${uid}">
            <i class="bi bi-calendar-plus" aria-hidden="true"></i>
            <span>Pagar</span>
          </button>

          <button class="monthly-card-button monthly-card-button--danger" type="button" data-action="open-cancel" data-uid="${uid}" aria-label="Anular mensualidad de ${name}">
            <i class="bi bi-trash" aria-hidden="true"></i>
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderMensualidades() {
  const listEl = $list();
  if (!listEl) return;

  const fullList = getFilteredUsers();
  renderMensPager(fullList.length);

  const start = (MENS_PAGE - 1) * MENS_PER_PAGE;
  const pageItems = fullList.slice(start, start + MENS_PER_PAGE);

  if (!pageItems.length) {
    listEl.innerHTML = '<div class="monthly-empty-state">Sin resultados</div>';
    return;
  }

  listEl.innerHTML = pageItems.map(renderMemberCard).join('');
}

function getUserById(uid) {
  return usersCache.find((user) => user.id === uid) || null;
}

function getOpenMonthlySheet() {
  return [$('#paymentSheet'), $('#cancelSheet')].find((sheet) => sheet && !sheet.hidden) || null;
}

function setMonthlyPageInert(isInert) {
  const elements = [
    $('.monthly-app-shell'),
    $('#adminShellMount')
  ].filter(Boolean);

  elements.forEach((element) => {
    if (isInert) {
      element.setAttribute('inert', '');
      element.setAttribute('aria-hidden', 'true');
      element.classList.add('is-inert');
      return;
    }

    element.removeAttribute('inert');
    element.removeAttribute('aria-hidden');
    element.classList.remove('is-inert');
  });
}

function lockMonthlySheetBackground() {
  monthlySheetScrollY = window.scrollY || 0;

  document.body.classList.add('modal-open', 'monthly-sheet-open');
  document.body.style.position = 'fixed';
  document.body.style.top = `-${monthlySheetScrollY}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';

  setMonthlyPageInert(true);
}

function unlockMonthlySheetBackground() {
  document.body.classList.remove('modal-open', 'monthly-sheet-open');
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.width = '';

  setMonthlyPageInert(false);
  window.scrollTo(0, monthlySheetScrollY);
}

function moveFocusOutOfMonthlySheet(sheet) {
  const active = document.activeElement;

  if (active instanceof HTMLElement && sheet?.contains(active)) {
    active.blur();
  }

  if (
    monthlySheetPreviousFocus instanceof HTMLElement &&
    document.body.contains(monthlySheetPreviousFocus) &&
    !sheet?.contains(monthlySheetPreviousFocus)
  ) {
    try {
      monthlySheetPreviousFocus.focus({ preventScroll: true });
      return;
    } catch {
      // Best-effort.
    }
  }

  const fallback = $('[data-action="open-payment"]') || $('.admin-bottom-nav a') || document.body;
  if (fallback instanceof HTMLElement) {
    try {
      fallback.focus({ preventScroll: true });
    } catch {
      // Best-effort.
    }
  }
}

function openBackdrop() {
  const backdrop = $('#monthlySheetBackdrop');
  if (!backdrop) return;

  backdrop.hidden = false;
  backdrop.setAttribute('aria-hidden', 'false');
  lockMonthlySheetBackground();
}

function showSheet(sheet) {
  if (!sheet) return;

  monthlySheetPreviousFocus = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;

  openBackdrop();

  sheet.hidden = false;
  sheet.setAttribute('aria-hidden', 'false');

  window.requestAnimationFrame(() => {
    const focusTarget = sheet.querySelector('button, select, input, [tabindex]:not([tabindex="-1"])');
    focusTarget?.focus?.({ preventScroll: true });
  });
}

function closeAllSheets() {
  const backdrop = $('#monthlySheetBackdrop');
  const paymentSheet = $('#paymentSheet');
  const cancelSheet = $('#cancelSheet');
  const openedSheet = getOpenMonthlySheet();

  moveFocusOutOfMonthlySheet(openedSheet);

  if (paymentSheet) {
    paymentSheet.hidden = true;
    paymentSheet.setAttribute('aria-hidden', 'true');
  }

  if (cancelSheet) {
    cancelSheet.hidden = true;
    cancelSheet.setAttribute('aria-hidden', 'true');
  }

  if (backdrop) {
    backdrop.hidden = true;
    backdrop.setAttribute('aria-hidden', 'true');
  }

  unlockMonthlySheetBackground();
  monthlySheetPreviousFocus = null;
}

function openPaymentSheet(uid) {
  const user = getUserById(uid);
  if (!user) return;

  const currentYm = user.expiryDate?.slice(0, 7) || currentYearMonthStr();
  const [year, month] = currentYm.split('-');

  $('#paymentUserId').value = uid;
  const membershipInfo = getUserMembership(user);
  $('#paymentSheetUser').textContent = `${getDisplayName(user)} · ${getEmail(user)}`;

  const expectedAmount = $('#paymentExpectedAmount');
  if (expectedAmount) {
    expectedAmount.textContent = `Monto mensual esperado: ${formatCRC(membershipInfo.monthlyAmount)} · Membresía ${membershipInfo.planName} · Sede ${membershipInfo.sedeName}. La fecha de vencimiento se calcula automáticamente.`;
  }

  setSelectOptions($('#paymentMonth'), MONTHS_ES, month);
  setSelectOptions(
    $('#paymentYear'),
    buildYearOptions().map((value) => ({ value, label: value })),
    year
  );

  const savedMonths = Math.min(Math.max(Number(user.lastPaymentMonths) || 1, 1), 3);
  setSelectOptions(
    $('#paymentDuration'),
    [
      { value: 1, label: '1 mes' },
      { value: 2, label: '2 meses' },
      { value: 3, label: '3 meses' }
    ],
    savedMonths
  );

  showSheet($('#paymentSheet'));
}

function openCancelSheet(uid) {
  const user = getUserById(uid);
  if (!user) return;

  $('#cancelUserId').value = uid;
  $('#cancelSheetUser').textContent = `${getDisplayName(user)} quedará sin autorización para reservar.`;
  showSheet($('#cancelSheet'));
}

function initSheetEvents() {
  $('#monthlySheetBackdrop')?.addEventListener('click', closeAllSheets);
  $('#closePaymentSheet')?.addEventListener('click', closeAllSheets);
  $('#closeCancelSheet')?.addEventListener('click', closeAllSheets);
  $('#dismissCancelBtn')?.addEventListener('click', closeAllSheets);

  $('#confirmPaymentBtn')?.addEventListener('click', async () => {
    const uid = $('#paymentUserId')?.value || '';
    const year = $('#paymentYear')?.value || '';
    const month = $('#paymentMonth')?.value || '';
    const monthsCount = Number($('#paymentDuration')?.value || 1);
    await handleSavePayment(uid, `${year}-${month}`, monthsCount);
  });

  $('#confirmCancelBtn')?.addEventListener('click', async () => {
    const uid = $('#cancelUserId')?.value || '';
    await handleCancelMembership(uid);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAllSheets();
  });
}

function initListEvents() {
  $list()?.addEventListener('click', (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-action');
    const uid = actionEl.getAttribute('data-uid');

    if (action === 'open-payment') {
      openPaymentSheet(uid);
      return;
    }

    if (action === 'open-cancel') {
      openCancelSheet(uid);
    }
  });

  $list()?.addEventListener('change', async (event) => {
    const toggle = event.target.closest('input[type="checkbox"][data-action="toggle-auth"]');
    if (!toggle) return;

    await handleToggleAuthorized(toggle.getAttribute('data-uid'), toggle.checked, toggle);
  });
}

function initPagerEvents() {
  $pager()?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page-action]');
    if (!button) return;

    const action = button.getAttribute('data-page-action');
    if (action === 'prev') MENS_PAGE -= 1;
    if (action === 'next') MENS_PAGE += 1;
    renderMensualidades();
  });
}

function initFilters() {
  refreshDynamicFilters();
  $filter()?.addEventListener('change', () => {
    MENS_PAGE = 1;
    renderMensualidades();
  });

  $sort()?.addEventListener('change', () => {
    MENS_PAGE = 1;
    renderMensualidades();
  });

  $filterSede()?.addEventListener('change', () => {
    MENS_PAGE = 1;
    renderMensualidades();
  });

  $filterAmount()?.addEventListener('change', () => {
    MENS_PAGE = 1;
    renderMensualidades();
  });

  const debouncedRender = debounce(() => {
    MENS_PAGE = 1;
    renderMensualidades();
  }, 150);

  $search()?.addEventListener('input', () => {
    if ($clear()) $clear().hidden = !$search().value;
    debouncedRender();
  });

  $clear()?.addEventListener('click', () => {
    if ($search()) $search().value = '';
    if ($clear()) $clear().hidden = true;
    MENS_PAGE = 1;
    renderMensualidades();
  });

  if ($clear()) $clear().hidden = true;
}

async function initProtected() {
  if (window.lucide) {
    try {
      window.lucide.createIcons();
    } catch {}
  }

  await loadAcademySettings();

  initFilters();
  initListEvents();
  initPagerEvents();
  initSheetEvents();

  await loadMensualidades();
}

ready(() => {
  gateAdminPage()
    .then(initProtected)
    .catch(() => {});
});
