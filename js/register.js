// ./js/register.js — email (usuario + dominio con menú), approved:false y validaciones
import { app } from './firebase-config.js';
import { appUrl } from './app-version.js';
import { buildMembershipSnapshot, getSedeById, getSedeOptions } from './business/sedes-config.js';
import { loadAcademySettings } from './config/branding-service.js';
import {
  getAuth, createUserWithEmailAndPassword, deleteUser, sendEmailVerification, signOut
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore, writeBatch, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const auth = getAuth(app);
const db   = getFirestore(app);

// ===== UI refs =====
const form   = document.getElementById("registerForm");
const nameI  = document.getElementById("nombre");
const lastI  = document.getElementById("apellidos");
const tipoI  = document.getElementById("cedulaTipo");
const crI    = document.getElementById("cedula");
const extI   = document.getElementById("cedulaExtranjera");
const phoneI = document.getElementById("phone");
const sedeI  = document.getElementById("sedeMatricula");

// Email (look input-group con tus clases)
const emailLocalI   = document.getElementById("emailLocal");          // input izquierdo
const emailDomainBtn= document.getElementById("emailDomainBtn");      // botón derecho (clase .email-addon)
const emailDomainTxt= document.getElementById("emailDomainText");     // span dentro del botón
const emailMenu     = document.getElementById("emailMenu");           // <ul class="email-menu">
const emailFull     = document.getElementById("emailFull");           // <input type="hidden" id="emailFull">

// Password + otros
const passI  = document.getElementById("password");
const genI   = document.getElementById("genero");
const bdayI  = document.getElementById("birthDate");
const birthPickerButton = document.getElementById("birthPickerButton");
const birthPickerLabel = document.getElementById("birthPickerLabel");
const birthPickerValue = document.getElementById("birthPickerValue");
const birthPickerModal = document.getElementById("birthPickerModal");
const birthPickerBackdrop = document.getElementById("birthPickerBackdrop");
const birthPickerClose = document.getElementById("birthPickerClose");
const birthPickerClear = document.getElementById("birthPickerClear");
const birthPickerConfirm = document.getElementById("birthPickerConfirm");
const birthMonthWheel = document.getElementById("birthMonthWheel");
const birthDayWheel = document.getElementById("birthDayWheel");
const birthYearWheel = document.getElementById("birthYearWheel");
const submitBtn = form?.querySelector('button[type="submit"]');

// ===== Toast =====
function showToast(msg, type="success") {
  if (window.showAlert) return window.showAlert(msg, type);
  let c = document.getElementById("toast-container");
  if (!c) { c = document.createElement('div'); c.id="toast-container"; document.body.appendChild(c); }
  const t = document.createElement('div');
  t.className = `toast ${type}`; t.textContent = msg; c.appendChild(t);
  setTimeout(()=>t.remove(), 4000);
}

// ===== Loader (mínimo, reaprovecha tu estilo global si existe) =====
(function mountLoader(){
  if (document.getElementById('screen-loader')) return;
  const el = document.createElement('div');
  el.id = 'screen-loader';
  el.style.cssText = "position:fixed;inset:0;display:none;place-items:center;z-index:2000;background:rgba(10,15,20,.55);backdrop-filter:saturate(140%) blur(2px);";
  el.innerHTML = `<div class="box" style="display:grid;gap:10px;place-items:center;padding:16px 18px;border-radius:12px;background:#0f141a;border:1px solid rgba(255,255,255,.08);">
    <div class="spin" style="width:36px;height:36px;border:3px solid rgba(255,255,255,.25);border-top-color:#58a6ff;border-radius:50%;animation:spin .9s linear infinite"></div>
    <p style="margin:0;color:#c9d1d9;font-size:.95rem">Procesando…</p>
  </div>
  <style>@keyframes spin{to{transform:rotate(360deg)}}</style>`;
  document.body.appendChild(el);
})();
const showLoader = (on)=> {
  const el = document.getElementById('screen-loader');
  if (el) el.style.display = on ? 'grid' : 'none';
};

// ===== Máscaras / normalizaciones =====
nameI?.addEventListener('input', () => {
  nameI.value = nameI.value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+/g, ' ').trimStart();
});
lastI?.addEventListener('input', () => {
  lastI.value = lastI.value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+/g, ' ').trimStart();
});
crI?.addEventListener('input', () => {
  crI.value = crI.value.replace(/\D+/g, '').slice(0, 9);
});
extI?.addEventListener('input', () => {
  extI.value = extI.value.replace(/[^A-Za-z0-9-]+/g, '').slice(0, 20);
});
phoneI?.addEventListener('input', () => {
  phoneI.value = phoneI.value.replace(/\D+/g, '').slice(0, 8);
});


