// ./js/admin-reportes.js
// Reportes administrativos.
// Mantiene la UI nueva y restaura la lectura real desde Firestore.

import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showAlert } from "./showAlert.js";
import { gateAdminPage } from "./role-guard.js";

await gateAdminPage();

const MONTHS = [
  { value: "01", label: "Enero", short: "ENE" },
  { value: "02", label: "Febrero", short: "FEB" },
  { value: "03", label: "Marzo", short: "MAR" },
  { value: "04", label: "Abril", short: "ABR" },
  { value: "05", label: "Mayo", short: "MAY" },
  { value: "06", label: "Junio", short: "JUN" },
  { value: "07", label: "Julio", short: "JUL" },
  { value: "08", label: "Agosto", short: "AGO" },
  { value: "09", label: "Septiembre", short: "SET" },
  { value: "10", label: "Octubre", short: "OCT" },
  { value: "11", label: "Noviembre", short: "NOV" },
  { value: "12", label: "Diciembre", short: "DIC" },
];

const now = new Date();

const state = {
  month: String(now.getMonth() + 1).padStart(2, "0"),
  year: String(now.getFullYear()),
};

let dom = {};
let dayListeners = [];
let attendanceByDate = {};
let isShuttingDown = false;
let initialized = false;

function getDom() {
  dom = {
    monthSelect: document.getElementById("monthSelect"),
    yearSelect: document.getElementById("yearSelect"),
    monthChips: document.getElementById("monthChips"),
    btnCurrentPeriod: document.getElementById("btnCurrentPeriod"),
    btnVerReporte: document.getElementById("btnVerReporte"),
    periodResumeChip: document.getElementById("periodResumeChip"),
    selectedPeriodText: document.getElementById("selectedPeriodText"),
    selectedPeriodTitle: document.getElementById("selectedPeriodTitle"),
    reportInsight: document.getElementById("reportInsight"),
    statDays: document.getElementById("statDays"),
    statTotal: document.getElementById("statTotal"),
    statPresent: document.getElementById("statPresent"),
    statAbsent: document.getElementById("statAbsent"),
    reporteContainer: document.getElementById("reporte-container"),
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function getMonthData(monthValue) {
  return MONTHS.find((month) => month.value === monthValue) || MONTHS[0];
}

function getMonthLabel(monthValue) {
  return getMonthData(monthValue).label;
}

function getMonthShort(monthValue) {
  return getMonthData(monthValue).short;
}

function getReadablePeriodLabel() {
  return `${getMonthLabel(state.month)} de ${state.year}`;
}

function getCompactPeriodLabel() {
  return `${getMonthLabel(state.month)} ${state.year}`;
}

function buildMonthDates(year, month) {
  const numericYear = Number(year);
  const numericMonth = Number(month);
  const lastDay = new Date(numericYear, numericMonth, 0).getDate();

  return Array.from({ length: lastDay }, (_, index) => {
    return `${numericYear}-${pad2(numericMonth)}-${pad2(index + 1)}`;
  });
}

function formatDateLabel(dateStr) {
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year, month - 1, day);

  return date.toLocaleDateString("es-CR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function getDayParts(dateStr) {
  const [, month, day] = dateStr.split("-");

  return {
    day,
    month: getMonthShort(month),
  };
}

function formatHour(value) {
  const raw = String(value || "").trim();

  if (!raw) return "Sin hora";

  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return raw;

  let hours = Number(match[1]);
  const minutes = match[2];
  const suffix = hours >= 12 ? "pm" : "am";

  hours %= 12;
  if (hours === 0) hours = 12;

  return `${hours}:${minutes} ${suffix}`;
}

function getInitials(name = "") {
  const clean = String(name || "").trim();

  if (!clean) return "U";

  return (
    clean
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "U"
  );
}

function cleanupDayListeners() {
  dayListeners.forEach((unsubscribe) => {
    try {
      unsubscribe();
    } catch {
      // Limpieza defensiva.
    }
  });

  dayListeners = [];
}

function populateMonthSelect() {
  if (!dom.monthSelect) return;

  dom.monthSelect.innerHTML = MONTHS.map((month) => {
    return `<option value="${month.value}">${month.label}</option>`;
  }).join("");

  dom.monthSelect.value = state.month;
}

function populateYearSelect() {
  if (!dom.yearSelect) return;

  const currentYear = now.getFullYear();
  const years = [];

  for (let year = currentYear - 4; year <= currentYear + 3; year += 1) {
    years.push(String(year));
  }

  dom.yearSelect.innerHTML = years
    .map((year) => `<option value="${year}">${year}</option>`)
    .join("");

  dom.yearSelect.value = state.year;
}

function ensureYearOption(year) {
  if (!dom.yearSelect) return;

  const exists = Array.from(dom.yearSelect.options).some((option) => {
    return option.value === String(year);
  });

  if (exists) return;

  const option = document.createElement("option");
  option.value = String(year);
  option.textContent = String(year);

  dom.yearSelect.appendChild(option);

  const sortedOptions = Array.from(dom.yearSelect.options).sort((a, b) => {
    return Number(a.value) - Number(b.value);
  });

  dom.yearSelect.innerHTML = "";
  sortedOptions.forEach((item) => dom.yearSelect.appendChild(item));
}

function renderMonthChips() {
  if (!dom.monthChips) return;

  dom.monthChips.innerHTML = MONTHS.map((month) => {
    const isActive = month.value === state.month;

    return `
      <button
        type="button"
        class="reportes-month-chip ${isActive ? "is-active" : ""}"
        data-month="${month.value}"
        aria-pressed="${isActive ? "true" : "false"}"
      >
        ${escapeHtml(month.label)}
      </button>
    `;
  }).join("");

  dom.monthChips.querySelectorAll("[data-month]").forEach((button) => {
    button.addEventListener("click", () => {
      state.month = button.dataset.month;
      syncPeriodUI();
    });
  });
}

function syncPeriodUI() {
  if (dom.periodResumeChip) {
    dom.periodResumeChip.textContent = getCompactPeriodLabel();
  }

  if (dom.selectedPeriodTitle) {
    dom.selectedPeriodTitle.textContent = "Período seleccionado";
  }

  if (dom.selectedPeriodText) {
    dom.selectedPeriodText.textContent = getReadablePeriodLabel();
  }

  if (dom.monthSelect) {
    dom.monthSelect.value = state.month;
  }

  if (dom.yearSelect) {
    ensureYearOption(state.year);
    dom.yearSelect.value = state.year;
  }

  renderMonthChips();
}

function updateSummaryCards(summary = {}) {
  const days = Number(summary.days || 0);
  const total = Number(summary.total || 0);
  const present = Number(summary.present || 0);
  const absent = Number(summary.absent || 0);

  if (dom.statDays) dom.statDays.textContent = String(days);
  if (dom.statTotal) dom.statTotal.textContent = String(total);
  if (dom.statPresent) dom.statPresent.textContent = String(present);
  if (dom.statAbsent) dom.statAbsent.textContent = String(absent);
}

function setInsight(text) {
  if (dom.reportInsight) {
    dom.reportInsight.textContent = text;
  }
}

function renderLoadingState() {
  if (!dom.reporteContainer) return;

  dom.reporteContainer.innerHTML = `
    <div class="report-loading-state">
      <div class="report-loading-dot"></div>
      <h3>Cargando datos</h3>
      <p>Consultando la información de ${escapeHtml(getReadablePeriodLabel())}.</p>
    </div>
  `;
}

function renderEmptyState(message = "No hay datos disponibles para el período consultado.") {
  if (!dom.reporteContainer) return;

  dom.reporteContainer.innerHTML = `
    <div class="report-empty-state">
      <i class="bi bi-bar-chart-line"></i>
      <h3>Sin resultados</h3>
      <p>${escapeHtml(message)}</p>
    </div>
  `;
}

function generateAttendanceItem(row) {
  const name = row.nombre || row.name || "Usuario sin nombre";
  const isPresent = !!row.presente;

  return `
    <article class="report-attendance-item">
      <div class="report-attendance-avatar">
        ${escapeHtml(getInitials(name))}
      </div>

      <div class="report-attendance-copy">
        <strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong>
        <span>${escapeHtml(formatHour(row.hora))}</span>
      </div>

      <span class="report-attendance-status ${
        isPresent ? "report-attendance-status--present" : "report-attendance-status--absent"
      }">
        ${isPresent ? "Presente" : "Ausente"}
      </span>
    </article>
  `;
}

function generateDayCard(date, rows) {
  const present = rows.filter((row) => !!row.presente).length;
  const absent = rows.length - present;
  const parts = getDayParts(date);

  return `
    <article class="report-day-card">
      <header class="report-day-head">
        <div class="report-day-box">
          <span>${escapeHtml(parts.month)}</span>
          <strong>${escapeHtml(parts.day)}</strong>
        </div>

        <div class="report-day-copy">
          <h3>${escapeHtml(formatDateLabel(date))}</h3>
          <p>${escapeHtml(date)}</p>
        </div>
      </header>

      <div class="report-day-stats">
        <span class="report-pill">${rows.length} registros</span>
        <span class="report-pill report-pill--success">${present} presentes</span>
        <span class="report-pill report-pill--danger">${absent} ausentes</span>
      </div>

      <div class="report-attendance-list">
        ${rows.map(generateAttendanceItem).join("")}
      </div>
    </article>
  `;
}

function getReportSummary(dateMap) {
  const activeDates = Object.keys(dateMap).filter((date) => {
    return Array.isArray(dateMap[date]) && dateMap[date].length > 0;
  });

  const rows = activeDates.flatMap((date) => dateMap[date] || []);
  const total = rows.length;
  const present = rows.filter((row) => !!row.presente).length;
  const absent = total - present;

  return {
    days: activeDates.length,
    total,
    present,
    absent,
  };
}

function exposeCurrentDataForExcel() {
  const dates = Object.keys(attendanceByDate).sort((a, b) => a.localeCompare(b));
  const rows = [];

  dates.forEach((date) => {
    const dayRows = attendanceByDate[date] || [];

    dayRows.forEach((row) => {
      rows.push({
        fecha: date,
        nombre: row.nombre || "",
        hora: row.hora || "",
        presente: !!row.presente,
        classType: row.classType || row.tipoClase || row.clase || "",
        professorName: row.professorName || row.profesor || "",
      });
    });
  });

  window.adminReportesCurrentRows = rows;
  window.adminReportesCurrentPeriod = {
    month: state.month,
    year: state.year,
    monthName: getMonthLabel(state.month),
    readablePeriod: getReadablePeriodLabel(),
  };
}

function renderReport() {
  if (!dom.reporteContainer) return;

  const summary = getReportSummary(attendanceByDate);
  updateSummaryCards(summary);
  exposeCurrentDataForExcel();

  if (!summary.total) {
    setInsight(`No hay registros cargados para ${getReadablePeriodLabel()}.`);
    renderEmptyState(`No se encontraron asistencias en ${getReadablePeriodLabel()}.`);
    return;
  }

  const attendanceRate = Math.round((summary.present / summary.total) * 100);

  setInsight(
    `${attendanceRate}% de asistencia presente en ${summary.days} día${
      summary.days === 1 ? "" : "s"
    } con registros.`
  );

  const dates = Object.keys(attendanceByDate)
    .filter((date) => (attendanceByDate[date] || []).length > 0)
    .sort((a, b) => b.localeCompare(a));

  dom.reporteContainer.innerHTML = dates
    .map((date) => generateDayCard(date, attendanceByDate[date]))
    .join("");
}

function startRealTimeReporting(year, month) {
  cleanupDayListeners();

  attendanceByDate = {};
  state.year = String(year);
  state.month = String(month).padStart(2, "0");

  syncPeriodUI();
  updateSummaryCards({ days: 0, total: 0, present: 0, absent: 0 });
  setInsight(`Consultando ${getReadablePeriodLabel()}...`);
  renderLoadingState();

  const dates = buildMonthDates(state.year, state.month);

  if (!dates.length) {
    renderReport();
    return;
  }

  let pendingInitialSnapshots = dates.length;
  let initialRenderDone = false;

  function finishInitialSnapshot() {
    pendingInitialSnapshots -= 1;

    if (pendingInitialSnapshots <= 0 && !initialRenderDone) {
      initialRenderDone = true;
      renderReport();
    }
  }

  dates.forEach((date) => {
    const usuariosRef = collection(db, "asistencias", date, "usuarios");
    const usuariosQuery = query(usuariosRef, orderBy("hora", "asc"));

    const unsubscribe = onSnapshot(
      usuariosQuery,
      (snapshot) => {
        if (isShuttingDown) return;

        const rows = [];

        snapshot.forEach((docSnap) => {
          const data = docSnap.data() || {};

          rows.push({
            id: docSnap.id,
            nombre: data.nombre || data.name || "",
            hora: data.hora || data.time || "",
            presente: !!data.presente,
            classType: data.classType || data.tipoClase || data.clase || "",
            professorName: data.professorName || data.profesor || "",
          });
        });

        attendanceByDate[date] = rows;

        if (!initialRenderDone) {
          finishInitialSnapshot();
          return;
        }

        renderReport();
      },
      (error) => {
        if (isShuttingDown) return;

        console.error(`[admin-reportes] Error leyendo asistencias de ${date}:`, error);
        finishInitialSnapshot();
      }
    );

    dayListeners.push(unsubscribe);
  });
}

function consultPeriod() {
  startRealTimeReporting(state.year, state.month);
}

function setCurrentPeriod() {
  state.month = String(now.getMonth() + 1).padStart(2, "0");
  state.year = String(now.getFullYear());
  startRealTimeReporting(state.year, state.month);
}

function bindEvents() {
  dom.yearSelect?.addEventListener("change", (event) => {
    state.year = event.target.value;
    syncPeriodUI();
  });

  dom.monthSelect?.addEventListener("change", (event) => {
    state.month = event.target.value;
    syncPeriodUI();
  });

  dom.btnCurrentPeriod?.addEventListener("click", setCurrentPeriod);
  dom.btnVerReporte?.addEventListener("click", consultPeriod);
}

function init() {
  if (initialized) return;
  initialized = true;

  getDom();

  populateMonthSelect();
  populateYearSelect();
  syncPeriodUI();
  bindEvents();

  startRealTimeReporting(state.year, state.month);
}

window.getAsistencia = consultPeriod;

window.adminReportesUI = {
  refresh: consultPeriod,
  getState: () => ({
    month: state.month,
    year: state.year,
    monthName: getMonthLabel(state.month),
    readablePeriod: getReadablePeriodLabel(),
  }),
  getCurrentRows: () => window.adminReportesCurrentRows || [],
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}

window.addEventListener("app:before-signout", () => {
  isShuttingDown = true;
  cleanupDayListeners();
});

onAuthStateChanged(auth, (user) => {
  if (!user) {
    isShuttingDown = true;
    cleanupDayListeners();
  }
});

window.addEventListener("beforeunload", cleanupDayListeners);