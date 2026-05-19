// ./js/client-agenda.js
// Agenda móvil del cliente: fechas disponibles, filtros, reserva y cancelación.

import { auth, db } from './firebase-config.js';
import { appUrl } from './app-version.js';
import {
  canMembershipAccessSchedule,
  getMembershipAccessSummary,
  getSedeById,
  getSedeOptions,
  getScheduleSede,
  getUserMembership
} from './business/sedes-config.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  setDoc,
  Timestamp,
  where,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import { showAlert } from './showAlert.js';

const CR_TZ = 'America/Costa_Rica';
const CR_OFFSET = '-06:00';
const LOOKAHEAD_DAYS = 45;
const PULL_REFRESH_THRESHOLD = 74;
const PULL_REFRESH_MAX_DISTANCE = 118;

const state = {
  currentUser: null,
  userData: null,
  scheduleBlocks: [],
  calendarExceptionsMap: {},
  availableDates: [],
  selectedDate: '',
  activeFilter: 'all',
  monthCursor: null,
  reservationsByDate: new Map(),
  ownReservationsByDateTime: new Map(),
  reservationCountsByBlock: new Map()
};

const pullRefreshState = {
  bound: false,
  active: false,
  refreshing: false,
  startX: 0,
  startY: 0,
  distance: 0
};

let sheetScrollY = 0;

/**
 * Horario base temporal.
 * Solo se usa si classSchedule todavía no existe o no devuelve clases activas.
 */
const DEFAULT_SCHEDULE_BLOCKS = [
  {
    id: 'default-friday-2030',
    dayOfWeek: 5,
    startTime: '20:30',
    endTime: '',
    type: 'General',
    professorName: 'Sensei Academix',
    sedeId: 'plaza_real',
    sedeName: 'Alajuela - Plaza Real',
    minCapacity: 1,
    maxCapacity: 20,
    colorKey: 'general',
    active: true,
    source: 'fallback'
  },
  {
    id: 'default-saturday-0900',
    dayOfWeek: 6,
    startTime: '09:00',
    endTime: '',
    type: 'General',
    professorName: 'Sensei Academix',
    sedeId: 'plaza_real',
    sedeName: 'Alajuela - Plaza Real',
    minCapacity: 1,
    maxCapacity: 20,
    colorKey: 'general',
    active: true,
    source: 'fallback'
  }
];

const $ = (selector) => document.querySelector(selector);

function getDefaultScheduleBlocks() {
  return DEFAULT_SCHEDULE_BLOCKS.map((block) => ({ ...block }));
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function todayCR() {
  const date = new Date().toLocaleDateString('en-CA', { timeZone: CR_TZ });
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

function toDateStr(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function monthStartCR(baseDate = todayCR()) {
  return new Date(Date.UTC(
    baseDate.getUTCFullYear(),
    baseDate.getUTCMonth(),
    1,
    12,
    0,
    0
  ));
}

function monthEndCR(baseDate = todayCR()) {
  return new Date(Date.UTC(
    baseDate.getUTCFullYear(),
    baseDate.getUTCMonth() + 1,
    0,
    12,
    0,
    0
  ));
}

function shiftMonth(baseDate, delta) {
  return new Date(Date.UTC(
    baseDate.getUTCFullYear(),
    baseDate.getUTCMonth() + delta,
    1,
    12,
    0,
    0
  ));
}

function isSameMonth(dateStr, monthDate) {
  const [year, month] = String(dateStr).split('-').map(Number);
  return year === monthDate.getUTCFullYear() && month === monthDate.getUTCMonth() + 1;
}

function compareDateStr(a, b) {
  return String(a || '').localeCompare(String(b || ''));
}

function normalizeFilterKey(value = '') {
  return String(value).trim().toLowerCase();
}

function sanitizeCounterPart(value = '') {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'general';
}

function getReservationCounterId(dateStr, blockOrData = {}) {
  const rawClassId = blockOrData.classId || blockOrData.id || 'general';
  const rawTime = blockOrData.time || blockOrData.startTime || '00:00';
  return `${sanitizeCounterPart(dateStr)}__${sanitizeCounterPart(rawClassId)}__${sanitizeCounterPart(rawTime)}`;
}

function getAttendanceDocIds(uid, time, classId = '') {
  const safeUid = sanitizeCounterPart(uid);
  const safeTime = String(time || '').replace(':', '-');
  const safeClassId = sanitizeCounterPart(classId || '');

  const legacyTimeId = `${safeUid}_${safeTime}`;
  const classIdId = classId ? `${safeUid}_${safeClassId}_${safeTime}` : legacyTimeId;

  return Array.from(new Set([classIdId, legacyTimeId, uid].filter(Boolean)));
}

function getDowFromDateStr(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
}

function getCRNowParts() {
  const date = new Date().toLocaleDateString('en-CA', { timeZone: CR_TZ });
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: CR_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date());

  return { date, time };
}

function crDateTime(dateStr, timeStr) {
  return new Date(`${dateStr}T${timeStr}:00${CR_OFFSET}`);
}

function canBook(dateStr, timeStr) {
  const { date: today, time: nowTime } = getCRNowParts();
  const now = crDateTime(today, nowTime);
  const slot = crDateTime(dateStr, timeStr);
  const diff = slot - now;

  if (diff <= 0) return { ok: false, reason: 'during_or_after' };
  if (dateStr === today && diff < 60 * 60 * 1000) return { ok: false, reason: 'lt1h' };

  return { ok: true };
}

function isDateInCurrentMonthCR(dateStr) {
  const today = todayCR();
  const [year, month] = String(dateStr).split('-').map(Number);

  return year === today.getUTCFullYear() && month === today.getUTCMonth() + 1;
}

function isExpiredUser(userData = {}) {
  if (userData.autorizado === false) return true;
  if (!userData.expiryDate) return false;

  const [year, month, day] = String(userData.expiryDate).split('-').map(Number);
  if (![year, month, day].every(Number.isFinite)) return false;

  const expiry = new Date(year, month - 1, day, 23, 59, 59, 999);
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: CR_TZ }));

  return expiry < now;
}