async function hydrateRegisterSedes() {
  if (!sedeI) return;

  try {
    await loadAcademySettings();
  } catch (error) {
    console.warn('[register] No se pudo cargar configuración de sedes, se usan valores locales:', error);
  }

  const sedes = getSedeOptions();
  if (!sedes.length) return;

  const previousValue = sedeI.value;
  sedeI.innerHTML = sedes.map((sede) => `
    <option value="${String(sede.id).replaceAll('"', '&quot;')}">${String(sede.name).replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</option>
  `).join('');

  if (sedes.some((sede) => sede.id === previousValue)) {
    sedeI.value = previousValue;
  } else {
    sedeI.value = sedes[0].id;
  }
}

// Sede de matrícula: define el monto esperado de mensualidad sin mostrar precios al usuario.
sedeI?.addEventListener('change', () => {
  getSedeById(sedeI.value || 'plaza_real');
});

// Fecha de nacimiento con selector visual propio para evitar pickers nativos inconsistentes en móviles.
const MONTHS = [
  { value: '01', label: 'Enero', short: 'Ene' },
  { value: '02', label: 'Febrero', short: 'Feb' },
  { value: '03', label: 'Marzo', short: 'Mar' },
  { value: '04', label: 'Abril', short: 'Abr' },
  { value: '05', label: 'Mayo', short: 'May' },
  { value: '06', label: 'Junio', short: 'Jun' },
  { value: '07', label: 'Julio', short: 'Jul' },
  { value: '08', label: 'Agosto', short: 'Ago' },
  { value: '09', label: 'Septiembre', short: 'Sep' },
  { value: '10', label: 'Octubre', short: 'Oct' },
  { value: '11', label: 'Noviembre', short: 'Nov' },
  { value: '12', label: 'Diciembre', short: 'Dic' }
];

function pad2(value) {
  return String(value).padStart(2, '0');
}

function getDaysInMonth(year, month) {
  if (!year || !month) return 31;
  return new Date(Number(year), Number(month), 0).getDate();
}

function getDefaultBirthDraft() {
  const now = new Date();
  return {
    month: '01',
    day: '01',
    year: String(now.getFullYear() - 18)
  };
}

let selectedBirth = { month: '', day: '', year: '' };
let birthDraft = getDefaultBirthDraft();

function getBirthYears() {
  const currentYear = new Date().getFullYear();
  const minYear = currentYear - 95;
  const maxYear = currentYear - 4;
  const years = [];

  for (let year = maxYear; year >= minYear; year -= 1) {
    years.push(String(year));
  }

  return years;
}

function getBirthDays(year, month) {
  const totalDays = getDaysInMonth(year, month);
  return Array.from({ length: totalDays }, (_, index) => pad2(index + 1));
}

function getMonthLabel(value) {
  return MONTHS.find((month) => month.value === value)?.label || 'Mes';
}

function syncBirthHidden() {
  if (!bdayI) return;

  const { day, month, year } = selectedBirth;
  bdayI.value = day && month && year ? `${year}-${month}-${day}` : '';
}

function renderBirthButton() {
  syncBirthHidden();

  if (!birthPickerLabel || !birthPickerValue) return;

  if (!bdayI?.value) {
    birthPickerLabel.textContent = 'Seleccionar fecha';
    birthPickerValue.textContent = 'Seleccionar';
    birthPickerButton?.classList.remove('has-value');
    return;
  }

  birthPickerLabel.textContent = `${Number(selectedBirth.day)} de ${getMonthLabel(selectedBirth.month).toLowerCase()} de ${selectedBirth.year}`;
  birthPickerValue.textContent = 'Editar';
  birthPickerButton?.classList.add('has-value');
}

function createWheelButton({ value, label, isSelected }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `rb-auth-date-wheel__item${isSelected ? ' is-selected' : ''}`;
  button.dataset.value = value;
  button.textContent = label;
  button.setAttribute('role', 'option');
  button.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  return button;
}

