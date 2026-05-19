// ./js/admin.js
// Dashboard Admin:
// - Agenda tipo cliente
// - Pull to refresh
// - Cards de clases por fecha seleccionada
// - Marcación de asistencia por clase

import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  collection,
  getDocs,
  doc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showAlert } from './showAlert.js';
import { gateAdminPage } from './role-guard.js';
import { getSedeById, getSedeOptions, getScheduleSede } from './business/sedes-config.js';

/* -------------------------------------------------------------------------- */
/* Estado runtime                                                             */
/* -------------------------------------------------------------------------- */

let isShuttingDown = false;
let isDashboardRefreshing = false;
let scheduleRows = [];
let selectedMonthDate = new Date();
let selectedDateKey = '';
let selectedFilter = 'all';
let attendanceModalLastFocus = null;
let attendanceModalScrollY = 0;
let pullRefreshBound = false;

/* -------------------------------------------------------------------------- */
/* DOM                                                                        */
/* -------------------------------------------------------------------------- */

const onReady = (fn) => {
  if (document.readyState !== 'loading') fn();
  else document.addEventListener('DOMContentLoaded', fn);
};

function qs(selector) {
  return document.querySelector(selector);
}

function getEls() {
  return {
    shell: qs('.admin-agenda-shell'),
    dateRail: qs('#adminDateRail'),
    classList: qs('#adminClassList'),
    classFilter: qs('#adminClassFilter'),
    monthLabel: qs('#adminCurrentMonthLabel'),
    selectedDateTitle: qs('#adminSelectedDateTitle'),
    prevMonthBtn: qs('#adminPrevMonthBtn'),
    currentMonthBtn: qs('#adminCurrentMonthBtn'),
    refreshBtn: qs('#adminRefreshBtn'),
    asistenciaPopup: qs('#asistenciaPopup')
  };
}

/* -------------------------------------------------------------------------- */
/* Bloqueo del fondo para modal de asistencia                                 */
/* -------------------------------------------------------------------------- */