function isPrivilegedUser(userData = {}) {
  const roles = Array.isArray(userData.roles) ? userData.roles : [];
  return roles.includes('admin') || roles.includes('dev') || roles.includes('professor');
}

function canUserReserve() {
  if (!state.userData) return false;
  if (isPrivilegedUser(state.userData)) return true;
  if (state.userData.banned === true) return false;

  return state.userData.autorizado === true && !isExpiredUser(state.userData);
}

function canUserReserveForDate(dateStr) {
  if (!state.userData) return false;
  if (isPrivilegedUser(state.userData)) return true;
  if (state.userData.banned === true) return false;
  if (state.userData.autorizado !== true) return false;

  /**
   * Regla del negocio:
   * El estudiante solo puede reservar fechas del mes actual.
   * Las fechas de otros meses pueden mostrarse como vista previa,
   * pero no quedan reservables hasta que ese mes sea el actual.
   */
  if (!isDateInCurrentMonthCR(dateStr)) return false;

  const expiryDate = state.userData.expiryDate;
  if (!expiryDate) return true;

  return compareDateStr(expiryDate, dateStr) >= 0;
}

function formatTime12(hhmm) {
  if (!hhmm) return '';

  const [hourRaw, minuteRaw = '00'] = String(hhmm).split(':');
  let hour = Number(hourRaw);

  if (!Number.isFinite(hour)) return hhmm;

  const suffix = hour >= 12 ? 'pm' : 'am';
  hour = hour % 12 || 12;

  return `${hour}:${minuteRaw.padStart(2, '0').slice(0, 2)} ${suffix}`;
}

function formatRange12(startTime, endTime) {
  if (!endTime) return formatTime12(startTime);
  return `${formatTime12(startTime)} – ${formatTime12(endTime)}`;
}

function formatLongDate(dateStr) {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  return new Intl.DateTimeFormat('es-CR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: CR_TZ
  }).format(date);
}

function formatMonthLabel(dateStr = '') {
  let date = todayCR();

  if (dateStr) {
    const [year, month, day = 1] = String(dateStr).split('-').map(Number);

    if ([year, month, day].every(Number.isFinite)) {
      date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    }
  }

  return new Intl.DateTimeFormat('es-CR', {
    month: 'long',
    year: 'numeric',
    timeZone: CR_TZ
  }).format(date);
}

function normalizeCapacity(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeBlock(raw = {}, fallback = {}) {
  const startTime = raw.startTime || raw.time || raw.hora || '';
  const endTime = raw.endTime || raw.end || '';
  const sede = getScheduleSede({ ...fallback, ...raw });

  return {
    id: raw.id || fallback.id || '',
    dayOfWeek: Number(raw.dayOfWeek ?? fallback.dayOfWeek ?? NaN),
    startTime,
    endTime,
    type: raw.type || raw.classType || raw.title || raw.name || fallback.type || 'Clase',
    professorId: raw.professorId || raw.profId || fallback.professorId || '',
    professorName: raw.professorName || raw.profName || raw.instructor || fallback.professorName || 'Academix',
    sedeId: sede.sedeId,
    sedeName: sede.sedeName,
    minCapacity: normalizeCapacity(raw.minCapacity ?? raw.minRequired ?? raw.minimo ?? fallback.minCapacity),
    maxCapacity: normalizeCapacity(raw.maxCapacity ?? raw.capacity ?? raw.capacidad ?? fallback.maxCapacity),
    colorKey: raw.colorKey || raw.type || raw.classType || fallback.colorKey || 'general',
    active: raw.active !== false
  };
}

async function loadClassSchedule() {
  try {
    const snap = await getDocs(collection(db, 'classSchedule'));
    const blocks = [];

    snap.forEach((docSnap) => {
      const block = normalizeBlock({ id: docSnap.id, ...docSnap.data() });

      if (block.active && Number.isFinite(block.dayOfWeek) && block.startTime) {
        blocks.push(block);
      }
    });

    state.scheduleBlocks = blocks.length
      ? blocks.sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
      : getDefaultScheduleBlocks();
  } catch (error) {
    console.warn('[client-agenda] No se pudo leer classSchedule. Se usará horario base temporal:', error);
    state.scheduleBlocks = getDefaultScheduleBlocks();
  }
}

async function loadCalendarExceptions() {
  try {
    const snap = await getDocs(collection(db, 'calendarExceptions'));
    const map = {};

    snap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      if (!data.date) return;

      map[data.date] = {
        action: data.action || 'block',
        reason: data.reason || '',
        overrideSlots: Array.isArray(data.overrideSlots) ? data.overrideSlots : [],
        addSlots: Array.isArray(data.addSlots) ? data.addSlots : []
      };
    });

    state.calendarExceptionsMap = map;
  } catch (error) {
    console.warn('[client-agenda] No se pudieron cargar excepciones:', error);
    state.calendarExceptionsMap = {};
  }
}