function renderWheel(container, options, selectedValue) {
  if (!container) return;

  container.innerHTML = '';

  const topSpacer = document.createElement('div');
  topSpacer.className = 'rb-auth-date-wheel__spacer';
  container.appendChild(topSpacer);

  options.forEach((option) => {
    container.appendChild(createWheelButton({
      value: option.value,
      label: option.label,
      isSelected: option.value === selectedValue
    }));
  });

  const bottomSpacer = document.createElement('div');
  bottomSpacer.className = 'rb-auth-date-wheel__spacer';
  container.appendChild(bottomSpacer);

  requestAnimationFrame(() => {
    const selected = container.querySelector('.is-selected');
    if (selected) {
      selected.scrollIntoView({ block: 'center' });
    }
  });
}

function getCenteredWheelValue(container) {
  if (!container) return '';

  const items = Array.from(container.querySelectorAll('.rb-auth-date-wheel__item'));
  if (!items.length) return '';

  const containerRect = container.getBoundingClientRect();
  const centerY = containerRect.top + (containerRect.height / 2);

  let closestItem = null;
  let closestDistance = Number.POSITIVE_INFINITY;

  items.forEach((item) => {
    const rect = item.getBoundingClientRect();
    const itemCenterY = rect.top + (rect.height / 2);
    const distance = Math.abs(itemCenterY - centerY);

    if (distance < closestDistance) {
      closestDistance = distance;
      closestItem = item;
    }
  });

  return closestItem?.dataset?.value || '';
}

function getSelectedOrCenteredWheelValue(container, fallback = '') {
  const selected = container?.querySelector('.rb-auth-date-wheel__item.is-selected')?.dataset?.value;
  return selected || getCenteredWheelValue(container) || fallback;
}

function setWheelSelectedValue(container, value) {
  if (!container || !value) return;

  container.querySelectorAll('.rb-auth-date-wheel__item').forEach((item) => {
    const isSelected = item.dataset.value === value;
    item.classList.toggle('is-selected', isSelected);
    item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  });
}

function updateDraftFromWheel(container, value) {
  if (!container || !value) return;

  if (container === birthMonthWheel) {
    birthDraft.month = value;
  } else if (container === birthDayWheel) {
    birthDraft.day = value;
  } else if (container === birthYearWheel) {
    birthDraft.year = value;
  }

  normalizeBirthDraft();
  setWheelSelectedValue(container, value);
}

function syncDraftFromVisibleWheelState() {
  const visibleMonth = getSelectedOrCenteredWheelValue(birthMonthWheel, birthDraft.month);
  const visibleYear = getSelectedOrCenteredWheelValue(birthYearWheel, birthDraft.year);
  const visibleDay = getSelectedOrCenteredWheelValue(birthDayWheel, birthDraft.day);

  birthDraft.month = visibleMonth || birthDraft.month;
  birthDraft.year = visibleYear || birthDraft.year;
  birthDraft.day = visibleDay || birthDraft.day;

  normalizeBirthDraft();
}

function normalizeBirthDraft() {
  const days = getBirthDays(birthDraft.year, birthDraft.month);

  if (!days.includes(birthDraft.day)) {
    birthDraft.day = days[days.length - 1] || '01';
  }
}

function renderBirthWheels() {
  normalizeBirthDraft();

  renderWheel(
    birthMonthWheel,
    MONTHS.map((month) => ({ value: month.value, label: month.label })),
    birthDraft.month
  );

  renderWheel(
    birthDayWheel,
    getBirthDays(birthDraft.year, birthDraft.month).map((day) => ({
      value: day,
      label: String(Number(day))
    })),
    birthDraft.day
  );

  renderWheel(
    birthYearWheel,
    getBirthYears().map((year) => ({ value: year, label: year })),
    birthDraft.year
  );
}

function openBirthPicker() {
  if (!birthPickerModal) return;

  birthDraft = selectedBirth.day && selectedBirth.month && selectedBirth.year
    ? { ...selectedBirth }
    : getDefaultBirthDraft();

  renderBirthWheels();
  birthPickerModal.hidden = false;
  birthPickerButton?.setAttribute('aria-expanded', 'true');
  document.body.classList.add('rb-auth-date-open');
}

function closeBirthPicker() {
  if (!birthPickerModal) return;

  birthPickerModal.hidden = true;
  birthPickerButton?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('rb-auth-date-open');
}

function handleWheelClick(event) {
  const button = event.target.closest('.rb-auth-date-wheel__item');
  if (!button) return;

  const wheel = event.currentTarget;
  const value = button.dataset.value || '';

  updateDraftFromWheel(wheel, value);

  // Si cambia mes o año, los días posibles pueden cambiar.
  // Se re-renderiza para evitar fechas inválidas como 31 de febrero.
  if (wheel === birthMonthWheel || wheel === birthYearWheel) {
    renderBirthWheels();
  } else {
    setWheelSelectedValue(wheel, value);
  }
}

