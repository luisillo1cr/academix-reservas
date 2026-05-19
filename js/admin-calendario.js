// ./js/admin-calendario.js

import { db } from "./firebase-config.js";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  setDoc,
  doc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showAlert } from "./showAlert.js";
import { confirmDialog } from "./modal-utils.js";
import { getSedeById, getSedeOptions, getScheduleSede } from "./business/sedes-config.js";
import { loadAcademySettings } from "./config/branding-service.js";

const PRESET_COLOR_KEYS = ["MMA - GENERAL", "SPARRING", "PRIVADA"];

const COLOR_MAP = {
  "MMA - GENERAL": "#2f8ee6",
  SPARRING: "#8b3fd1",
  PRIVADA: "#22c55e",
};

const FALLBACK_COLORS = [
  "#2f8ee6",
  "#8b3fd1",
  "#22c55e",
  "#f97316",
  "#06b6d4",
  "#ec4899",
];

const EXCEPTIONS_COLLECTION = "calendarExceptions";

const WEEK_DAYS = [
  { value: 1, short: "L", label: "Lunes" },
  { value: 2, short: "M", label: "Martes" },
  { value: 3, short: "K", label: "Miércoles" },
  { value: 4, short: "J", label: "Jueves" },
  { value: 5, short: "V", label: "Viernes" },
  { value: 6, short: "S", label: "Sábado" },
  { value: 0, short: "D", label: "Domingo" },
];

let classBlocksCache = [];
let professorsCache = [];
let selectedDayOfWeek = 5;
let calendarModalLastFocus = null;
let calendarModalScrollY = 0;

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getDayLabel(dayOfWeek) {
  return WEEK_DAYS.find((day) => day.value === Number(dayOfWeek))?.label || "Día";
}

function normalizeTime(value) {
  const text = String(value || "").trim();
  const match = text.match(/^(\d{1,2}):(\d{2})/);

  if (!match) return text;

  return `${String(match[1]).padStart(2, "0")}:${match[2]}`;
}

function formatTimeTo12h(value) {
  const normalized = normalizeTime(value);
  const match = normalized.match(/^(\d{2}):(\d{2})$/);

  if (!match) return normalized || "";

  let hours = Number(match[1]);
  const minutes = match[2];
  const suffix = hours >= 12 ? "pm" : "am";

  hours = hours % 12;
  if (hours === 0) hours = 12;

  return `${hours}:${minutes} ${suffix}`;
}

function getDurationLabel(startTime, endTime) {
  const start = normalizeTime(startTime);
  const end = normalizeTime(endTime);

  if (!start || !end) return "Horario sin completar";

  return `${formatTimeTo12h(start)} - ${formatTimeTo12h(end)}`;
}