function matchesActiveSedeFilter(block) {
  if (state.activeFilter === 'all') return true;
  return String(block.sedeId || 'plaza_real') === state.activeFilter;
}

function applyActiveSedeFilter(blocks = []) {
  return blocks.filter(matchesActiveSedeFilter);
}

function getCurrentMembership() {
  return getUserMembership(state.userData || {});
}

function canAccessBlockByMembership(block) {
  if (isPrivilegedUser(state.userData || {})) return true;
  return canMembershipAccessSchedule(getCurrentMembership(), block);
}

function applyMembershipAccessFilter(blocks = []) {
  return blocks.filter(canAccessBlockByMembership);
}

function applyVisibleClassFilters(blocks = []) {
  return applyActiveSedeFilter(applyMembershipAccessFilter(blocks));
}

function getMembershipEmptyMessage() {
  if (isPrivilegedUser(state.userData || {})) {
    return 'No hay clases para el filtro seleccionado en esta fecha.';
  }

  const membership = getCurrentMembership();
  return `No hay clases incluidas en tu membresía ${membership.planName} para este filtro. ${getMembershipAccessSummary(membership)}`;
}

function getBlocksForDate(dateStr, { applyFilter = false } = {}) {
  const dow = getDowFromDateStr(dateStr);
  const exception = state.calendarExceptionsMap[dateStr];

  const baseBlocks = state.scheduleBlocks
    .filter((block) => block.active !== false && block.dayOfWeek === dow)
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

  const maybeFilter = (blocks) => {
    const membershipBlocks = applyMembershipAccessFilter(blocks);
    return applyFilter ? applyActiveSedeFilter(membershipBlocks) : membershipBlocks;
  };

  if (!exception) return maybeFilter(baseBlocks);

  if (exception.action === 'block') return [];

  const normalizeSpecialSlots = (slots, prefix) => slots
    .map((slot, index) => normalizeBlock(slot, {
      id: `${prefix}-${dateStr}-${index}`,
      dayOfWeek: dow,
      type: 'Clase especial',
      professorName: 'Academix'
    }))
    .filter((block) => block.startTime);

  if (exception.action === 'override') {
    return maybeFilter(normalizeSpecialSlots(exception.overrideSlots, 'override')
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')));
  }

  if (exception.action === 'add') {
    return maybeFilter(baseBlocks.concat(normalizeSpecialSlots(exception.addSlots, 'add'))
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')));
  }

  return maybeFilter(baseBlocks);
}

function findFirstUpcomingDateWithClasses() {
  const today = todayCR();

  for (let i = 0; i < LOOKAHEAD_DAYS; i += 1) {
    const date = addDays(today, i);
    const dateStr = toDateStr(date);
    const blocks = getBlocksForDate(dateStr);

    if (blocks.length) return date;
  }

  return today;
}

function buildAvailableDates() {
  if (!state.monthCursor) {
    state.monthCursor = monthStartCR(findFirstUpcomingDateWithClasses());
  }

  const todayStr = toDateStr(todayCR());
  const start = monthStartCR(state.monthCursor);
  const end = monthEndCR(state.monthCursor);
  const dates = [];

  for (let date = new Date(start.getTime()); date <= end; date = addDays(date, 1)) {
    const dateStr = toDateStr(date);
    const isCurrentMonth = isSameMonth(dateStr, todayCR());

    /**
     * En el mes actual solo se muestran fechas desde hoy en adelante.
     * En meses futuros/anteriores se muestran las fechas configuradas del mes
     * como vista previa o revisión.
     */
    if (isCurrentMonth && compareDateStr(dateStr, todayStr) < 0) continue;

    const blocks = getBlocksForDate(dateStr, { applyFilter: true });
    if (!blocks.length) continue;

    dates.push({
      date: dateStr,
      blocks,
      dayShort: new Intl.DateTimeFormat('es-CR', {
        weekday: 'short',
        timeZone: CR_TZ
      }).format(date).replace('.', '').toUpperCase(),
      dayNumber: new Intl.DateTimeFormat('es-CR', {
        day: '2-digit',
        timeZone: CR_TZ
      }).format(date)
    });
  }

  state.availableDates = dates;

  if (!state.selectedDate || !dates.some((item) => item.date === state.selectedDate)) {
    state.selectedDate = dates[0]?.date || '';
  }
}

async function loadReservationsForVisibleDates() {
  state.reservationsByDate = new Map();
  state.ownReservationsByDateTime = new Map();
  state.reservationCountsByBlock = new Map();

  if (!state.availableDates.length || !state.currentUser) return;

  const visibleSet = new Set(state.availableDates.map((item) => item.date));

  /**
   * Los estudiantes no deben leer todas las reservas porque eso expone datos de otros usuarios
   * y las reglas de Firestore lo bloquean. Para cupos se usa reservationCounts, una colección
   * sin datos personales que guarda únicamente contadores por fecha/hora/clase.
   */
  const countsSnap = await getDocs(collection(db, 'reservationCounts'));
  countsSnap.forEach((docSnap) => {
    const data = docSnap.data() || {};
    if (!data.date || !visibleSet.has(data.date)) return;

    const counterKey = getReservationCounterId(data.date, {
      classId: data.classId || '',
      time: data.time || data.startTime || ''
    });

    state.reservationCountsByBlock.set(counterKey, Math.max(0, Number(data.count || 0)));
  });

  const ownQuery = query(
    collection(db, 'reservations'),
    where('userId', '==', state.currentUser.uid)
  );

  const ownSnap = await getDocs(ownQuery);

  ownSnap.forEach((docSnap) => {
    const data = docSnap.data() || {};
    if (!data.date || !data.time) return;

    const blockKey = `${data.date}__${data.classId || ''}__${data.time}`;
    const timeOnlyKey = `${data.date}____${data.time}`;

    state.ownReservationsByDateTime.set(blockKey, { id: docSnap.id, ...data });
    state.ownReservationsByDateTime.set(timeOnlyKey, { id: docSnap.id, ...data });
  });
}

function countReservationsForBlock(dateStr, block) {
  const counterKey = getReservationCounterId(dateStr, block);
  return Math.max(0, Number(state.reservationCountsByBlock.get(counterKey) || 0));
}

function getOwnReservation(dateStr, block) {
  const blockId = block.id || block.classId || '';

  return state.ownReservationsByDateTime.get(`${dateStr}__${blockId}__${block.startTime}`) ||
    state.ownReservationsByDateTime.get(`${dateStr}____${block.startTime}`) ||
    null;
}

function updateHeader() {
  const name =
    state.userData?.nombre ||
    state.userData?.nombres ||
    state.currentUser?.email?.split('@')[0] ||
    'Estudiante';

  const firstName = String(name).trim().split(/\s+/)[0] || 'Estudiante';

  const greeting = $('#clientGreeting');
  const avatar = $('#clientAvatarInitial');
  const monthLabel = $('#currentMonthLabel');

  if (greeting) greeting.textContent = `Hola, ${firstName}`;
  if (avatar) avatar.textContent = firstName.slice(0, 1).toUpperCase();

  const labelDate = state.monthCursor ? toDateStr(state.monthCursor) : state.selectedDate;
  if (monthLabel) monthLabel.textContent = formatMonthLabel(labelDate);

  const banner = $('#membershipBanner');
  if (banner) {
    banner.hidden = canUserReserve();
  }
}

function renderDateRail() {
  const rail = $('#clientDateRail');
  if (!rail) return;

  rail.innerHTML = '';

  if (!state.availableDates.length) {
    rail.innerHTML = `
      <div class="client-empty-state client-empty-state--inline">
        No hay fechas disponibles para este mes.
      </div>
    `;
    return;
  }

  state.availableDates.forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'client-date-pill';
    button.dataset.date = item.date;
    button.setAttribute('aria-pressed', String(item.date === state.selectedDate));

    if (item.date === state.selectedDate) {
      button.classList.add('is-active');
    }

    if (!isDateInCurrentMonthCR(item.date)) {
      button.classList.add('is-preview');
    }

    button.innerHTML = `
      <span>${escapeHtml(item.dayShort)}</span>
      <strong>${escapeHtml(item.dayNumber)}</strong>
    `;

    button.addEventListener('click', () => {
      state.selectedDate = item.date;
      updateHeader();
      renderDateRail();
      renderClassFilter();
      renderClasses();
    });

    rail.appendChild(button);
  });
}