const wheelScrollTimers = new WeakMap();

function handleWheelScroll(event) {
  const wheel = event.currentTarget;

  window.clearTimeout(wheelScrollTimers.get(wheel));

  const timer = window.setTimeout(() => {
    const centeredValue = getCenteredWheelValue(wheel);
    if (!centeredValue) return;

    updateDraftFromWheel(wheel, centeredValue);

    if (wheel === birthMonthWheel || wheel === birthYearWheel) {
      // Mantiene la lista de días consistente cuando se cambia mes/año por scroll.
      renderBirthWheels();
    } else {
      setWheelSelectedValue(wheel, centeredValue);
    }
  }, 120);

  wheelScrollTimers.set(wheel, timer);
}

birthPickerButton?.addEventListener('click', openBirthPicker);
birthPickerBackdrop?.addEventListener('click', closeBirthPicker);
birthPickerClose?.addEventListener('click', closeBirthPicker);

[birthMonthWheel, birthDayWheel, birthYearWheel].forEach((wheel) => {
  wheel?.addEventListener('click', handleWheelClick);
  wheel?.addEventListener('scroll', handleWheelScroll, { passive: true });
});

birthPickerClear?.addEventListener('click', () => {
  selectedBirth = { month: '', day: '', year: '' };
  renderBirthButton();
  closeBirthPicker();
});

birthPickerConfirm?.addEventListener('click', () => {
  // Lee lo que realmente quedó seleccionado/centrado en el wheel antes de guardar.
  // Esto corrige móviles donde el usuario desplaza el wheel sin tocar directamente el texto.
  syncDraftFromVisibleWheelState();
  normalizeBirthDraft();

  selectedBirth = { ...birthDraft };
  renderBirthButton();
  closeBirthPicker();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && birthPickerModal && !birthPickerModal.hidden) {
    closeBirthPicker();
  }
});

renderBirthButton();

// Tipo de identificación
function toggleIdInputs() {
  const isCR = (tipoI?.value || 'nacional') === 'nacional';
  document.getElementById('wrapCedulaCR')?.classList.toggle('hidden', !isCR);
  document.getElementById('wrapCedulaExt')?.classList.toggle('hidden', isCR);
}
tipoI?.addEventListener('change', toggleIdInputs);
toggleIdInputs();

// ====== Email group ======

// Dominios permitidos (se pueden añadir más aquí o desde el HTML <ul>)
const DEFAULT_DOMAINS = [
  'gmail.com','gmail.es','hotmail.com','hotmail.es',
  'outlook.com','outlook.es','yahoo.com','icloud.com','proton.me','live.com'
];

// Construye el set de dominios a partir del menú (si existe)
function getAllowedDomains(){
  const items = emailMenu ? Array.from(emailMenu.querySelectorAll('[data-domain]')) : [];
  const fromDOM = items.map(li => String(li.dataset.domain || '').toLowerCase()).filter(Boolean);
  return Array.from(new Set([...(fromDOM.length ? fromDOM : DEFAULT_DOMAINS)]));
}
let ALLOWED_DOMAINS = getAllowedDomains();

