// ./js/admin-roles.js
// Centro de accesos administrativo.
// Mantiene roles internos: admin, professor, student.

import { auth, db } from "./firebase-config.js";
import { appUrl } from "./app-version.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  getDoc,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { showAlert } from "./showAlert.js";
import { gateAdminPage } from "./role-guard.js";

await gateAdminPage();

const FIXED_ADMIN_UIDS = [
  "BTHOAu55O9QoAG1dB4eEgucXRet1",
  "JIA3ge7fFLMfrMH9Yyg6Av4OliI2",
];

const ROLE_DEFINITIONS = [
  {
    key: "admin",
    label: "Administrador",
    help: "Acceso total",
    icon: "shield-lock",
    accent: "#dac614",
  },
  {
    key: "professor",
    label: "Profesor",
    help: "Clases y asistencias",
    icon: "mortarboard",
    accent: "#8b5cf6",
  },
  {
    key: "student",
    label: "Estudiante",
    help: "Reservas y perfil",
    icon: "person-check",
    accent: "#22c55e",
  },
];

let USERS = [];
let ME = null;
let myUid = null;
let activeRoleFilter = "";
let currentPage = 1;
let lastFiltered = [];

const USERS_PER_PAGE = 6;

const listEl = document.getElementById("list");
const emptyEl = document.getElementById("empty");
const totalEl = document.getElementById("total");
const searchEl = document.getElementById("fGlobal");

const statTotalUsers = document.getElementById("statTotalUsers");
const statAdmins = document.getElementById("statAdmins");
const statProfessors = document.getElementById("statProfessors");
const statStudents = document.getElementById("statStudents");

function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function getFullName(user) {
  return `${user.nombre || ""} ${user.apellidos || ""}`.trim() || "Usuario sin nombre";
}

function getMail(user) {
  return user.correo || user.email || "";
}

function initialsFrom(name = "", mail = "") {
  const cleanName = String(name || "").trim();

  if (cleanName) {
    return cleanName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "U";
  }

  return (mail[0] || "U").toUpperCase();
}

function getRoles(user) {
  return Array.isArray(user.roles) ? user.roles : [];
}

function hasRole(user, role) {
  return getRoles(user).includes(role);
}

function isFixedAdmin(uid) {
  return FIXED_ADMIN_UIDS.includes(uid);
}

function iAmAdmin() {
  const roles = getRoles(ME || {});
  return roles.includes("admin") || FIXED_ADMIN_UIDS.includes(myUid);
}

function getRoleLabel(roleKey) {
  return ROLE_DEFINITIONS.find((role) => role.key === roleKey)?.label || roleKey;
}

function getRoleAccent(user) {
  if (hasRole(user, "admin")) return "#dac614";
  if (hasRole(user, "professor")) return "#8b5cf6";
  if (hasRole(user, "student")) return "#22c55e";
  return "#7f7f7f";
}

function getRoleSummary(user) {
  const roles = getRoles(user);

  if (!roles.length) return "Sin rol asignado";

  return roles.map(getRoleLabel).join(", ");
}

function updateStats() {
  const total = USERS.length;
  const admins = USERS.filter((user) => hasRole(user, "admin")).length;
  const professors = USERS.filter((user) => hasRole(user, "professor")).length;
  const students = USERS.filter((user) => hasRole(user, "student")).length;

  if (statTotalUsers) statTotalUsers.textContent = String(total);
  if (statAdmins) statAdmins.textContent = String(admins);
  if (statProfessors) statProfessors.textContent = String(professors);
  if (statStudents) statStudents.textContent = String(students);
}

function applyFilters() {
  const query = normalizeText(searchEl?.value || "");

  const filtered = USERS.filter((user) => {
    const fullName = getFullName(user);
    const mail = getMail(user);
    const cedula = user.cedula || "";

    const searchable = normalizeText(`${fullName} ${mail} ${cedula}`);

    if (query && !searchable.includes(query)) return false;

    if (activeRoleFilter === "none") {
      return getRoles(user).length === 0;
    }

    if (activeRoleFilter && !hasRole(user, activeRoleFilter)) {
      return false;
    }

    return true;
  });

  currentPage = 1;
  renderList(filtered);
}

function ensurePager() {
  let pager = document.getElementById("roles-pager");

  if (!pager) {
    pager = document.createElement("div");
    pager.id = "roles-pager";
    pager.className = "access-pager";
    listEl?.after(pager);
  }

  return pager;
}

