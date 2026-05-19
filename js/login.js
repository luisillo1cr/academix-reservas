// ./js/login.js
import { appUrl } from './app-version.js';
import { formatCRC, getUserMembership } from './business/sedes-config.js';
import { auth, db, storage } from './firebase-config.js';
import {
  signInWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  doc,
  getDoc,
  serverTimestamp,
  collection,
  addDoc
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import {
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";
import { showAlert } from './showAlert.js';
import { markLoginActivity } from './visibility-rules.js';
import { getConfiguredAdminEmails } from './config/runtime-config.js';
import { getCachedAcademySettings } from './config/branding-service.js';

const adminEmails = getConfiguredAdminEmails();
const BLOCK_FLAG = 'academixLoginBlockedByExpiry';
const MEMBERSHIP_LATE_FEE = 3000;

const loginForm = document.getElementById('loginForm');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const forgotPasswordLink = document.getElementById('forgotPasswordLink');

const expiredModal = document.getElementById('expiredModal');
const expiredBackdrop = document.getElementById('expiredBackdrop');
const expiredClose = document.getElementById('expiredClose');
const expiredCancelBtn = document.getElementById('expiredCancelBtn');

const expiredMembershipType = document.getElementById('expiredMembershipType');
const expiredMembershipAmount = document.getElementById('expiredMembershipAmount');
const expiredLateFeeAmount = document.getElementById('expiredLateFeeAmount');
const expiredTotalAmount = document.getElementById('expiredTotalAmount');
const expiredExpiryDate = document.getElementById('expiredExpiryDate');
const expiredLateFeeHint = document.getElementById('expiredLateFeeHint');

const expiredPaymentForm = document.getElementById('expiredPaymentForm');
const expiredPayMethod = document.getElementById('expiredPayMethod');
const expiredPayAmount = document.getElementById('expiredPayAmount');
const expiredPayMonth = document.getElementById('expiredPayMonth');
const expiredMonthPickerButton = document.getElementById('expiredMonthPickerButton');
const expiredMonthPickerLabel = document.getElementById('expiredMonthPickerLabel');
const expiredMonthPickerValue = document.getElementById('expiredMonthPickerValue');
const expiredMonthPickerModal = document.getElementById('expiredMonthPickerModal');
const expiredMonthPickerBackdrop = document.getElementById('expiredMonthPickerBackdrop');
const expiredMonthPickerClose = document.getElementById('expiredMonthPickerClose');
const expiredMonthPickerClear = document.getElementById('expiredMonthPickerClear');
const expiredMonthPickerConfirm = document.getElementById('expiredMonthPickerConfirm');
const expiredPayMonthWheel = document.getElementById('expiredPayMonthWheel');
const expiredPayYearWheel = document.getElementById('expiredPayYearWheel');
const expiredPayCode = document.getElementById('expiredPayCode');
const expiredPayFile = document.getElementById('expiredPayFile');
const expiredFileName = document.getElementById('expiredFileName');
const expiredDrop = document.getElementById('expiredDrop');
const expiredPreviewWrap = document.getElementById('expiredPreviewWrap');
const expiredPreviewImg = document.getElementById('expiredPreviewImg');
const expiredSendBtn = document.getElementById('expiredSendBtn');
const expiredPayStatus = document.getElementById('expiredPayStatus');

let failedAttempts = parseInt(localStorage.getItem('failedAttempts'), 10) || 0;
forgotPasswordLink.style.display = failedAttempts >= 3 ? 'block' : 'none';

let expiredPreviewURL = null;
let blockedUserContext = {
  uid: '',
  email: '',
  nombre: '',
  cedula: '',
  membresia: '',
  monto: '',
  sedeId: '',
  sedeName: '',
  planName: '',
  expiryDate: ''
};

const PAYMENT_MONTHS = [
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

let expiredMonthDraft = { month: '', year: '' };


/**
 * Devuelve la fecha actual ajustada a Costa Rica.
 */
function getCostaRicaNow() {
  return new Date(
    new Date().toLocaleString('en-US', { timeZone: 'America/Costa_Rica' })
  );
}

/**
 * Evalúa si el usuario debe considerarse vencido.
 * Bloquea si autorizado === false o si expiryDate ya pasó.
 */
function isExpiredUser(userData = {}) {
  if (userData.autorizado === false) return true;
  if (!userData.expiryDate) return false;

  const parts = String(userData.expiryDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return false;

  const [year, month, day] = parts;
  const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999);
  return endOfDay < getCostaRicaNow();
}

/**
 * Formatea fecha YYYY-MM-DD a formato local.
 */
function formatDateCR(dateStr) {
  if (!dateStr) return '—';

  const parts = String(dateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return '—';

  const [year, month, day] = parts;
  return new Date(year, month - 1, day).toLocaleDateString('es-CR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

/**
 * Formatea mes YYYY-MM a texto.
 */
function formatMonthLabel(ym) {
  if (!ym) return '—';

  const parts = String(ym).split('-').map(Number);
  if (parts.length !== 2 || parts.some(n => !Number.isFinite(n))) return String(ym);

  const [year, month] = parts;
  return new Date(year, month - 1, 1).toLocaleDateString('es-CR', {
    month: 'long',
    year: 'numeric'
  });
}

/**
 * Devuelve la fecha límite de pago para un mes determinado.
 * Regla del negocio: día 30 o el último día válido del mes.
 */
function getMembershipDueDate(ym) {
  if (!ym) return null;

  const parts = String(ym).split('-').map(Number);
  if (parts.length !== 2 || parts.some(n => !Number.isFinite(n))) return null;

  const [year, month] = parts;
  const lastDay = new Date(year, month, 0).getDate();
  const dueDay = Math.min(30, lastDay);

  return new Date(year, month - 1, dueDay, 23, 59, 59, 999);
}

/**
 * Determina si aplica la multa de atraso para el mes indicado.
 */
function getLateFeeForMonth(ym) {
  const dueDate = getMembershipDueDate(ym);
  if (!dueDate) return 0;

  return getCostaRicaNow().getTime() > dueDate.getTime() ? MEMBERSHIP_LATE_FEE : 0;
}

/**
 * Convierte un monto de entrada a número.
 */
function parseMonto(value) {
  if (!value) return NaN;

  let normalized = String(value).trim();
  normalized = normalized.replace(/[^\d.,-]/g, '');

  const lastComma = normalized.lastIndexOf(',');
  const lastDot = normalized.lastIndexOf('.');

  if (lastComma > lastDot) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = normalized.replace(/,/g, '');
  }

  return Number(normalized);
}

/**
 * Presenta un monto mensual en colones, alineado al modelo de sedes.
 */
function formatMoneyDisplay(value) {
  if (value === null || value === undefined || value === '') return '—';

  const amount = parseMonto(value);

  if (!Number.isFinite(amount)) return String(value);

  return formatCRC(amount);
}

/**
 * Sincroniza el resumen visual y el monto sugerido del modal vencido.
 */
function refreshExpiredSummary() {
  const baseAmount = parseMonto(blockedUserContext.monto);
  const normalizedBaseAmount = Number.isFinite(baseAmount) ? baseAmount : 0;
  const payMonth = expiredPayMonth?.value || '';
  const lateFee = getLateFeeForMonth(payMonth);
  const totalAmount = normalizedBaseAmount + lateFee;
  const dueDate = getMembershipDueDate(payMonth);
  const dueDateLabel = dueDate
    ? dueDate.toLocaleDateString('es-CR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      })
    : '—';

  if (expiredMembershipAmount) {
    expiredMembershipAmount.textContent = formatMoneyDisplay(normalizedBaseAmount);
  }

  if (expiredLateFeeAmount) {
    expiredLateFeeAmount.textContent = formatMoneyDisplay(lateFee);
  }

  if (expiredTotalAmount) {
    expiredTotalAmount.textContent = formatMoneyDisplay(totalAmount);
  }

  if (expiredLateFeeHint) {
    expiredLateFeeHint.textContent = lateFee > 0
      ? `Ya aplica una multa de ${formatMoneyDisplay(MEMBERSHIP_LATE_FEE)} porque el límite de pago para ${formatMonthLabel(payMonth)} fue el ${dueDateLabel}.`
      : `La fecha límite para ${formatMonthLabel(payMonth)} es el ${dueDateLabel}. Después de esa fecha se agregan ${formatMoneyDisplay(MEMBERSHIP_LATE_FEE)} de multa.`;
  }

  if (expiredPayAmount) {
    const currentAmount = parseMonto(expiredPayAmount.value);
    const previousSuggested = parseMonto(expiredPayAmount.dataset.suggestedAmount || '');
    const shouldAutofill = !expiredPayAmount.value
      || !Number.isFinite(currentAmount)
      || (Number.isFinite(previousSuggested) && currentAmount === previousSuggested);

    if (shouldAutofill) {
      expiredPayAmount.value = totalAmount > 0 ? String(totalAmount) : '';
    }

    expiredPayAmount.dataset.suggestedAmount = String(totalAmount);
  }
}

/**
 * Resuelve la membresía actual usando la configuración central de sedes.
 * Usuarios antiguos sin sede usan la sede y membresía predeterminadas de la academia.
 */
function resolveMembershipSnapshot(userData = {}) {
  const membership = getUserMembership(userData);
  const planName = membership.planName || 'General';

  return {
    ...membership,
    planName,
    label: `${planName} · ${membership.sedeName}`,
    monthlyAmount: Number(membership.monthlyAmount || 0)
  };
}

/**
 * Resuelve el nombre visible de la membresía.
 */
function resolveMembershipType(userData = {}) {
  return resolveMembershipSnapshot(userData).label;
}

/**
 * Resuelve el monto de la membresía según sede de matrícula.
 */
function resolveMembershipAmount(userData = {}) {
  return resolveMembershipSnapshot(userData).monthlyAmount;
}

/**
 * Coloca el mes actual por defecto.
 */
function getCurrentPaymentMonth() {
  const now = getCostaRicaNow();
  return {
    month: String(now.getMonth() + 1).padStart(2, '0'),
    year: String(now.getFullYear())
  };
}

function getPaymentYears() {
  const currentYear = getCostaRicaNow().getFullYear();
  const years = [];

  for (let year = currentYear + 1; year >= currentYear - 3; year -= 1) {
    years.push(String(year));
  }

  return years;
}

function parsePaymentMonthValue(value = '') {
  const parts = String(value || '').split('-');
  const current = getCurrentPaymentMonth();

  if (parts.length !== 2) return current;

  const [year, month] = parts;
  const validMonth = PAYMENT_MONTHS.some((item) => item.value === month);
  const validYear = getPaymentYears().includes(year);

  return {
    year: validYear ? year : current.year,
    month: validMonth ? month : current.month
  };
}

function getPaymentMonthLabel(monthValue) {
  return PAYMENT_MONTHS.find((month) => month.value === monthValue)?.label || 'Mes';
}

function setPaymentMonthValue({ month, year }) {
  if (!expiredPayMonth) return;

  const current = getCurrentPaymentMonth();
  const safeMonth = PAYMENT_MONTHS.some((item) => item.value === month) ? month : current.month;
  const safeYear = getPaymentYears().includes(year) ? year : current.year;

  expiredPayMonth.value = `${safeYear}-${safeMonth}`;
  renderPaymentMonthButton();
  refreshExpiredSummary();
}

function setDefaultCurrentMonth(input) {
  if (!input) return;
  setPaymentMonthValue(getCurrentPaymentMonth());
}

function renderPaymentMonthButton() {
  if (!expiredMonthPickerLabel || !expiredMonthPickerValue || !expiredPayMonth) return;

  if (!expiredPayMonth.value) {
    expiredMonthPickerLabel.textContent = 'Seleccionar mes';
    expiredMonthPickerValue.textContent = 'Seleccionar';
    expiredMonthPickerButton?.classList.remove('has-value');
    return;
  }

  const { month, year } = parsePaymentMonthValue(expiredPayMonth.value);
  expiredMonthPickerLabel.textContent = `${getPaymentMonthLabel(month)} de ${year}`;
  expiredMonthPickerValue.textContent = 'Editar';
  expiredMonthPickerButton?.classList.add('has-value');
}

function createPaymentWheelButton({ value, label, isSelected }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `rb-auth-date-wheel__item${isSelected ? ' is-selected' : ''}`;
  button.dataset.value = value;
  button.textContent = label;
  button.setAttribute('role', 'option');
  button.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  return button;
}

function renderPaymentWheel(container, options, selectedValue) {
  if (!container) return;

  container.innerHTML = '';

  const topSpacer = document.createElement('div');
  topSpacer.className = 'rb-auth-date-wheel__spacer';
  container.appendChild(topSpacer);

  options.forEach((option) => {
    container.appendChild(createPaymentWheelButton({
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
    selected?.scrollIntoView({ block: 'center' });
  });
}

function getCenteredPaymentWheelValue(container) {
  if (!container) return '';

  const items = Array.from(container.querySelectorAll('.rb-auth-date-wheel__item'));
  if (!items.length) return '';

  const containerRect = container.getBoundingClientRect();
  const centerY = containerRect.top + (containerRect.height / 2);

  return items.reduce((closest, item) => {
    const rect = item.getBoundingClientRect();
    const itemCenterY = rect.top + (rect.height / 2);
    const distance = Math.abs(itemCenterY - centerY);

    return distance < closest.distance
      ? { value: item.dataset.value || '', distance }
      : closest;
  }, { value: '', distance: Number.POSITIVE_INFINITY }).value;
}

function setPaymentWheelSelectedValue(container, value) {
  if (!container || !value) return;

  container.querySelectorAll('.rb-auth-date-wheel__item').forEach((item) => {
    const isSelected = item.dataset.value === value;
    item.classList.toggle('is-selected', isSelected);
    item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
  });
}

function renderPaymentMonthWheels() {
  renderPaymentWheel(
    expiredPayMonthWheel,
    PAYMENT_MONTHS.map((month) => ({ value: month.value, label: month.label })),
    expiredMonthDraft.month
  );

  renderPaymentWheel(
    expiredPayYearWheel,
    getPaymentYears().map((year) => ({ value: year, label: year })),
    expiredMonthDraft.year
  );
}

function openPaymentMonthPicker() {
  if (!expiredMonthPickerModal) return;

  expiredMonthDraft = parsePaymentMonthValue(expiredPayMonth?.value || '');
  renderPaymentMonthWheels();
  expiredMonthPickerModal.hidden = false;
  expiredMonthPickerButton?.setAttribute('aria-expanded', 'true');
  document.body.classList.add('rb-auth-date-open');
}

function closePaymentMonthPicker() {
  if (!expiredMonthPickerModal) return;

  expiredMonthPickerModal.hidden = true;
  expiredMonthPickerButton?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('rb-auth-date-open');
}

function handlePaymentWheelClick(event) {
  const button = event.target.closest('.rb-auth-date-wheel__item');
  if (!button) return;

  const wheel = event.currentTarget;
  const value = button.dataset.value || '';

  if (wheel === expiredPayMonthWheel) {
    expiredMonthDraft.month = value;
  } else if (wheel === expiredPayYearWheel) {
    expiredMonthDraft.year = value;
  }

  setPaymentWheelSelectedValue(wheel, value);
}

const paymentWheelScrollTimers = new WeakMap();

function handlePaymentWheelScroll(event) {
  const wheel = event.currentTarget;

  window.clearTimeout(paymentWheelScrollTimers.get(wheel));

  const timer = window.setTimeout(() => {
    const centeredValue = getCenteredPaymentWheelValue(wheel);
    if (!centeredValue) return;

    if (wheel === expiredPayMonthWheel) {
      expiredMonthDraft.month = centeredValue;
    } else if (wheel === expiredPayYearWheel) {
      expiredMonthDraft.year = centeredValue;
    }

    setPaymentWheelSelectedValue(wheel, centeredValue);
  }, 120);

  paymentWheelScrollTimers.set(wheel, timer);
}

function confirmPaymentMonthPicker() {
  const visibleMonth = getCenteredPaymentWheelValue(expiredPayMonthWheel) || expiredMonthDraft.month;
  const visibleYear = getCenteredPaymentWheelValue(expiredPayYearWheel) || expiredMonthDraft.year;

  setPaymentMonthValue({ month: visibleMonth, year: visibleYear });
  closePaymentMonthPicker();
}

/**
 * Limpia la vista previa del comprobante.
 */
function clearExpiredPreview() {
  if (expiredPreviewURL) {
    URL.revokeObjectURL(expiredPreviewURL);
    expiredPreviewURL = null;
  }

  if (expiredPreviewImg) expiredPreviewImg.src = '';
  if (expiredPreviewWrap) expiredPreviewWrap.hidden = true;
}

/**
 * Actualiza nombre del archivo y preview.
 */
function updateExpiredFileName() {
  const file = expiredPayFile.files?.[0];
  expiredFileName.textContent = file?.name || '';

  clearExpiredPreview();

  if (!file) return;

  expiredPreviewURL = URL.createObjectURL(file);
  expiredPreviewImg.src = expiredPreviewURL;
  expiredPreviewWrap.hidden = false;
}

/**
 * Abre el modal de bloqueo y precarga los datos del usuario vencido.
 */
function openExpiredModal(context) {
  blockedUserContext = { ...blockedUserContext, ...context };

  expiredMembershipType.textContent = context.planName || context.membresia || '—';
  expiredExpiryDate.textContent = formatDateCR(context.expiryDate);

  expiredPaymentForm.reset();
  if (expiredPayAmount) expiredPayAmount.dataset.suggestedAmount = '';
  clearExpiredPreview();
  expiredFileName.textContent = '';
  setDefaultCurrentMonth(expiredPayMonth);
  refreshExpiredSummary();

  expiredModal.hidden = false;
  document.body.classList.add('modal-open');
  sessionStorage.setItem(BLOCK_FLAG, '1');
}

/**
 * Cierra el modal.
 * No elimina la bandera de bloqueo para evitar accesos accidentales
 * mientras el usuario siga vencido.
 */
function closeExpiredModal() {
  expiredModal.hidden = true;
  document.body.classList.remove('modal-open');
  clearExpiredPreview();
}

/**
 * Sube comprobante a Storage, registra el pago en Firestore y abre WhatsApp.
 * Este flujo requiere mantener la sesión activa.
 */
async function submitMembershipProof({
  uid,
  nombre,
  cedula,
  metodo,
  monto,
  mesStr,
  codigo,
  file,
  membershipTypeSnapshot,
  membershipAmountSnapshot,
  membershipSedeId,
  membershipSedeName,
  origin,
  lateFeeSnapshot = 0,
  expectedTotalAmountSnapshot = null,
  dueDateSnapshot = ''
}) {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const timestamp = now.getTime();
  const safeName = file.name.replace(/[^\w.\-]/g, '_');
  const filePath = `payments/${uid}/${year}/${month}/${timestamp}_${safeName}`;

  const storageRef = ref(storage, filePath);
  await uploadBytes(storageRef, file, {
    contentType: file.type || 'image/jpeg'
  });

  const fileURL = await getDownloadURL(storageRef);

  const payload = {
    uid,
    nombre,
    cedula,
    metodo,
    monto,
    mesPagado: mesStr,
    mes: mesStr,
    mesPagadoHuman: formatMonthLabel(mesStr),
    codigo: codigo || null,
    filePath,
    fileURL,
    status: 'pendiente',
    paymentType: 'membresia',
    detallePago: null,
    membershipTypeSnapshot: membershipTypeSnapshot || null,
    membershipAmountSnapshot: membershipAmountSnapshot || null,
    membershipSedeId: membershipSedeId || null,
    membershipSedeName: membershipSedeName || null,
    expectedAmount: membershipAmountSnapshot || null,
    lateFeeSnapshot: Number(lateFeeSnapshot || 0),
    expectedTotalAmountSnapshot: expectedTotalAmountSnapshot || null,
    dueDateSnapshot: dueDateSnapshot || null,
    origin,
    createdAt: serverTimestamp()
  };

  const paymentDoc = await addDoc(collection(db, 'payments'), payload);

  const message = [
    '*Nuevo comprobante de pago*',
    `Nombre: ${nombre}`,
    `Cédula: ${cedula}`,
    `Método: ${metodo}`,
    `Monto pagado: ${formatMoneyDisplay(monto)}`,
    'Tipo: PAGO MEMBRESIA',
    `Membresía: ${membershipTypeSnapshot || '—'}`,
    membershipSedeName ? `Sede matrícula: ${membershipSedeName}` : null,
    membershipAmountSnapshot ? `Monto base: ${formatMoneyDisplay(membershipAmountSnapshot)}` : null,
    `Multa por atraso: ${formatMoneyDisplay(lateFeeSnapshot || 0)}`,
    expectedTotalAmountSnapshot ? `Total esperado: ${formatMoneyDisplay(expectedTotalAmountSnapshot)}` : null,
    `Mes: ${formatMonthLabel(mesStr)} (${mesStr})`,
    codigo ? `Código: ${codigo}` : null,
    `Archivo: ${fileURL}`,
    `ID registro: ${paymentDoc.id}`
  ].filter(Boolean).join('\n');

  const whatsappNumber = getCachedAcademySettings()?.payments?.whatsappNumber || '50600000000';
  window.location.href = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
}

expiredDrop?.addEventListener('click', () => expiredPayFile.click());

expiredDrop?.addEventListener('dragover', (event) => {
  event.preventDefault();
  expiredDrop.classList.add('drag');
});

expiredDrop?.addEventListener('dragleave', () => {
  expiredDrop.classList.remove('drag');
});

expiredDrop?.addEventListener('drop', (event) => {
  event.preventDefault();
  expiredDrop.classList.remove('drag');

  if (event.dataTransfer.files?.[0]) {
    expiredPayFile.files = event.dataTransfer.files;
    updateExpiredFileName();
  }
});

expiredPayFile?.addEventListener('change', updateExpiredFileName);
expiredPayMonth?.addEventListener('change', refreshExpiredSummary);
expiredMonthPickerButton?.addEventListener('click', openPaymentMonthPicker);
expiredMonthPickerBackdrop?.addEventListener('click', closePaymentMonthPicker);
expiredMonthPickerClose?.addEventListener('click', closePaymentMonthPicker);
expiredMonthPickerClear?.addEventListener('click', () => {
  setPaymentMonthValue(getCurrentPaymentMonth());
  closePaymentMonthPicker();
});
expiredMonthPickerConfirm?.addEventListener('click', confirmPaymentMonthPicker);

[expiredPayMonthWheel, expiredPayYearWheel].forEach((wheel) => {
  wheel?.addEventListener('click', handlePaymentWheelClick);
  wheel?.addEventListener('scroll', handlePaymentWheelScroll, { passive: true });
});

expiredClose?.addEventListener('click', closeExpiredModal);
expiredCancelBtn?.addEventListener('click', closeExpiredModal);
expiredBackdrop?.addEventListener('click', closeExpiredModal);

expiredPaymentForm?.addEventListener('submit', async (event) => {
  event.preventDefault();

  const file = expiredPayFile.files?.[0];
  if (!file) {
    showAlert('Adjunta la imagen del comprobante.', 'error');
    return;
  }

  if (!/^image\//i.test(file.type || '')) {
    showAlert('El comprobante debe ser una imagen.', 'error');
    return;
  }

  if (file.size > 10 * 1024 * 1024) {
    showAlert('Máximo 10 MB por imagen.', 'error');
    return;
  }

  const metodo = expiredPayMethod.value.trim();
  const monto = parseMonto(expiredPayAmount.value);
  const mesStr = expiredPayMonth.value;
  const codigo = expiredPayCode.value.trim();
  const lateFee = getLateFeeForMonth(mesStr);
  const membershipAmount = parseMonto(blockedUserContext.monto);
  const expectedTotalAmount = (Number.isFinite(membershipAmount) ? membershipAmount : 0) + lateFee;
  const dueDateSnapshot = getMembershipDueDate(mesStr);

  if (!metodo || !mesStr || !Number.isFinite(monto)) {
    showAlert('Revisa los datos: método, mes y monto numérico son obligatorios.', 'error');
    return;
  }

  try {
    expiredSendBtn.disabled = true;
    expiredPayStatus.classList.add('show');

    await submitMembershipProof({
      uid: blockedUserContext.uid,
      nombre: blockedUserContext.nombre,
      cedula: blockedUserContext.cedula,
      metodo,
      monto,
      mesStr,
      codigo,
      file,
      membershipTypeSnapshot: blockedUserContext.membresia,
      membershipAmountSnapshot: blockedUserContext.monto,
      membershipSedeId: blockedUserContext.sedeId,
      membershipSedeName: blockedUserContext.sedeName,
      origin: 'login-vencido',
      lateFeeSnapshot: lateFee,
      expectedTotalAmountSnapshot: expectedTotalAmount,
      dueDateSnapshot: dueDateSnapshot ? dueDateSnapshot.toISOString() : ''
    });

    showAlert('Comprobante enviado a WhatsApp.', 'success');
  } catch (error) {
    console.error('Error enviando comprobante de usuario vencido:', error);
    showAlert('No se pudo subir o enviar el comprobante.', 'error');
  } finally {
    expiredPayStatus.classList.remove('show');
    expiredSendBtn.disabled = false;
  }
});


document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && expiredMonthPickerModal && !expiredMonthPickerModal.hidden) {
    closePaymentMonthPicker();
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const email = emailInput.value?.trim();
  const password = passwordInput.value;

  if (!email || !password) {
    showAlert('Por favor, ingrese un correo electrónico y una contraseña.', 'error');
    return;
  }

  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const user = credential.user;

    if (!user || !user.email) {
      showAlert('Error: no se pudo iniciar sesión correctamente.', 'error');
      return;
    }

    const userSnap = await getDoc(doc(db, 'users', user.uid));
    const userData = userSnap.exists() ? userSnap.data() : {};
    const userRoles = Array.isArray(userData.roles) ? userData.roles : [];
    const isAdmin = adminEmails.includes(user.email) || userRoles.includes('admin');

    if (!isAdmin && isExpiredUser(userData)) {
      const displayName = [
        userData.nombre || '',
        userData.apellidos || ''
      ].join(' ').trim() || user.email || 'Usuario';

      const membershipSnapshot = resolveMembershipSnapshot(userData);

      openExpiredModal({
        uid: user.uid,
        email: user.email,
        nombre: displayName,
        cedula: userData.cedula || userData.cedulaExtranjera || '',
        membresia: membershipSnapshot.planName || membershipSnapshot.label,
        monto: membershipSnapshot.monthlyAmount,
        sedeId: membershipSnapshot.sedeId,
        sedeName: membershipSnapshot.sedeName,
        planName: membershipSnapshot.planName,
        expiryDate: userData.expiryDate || ''
      });

      showAlert('Tu mensualidad está vencida. Debes enviar el comprobante para poder ingresar.', 'error');
      return;
    }

    sessionStorage.removeItem(BLOCK_FLAG);
    await markLoginActivity(user.uid);

    showAlert('¡Bienvenido!', 'success');
    localStorage.setItem('failedAttempts', '0');
    failedAttempts = 0;

    setTimeout(() => {
      if (isAdmin) {
        window.location.href = appUrl('/pages/admin/admin-dashboard.html');
      } else {
        window.location.href = appUrl('/pages/client/client-dashboard.html');
      }
    }, 1200);

  } catch (error) {
    console.error('Error al iniciar sesión:', error.code, error.message);
    showAlert(`Error: ${error.code} - ${error.message}`, 'error');

    failedAttempts += 1;
    localStorage.setItem('failedAttempts', String(failedAttempts));

    if (failedAttempts >= 3) {
      forgotPasswordLink.style.display = 'block';
    }
  }
});

window.addEventListener('beforeunload', clearExpiredPreview);