// Sanea el “local-part” (antes de @)
emailLocalI?.addEventListener('input', () => {
  let v = (emailLocalI.value || '').toLowerCase();

  // si pegan todo el correo, corta en el '@'
  v = v.split('@')[0];

  // quita espacios y caracteres no permitidos típicos en el local-part
  // permitimos letras, números, . _ + -
  v = v.replace(/[^a-z0-9._+\-]/g, '');

  // elimina dominios comunes pegados al final (p.ej. "juan.garcia@gmail.com")
  ALLOWED_DOMAINS.forEach(dom => {
    const rx = new RegExp(String(dom).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    v = v.replace(rx, '');
  });

  // evita dobles puntos o punto al inicio/fin
  v = v.replace(/\.\.+/g, '.').replace(/^\./, '').replace(/\.$/, '');

  emailLocalI.value = v.slice(0, 64);
  updateEmailHidden();
});

// Abre/cierra menú
function toggleMenu(show){
  if (!emailMenu) return;
  const willShow = (typeof show === 'boolean') ? show : emailMenu.hasAttribute('hidden');
  if (willShow){
    emailMenu.removeAttribute('hidden');
    emailDomainBtn?.setAttribute('aria-expanded','true');
  }else{
    emailMenu.setAttribute('hidden','');
    emailDomainBtn?.setAttribute('aria-expanded','false');
  }
}

// Click en botón dominio
emailDomainBtn?.addEventListener('click', (e)=>{
  e.preventDefault();
  toggleMenu();
});

// Click en opción del menú
emailMenu?.addEventListener('click', (e)=>{
  const li = e.target.closest('[data-domain]');
  if (!li) return;
  const dom = String(li.dataset.domain || '').toLowerCase();
  if (!dom) return;
  emailDomainTxt.textContent = dom;
  toggleMenu(false);
  ALLOWED_DOMAINS = getAllowedDomains(); // refresca por si cambiaste lista
  updateEmailHidden();
});

// Cerrar al hacer click fuera
document.addEventListener('click', (e)=>{
  if (!emailMenu || emailMenu.hasAttribute('hidden')) return;
  const inGroup = e.target === emailMenu || emailMenu.contains(e.target)
               || e.target === emailDomainBtn || emailDomainBtn?.contains(e.target);
  if (!inGroup) toggleMenu(false);
});
// Esc para cerrar
document.addEventListener('keydown', (e)=>{
  if (e.key === 'Escape') toggleMenu(false);
});

// Compone email y valida
function buildEmail() {
  const local  = (emailLocalI?.value || '').trim().toLowerCase();
  const domain = (emailDomainTxt?.textContent || '').trim().toLowerCase();

  const localOk =
    local.length >= 1 && local.length <= 64 &&
    !/[@\s]/.test(local) &&
    !/^\./.test(local) && !/\.$/.test(local) &&
    !/\.\./.test(local);

  if (!localOk) return { ok:false, reason:'local' };
  if (!ALLOWED_DOMAINS.includes(domain)) return { ok:false, reason:'domain' };

  return { ok:true, email: `${local}@${domain}` };
}
function updateEmailHidden(){
  const res = buildEmail();
  if (emailFull) emailFull.value = res.ok ? res.email : '';
}

// ===== util =====
async function withTimeout(p, ms=20000){
  return Promise.race([p, new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')), ms))]);
}
function mapAuthError(code) {
  switch (code) {
    case "auth/email-already-in-use":   return "Este correo ya está registrado.";
    case "auth/invalid-email":          return "El correo no es válido.";
    case "auth/network-request-failed": return "Conexión inestable. Inténtalo de nuevo.";
    case "auth/weak-password":          return "La contraseña es muy débil.";
    default:                            return "No se pudo completar el registro.";
  }
}

// ===== Submit =====
let inFlight = false;

form?.addEventListener('submit', async (e)=>{
  e.preventDefault();
  if (inFlight) return;

  syncBirthHidden();

  const nombre    = (nameI?.value || '').trim();
  const apellidos = (lastI?.value || '').trim();
  const tipo      = (tipoI?.value || 'nacional');
  const cedula    = (crI?.value   || '').trim();
  const cedulaEx  = (extI?.value  || '').trim();
  const celular   = (phoneI?.value|| '').trim();
  const sedeId    = (sedeI?.value || 'plaza_real').trim();
  const sede      = getSedeById(sedeId);
  const membershipSnapshot = buildMembershipSnapshot(sede.id);
  const correoObj = buildEmail();
  const password  = (passI?.value || '');
  const genero    = (genI?.value  || 'no_especificado');
  const birth     = (bdayI?.value || '');

  // Validaciones
  if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,}$/.test(nombre))   { showToast("El nombre solo debe contener letras y espacios.", "error"); return; }
  if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{2,}$/.test(apellidos)) { showToast("Los apellidos solo deben contener letras y espacios.", "error"); return; }

  if (tipo === 'nacional') {
    if (!/^\d{9}$/.test(cedula)) { showToast("La cédula (CR) debe tener 9 dígitos.", "error"); return; }
  } else {
    if (!(cedulaEx.length >= 6 && cedulaEx.length <= 20 && /^[A-Za-z0-9-]+$/.test(cedulaEx))) {
      showToast("Documento extranjero inválido (6–20, letras/números/guiones).", "error"); return;
    }
  }

  if (!/^\d{8}$/.test(celular)) { showToast("El celular debe tener 8 dígitos.", "error"); return; }

  if (!correoObj.ok) {
    showToast(
      correoObj.reason === 'local'
        ? "Revisa la parte antes de @ (sin espacios ni puntos al inicio/fin)."
        : "Selecciona un dominio válido.",
      "error"
    );
    return;
  }
  const correo = correoObj.email;

  if (!sede?.id) { showToast("Selecciona la sede de matrícula.", "error"); return; }

  if (password.length < 8) { showToast("La contraseña debe tener al menos 8 caracteres.", "error"); return; }
  if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) { showToast("La fecha de nacimiento no es válida.", "error"); return; }

  // Lock UI
  inFlight = true;
  submitBtn?.setAttribute('disabled','true');
  Array.from(form.elements).forEach(el => el.disabled = true);
  showLoader(true);

  let createdUser = null;
  try {
    // 1) Auth
    const cred = await withTimeout(createUserWithEmailAndPassword(auth, correo, password));
    createdUser = cred.user;

    // 2) Firestore
    const batch = writeBatch(db);

    if (tipo === 'nacional') {
      const idxRef = doc(db, 'cedula_index', cedula); // ID=cédula para evitar duplicados
      batch.set(idxRef, { uid: createdUser.uid, createdAt: serverTimestamp() });
    }

    const userRef = doc(db, 'users', createdUser.uid);
    const userDoc = {
      uid: createdUser.uid,
      nombre, apellidos,
      cedula: (tipo === 'nacional') ? cedula : undefined,
      cedulaTipo: tipo,
      cedulaExtranjera: (tipo === 'extranjera') ? cedulaEx : undefined,
      celular, correo,
      approved: false,     // ← pendiente para aparecer en admin-usuarios
      autorizado: false,   // ← aún no autorizado para reservar
      reservas: 0,
      createdAt: new Date().toISOString(),
      roles: ["student"],
      genero,
      birthDate: birth || undefined,

      // Datos de matrícula y cobro inicial.
      sedeId: membershipSnapshot.sedeId,
      sedeName: membershipSnapshot.sedeName,
      sedeShortName: membershipSnapshot.sedeShortName,
      sedeMatriculaId: membershipSnapshot.sedeId,
      sedeMatriculaNombre: membershipSnapshot.sedeName,
      allowedSedes: membershipSnapshot.allowedSedes,
      membresia: membershipSnapshot.planName,
      membershipType: membershipSnapshot.membershipType,
      tipoMembresia: membershipSnapshot.tipoMembresia,
      montoMembresia: membershipSnapshot.montoMembresia,
      membershipAmount: membershipSnapshot.membershipAmount,
      monthlyAmount: membershipSnapshot.monthlyAmount,
      currency: membershipSnapshot.currency,
      membership: {
        ...membershipSnapshot,
        status: 'pending_approval',
        updatedAt: serverTimestamp()
      }
    };
    Object.keys(userDoc).forEach(k => userDoc[k] === undefined && delete userDoc[k]);

    batch.set(userRef, userDoc);
    await withTimeout(batch.commit());

    // 3) Verificación de correo (no bloqueante)
    try { await sendEmailVerification(createdUser); } catch {}

    showToast("¡Cuenta creada! Revisa tu correo y espera aprobación.", "success");

    // 4) Salir al login
    setTimeout(async () => {
      try { await signOut(auth); } catch {}
      window.location.href = appUrl('/index.html');
    }, 1200);

  } catch (err) {
    console.error('[register] fallo en registro:', err);
    if (err?.message === 'timeout' || err?.code === 'deadline-exceeded') {
      showToast("La red está lenta. Intenta de nuevo.", "error");
    } else if (err?.code === 'permission-denied') {
      showToast("No se pudo crear el perfil (posible cédula duplicada).", "error");
    } else if (err?.code?.startsWith('auth/')) {
      showToast(mapAuthError(err.code), "error");
    } else {
      showToast("No se pudo completar el registro. Intenta otra vez.", "error");
    }

    // Limpieza si Firestore falló después de crear Auth
    try {
      if (createdUser && auth.currentUser && auth.currentUser.uid === createdUser.uid) {
        await deleteUser(auth.currentUser);
      }
    } catch {
      try { await signOut(auth); } catch {}
    }

  } finally {
    showLoader(false);
    submitBtn?.removeAttribute('disabled');
    Array.from(form.elements).forEach(el => el.disabled = false);
    inFlight = false;
  }
});

// Valor inicial del email oculto
hydrateRegisterSedes();
updateEmailHidden();