function renderPager(total) {
  const pager = ensurePager();
  const totalPages = Math.max(1, Math.ceil(total / USERS_PER_PAGE));

  currentPage = Math.min(Math.max(1, currentPage), totalPages);

  pager.innerHTML = `
    <button class="access-pager-btn" id="rolesPagerPrev" type="button" ${currentPage <= 1 ? "disabled" : ""}>
      Anterior
    </button>

    <span class="access-pager-count">
      Página ${currentPage} de ${totalPages}
    </span>

    <button class="access-pager-btn" id="rolesPagerNext" type="button" ${currentPage >= totalPages ? "disabled" : ""}>
      Siguiente
    </button>
  `;

  document.getElementById("rolesPagerPrev")?.addEventListener("click", () => {
    currentPage -= 1;
    renderList(lastFiltered);
  });

  document.getElementById("rolesPagerNext")?.addEventListener("click", () => {
    currentPage += 1;
    renderList(lastFiltered);
  });
}

function renderList(items) {
  if (!listEl || !emptyEl || !totalEl) return;

  listEl.innerHTML = "";
  totalEl.textContent = `${items.length} usuario${items.length === 1 ? "" : "s"}`;

  lastFiltered = items.slice();

  if (!items.length) {
    emptyEl.hidden = false;
    renderPager(0);
    return;
  }

  emptyEl.hidden = true;
  renderPager(items.length);

  const start = (currentPage - 1) * USERS_PER_PAGE;
  const pageItems = items.slice(start, start + USERS_PER_PAGE);
  const fragment = document.createDocumentFragment();

  pageItems.forEach((user) => {
    fragment.appendChild(createUserCard(user));
  });

  listEl.appendChild(fragment);
}

function createUserCard(user) {
  const card = document.createElement("article");
  card.className = "access-user-card is-collapsed";
  card.dataset.uid = user.uid;
  card.style.setProperty("--access-user-accent", getRoleAccent(user));

  const name = getFullName(user);
  const mail = getMail(user);
  const roles = getRoles(user);
  const isProtected = isFixedAdmin(user.uid) && myUid !== user.uid;
  const isOwnUser = myUid === user.uid;
  const roleSummary = getRoleSummary(user);

  card.innerHTML = `
    <button class="access-user-trigger" type="button" aria-expanded="false">
      <div class="access-user-main">
        <div class="access-avatar">
          ${escapeHTML(initialsFrom(name, mail))}
        </div>

        <div class="access-identity">
          <strong class="access-name" title="${escapeHTML(name)}">${escapeHTML(name)}</strong>
          <span class="access-mail" title="${escapeHTML(mail)}">${escapeHTML(mail || "Sin correo")}</span>
        </div>
      </div>

      <div class="access-trigger-meta">
        <span class="access-pill access-pill--role-summary">
          <i class="bi bi-key"></i>
          ${escapeHTML(roleSummary)}
        </span>

        <i class="bi bi-chevron-down access-trigger-icon" aria-hidden="true"></i>
      </div>
    </button>

    <div class="access-card-panel" hidden>
      <div class="access-meta-row">
        <span class="access-pill ${user.autorizado ? "access-pill--active" : "access-pill--inactive"}">
          <i class="bi ${user.autorizado ? "bi-check-circle" : "bi-x-circle"}"></i>
          ${user.autorizado ? "Cuenta activa" : "Cuenta inactiva"}
        </span>

        <span class="access-pill">
          <i class="bi bi-upc-scan"></i>
          Cédula: ${escapeHTML(user.cedula || "—")}
        </span>

        ${isOwnUser ? `
          <span class="access-pill access-pill--protected">
            <i class="bi bi-person-check"></i>
            Tu cuenta
          </span>
        ` : ""}

        ${isProtected ? `
          <span class="access-pill access-pill--protected">
            <i class="bi bi-lock"></i>
            Protegido
          </span>
        ` : ""}
      </div>

      <div class="access-role-editor">
        <p class="access-role-editor-title">Asignar permisos</p>

        <div class="access-role-grid">
          ${ROLE_DEFINITIONS.map((role) => {
            const active = roles.includes(role.key);

            return `
              <button
                class="access-role-toggle ${active ? "is-active" : ""} ${isProtected ? "is-locked" : ""}"
                type="button"
                data-role="${escapeHTML(role.key)}"
                ${isProtected ? "disabled" : ""}
              >
                <i class="bi bi-${escapeHTML(role.icon)}"></i>

                <span>
                  <strong>${escapeHTML(role.label)}</strong>
                  <small>${escapeHTML(role.help)}</small>
                </span>

                <span class="role-check">
                  <i class="bi bi-check-lg"></i>
                </span>
              </button>
            `;
          }).join("")}
        </div>
      </div>

      <div class="access-card-actions">
        <button class="access-save-btn" type="button" ${isProtected ? "disabled" : "disabled"}>
          <i class="bi bi-save"></i>
          Guardar cambios
        </button>

        ${isProtected ? `
          <p class="access-card-note">Esta cuenta administrativa está protegida para evitar cambios accidentales.</p>
        ` : `
          <p class="access-card-note">Activa o desactiva permisos y guarda únicamente cuando hagas cambios.</p>
        `}
      </div>
    </div>
  `;

  bindCardEvents(card, user);

  return card;
}