function getColorForKey(rawKey) {
  const key = (rawKey || "").trim();

  if (!key) return COLOR_MAP["MMA - GENERAL"];
  if (COLOR_MAP[key]) return COLOR_MAP[key];

  let hash = 0;

  for (let i = 0; i < key.length; i++) {
    hash = (hash + key.charCodeAt(i) * (i + 1)) % 2147483647;
  }

  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

function resolveColorKey(selectId, customId) {
  const select = document.getElementById(selectId);
  const custom = document.getElementById(customId);

  if (!select) return "";

  if (select.value === "_custom" && custom && custom.value.trim()) {
    return custom.value.trim();
  }

  return select.value || "";
}

function getClassType(data) {
  return data.type || data.className || data.name || "Clase";
}

function getProfessorDisplayName(data) {
  return data.professorName || data.teacherName || data.teacher || "Sin profesor";
}

function getClassCapacityText(data) {
  const min = Number(data.minCapacity || 0);
  const max = Number(data.maxCapacity || 0);

  if (min > 0 && max > 0) return `${min}/${max}`;
  if (max > 0) return `0/${max}`;
  return "Sin cupo";
}

function sortByTime(a, b) {
  return normalizeTime(a.startTime).localeCompare(normalizeTime(b.startTime));
}

function getNextDateForDay(dayOfWeek) {
  const today = new Date();
  const result = new Date(today);
  const diff = (Number(dayOfWeek) - today.getDay() + 7) % 7;

  result.setDate(today.getDate() + diff);

  const year = result.getFullYear();
  const month = String(result.getMonth() + 1).padStart(2, "0");
  const day = String(result.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

/* ==========================================================================
   Modal helpers
   ========================================================================== */

function lockCalendarBackground() {
  calendarModalScrollY = window.scrollY || 0;

  document.body.classList.add("calendar-modal-open");
  document.body.style.position = "fixed";
  document.body.style.top = `-${calendarModalScrollY}px`;
  document.body.style.left = "0";
  document.body.style.right = "0";
  document.body.style.width = "100%";
}

function unlockCalendarBackground() {
  document.body.classList.remove("calendar-modal-open");
  document.body.style.position = "";
  document.body.style.top = "";
  document.body.style.left = "";
  document.body.style.right = "";
  document.body.style.width = "";

  window.scrollTo(0, calendarModalScrollY);
}

function moveFocusOutOfCalendarModal(modal) {
  const active = document.activeElement;

  if (active instanceof HTMLElement && modal.contains(active)) {
    active.blur();
  }

  if (
    calendarModalLastFocus instanceof HTMLElement &&
    document.body.contains(calendarModalLastFocus)
  ) {
    try {
      calendarModalLastFocus.focus({ preventScroll: true });
      return;
    } catch {
      // Best effort.
    }
  }

  document.body.focus?.();
}

function onCalendarModalKeydown(event) {
  if (event.key !== "Escape") return;

  const openedModal = document.querySelector(".modal-overlay:not(.hidden)");
  if (!openedModal) return;

  event.preventDefault();
  closeCalendarModal(openedModal);
}

function openCalendarModal(modal, focusSelector = "input, select, button") {
  if (!modal) return;

  calendarModalLastFocus = document.activeElement;
  lockCalendarBackground();

  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");

  modal.querySelectorAll("[data-calendar-modal-close]").forEach((button) => {
    button.onclick = () => closeCalendarModal(modal);
  });

  modal.onclick = (event) => {
    if (event.target === modal) {
      closeCalendarModal(modal);
    }
  };

  window.addEventListener("keydown", onCalendarModalKeydown);

  window.requestAnimationFrame(() => {
    const focusTarget = modal.querySelector(focusSelector);
    if (focusTarget instanceof HTMLElement) {
      focusTarget.focus({ preventScroll: true });
    }
  });
}

function closeCalendarModal(modal) {
  if (!modal) return;

  moveFocusOutOfCalendarModal(modal);

  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
  modal.onclick = null;

  window.removeEventListener("keydown", onCalendarModalKeydown);

  unlockCalendarBackground();
  calendarModalLastFocus = null;
}

/* ==========================================================================
   Firestore
   ========================================================================== */

async function loadClassSchedule() {
  const ref = collection(db, "classSchedule");
  const snap = await getDocs(ref);
  const blocks = [];

  snap.forEach((docSnap) => {
    blocks.push({ id: docSnap.id, ...docSnap.data() });
  });

  return blocks;
}

async function loadProfessors() {
  const ref = collection(db, "users");
  const snap = await getDocs(ref);
  const result = [];

  snap.forEach((docSnap) => {
    const data = docSnap.data() || {};
    const roles = Array.isArray(data.roles) ? data.roles : [];

    if (!roles.includes("professor")) return;

    const nombre = (data.nombre || "").trim();
    const apellidos = (data.apellidos || "").trim();
    const name = `${nombre} ${apellidos}`.trim() || data.correo || "Profesor";

    result.push({
      uid: data.uid || docSnap.id,
      name,
    });
  });

  return result.sort((a, b) => a.name.localeCompare(b.name));
}

function fillProfessorSelects(list) {
  const createSelect = document.getElementById("createProfessor");
  const editSelect = document.getElementById("editProfessor");

  if (!createSelect || !editSelect) return;

  createSelect.innerHTML = `<option value="">Seleccione</option>`;
  editSelect.innerHTML = `<option value="">Seleccione</option>`;

  list.forEach((professor) => {
    const opt1 = document.createElement("option");
    opt1.value = professor.uid;
    opt1.textContent = professor.name;
    createSelect.appendChild(opt1);

    const opt2 = document.createElement("option");
    opt2.value = professor.uid;
    opt2.textContent = professor.name;
    editSelect.appendChild(opt2);
  });
}

function fillSedeSelects() {
  const selects = [
    document.getElementById("createSede"),
    document.getElementById("editSede"),
    document.getElementById("specialSede"),
  ].filter(Boolean);

  const options = getSedeOptions();

  selects.forEach((select) => {
    select.innerHTML = options.map((sede) => `
      <option value="${sede.id}">${sede.name}</option>
    `).join("");
  });
}

/* ==========================================================================
   Render
   ========================================================================== */

function getActiveClassBlocks() {
  return classBlocksCache
    .filter((item) => item.active !== false)
    .sort(sortByTime);
}

function getBlocksForDay(dayOfWeek) {
  return getActiveClassBlocks()
    .filter((item) => Number(item.dayOfWeek) === Number(dayOfWeek))
    .sort(sortByTime);
}

function updateSummary() {
  const active = getActiveClassBlocks();
  const activeDays = new Set(active.map((item) => Number(item.dayOfWeek))).size;
  const totalCapacity = active.reduce((sum, item) => {
    const cap = Number(item.maxCapacity || 0);
    return sum + (Number.isFinite(cap) ? cap : 0);
  }, 0);

  const daysEl = document.getElementById("summaryActiveDays");
  const classesEl = document.getElementById("summaryClasses");
  const capacityEl = document.getElementById("summaryCapacity");

  if (daysEl) daysEl.textContent = String(activeDays);
  if (classesEl) classesEl.textContent = String(active.length);
  if (capacityEl) capacityEl.textContent = String(totalCapacity);
}

function renderWeeklyDaysRail() {
  const rail = document.getElementById("weeklyDaysRail");
  if (!rail) return;

  rail.innerHTML = WEEK_DAYS.map((day) => {
    const active = Number(selectedDayOfWeek) === Number(day.value) ? "is-active" : "";

    return `
      <button class="calendar-day-pill ${active}" type="button" data-day="${day.value}" aria-label="${escapeHTML(day.label)}">
        <span>${escapeHTML(day.label)}</span>
        <strong>${escapeHTML(day.short)}</strong>
        <small>${getBlocksForDay(day.value).length}</small>
      </button>
    `;
  }).join("");
}

function renderSelectedDay() {
  const title = document.getElementById("selectedDayTitle");
  const count = document.getElementById("selectedDayCount");
  const list = document.getElementById("selectedDayClassList");
  const empty = document.getElementById("selectedDayEmpty");

  if (!title || !count || !list || !empty) return;

  const dayBlocks = getBlocksForDay(selectedDayOfWeek);

  title.textContent = getDayLabel(selectedDayOfWeek);
  count.textContent = `${dayBlocks.length} clase${dayBlocks.length === 1 ? "" : "s"}`;

  list.innerHTML = "";
  empty.hidden = dayBlocks.length > 0;

  dayBlocks.forEach((block) => {
    const classType = getClassType(block);
    const rawKey = block.colorKey || classType || "MMA - GENERAL";
    const color = getColorForKey(rawKey);

    const card = document.createElement("article");
    card.className = "calendar-class-card";
    card.style.setProperty("--class-color", color);
    card.dataset.classId = block.id;

    card.innerHTML = `
      <div class="calendar-class-card__time">
        <strong>${escapeHTML(getDurationLabel(block.startTime, block.endTime))}</strong>
      </div>

      <div class="calendar-class-card__body">
        <div class="calendar-class-card__top">
          <h4 title="${escapeHTML(classType)}">${escapeHTML(classType)}</h4>
          <span class="calendar-class-card__capacity">${escapeHTML(rawKey)}</span>
        </div>

        <div class="calendar-class-card__teacher">
          Profe: ${escapeHTML(getProfessorDisplayName(block))}
        </div>

        <div class="calendar-class-card__teacher calendar-class-card__teacher--sede">
          Sede: ${escapeHTML(getScheduleSede(block).sedeName)}
        </div>

        <div class="calendar-class-card__footer">
          Capacidad: ${escapeHTML(getClassCapacityText(block))}
        </div>
      </div>
    `;

    card.addEventListener("click", () => openEditModal(block));
    list.appendChild(card);
  });
}

function renderScheduleBuilder() {
  updateSummary();
  renderWeeklyDaysRail();
  renderSelectedDay();
}

/* ==========================================================================
   Color dropdowns
   ========================================================================== */

function setupColorKeyDropdowns() {
  wireColorDropdown("createColorKey", "createColorKeyCustom");
  wireColorDropdown("editColorKey", "editColorKeyCustom");
}

function wireColorDropdown(selectId, customId) {
  const select = document.getElementById(selectId);
  const custom = document.getElementById(customId);

  if (!select || !custom) return;

  const toggle = () => {
    if (select.value === "_custom") {
      custom.classList.remove("hidden");
      custom.focus();
    } else {
      custom.classList.add("hidden");
      custom.value = "";
    }
  };

  toggle();
  select.addEventListener("change", toggle);
}

/* ==========================================================================
   Crear clase
   ========================================================================== */

function resetCreateForm(dayOfWeek, permanent = true) {
  ["createType", "createStartTime", "createEndTime", "createColorKeyCustom"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });

  const dayInput = document.getElementById("createDayOfWeek");
  const minCap = document.getElementById("createMinCap");
  const maxCap = document.getElementById("createMaxCap");
  const permanentInput = document.getElementById("createPermanent");
  const professor = document.getElementById("createProfessor");
  const colorKey = document.getElementById("createColorKey");
  const custom = document.getElementById("createColorKeyCustom");
  const dayLabel = document.getElementById("createModalDayLabel");

  if (dayInput) dayInput.value = String(dayOfWeek);
  if (minCap) minCap.value = "1";
  if (maxCap) maxCap.value = "20";
  if (permanentInput) permanentInput.checked = permanent;
  if (professor) professor.value = "";

  const sedeSelect = document.getElementById("createSede");
  if (sedeSelect) sedeSelect.value = "plaza_real";

  if (colorKey) colorKey.value = "MMA - GENERAL";
  if (custom) custom.classList.add("hidden");
  if (dayLabel) dayLabel.textContent = getDayLabel(dayOfWeek).toUpperCase();
}

function openCreateModal(dayOfWeek = selectedDayOfWeek, permanent = true) {
  const modal = document.getElementById("modalCreateClass");
  if (!modal) return;

  resetCreateForm(dayOfWeek, permanent);
  openCalendarModal(modal, "#createType");

  document.getElementById("btnCreateCancel").onclick = () => closeCalendarModal(modal);

  document.getElementById("btnCreateSave").onclick = async () => {
    const type = document.getElementById("createType")?.value.trim() ?? "";
    const startTime = document.getElementById("createStartTime")?.value ?? "";
    const endTime = document.getElementById("createEndTime")?.value ?? "";
    const minCap = Number(document.getElementById("createMinCap")?.value || 0);
    const maxCap = Number(document.getElementById("createMaxCap")?.value || 0);
    const colorKey = resolveColorKey("createColorKey", "createColorKeyCustom");
    const profId = document.getElementById("createProfessor")?.value ?? "";
    const permanentValue = document.getElementById("createPermanent")?.checked ?? true;
    const selectedDay = Number(document.getElementById("createDayOfWeek")?.value ?? selectedDayOfWeek);
    const professor = professorsCache.find((item) => item.uid === profId);
    const sede = getSedeById(document.getElementById("createSede")?.value || "plaza_real");

    if (!type || !startTime || !endTime || !professor) {
      showAlert("Completa tipo, horario y profesor.", "error");
      return;
    }

    if (startTime >= endTime) {
      showAlert("La hora final debe ser mayor que la hora de inicio.", "error");
      return;
    }

    try {
      await addDoc(collection(db, "classSchedule"), {
        dayOfWeek: selectedDay,
        startTime,
        endTime,
        type,
        className: type,
        minCapacity: minCap || null,
        maxCapacity: maxCap || null,
        colorKey,
        professorId: professor.uid,
        professorName: professor.name,
        teacherName: professor.name,
        sedeId: sede.id,
        sedeName: sede.name,
        active: true,
        permanent: permanentValue,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      closeCalendarModal(modal);
      showAlert("Clase creada correctamente.", "success");
      await reloadSchedule();
    } catch (error) {
      console.error("[admin-calendario] Error al crear clase:", error);
      showAlert("No se pudo guardar la clase.", "error");
    }
  };
}

/* ==========================================================================
   Editar clase
   ========================================================================== */

function openEditModal(block) {
  const modal = document.getElementById("modalEditClass");
  if (!modal || !block?.id) return;

  const classType = getClassType(block);

  document.getElementById("editId").value = block.id;
  document.getElementById("editType").value = classType;
  document.getElementById("editStartTime").value = normalizeTime(block.startTime);
  document.getElementById("editEndTime").value = normalizeTime(block.endTime);
  document.getElementById("editMinCap").value = block.minCapacity ?? "";
  document.getElementById("editMaxCap").value = block.maxCapacity ?? "";
  document.getElementById("editProfessor").value = block.professorId || "";

  const blockSede = getScheduleSede(block);
  const editSede = document.getElementById("editSede");
  if (editSede) editSede.value = blockSede.sedeId;

  document.getElementById("editPermanent").checked = typeof block.permanent === "boolean" ? block.permanent : true;

  const dayLabel = document.getElementById("editModalDayLabel");
  if (dayLabel) dayLabel.textContent = getDayLabel(block.dayOfWeek).toUpperCase();

  const colorSelect = document.getElementById("editColorKey");
  const colorCustom = document.getElementById("editColorKeyCustom");
  const rawKey = (block.colorKey || "MMA - GENERAL").trim();

  if (colorSelect && colorCustom) {
    if (PRESET_COLOR_KEYS.includes(rawKey)) {
      colorSelect.value = rawKey;
      colorCustom.value = "";
      colorCustom.classList.add("hidden");
    } else {
      colorSelect.value = "_custom";
      colorCustom.value = rawKey;
      colorCustom.classList.remove("hidden");
    }
  }

  openCalendarModal(modal, "#editType");

  document.getElementById("btnEditCancel").onclick = () => closeCalendarModal(modal);

  document.getElementById("btnEditDelete").onclick = async () => {
    const accepted = await confirmDialog({
      title: "Eliminar clase",
      message: `¿Deseas eliminar la clase "<strong>${classType}</strong>"? Esta acción no se puede deshacer.`,
      confirmText: "Eliminar clase",
      cancelText: "Cancelar",
      variant: "danger"
    });

    if (!accepted) return;

    try {
      await deleteDoc(doc(db, "classSchedule", block.id));
      closeCalendarModal(modal);
      showAlert("Clase eliminada.", "success");
      await reloadSchedule();
    } catch (error) {
      console.error("[admin-calendario] Error al eliminar clase:", error);
      showAlert("No se pudo eliminar la clase.", "error");
    }
  };

  document.getElementById("btnEditSave").onclick = async () => {
    const type = document.getElementById("editType")?.value.trim() ?? "";
    const startTime = document.getElementById("editStartTime")?.value ?? "";
    const endTime = document.getElementById("editEndTime")?.value ?? "";
    const minCap = Number(document.getElementById("editMinCap")?.value || 0);
    const maxCap = Number(document.getElementById("editMaxCap")?.value || 0);
    const colorKey = resolveColorKey("editColorKey", "editColorKeyCustom");
    const profId = document.getElementById("editProfessor")?.value ?? "";
    const permanentValue = document.getElementById("editPermanent")?.checked ?? true;
    const professor = professorsCache.find((item) => item.uid === profId);
    const sede = getSedeById(document.getElementById("editSede")?.value || "plaza_real");

    if (!type || !startTime || !endTime || !professor) {
      showAlert("Completa tipo, horario y profesor.", "error");
      return;
    }

    if (startTime >= endTime) {
      showAlert("La hora final debe ser mayor que la hora de inicio.", "error");
      return;
    }

    try {
      await updateDoc(doc(db, "classSchedule", block.id), {
        startTime,
        endTime,
        type,
        className: type,
        minCapacity: minCap || null,
        maxCapacity: maxCap || null,
        colorKey,
        professorId: professor.uid,
        professorName: professor.name,
        teacherName: professor.name,
        sedeId: sede.id,
        sedeName: sede.name,
        permanent: permanentValue,
        updatedAt: serverTimestamp(),
      });

      closeCalendarModal(modal);
      showAlert("Clase actualizada correctamente.", "success");
      await reloadSchedule();
    } catch (error) {
      console.error("[admin-calendario] Error al actualizar clase:", error);
      showAlert("No se pudo actualizar la clase.", "error");
    }
  };
}

/* ==========================================================================
   Excepción del día
   ========================================================================== */

function getSpecialDateISO() {
  const input = document.getElementById("specialDate");
  if (!input || !input.value) return null;
  return input.value;
}

function clearSpecialFormFields() {
  [
    "specialReason",
    "specialTitle",
    "specialStart",
    "specialEnd",
    "specialMinCap",
    "specialMaxCap",
    "specialProfessor",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
}

function prepareSpecialModal(mode = "override") {
  const modal = document.getElementById("modalSpecialDate");
  const dateInput = document.getElementById("specialDate");
  const typeNone = document.getElementById("specialTypeNone");
  const typeBlock = document.getElementById("specialTypeBlock");
  const typeOverride = document.getElementById("specialTypeOverride");
  const title = document.getElementById("modalSpecialDateTitle");
  const eyebrow = document.getElementById("specialModalEyebrow");
  const subtitle = document.getElementById("specialModalSubtitle");

  if (!modal) return;

  clearSpecialFormFields();

  if (dateInput) {
    dateInput.value = getNextDateForDay(selectedDayOfWeek);
  }

  const specialSede = document.getElementById("specialSede");
  if (specialSede) specialSede.value = "plaza_real";

  if (mode === "block") {
    if (typeBlock) typeBlock.checked = true;
    if (typeOverride) typeOverride.checked = false;
    if (typeNone) typeNone.checked = false;
  } else {
    if (typeOverride) typeOverride.checked = true;
    if (typeBlock) typeBlock.checked = false;
    if (typeNone) typeNone.checked = false;
  }

  if (title) title.textContent = "Excepción del día";
  if (eyebrow) eyebrow.textContent = getDayLabel(selectedDayOfWeek).toUpperCase();
  if (subtitle) subtitle.textContent = "Bloquea el día o agrega una clase especial para una fecha concreta.";

  openCalendarModal(modal, "#specialDate");
}

async function clearSpecialConfigForDate(dateStr) {
  await Promise.allSettled([
    deleteDoc(doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-block`)),
    deleteDoc(doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-override`)),
  ]);
}

async function loadSpecialConfigForDate(dateStr) {
  clearSpecialFormFields();
  document.getElementById("specialTypeNone").checked = true;

  const [blockSnap, overrideSnap] = await Promise.all([
    getDoc(doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-block`)),
    getDoc(doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-override`)),
  ]);

  if (overrideSnap.exists()) {
    const data = overrideSnap.data() || {};
    const slot = Array.isArray(data.overrideSlots) && data.overrideSlots[0] ? data.overrideSlots[0] : {};

    document.getElementById("specialTypeOverride").checked = true;
    document.getElementById("specialReason").value = data.reason || "";
    document.getElementById("specialTitle").value = slot.type || "";
    document.getElementById("specialStart").value = slot.startTime || "";
    document.getElementById("specialEnd").value = slot.endTime || "";
    document.getElementById("specialMinCap").value = typeof slot.minCapacity === "number" ? slot.minCapacity : "";
    document.getElementById("specialMaxCap").value = typeof slot.maxCapacity === "number" ? slot.maxCapacity : "";
    document.getElementById("specialProfessor").value = slot.professorName || "";
    const sede = getScheduleSede(slot);
    const specialSede = document.getElementById("specialSede");
    if (specialSede) specialSede.value = sede.sedeId;

    showAlert("Se cargó la fecha especial.", "success");
    return;
  }

  if (blockSnap.exists()) {
    const data = blockSnap.data() || {};

    document.getElementById("specialTypeBlock").checked = true;
    document.getElementById("specialReason").value = data.reason || "";

    showAlert("Se cargó el bloqueo del día.", "success");
    return;
  }

  showAlert("No hay configuración especial para esa fecha.", "error");
}

async function saveSpecialConfig() {
  const dateStr = getSpecialDateISO();

  if (!dateStr) {
    showAlert("Selecciona una fecha.", "error");
    return;
  }

  const typeRadio = document.querySelector('input[name="specialType"]:checked');
  const typeValue = typeRadio ? typeRadio.value : "none";
  const reason = document.getElementById("specialReason")?.value.trim() || "";

  if (typeValue === "none") {
    await clearSpecialConfigForDate(dateStr);
    clearSpecialFormFields();
    closeCalendarModal(document.getElementById("modalSpecialDate"));
    showAlert("Se quitó la excepción.", "success");
    return;
  }

  if (typeValue === "block") {
    await setDoc(
      doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-block`),
      {
        action: "block",
        date: dateStr,
        reason: reason || null,
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );

    await Promise.allSettled([
      deleteDoc(doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-override`)),
    ]);

    closeCalendarModal(document.getElementById("modalSpecialDate"));
    showAlert("Día bloqueado correctamente.", "success");
    return;
  }

  const title = document.getElementById("specialTitle")?.value.trim() || "";
  const startTime = document.getElementById("specialStart")?.value || "";
  const endTime = document.getElementById("specialEnd")?.value || "";
  const minCapRaw = document.getElementById("specialMinCap")?.value || "";
  const maxCapRaw = document.getElementById("specialMaxCap")?.value || "";
  const professorName = document.getElementById("specialProfessor")?.value.trim() || "";
  const sede = getSedeById(document.getElementById("specialSede")?.value || "plaza_real");

  if (!title || !startTime || !endTime) {
    showAlert("Completa tipo de clase y horario.", "error");
    return;
  }

  if (startTime >= endTime) {
    showAlert("La hora final debe ser mayor que la hora de inicio.", "error");
    return;
  }

  const minCapNum = Number(minCapRaw);
  const maxCapNum = Number(maxCapRaw);

  await setDoc(
    doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-override`),
    {
      action: "override",
      date: dateStr,
      reason: reason || null,
      overrideSlots: [
        {
          type: title,
          startTime,
          endTime,
          minCapacity: Number.isFinite(minCapNum) && minCapNum > 0 ? minCapNum : null,
          maxCapacity: Number.isFinite(maxCapNum) && maxCapNum > 0 ? maxCapNum : null,
          professorId: null,
          professorName: professorName || null,
          sedeId: sede.id,
          sedeName: sede.name,
        },
      ],
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true }
  );

  await Promise.allSettled([
    deleteDoc(doc(db, EXCEPTIONS_COLLECTION, `${dateStr}-block`)),
  ]);

  closeCalendarModal(document.getElementById("modalSpecialDate"));
  showAlert("Clase especial guardada.", "success");
}

async function onSpecialClearClicked() {
  const dateStr = getSpecialDateISO();

  if (!dateStr) {
    showAlert("Selecciona una fecha primero.", "error");
    return;
  }

  await clearSpecialConfigForDate(dateStr);
  clearSpecialFormFields();
  document.getElementById("specialTypeNone").checked = true;

  closeCalendarModal(document.getElementById("modalSpecialDate"));
  showAlert("Se quitó la excepción.", "success");
}

function bindSpecialModalButtons() {
  document.getElementById("btnSpecialLoadDay")?.addEventListener("click", async () => {
    const dateStr = getSpecialDateISO();

    if (!dateStr) {
      showAlert("Selecciona una fecha.", "error");
      return;
    }

    try {
      await loadSpecialConfigForDate(dateStr);
    } catch (error) {
      console.error("[admin-calendario] Error cargando excepción:", error);
      showAlert("No se pudo cargar la configuración.", "error");
    }
  });

  document.getElementById("btnSpecialSave")?.addEventListener("click", async () => {
    try {
      await saveSpecialConfig();
    } catch (error) {
      console.error("[admin-calendario] Error guardando excepción:", error);
      showAlert("No se pudo guardar la configuración.", "error");
    }
  });

  document.getElementById("btnSpecialClear")?.addEventListener("click", async () => {
    try {
      await onSpecialClearClicked();
    } catch (error) {
      console.error("[admin-calendario] Error quitando excepción:", error);
      showAlert("No se pudo quitar la excepción.", "error");
    }
  });
}

/* ==========================================================================
   Events
   ========================================================================== */

function bindScheduleBuilderEvents() {
  document.getElementById("weeklyDaysRail")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-day]");
    if (!button) return;

    selectedDayOfWeek = Number(button.dataset.day);
    renderScheduleBuilder();
  });

  document.getElementById("btnQuickPermanent")?.addEventListener("click", () => {
    openCreateModal(selectedDayOfWeek, true);
  });

  document.getElementById("btnQuickException")?.addEventListener("click", () => {
    prepareSpecialModal("override");
  });

  document.getElementById("btnAddClassFromEmpty")?.addEventListener("click", () => {
    openCreateModal(selectedDayOfWeek, true);
  });

  document.getElementById("btnSaveWeeklyChanges")?.addEventListener("click", async () => {
    await reloadSchedule();
    showAlert("Cambios semanales actualizados.", "success");
  });
}

async function reloadSchedule() {
  classBlocksCache = await loadClassSchedule();
  renderScheduleBuilder();
}

/* ==========================================================================
   Init
   ========================================================================== */

async function initAdminScheduleConfig() {
  await loadAcademySettings();

  setupColorKeyDropdowns();
  fillSedeSelects();
  bindSpecialModalButtons();
  bindScheduleBuilderEvents();

  const [classBlocks, professors] = await Promise.all([
    loadClassSchedule(),
    loadProfessors(),
  ]);

  classBlocksCache = classBlocks;
  professorsCache = professors;

  const activeDays = new Set(getActiveClassBlocks().map((item) => Number(item.dayOfWeek)));

  if (activeDays.has(5)) selectedDayOfWeek = 5;
  else if (activeDays.has(6)) selectedDayOfWeek = 6;
  else if (activeDays.size) selectedDayOfWeek = Array.from(activeDays)[0];
  else selectedDayOfWeek = 5;

  fillProfessorSelects(professorsCache);
  renderScheduleBuilder();
}

document.addEventListener("DOMContentLoaded", () => {
  initAdminScheduleConfig().catch((error) => {
    console.error("[admin-calendario] Error inicializando configuración:", error);
    showAlert("No se pudo cargar la configuración del calendario.", "error");
  });
});