function renderClassFilter() {
  const select = $('#clientClassFilter');
  if (!select) return;

  const sedeOptions = getSedeOptions();

  select.innerHTML = `
    <option value="all">Todas las sedes</option>
    ${sedeOptions.map((sede) => `
      <option value="${escapeHtml(sede.id)}">
        ${escapeHtml(sede.name)}
      </option>
    `).join('')}
  `;

  const validValues = new Set(['all', ...sedeOptions.map((sede) => sede.id)]);

  if (!validValues.has(state.activeFilter)) {
    state.activeFilter = 'all';
  }

  select.value = state.activeFilter;
}

function renderClasses() {
  const title = $('#selectedDateTitle');
  const list = $('#clientClassList');

  if (!list || !title) return;

  list.innerHTML = '';

  if (!state.selectedDate) {
    title.textContent = 'Sin fechas disponibles';
    list.innerHTML = `
      <div class="client-empty-state">
        No hay clases configuradas para este mes.
      </div>
    `;
    return;
  }

  const day = state.availableDates.find((item) => item.date === state.selectedDate);
  const rawBlocks = day?.blocks || [];
  const blocks = applyVisibleClassFilters(rawBlocks);

  title.textContent = formatLongDate(state.selectedDate);

  if (!blocks.length) {
    list.innerHTML = `
      <div class="client-empty-state">
        ${escapeHtml(getMembershipEmptyMessage())}
      </div>
    `;
    return;
  }

  blocks.forEach((block) => {
    const reservedCount = countReservationsForBlock(state.selectedDate, block);
    const maxCapacity = normalizeCapacity(block.maxCapacity);
    const ownReservation = getOwnReservation(state.selectedDate, block);
    const full = maxCapacity ? reservedCount >= maxCapacity : false;
    const canReserve = canUserReserveForDate(state.selectedDate) && canAccessBlockByMembership(block);
    const bookingCheck = canBook(state.selectedDate, block.startTime);
    const isCurrentMonthDate = isDateInCurrentMonthCR(state.selectedDate);

    let ctaText = 'Reservar';
    let ctaClass = 'client-class-card__cta';
    let disabled = false;
    let action = 'reserve';

    if (ownReservation) {
      ctaText = 'Cancelar';
      ctaClass += ' is-reserved';
      action = 'cancel';
    } else if (!isCurrentMonthDate) {
      ctaText = 'Próximo mes';
      disabled = true;
    } else if (!canReserve) {
      ctaText = 'Pagar';
      ctaClass += ' is-warning';
      action = 'pay';
    } else if (!bookingCheck.ok) {
      ctaText = 'Cerrado';
      disabled = true;
    } else if (full) {
      ctaText = 'Lleno';
      disabled = true;
    }

    const capacityText = maxCapacity
      ? `${reservedCount}/${maxCapacity} cupos`
      : `${reservedCount} reservados`;

    const progress = maxCapacity ? Math.min((reservedCount / maxCapacity) * 100, 100) : 0;

    const article = document.createElement('article');
    article.className = 'client-class-card';

    article.innerHTML = `
      <div class="client-class-card__time">
        <strong>${escapeHtml(formatTime12(block.startTime))}</strong>
        <span>${escapeHtml(block.endTime ? formatRange12(block.startTime, block.endTime) : 'Clase')}</span>
      </div>

      <div class="client-class-card__body">
        <div class="client-class-card__topline">
          <h3>${escapeHtml(block.type || 'Clase')}</h3>
          <span class="client-class-card__badge ${full ? 'is-full' : ''}">
            ${escapeHtml(capacityText)}
          </span>
        </div>

        <p class="client-class-card__meta">
          <i class="bi bi-person-circle"></i>
          ${escapeHtml(block.professorName || 'Academix')}
        </p>

        <p class="client-class-card__meta client-class-card__meta--sede">
          <i class="bi bi-geo-alt"></i>
          ${escapeHtml(getSedeById(block.sedeId).name)}
        </p>

        <div class="client-class-card__capacity" aria-hidden="true">
          <span style="width:${progress}%"></span>
        </div>
      </div>

      <button
        class="${ctaClass}"
        type="button"
        data-action="${action}"
        ${disabled ? 'disabled' : ''}
      >
        ${escapeHtml(ctaText)}
      </button>
    `;

    article.querySelector('button')?.addEventListener('click', () => {
      handleClassAction(action, state.selectedDate, block, ownReservation);
    });

    list.appendChild(article);
  });
}