function bindCardEvents(card, user) {
  const trigger = card.querySelector(".access-user-trigger");
  const panel = card.querySelector(".access-card-panel");
  const roleButtons = Array.from(card.querySelectorAll(".access-role-toggle"));
  const saveButton = card.querySelector(".access-save-btn");
  const originalRoles = getRoles(user).slice().sort();

  function setExpanded(expanded) {
    card.classList.toggle("is-expanded", expanded);
    card.classList.toggle("is-collapsed", !expanded);
    trigger?.setAttribute("aria-expanded", String(expanded));

    if (panel) {
      panel.hidden = !expanded;
    }
  }

  trigger?.addEventListener("click", () => {
    setExpanded(!card.classList.contains("is-expanded"));
  });

  function getSelectedRoles() {
    return roleButtons
      .filter((button) => button.classList.contains("is-active"))
      .map((button) => button.dataset.role)
      .filter(Boolean)
      .sort();
  }

  function markDirtyState() {
    const selected = getSelectedRoles();
    const isDirty = JSON.stringify(selected) !== JSON.stringify(originalRoles);

    roleButtons.forEach((button) => {
      button.classList.toggle("is-dirty", isDirty);
    });

    if (saveButton) {
      saveButton.disabled = !isDirty || (isFixedAdmin(user.uid) && myUid !== user.uid);
    }
  }

  roleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (button.disabled || button.classList.contains("is-locked")) return;

      button.classList.toggle("is-active");
      markDirtyState();
    });
  });

  saveButton?.addEventListener("click", async () => {
    if (!iAmAdmin()) {
      showAlert("No autorizado.", "error");
      return;
    }

    if (isFixedAdmin(user.uid) && myUid !== user.uid) {
      showAlert("Esta cuenta administrativa está protegida.", "error");
      return;
    }

    const selectedRoles = getSelectedRoles();

    if (!selectedRoles.length) {
      showAlert("El usuario debe tener al menos un rol.", "error");
      return;
    }

    try {
      saveButton.disabled = true;
      saveButton.innerHTML = `<i class="bi bi-arrow-repeat"></i> Guardando...`;

      await updateDoc(doc(db, "users", user.uid), {
        roles: selectedRoles,
      });

      showAlert("Roles actualizados correctamente.", "success");
    } catch (error) {
      console.error("[admin-roles] Error actualizando roles:", error);
      showAlert("No se pudieron actualizar los roles.", "error");
      saveButton.disabled = false;
      saveButton.innerHTML = `<i class="bi bi-save"></i> Guardar cambios`;
    }
  });
}

function bindFilters() {
  searchEl?.addEventListener("input", applyFilters);

  document.querySelectorAll("[data-role-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeRoleFilter = button.dataset.roleFilter || "";

      document.querySelectorAll("[data-role-filter]").forEach((item) => {
        item.classList.toggle("is-active", item === button);
      });

      applyFilters();
    });
  });
}

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    location.href = appUrl("/index.html");
    return;
  }

  myUid = user.uid;

  try {
    const meSnap = await getDoc(doc(db, "users", user.uid));
    ME = meSnap.exists() ? meSnap.data() : null;
  } catch (error) {
    console.error("[admin-roles] Error cargando usuario actual:", error);
    showAlert("No se pudo validar la sesión administrativa.", "error");
    return;
  }

  bindFilters();

  onSnapshot(
    collection(db, "users"),
    (snap) => {
      USERS = snap.docs
        .map((docSnap) => ({ uid: docSnap.id, ...docSnap.data() }))
        .sort((a, b) => getFullName(a).localeCompare(getFullName(b)));

      updateStats();
      applyFilters();
    },
    (error) => {
      console.error("[admin-roles] Error cargando usuarios:", error);
      showAlert("Error cargando usuarios.", "error");
    }
  );
});