function lockAttendanceModalBackground() {
  attendanceModalScrollY = window.scrollY || 0;

  document.body.classList.add('admin-attendance-modal-open');
  document.body.style.position = 'fixed';
  document.body.style.top = `-${attendanceModalScrollY}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';
}

function unlockAttendanceModalBackground() {
  document.body.classList.remove('admin-attendance-modal-open');
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.width = '';

  window.scrollTo(0, attendanceModalScrollY);
}

/* -------------------------------------------------------------------------- */
/* Pull refresh                                                               */
/* -------------------------------------------------------------------------- */

function ensurePullRefreshIndicator() {
  const els = getEls();
  if (!els.shell) return null;

  let indicator = els.shell.querySelector('.admin-pull-refresh');

  if (!indicator) {
    indicator = document.createElement('div');
    indicator.className = 'admin-pull-refresh';
    indicator.innerHTML = `
      <span class="admin-pull-refresh__spinner" aria-hidden="true"></span>
      <span class="admin-pull-refresh__text">Suelta para actualizar</span>
    `;
    els.shell.prepend(indicator);
  }

  return indicator;
}

function setPullRefreshText(text) {
  const indicator = ensurePullRefreshIndicator();
  const textEl = indicator?.querySelector('.admin-pull-refresh__text');

  if (textEl) {
    textEl.textContent = text;
  }
}

function setRefreshingUI(active, text = 'Actualizando agenda') {
  const els = getEls();
  const indicator = ensurePullRefreshIndicator();

  if (!els.shell || !indicator) return;

  if (active) {
    setPullRefreshText(text);
    els.shell.classList.add('is-refreshing');
    indicator.classList.add('is-visible', 'is-refreshing');
    return;
  }

  setPullRefreshText('Suelta para actualizar');
  els.shell.classList.remove('is-refreshing', 'is-pulling');
  indicator.classList.remove('is-refreshing');

  window.setTimeout(() => {
    indicator.classList.remove('is-visible');
  }, 180);
}

/**
 * Bloquea el pull-to-refresh interno cuando hay un bottom sheet o modal activo.
 * Sin esto, el menú Más puede disparar la actualización al llegar al borde.
 */
function shouldBlockAdminPullRefresh() {
  return Boolean(
    document.documentElement.classList.contains('more-sheet-open') ||
    document.body.classList.contains('more-sheet-open') ||
    document.querySelector('.admin-more-sheet.active') ||
    document.querySelector('.client-more-sheet.active') ||
    document.querySelector('.app-modal.active') ||
    document.querySelector('.asistencia-modal.active')
  );
}

function resetAdminPullRefreshGesture() {
  const els = getEls();
  const indicator = els.shell?.querySelector('.admin-pull-refresh');

  els.shell?.classList.remove('is-refreshing', 'is-pulling');
  indicator?.classList.remove('is-visible', 'is-refreshing');
  setPullRefreshText('Desliza para actualizar');
}

function setupAdminPullRefresh() {
  if (pullRefreshBound) return;
  pullRefreshBound = true;

  const els = getEls();
  if (!els.shell) return;

  ensurePullRefreshIndicator();

  let startY = 0;
  let distance = 0;
  let pulling = false;

  window.addEventListener('touchstart', (event) => {
    if (isDashboardRefreshing) return;
    if (shouldBlockAdminPullRefresh()) {
      startY = 0;
      distance = 0;
      pulling = false;
      resetAdminPullRefreshGesture();
      return;
    }
    if (window.scrollY > 0) return;

    startY = event.touches?.[0]?.clientY || 0;
    distance = 0;
    pulling = false;
  }, { passive: true });

  window.addEventListener('touchmove', (event) => {
    if (isDashboardRefreshing) return;
    if (shouldBlockAdminPullRefresh()) {
      startY = 0;
      distance = 0;
      pulling = false;
      resetAdminPullRefreshGesture();
      return;
    }
    if (!startY) return;
    if (window.scrollY > 0) return;

    const currentY = event.touches?.[0]?.clientY || 0;
    distance = Math.max(currentY - startY, 0);

    if (distance <= 8) return;

    pulling = true;
    els.shell.classList.add('is-pulling');

    const indicator = ensurePullRefreshIndicator();

    if (indicator) {
      indicator.classList.add('is-visible');
    }

    setPullRefreshText(distance >= 72 ? 'Suelta para actualizar' : 'Desliza para actualizar');

    if (event.cancelable) {
      event.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('touchend', async () => {
    if (shouldBlockAdminPullRefresh()) {
      startY = 0;
      distance = 0;
      pulling = false;
      resetAdminPullRefreshGesture();
      return;
    }

    if (!pulling) {
      startY = 0;
      distance = 0;
      return;
    }

    const shouldRefresh = distance >= 72;

    startY = 0;
    distance = 0;
    pulling = false;

    if (shouldRefresh) {
      await refreshDashboard();
      return;
    }

    els.shell.classList.remove('is-pulling');

    const indicator = ensurePullRefreshIndicator();
    if (indicator) {
      indicator.classList.remove('is-visible');
    }
  }, { passive: true });
}

/* -------------------------------------------------------------------------- */
/* Helpers fecha                                                              */
/* -------------------------------------------------------------------------- */

function pad2(value) {
  return String(value).padStart(2, '0');
}

function toDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function fromDateKey(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

function getMonthStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 12, 0, 0);
}

function getMonthEnd(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 12, 0, 0);
}

function isSameMonth(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

function getMonthLabel(date) {
  return new Intl.DateTimeFormat('es-CR', {
    month: 'long',
    year: 'numeric'
  }).format(date).toUpperCase();
}

function getLongDateLabel(dateKey) {
  if (!dateKey) return 'Selecciona una fecha';

  try {
    const date = fromDateKey(dateKey);

    return new Intl.DateTimeFormat('es-CR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(date);
  } catch {
    return dateKey;
  }
}

function getShortDayLabel(date) {
  return new Intl.DateTimeFormat('es-CR', {
    weekday: 'short'
  }).format(date).replace('.', '').toUpperCase();
}

function formatTime12(hhmm) {
  if (!hhmm) return '';

  const [hStr, mStr = '00'] = String(hhmm).split(':');
  let h = Number(hStr);

  if (!Number.isFinite(h)) return hhmm;

  const suffix = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;

  return `${h}:${mStr.padStart(2, '0').slice(0, 2)} ${suffix}`;
}

function addMinutesToTime(hhmm, minutes = 60) {
  if (!hhmm) return '';

  const [hStr, mStr = '00'] = String(hhmm).split(':');
  const h = Number(hStr);
  const m = Number(mStr);

  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';

  const base = new Date(2000, 0, 1, h, m, 0);
  base.setMinutes(base.getMinutes() + Number(minutes || 60));

  return `${pad2(base.getHours())}:${pad2(base.getMinutes())}`;
}

function escapeHTML(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!parts.length) return '?';

  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

/* -------------------------------------------------------------------------- */
/* Helpers datos                                                              */
/* -------------------------------------------------------------------------- */

function normalizeTimeKey(value) {
  if (!value) return '';

  const text = String(value).trim();
  const match = text.match(/^(\d{1,2}):(\d{2})/);

  if (!match) return text;

  return `${pad2(match[1])}:${match[2]}`;
}

function getClassName(data) {
  return (
    data.className ||
    data.name ||
    data.type ||
    data.classType ||
    data.tipo ||
    'Clase'
  );
}

function getTeacherName(data) {
  return (
    data.teacherName ||
    data.teacher ||
    data.professor ||
    data.instructor ||
    'Sensei Academix'
  );
}

function getScheduleStartTime(data) {
  return normalizeTimeKey(data.startTime || data.time || data.hour || data.hora || '');
}

function getScheduleEndTime(data) {
  const explicit = normalizeTimeKey(data.endTime || data.finishTime || '');
  if (explicit) return explicit;

  const start = getScheduleStartTime(data);
  const duration = Number(data.durationMinutes || data.duration || 60);

  return addMinutesToTime(start, Number.isFinite(duration) && duration > 0 ? duration : 60);
}

function normalizeScheduleDoc(docSnap) {
  const data = docSnap.data() || {};
  const dayOfWeek = Number(data.dayOfWeek ?? NaN);
  const startTime = getScheduleStartTime(data);
  const endTime = getScheduleEndTime(data);
  const sede = getScheduleSede(data);

  return {
    id: docSnap.id,
    raw: data,
    active: data.active !== false,
    dayOfWeek,
    startTime,
    endTime,
    className: getClassName(data),
    teacherName: getTeacherName(data),
    sedeId: sede.sedeId,
    sedeName: sede.sedeName,
    maxCapacity: Number(data.maxCapacity || data.capacity || data.cupos || 0),
    minCapacity: Number(data.minCapacity || data.minimum || 0)
  };
}

async function loadScheduleRows() {
  const snap = await getDocs(collection(db, 'classSchedule'));

  return snap.docs
    .map(normalizeScheduleDoc)
    .filter((item) =>
      item.active &&
      Number.isFinite(item.dayOfWeek) &&
      item.dayOfWeek >= 0 &&
      item.dayOfWeek <= 6 &&
      item.startTime
    )
    .sort((a, b) => {
      if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
      return a.startTime.localeCompare(b.startTime);
    });
}

async function getAttendanceByDay(day) {
  const snap = await getDocs(collection(db, 'asistencias', day, 'usuarios'));

  return snap.docs.map((docSnap) => {
    const data = docSnap.data() || {};

    return {
      uid: docSnap.id,
      nombre: data.nombre || data.name || 'Sin nombre',
      presente: !!data.presente,
      hora: normalizeTimeKey(data.hora || data.startTime || ''),
      raw: data
    };
  });
}

function filterAttendanceByClass(attendanceRows, classItem) {
  const classTime = normalizeTimeKey(classItem.startTime);
  const classId = String(classItem.id || '');

  return attendanceRows.filter((row) => {
    const rowClassId = String(row.raw?.classId || '');
    if (classId && rowClassId) return rowClassId === classId;
    return normalizeTimeKey(row.hora) === classTime;
  });
}

function matchesSelectedSede(item) {
  if (selectedFilter === 'all') return true;
  return String(item.sedeId || 'plaza_real') === selectedFilter;
}

function getVisibleScheduleRows() {
  return scheduleRows.filter(matchesSelectedSede);
}

function getClassesForDate(dateKey) {
  if (!dateKey) return [];

  const date = fromDateKey(dateKey);
  const dow = date.getDay();

  return getVisibleScheduleRows()
    .filter((item) => item.dayOfWeek === dow);
}

/* -------------------------------------------------------------------------- */
/* Render fecha                                                               */
/* -------------------------------------------------------------------------- */

function getAvailableDatesForMonth(monthDate) {
  const enabledDays = new Set(getVisibleScheduleRows().map((item) => item.dayOfWeek));
  const start = getMonthStart(monthDate);
  const end = getMonthEnd(monthDate);
  const dates = [];

  for (
    let cursor = new Date(start);
    cursor <= end;
    cursor.setDate(cursor.getDate() + 1)
  ) {
    if (enabledDays.has(cursor.getDay())) {
      dates.push(new Date(cursor));
    }
  }

  return dates;
}

function chooseDefaultSelectedDate(dates) {
  if (!dates.length) return '';

  const today = new Date();
  const todayKey = toDateKey(today);

  if (isSameMonth(today, selectedMonthDate)) {
    const futureOrToday = dates.find((date) => toDateKey(date) >= todayKey);
    if (futureOrToday) return toDateKey(futureOrToday);
  }

  return toDateKey(dates[0]);
}

function renderDateRail() {
  const els = getEls();
  if (!els.dateRail || !els.monthLabel) return;

  const dates = getAvailableDatesForMonth(selectedMonthDate);

  els.monthLabel.textContent = getMonthLabel(selectedMonthDate);

  if (!dates.length) {
    selectedDateKey = '';
    els.dateRail.innerHTML = `
      <div class="admin-empty-state admin-empty-state--inline">
        No hay fechas disponibles para este mes.
      </div>
    `;
    return;
  }

  const validSelected = dates.some((date) => toDateKey(date) === selectedDateKey);

  if (!validSelected) {
    selectedDateKey = chooseDefaultSelectedDate(dates);
  }

  els.dateRail.innerHTML = dates.map((date) => {
    const dateKey = toDateKey(date);
    const active = dateKey === selectedDateKey ? 'is-active' : '';

    return `
      <button
        class="admin-date-pill ${active}"
        type="button"
        data-date="${dateKey}"
        aria-label="Ver clases del ${escapeHTML(getLongDateLabel(dateKey))}"
      >
        <span>${escapeHTML(getShortDayLabel(date))}</span>
        <strong>${pad2(date.getDate())}</strong>
      </button>
    `;
  }).join('');
}

/* -------------------------------------------------------------------------- */
/* Render filtros                                                             */
/* -------------------------------------------------------------------------- */

function renderClassFilter() {
  const els = getEls();
  if (!els.classFilter) return;

  const current = selectedFilter;
  const sedes = getSedeOptions();

  els.classFilter.innerHTML = `
    <option value="all">Todas las sedes</option>
    ${sedes.map((sede) => `
      <option value="${escapeHTML(sede.id)}">${escapeHTML(sede.name)}</option>
    `).join('')}
  `;

  const validValues = new Set(['all', ...sedes.map((sede) => sede.id)]);
  selectedFilter = validValues.has(current) ? current : 'all';
  els.classFilter.value = selectedFilter;
}

/* -------------------------------------------------------------------------- */
/* Render cards de clases                                                     */
/* -------------------------------------------------------------------------- */

async function renderClassCards() {
  const els = getEls();
  if (!els.classList || !els.selectedDateTitle) return;

  if (!selectedDateKey) {
    els.selectedDateTitle.textContent = 'Sin fechas disponibles';
    els.classList.innerHTML = `
      <div class="admin-empty-state">
        Cuando se configuren clases activas, aparecerán aquí.
      </div>
    `;
    return;
  }

  els.selectedDateTitle.textContent = getLongDateLabel(selectedDateKey);
  els.classList.innerHTML = `<div class="admin-class-skeleton"></div>`;

  const classes = getClassesForDate(selectedDateKey);

  if (!classes.length) {
    els.classList.innerHTML = `
      <div class="admin-empty-state">
        No hay clases configuradas para esta fecha.
      </div>
    `;
    return;
  }

  let attendanceRows = [];

  try {
    attendanceRows = await getAttendanceByDay(selectedDateKey);
  } catch (error) {
    console.error('[admin] No se pudo cargar asistencia del día:', error);
    showAlert('No se pudo cargar la asistencia del día.', 'error');
  }

  els.classList.innerHTML = classes.map((classItem) => {
    const rows = filterAttendanceByClass(attendanceRows, classItem);
    const total = rows.length;
    const present = rows.filter((row) => row.presente).length;
    const capacity = Number.isFinite(classItem.maxCapacity) && classItem.maxCapacity > 0
      ? classItem.maxCapacity
      : total;

    const percentage = capacity > 0
      ? Math.min((total / capacity) * 100, 100)
      : 0;

    const badgeClass = total > 0 ? '' : 'is-empty';
    const badgeText = classItem.maxCapacity > 0
      ? `${present}/${total} presentes · ${total}/${classItem.maxCapacity} cupos`
      : `${present}/${total} presentes`;

    const disabled = total <= 0 ? 'disabled' : '';

    return `
      <article class="admin-class-card">
        <div class="admin-class-card__time">
          <strong>${escapeHTML(formatTime12(classItem.startTime))}</strong>
          <span>
            ${escapeHTML(formatTime12(classItem.startTime))}
            ${classItem.endTime ? `– ${escapeHTML(formatTime12(classItem.endTime))}` : ''}
          </span>
        </div>

        <div class="admin-class-card__body">
          <div class="admin-class-card__topline">
            <h3>${escapeHTML(classItem.className)}</h3>
            <span class="admin-class-card__badge ${badgeClass}">
              ${escapeHTML(badgeText)}
            </span>
          </div>

          <div class="admin-class-card__meta">
            <i class="bi bi-person-circle"></i>
            <span>${escapeHTML(classItem.teacherName)}</span>
          </div>

          <div class="admin-class-card__meta">
            <i class="bi bi-geo-alt"></i>
            <span>${escapeHTML(getSedeById(classItem.sedeId).name)}</span>
          </div>

          <div class="admin-class-card__capacity" aria-hidden="true">
            <span style="width:${percentage}%"></span>
          </div>
        </div>

        <button
          class="admin-class-card__cta"
          type="button"
          data-class-id="${escapeHTML(classItem.id)}"
          ${disabled}
        >
          ${total > 0 ? 'Marcar asistencia' : 'Sin reservas'}
        </button>
      </article>
    `;
  }).join('');
}

/* -------------------------------------------------------------------------- */
/* Modal de asistencia                                                        */
/* -------------------------------------------------------------------------- */

function updateAttendanceStats(card, list) {
  const total = list.length;
  const present = list.filter((item) => item.presente).length;
  const absent = Math.max(total - present, 0);

  const presentEl = card.querySelector('[data-att-stat="present"]');
  const absentEl = card.querySelector('[data-att-stat="absent"]');
  const totalEl = card.querySelector('[data-att-stat="total"]');

  if (presentEl) presentEl.textContent = String(present);
  if (absentEl) absentEl.textContent = String(absent);
  if (totalEl) totalEl.textContent = String(total);
}

function moveFocusOutOfAttendanceModal(overlay) {
  const active = document.activeElement;

  if (active instanceof HTMLElement && overlay.contains(active)) {
    active.blur();
  }

  if (
    attendanceModalLastFocus instanceof HTMLElement &&
    document.body.contains(attendanceModalLastFocus) &&
    !overlay.contains(attendanceModalLastFocus)
  ) {
    try {
      attendanceModalLastFocus.focus({ preventScroll: true });
      return;
    } catch {
      // Best-effort.
    }
  }

  const fallback =
    document.querySelector('#adminRefreshBtn') ||
    document.querySelector('.admin-bottom-nav__item') ||
    document.body;

  if (fallback instanceof HTMLElement) {
    try {
      fallback.focus({ preventScroll: true });
    } catch {
      // Best-effort.
    }
  }
}

async function guardarAsistencia(day, uid, presente) {
  try {
    await updateDoc(doc(db, 'asistencias', day, 'usuarios', uid), { presente });
    showAlert('Asistencia actualizada', 'success');
  } catch (error) {
    console.error('[admin] Error al guardar asistencia:', error);
    showAlert('Error al guardar asistencia', 'error');
    throw error;
  }
}

function abrirPopupAsistencia(list, day, classItem, triggerEl = null) {
  const overlay = document.getElementById('asistenciaPopup');
  if (!overlay) return;

  attendanceModalLastFocus = triggerEl instanceof HTMLElement
    ? triggerEl
    : document.activeElement;

  const safeList = Array.isArray(list) ? list : [];
  const title = `${formatTime12(classItem.startTime)} — ${classItem.className}`;

  overlay.innerHTML = `
    <div class="att-card" role="dialog" aria-modal="true" aria-label="Marcar asistencia">
      <div class="att-handle"></div>

      <div class="att-head">
        <h3 class="att-title">
          ${escapeHTML(title)}
          <span>${escapeHTML(getLongDateLabel(day))}</span>
        </h3>

        <button type="button" class="att-close-btn" aria-label="Cerrar"></button>
      </div>

      <div class="att-meta">
        <div class="att-meta__main">
          <span class="att-meta__class">${escapeHTML(classItem.className)}</span>
          <span class="att-meta__teacher">Profe: ${escapeHTML(classItem.teacherName)}</span>
          <span class="att-meta__date">
            ${escapeHTML(formatTime12(classItem.startTime))}
            ${classItem.endTime ? `– ${escapeHTML(formatTime12(classItem.endTime))}` : ''}
          </span>
        </div>
      </div>

      <div class="att-stats">
        <div class="att-stat att-stat--present">
          <strong data-att-stat="present">0</strong>
          <span>Presentes</span>
        </div>

        <div class="att-stat att-stat--absent">
          <strong data-att-stat="absent">0</strong>
          <span>Ausentes</span>
        </div>

        <div class="att-stat">
          <strong data-att-stat="total">0</strong>
          <span>Total</span>
        </div>
      </div>

      <div class="att-list" aria-label="Lista de estudiantes"></div>

      <div class="att-footer">
        <button type="button" class="att-footer-btn">Listo</button>
      </div>
    </div>
  `;

  const card = overlay.querySelector('.att-card');
  const listEl = overlay.querySelector('.att-list');
  const closeBtn = overlay.querySelector('.att-close-btn');
  const doneBtn = overlay.querySelector('.att-footer-btn');

  updateAttendanceStats(card, safeList);

  if (!safeList.length) {
    listEl.innerHTML = `
      <p class="att-empty">
        No hay reservas registradas para esta clase.
      </p>
    `;
  } else {
    listEl.innerHTML = safeList.map((item, index) => `
      <div class="att-item" data-att-uid="${escapeHTML(item.uid)}">
        <div class="att-item__main">
          <div class="att-avatar">${escapeHTML(getInitials(item.nombre))}</div>

          <div class="att-person">
            <strong title="${escapeHTML(item.nombre)}">${escapeHTML(item.nombre)}</strong>
            <span>${item.presente ? 'Presente' : 'Ausente'}</span>
          </div>
        </div>

        <label class="att-switch" aria-label="Cambiar asistencia de ${escapeHTML(item.nombre)}">
          <input
            type="checkbox"
            ${item.presente ? 'checked' : ''}
            data-att-index="${index}"
          />
          <span class="att-slider"></span>
        </label>
      </div>
    `).join('');
  }

  function closeOverlay() {
    moveFocusOutOfAttendanceModal(overlay);

    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.onclick = null;

    window.removeEventListener('keydown', onAttendanceModalKeydown);
    unlockAttendanceModalBackground();

    attendanceModalLastFocus = null;
  }

  function onAttendanceModalKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeOverlay();
    }
  }

  closeBtn?.addEventListener('click', closeOverlay);

  doneBtn?.addEventListener('click', async () => {
    closeOverlay();
    await renderClassCards();
  });

  overlay.onclick = (event) => {
    if (event.target === overlay) {
      closeOverlay();
    }
  };

  listEl.addEventListener('change', async (event) => {
    const input = event.target.closest('input[type="checkbox"][data-att-index]');
    if (!input) return;

    const index = Number(input.dataset.attIndex);
    const item = safeList[index];

    if (!item) return;

    const nextValue = input.checked;
    const row = input.closest('.att-item');
    const stateText = row?.querySelector('.att-person span');

    input.disabled = true;

    try {
      await guardarAsistencia(day, item.uid, nextValue);

      item.presente = nextValue;

      if (stateText) {
        stateText.textContent = nextValue ? 'Presente' : 'Ausente';
      }

      updateAttendanceStats(card, safeList);
    } catch {
      input.checked = !nextValue;
    } finally {
      input.disabled = false;
    }
  });

  lockAttendanceModalBackground();

  overlay.classList.add('active');
  overlay.setAttribute('aria-hidden', 'false');

  window.addEventListener('keydown', onAttendanceModalKeydown);

  window.requestAnimationFrame(() => {
    closeBtn?.focus({ preventScroll: true });
  });
}

/* -------------------------------------------------------------------------- */
/* Render general                                                             */
/* -------------------------------------------------------------------------- */

async function renderDashboard() {
  renderDateRail();
  renderClassFilter();
  await renderClassCards();
}

async function refreshDashboard() {
  if (isDashboardRefreshing) return;

  const els = getEls();
  isDashboardRefreshing = true;
  setRefreshingUI(true, 'Actualizando agenda');

  if (els.dateRail) {
    els.dateRail.innerHTML = `
      <div class="admin-date-skeleton"></div>
      <div class="admin-date-skeleton"></div>
      <div class="admin-date-skeleton"></div>
    `;
  }

  if (els.classList) {
    els.classList.innerHTML = `<div class="admin-class-skeleton"></div>`;
  }

  try {
    scheduleRows = await loadScheduleRows();
    await renderDashboard();
  } catch (error) {
    console.error('[admin] Error cargando agenda administrativa:', error);

    if (els.dateRail) {
      els.dateRail.innerHTML = `
        <div class="admin-empty-state">
          No se pudo cargar la agenda administrativa.
        </div>
      `;
    }

    if (els.classList) {
      els.classList.innerHTML = '';
    }

    showAlert('No se pudo cargar la agenda administrativa.', 'error');
  } finally {
    window.setTimeout(() => {
      isDashboardRefreshing = false;
      setRefreshingUI(false);
    }, 220);
  }
}

/* -------------------------------------------------------------------------- */
/* Eventos UI                                                                 */
/* -------------------------------------------------------------------------- */

function bindUIEvents() {
  const els = getEls();

  setupAdminPullRefresh();

  els.dateRail?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-date]');
    if (!btn) return;

    selectedDateKey = btn.dataset.date || '';
    await renderDashboard();
  });

  els.classFilter?.addEventListener('change', async () => {
    selectedFilter = els.classFilter.value || 'all';
    selectedDateKey = '';
    await renderDashboard();
  });

  els.prevMonthBtn?.addEventListener('click', async () => {
    selectedMonthDate = new Date(
      selectedMonthDate.getFullYear(),
      selectedMonthDate.getMonth() - 1,
      1,
      12,
      0,
      0
    );

    selectedDateKey = '';
    await renderDashboard();
  });

  els.currentMonthBtn?.addEventListener('click', async () => {
    selectedMonthDate = new Date();
    selectedDateKey = '';
    await renderDashboard();
  });

  els.refreshBtn?.addEventListener('click', async () => {
    await refreshDashboard();
  });

  els.classList?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-class-id]');
    if (!btn || btn.disabled) return;

    const classId = btn.dataset.classId;
    const classItem = scheduleRows.find((item) => item.id === classId);

    if (!classItem || !selectedDateKey) return;

    btn.disabled = true;

    try {
      const dayRows = await getAttendanceByDay(selectedDateKey);
      const classRows = filterAttendanceByClass(dayRows, classItem);

      abrirPopupAsistencia(classRows, selectedDateKey, classItem, btn);
    } catch (error) {
      console.error('[admin] Error abriendo asistencia:', error);
      showAlert('No se pudo abrir la asistencia de esta clase.', 'error');
    } finally {
      btn.disabled = false;
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Bootstrap                                                                  */
/* -------------------------------------------------------------------------- */

async function iniciarPanelAdmin() {
  bindUIEvents();
  await refreshDashboard();
}

onReady(() => {
  if (window.lucide) {
    try { window.lucide.createIcons(); } catch {}
  }

  window.addEventListener('app:before-signout', () => {
    isShuttingDown = true;
  });

  onAuthStateChanged(auth, (user) => {
    if (!user) {
      isShuttingDown = true;
    }
  });

  (async () => {
    await gateAdminPage();

    if (isShuttingDown) return;

    await iniciarPanelAdmin();
  })();
});