function lockSheetScroll() {
  sheetScrollY = window.scrollY || 0;

  document.body.classList.add('modal-open');
  document.body.style.position = 'fixed';
  document.body.style.top = `-${sheetScrollY}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';
}

function unlockSheetScroll() {
  document.body.classList.remove('modal-open');
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.right = '';
  document.body.style.width = '';

  window.scrollTo(0, sheetScrollY);
}

function openSheet({ title, subtitle = '', body = '', actions = '' }) {
  const mount = $('#clientSheetMount');
  if (!mount) return null;

  lockSheetScroll();

  mount.innerHTML = `
    <div class="client-bottom-sheet-backdrop">
      <section class="client-bottom-sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="client-bottom-sheet__handle"></div>

        <header class="client-bottom-sheet__header">
          <div>
            <h2>${escapeHtml(title)}</h2>
            ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
          </div>

          <button class="client-icon-button" type="button" data-close-sheet="true" aria-label="Cerrar">
            <i class="bi bi-x-lg"></i>
          </button>
        </header>

        <div class="client-bottom-sheet__body">${body}</div>
        ${actions ? `<footer class="client-bottom-sheet__actions">${actions}</footer>` : ''}
      </section>
    </div>
  `;

  const backdrop = mount.querySelector('.client-bottom-sheet-backdrop');

  requestAnimationFrame(() => {
    backdrop?.classList.add('is-open');
  });

  backdrop?.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      closeSheet();
    }
  });

  mount.querySelectorAll('[data-close-sheet="true"]').forEach((el) => {
    el.addEventListener('click', closeSheet);
  });

  return mount;
}

function closeSheet() {
  const mount = $('#clientSheetMount');
  if (!mount) return;

  const backdrop = mount.querySelector('.client-bottom-sheet-backdrop');
  backdrop?.classList.remove('is-open');

  setTimeout(() => {
    mount.innerHTML = '';
    unlockSheetScroll();
  }, 180);
}

function handleClassAction(action, dateStr, block, ownReservation) {
  if (action === 'pay') {
    location.href = appUrl('/pages/client/client-pagos.html');
    return;
  }

  if (action === 'cancel') {
    openCancelSheet(dateStr, block, ownReservation);
    return;
  }

  if (action === 'reserve') {
    openReservationSheet(dateStr, block);
  }
}

function openReservationSheet(dateStr, block) {
  const mount = openSheet({
    title: 'Confirmar reserva',
    subtitle: formatLongDate(dateStr),
    body: `
      <div class="client-reservation-summary">
        <div>
          <span>Hora</span>
          <strong>${escapeHtml(formatTime12(block.startTime))}</strong>
        </div>
        <div>
          <span>Clase</span>
          <strong>${escapeHtml(block.type || 'Clase')}</strong>
        </div>
        <div>
          <span>Profesor</span>
          <strong>${escapeHtml(block.professorName || 'Academix')}</strong>
        </div>
        <div>
          <span>Sede</span>
          <strong>${escapeHtml(getSedeById(block.sedeId).name)}</strong>
        </div>
      </div>
    `,
    actions: `
      <button class="client-sheet-primary" type="button" id="confirmReservationBtn">Confirmar reserva</button>
      <button class="client-sheet-secondary" type="button" data-close-sheet="true">Volver</button>
    `
  });

  mount?.querySelector('#confirmReservationBtn')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Guardando...';

    try {
      const reservationId = await addReservation(dateStr, block.startTime, block);

      if (!reservationId) {
        button.disabled = false;
        button.textContent = 'Confirmar reserva';
        return;
      }

      closeSheet();
      showAlert('Reserva confirmada.', 'success');
      await refreshAgenda(false, { useSkeleton: false, animate: true });
    } catch (error) {
      console.error('[client-agenda] Error confirmando reserva:', error);
      button.disabled = false;
      button.textContent = 'Confirmar reserva';
      showAlert('No se pudo confirmar la reserva.', 'error');
    }
  });
}

function openCancelSheet(dateStr, block, ownReservation) {
  if (!ownReservation?.id) {
    showAlert('No se encontró la reserva para cancelar.', 'error');
    return;
  }

  const mount = openSheet({
    title: 'Cancelar reserva',
    subtitle: formatLongDate(dateStr),
    body: `
      <p class="client-sheet-copy">
        Vas a cancelar tu reserva de <strong>${escapeHtml(block.type || 'Clase')}</strong>
        a las <strong>${escapeHtml(formatTime12(block.startTime))}</strong>.
      </p>
    `,
    actions: `
      <button class="client-sheet-danger" type="button" id="confirmCancelBtn">Cancelar reserva</button>
      <button class="client-sheet-secondary" type="button" data-close-sheet="true">Volver</button>
    `
  });

  mount?.querySelector('#confirmCancelBtn')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Cancelando...';

    try {
      await deleteReservation(
        ownReservation.id,
        dateStr,
        block.startTime,
        ownReservation.classId || ownReservation.attendanceClassId || block.id || block.classId || ''
      );
      closeSheet();
      showAlert('Reserva cancelada.', 'success');
      await refreshAgenda(false, { useSkeleton: false, animate: true });
    } catch (error) {
      console.error('[client-agenda] Error cancelando reserva:', error);
      button.disabled = false;
      button.textContent = 'Cancelar reserva';
      showAlert('No se pudo cancelar la reserva.', 'error');
    }
  });
}

async function addReservation(date, time, slotMeta) {
  if (!state.currentUser || !state.userData) {
    showAlert('No se encontró tu sesión.', 'error');
    return null;
  }

  if (!isDateInCurrentMonthCR(date) && !isPrivilegedUser(state.userData)) {
    showAlert('Solo puedes reservar clases del mes actual.', 'error');
    return null;
  }

  const bookingCheck = canBook(date, time);
  if (!bookingCheck.ok) {
    showAlert(
      bookingCheck.reason === 'lt1h'
        ? 'Para hoy solo puedes reservar hasta 1 hora antes.'
        : 'No puedes reservar durante o después de la clase.',
      'error'
    );
    return null;
  }

  if (!canUserReserveForDate(date)) {
    showAlert('Tu mensualidad debe cubrir la fecha que quieres reservar.', 'error');
    return null;
  }

  if (!canAccessBlockByMembership(slotMeta)) {
    showAlert('Este horario no está incluido en tu membresía actual.', 'error');
    return null;
  }

  const existing = getOwnReservation(date, slotMeta);
  if (existing) {
    showAlert('Ya tienes una reserva para este horario.', 'error');
    return null;
  }

  const maxCapacity = normalizeCapacity(slotMeta.maxCapacity);
  const count = countReservationsForBlock(date, slotMeta);

  if (maxCapacity && count >= maxCapacity) {
    showAlert('Este horario ya está lleno.', 'error');
    return null;
  }

  const userData = state.userData;

  const fullName =
    `${userData.nombre || userData.nombres || ''} ${userData.apellidos || ''}`.trim() ||
    state.currentUser.email;

  const slotTs = Timestamp.fromDate(crDateTime(date, time));

  const reservationData = {
    date,
    time,
    slotTs,
    userId: state.currentUser.uid,
    user: state.currentUser.email,
    nombre: fullName,
    classId: slotMeta.id || slotMeta.classId || null,
    classType: slotMeta.type || slotMeta.classType || slotMeta.colorKey || null,
    professorId: slotMeta.professorId || null,
    professorName: slotMeta.professorName || null,
    sedeId: slotMeta.sedeId || 'plaza_real',
    sedeName: slotMeta.sedeName || getSedeById(slotMeta.sedeId).name
  };

  const reservationRef = doc(collection(db, 'reservations'));
  const counterId = getReservationCounterId(date, reservationData);
  const counterRef = doc(db, 'reservationCounts', counterId);
  const attendanceId = getAttendanceDocIds(state.currentUser.uid, time, reservationData.classId)[0];
  const attendanceRef = doc(db, 'asistencias', date, 'usuarios', attendanceId);
  const batch = writeBatch(db);

  reservationData.attendanceId = attendanceId;
  reservationData.attendancePath = `asistencias/${date}/usuarios/${attendanceId}`;

  batch.set(reservationRef, reservationData);
  batch.set(counterRef, {
    date,
    time,
    classId: reservationData.classId || '',
    sedeId: reservationData.sedeId || '',
    count: increment(1),
    updatedAt: Timestamp.now()
  }, { merge: true });
  batch.set(attendanceRef, {
    userId: state.currentUser.uid,
    reservationId: reservationRef.id,
    nombre: fullName,
    hora: time,
    presente: false,
    classId: reservationData.classId,
    classType: reservationData.classType,
    professorName: reservationData.professorName,
    sedeId: reservationData.sedeId,
    sedeName: reservationData.sedeName
  }, { merge: true });

  await batch.commit();

  return reservationRef.id;
}

async function deleteReservation(reservationId, date, time, classId = '') {
  if (!reservationId || !state.currentUser) {
    throw new Error('ID de reserva inválido.');
  }

  /**
   * La cancelación debe depender únicamente del borrado de la reserva propia.
   * Los contadores y la asistencia son limpieza secundaria: si alguno de esos
   * documentos viene de una versión anterior o tiene otro ID, no debe bloquear
   * la cancelación del estudiante.
   */
  await deleteDoc(doc(db, 'reservations', reservationId));

  const counterId = getReservationCounterId(date, { classId, time });
  const currentCounter = Number(state.reservationCountsByBlock.get(counterId) || 0);
  const nextCounter = Math.max(0, currentCounter - 1);

  state.reservationCountsByBlock.set(counterId, nextCounter);

  try {
    await setDoc(doc(db, 'reservationCounts', counterId), {
      date,
      time,
      classId: classId || '',
      count: nextCounter,
      updatedAt: Timestamp.now()
    }, { merge: true });
  } catch (error) {
    console.warn('[client-agenda] No se pudo actualizar el contador de reservas:', error);
  }

  const attendanceCandidates = getAttendanceDocIds(state.currentUser.uid, time, classId);

  for (const attendanceId of attendanceCandidates) {
    try {
      await deleteDoc(doc(db, 'asistencias', date, 'usuarios', attendanceId));
      break;
    } catch (error) {
      console.warn('[client-agenda] No se pudo limpiar asistencia asociada:', attendanceId, error);
    }
  }
}

function renderLoading() {
  const rail = $('#clientDateRail');
  const list = $('#clientClassList');

  if (rail) {
    rail.innerHTML = `
      <div class="client-date-skeleton"></div>
      <div class="client-date-skeleton"></div>
      <div class="client-date-skeleton"></div>
    `;
  }

  if (list) {
    list.innerHTML = `
      <div class="client-class-skeleton"></div>
      <div class="client-class-skeleton"></div>
    `;
  }
}

function setPullRefreshText(text) {
  const textEl = $('#clientPullRefresh .client-pull-refresh__text');
  if (textEl) textEl.textContent = text;
}

function updatePullRefreshUi(distance = 0, { ready = false, refreshing = false, done = false } = {}) {
  const shell = $('.client-agenda-shell');
  if (!shell) return;

  shell.style.setProperty('--client-pull-distance', `${distance}px`);
  shell.classList.toggle('is-pulling', distance > 0 || refreshing || done);
  shell.classList.toggle('can-release', ready);
  shell.classList.toggle('is-refreshing', refreshing);

  if (refreshing) {
    setPullRefreshText('Actualizando agenda...');
  } else if (done) {
    setPullRefreshText('Agenda actualizada');
  } else if (ready) {
    setPullRefreshText('Suelta para actualizar');
  } else {
    setPullRefreshText('Desliza para actualizar');
  }
}

function resetPullRefreshUi() {
  const shell = $('.client-agenda-shell');
  if (!shell) return;

  shell.style.setProperty('--client-pull-distance', '0px');
  shell.classList.remove('is-pulling', 'can-release', 'is-refreshing');
  setPullRefreshText('Desliza para actualizar');
}

async function refreshAgenda(showSuccess = true, options = {}) {
  const { useSkeleton = true, animate = true } = options;

  const shell = $('.client-agenda-shell');

  if (useSkeleton) {
    renderLoading();
  }

  if (animate && shell) {
    shell.classList.add('is-refreshing');
  }

  await Promise.all([
    loadClassSchedule(),
    loadCalendarExceptions()
  ]);

  buildAvailableDates();
  await loadReservationsForVisibleDates();

  updateHeader();
  renderDateRail();
  renderClassFilter();
  renderClasses();

  if (animate && shell) {
    requestAnimationFrame(() => {
      shell.classList.remove('is-refreshing');
    });
  }

  if (showSuccess) {
    showAlert('Agenda actualizada.', 'success');
  }
}

async function runPullRefresh() {
  if (pullRefreshState.refreshing) return;

  pullRefreshState.refreshing = true;
  updatePullRefreshUi(74, { refreshing: true });

  try {
    await refreshAgenda(false, { useSkeleton: false, animate: true });
    updatePullRefreshUi(74, { done: true });
    await wait(320);
  } catch (error) {
    console.error('[client-agenda] Error actualizando por gesto:', error);
    showAlert('No se pudo actualizar la agenda.', 'error');
  } finally {
    pullRefreshState.refreshing = false;
    resetPullRefreshUi();
  }
}

function bindPullToRefresh() {
  const shell = $('.client-agenda-shell');
  if (!shell || pullRefreshState.bound) return;

  pullRefreshState.bound = true;

  const canStartPull = () => {
    if (pullRefreshState.refreshing) return false;
    if (window.scrollY > 0) return false;
    if (document.querySelector('.client-bottom-sheet-backdrop')) return false;
    if (document.querySelector('.client-more-sheet.active')) return false;

    return true;
  };

  window.addEventListener('touchstart', (event) => {
    if (!canStartPull()) return;
    if (event.touches.length !== 1) return;

    const touch = event.touches[0];
    pullRefreshState.active = true;
    pullRefreshState.startX = touch.clientX;
    pullRefreshState.startY = touch.clientY;
    pullRefreshState.distance = 0;
  }, { passive: true });

  window.addEventListener('touchmove', (event) => {
    if (!pullRefreshState.active || pullRefreshState.refreshing) return;
    if (event.touches.length !== 1) return;

    const touch = event.touches[0];
    const deltaY = touch.clientY - pullRefreshState.startY;
    const deltaX = touch.clientX - pullRefreshState.startX;

    if (deltaY <= 0) {
      pullRefreshState.distance = 0;
      resetPullRefreshUi();
      return;
    }

    if (Math.abs(deltaX) > deltaY) {
      pullRefreshState.active = false;
      pullRefreshState.distance = 0;
      resetPullRefreshUi();
      return;
    }

    if (window.scrollY > 0) return;

    const distance = Math.min(PULL_REFRESH_MAX_DISTANCE, Math.round(deltaY * 0.46));
    pullRefreshState.distance = distance;

    if (distance > 8) {
      event.preventDefault();
      updatePullRefreshUi(distance, { ready: distance >= PULL_REFRESH_THRESHOLD });
    }
  }, { passive: false });

  window.addEventListener('touchend', () => {
    if (!pullRefreshState.active) return;

    const shouldRefresh = pullRefreshState.distance >= PULL_REFRESH_THRESHOLD;

    pullRefreshState.active = false;
    pullRefreshState.distance = 0;

    if (shouldRefresh) {
      runPullRefresh();
    } else {
      resetPullRefreshUi();
    }
  }, { passive: true });

  window.addEventListener('touchcancel', () => {
    pullRefreshState.active = false;
    pullRefreshState.distance = 0;
    resetPullRefreshUi();
  }, { passive: true });
}

async function loadCurrentUserProfile(user) {
  const snap = await getDoc(doc(db, 'users', user.uid));

  if (!snap.exists()) {
    throw new Error('No se encontró el perfil del usuario.');
  }

  state.currentUser = user;
  state.userData = snap.data() || {};
}

function bindActions() {
  bindPullToRefresh();

  $('#clientClassFilter')?.addEventListener('change', async (event) => {
    state.activeFilter = event.target.value || 'all';
    state.selectedDate = '';
    buildAvailableDates();
    await loadReservationsForVisibleDates();
    updateHeader();
    renderDateRail();
    renderClassFilter();
    renderClasses();
  });

  $('#clientPrevMonthBtn')?.addEventListener('click', async () => {
    state.monthCursor = shiftMonth(state.monthCursor || monthStartCR(), -1);
    state.selectedDate = '';
    state.activeFilter = 'all';

    await refreshAgenda(false, { useSkeleton: true, animate: true });
  });

  $('#clientTodayBtn')?.addEventListener('click', async () => {
    state.monthCursor = monthStartCR(todayCR());
    state.selectedDate = '';
    state.activeFilter = 'all';

    await refreshAgenda(false, { useSkeleton: true, animate: true });
  });
}

function init() {
  renderLoading();
  bindActions();

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      location.replace(appUrl('/index.html'));
      return;
    }

    try {
      await loadCurrentUserProfile(user);
      await refreshAgenda(false, { animate: false });
    } catch (error) {
      console.error('[client-agenda] Error inicializando agenda:', error);
      showAlert('No se pudo cargar tu calendario.', 'error');
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}