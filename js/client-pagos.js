// ./js/client-pagos.js
import { appUrl } from './app-version.js';
import { formatCRC, getUserMembership } from './business/sedes-config.js';
import { auth, db, storage } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  doc,
  getDoc,
  addDoc,
  collection,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import {
  ref,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";
import { showAlert } from './showAlert.js';
import { getCachedAcademySettings } from './config/branding-service.js';
import {
  sanitizeText,
  normalizeWhitespace,
  sanitizeCedula,
  isValidCedula,
  isValidMonthValue,
  isValidDetailText,
  isAllowedImageType,
  isAllowedFileSize,
  sanitizeTransactionCode
} from './core/validators.js';

/* ==========================================================================
   Configuración
   ========================================================================== */

const MAX_RECEIPT_SIZE_MB = 10;

/* ==========================================================================
   Estado y referencias DOM
   ========================================================================== */

const form = document.getElementById('payForm');
const pfName = document.getElementById('pfName');
const pfCedula = document.getElementById('pfCedula');
const payMethod = document.getElementById('payMethod');
const payType = document.getElementById('payType');
const payMonth = document.getElementById('payMonth');
const payOtherDetail = document.getElementById('payOtherDetail');
const payDetailLabel = document.getElementById('payDetailLabel');
const payAmount = document.getElementById('payAmount');
const payCode = document.getElementById('payCode');
const payFile = document.getElementById('payFile');
const drop = document.getElementById('drop');
const previewWrap = document.getElementById('previewWrap');
const previewImg = document.getElementById('previewImg');
const fileName = document.getElementById('fileName');
const payStatus = document.getElementById('payStatus');
const sessionEmail = document.getElementById('sessionEmail');
const sendBtn = document.getElementById('sendBtn');
const expectedPaymentHint = document.getElementById('expectedPaymentHint');
const paymentSettingsText = document.getElementById('paymentSettingsText');

let currentUser = null;
let currentUserData = null;
let selectedFile = null;
let currentPreviewUrl = null;

function renderPaymentSettingsHint() {
  if (!paymentSettingsText) return;

  const settings = getCachedAcademySettings();
  const parts = [];

  if (settings?.payments?.sinpePhone) parts.push(`SINPE: ${settings.payments.sinpePhone}`);
  if (settings?.payments?.accountHolder) parts.push(`Titular: ${settings.payments.accountHolder}`);
  if (settings?.payments?.bankName) parts.push(`Banco: ${settings.payments.bankName}`);
  if (settings?.payments?.instructions) parts.push(settings.payments.instructions);

  paymentSettingsText.textContent = parts.length
    ? parts.join(' · ')
    : 'La academia todavía no ha configurado datos públicos de pago.';
}

/* ==========================================================================
   Helpers UI
   ========================================================================== */

function setSubmittingState(isSubmitting) {
  if (sendBtn) {
    sendBtn.disabled = isSubmitting;
    sendBtn.textContent = isSubmitting ? 'Procesando comprobante…' : 'Enviar a WhatsApp';
  }

  if (payStatus) {
    payStatus.style.display = isSubmitting ? 'flex' : 'none';
  }
}

function updatePayTypeUI() {
  const currentType = payType?.value || 'membresia';

  if (currentType === 'otro') {
    if (payDetailLabel) payDetailLabel.textContent = 'Detalle del pago';

    if (payMonth) {
      payMonth.hidden = true;
      payMonth.required = false;
      payMonth.value = '';
    }

    if (payOtherDetail) {
      payOtherDetail.hidden = false;
      payOtherDetail.required = true;
    }
  } else {
    if (payDetailLabel) payDetailLabel.textContent = 'Mes que estás pagando';

    if (payMonth) {
      payMonth.hidden = false;
      payMonth.required = true;
    }

    if (payOtherDetail) {
      payOtherDetail.hidden = true;
      payOtherDetail.required = false;
      payOtherDetail.value = '';
    }
  }
}

function renderPreview(file) {
  if (!file || !previewWrap || !previewImg || !fileName) return;

  if (currentPreviewUrl) {
    URL.revokeObjectURL(currentPreviewUrl);
    currentPreviewUrl = null;
  }

  currentPreviewUrl = URL.createObjectURL(file);
  previewImg.src = currentPreviewUrl;
  previewWrap.hidden = false;
  fileName.textContent = file.name;
}

function clearPreview() {
  selectedFile = null;

  if (currentPreviewUrl) {
    URL.revokeObjectURL(currentPreviewUrl);
    currentPreviewUrl = null;
  }

  if (payFile) payFile.value = '';
  if (previewWrap) previewWrap.hidden = true;
  if (previewImg) previewImg.src = '';
  if (fileName) fileName.textContent = '';
}

function assignSelectedFile(file) {
  if (!file) return;

  if (!isAllowedImageType(file)) {
    showAlert('El comprobante debe ser PNG, JPG, JPEG o WEBP.', 'error');
    clearPreview();
    return;
  }

  if (!isAllowedFileSize(file, MAX_RECEIPT_SIZE_MB * 1024 * 1024)) {
    showAlert(`La imagen supera el límite permitido de ${MAX_RECEIPT_SIZE_MB} MB.`, 'error');
    clearPreview();
    return;
  }

  selectedFile = file;
  renderPreview(file);
}

/* ==========================================================================
   Monto
   ========================================================================== */

function sanitizeAmountText(value) {
  return String(value ?? '')
    .trim()
    .replace(/[₡$\s]/g, '')
    .replace(/[^\d.,]/g, '');
}

function parseAmount(value) {
  let normalized = sanitizeAmountText(value);

  if (!normalized) return NaN;

  const lastComma = normalized.lastIndexOf(',');
  const lastDot = normalized.lastIndexOf('.');

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    const decimals = normalized.length - lastComma - 1;
    normalized = decimals === 3
      ? normalized.replace(/,/g, '')
      : normalized.replace(',', '.');
  } else if (lastDot >= 0) {
    const decimals = normalized.length - lastDot - 1;
    normalized = decimals === 3
      ? normalized.replace(/\./g, '')
      : normalized;
  }

  return Number(normalized);
}

function readAmountPayload() {
  const raw = sanitizeAmountText(payAmount?.value);
  const numberValue = parseAmount(raw);

  if (!raw || !Number.isFinite(numberValue) || numberValue <= 0) {
    throw new Error('Ingresa un monto válido mayor a cero.');
  }

  return {
    montoTexto: raw,
    montoNumero: numberValue
  };
}

function enforceAmountInputFormat() {
  if (!payAmount) return;

  const cleaned = sanitizeAmountText(payAmount.value);

  if (payAmount.value !== cleaned) {
    payAmount.value = cleaned;
  }
}

/* ==========================================================================
   Formato de fechas
   ========================================================================== */

function formatMonthLabel(ym) {
  if (!ym) return '—';

  const parts = String(ym).split('-').map(Number);
  if (parts.length !== 2 || parts.some((part) => !Number.isFinite(part))) {
    return String(ym);
  }

  const [year, month] = parts;

  return new Date(year, month - 1, 1).toLocaleDateString('es-CR', {
    month: 'long',
    year: 'numeric'
  });
}

/* ==========================================================================
   WhatsApp
   ========================================================================== */

function buildWhatsAppMessage(payload, uploadResult, paymentId) {
  const lines = [
    '*Nuevo comprobante de pago*',
    '',
    `Nombre: ${payload.nombre}`,
    `Cédula: ${payload.cedula}`,
    `Correo: ${payload.email || '—'}`,
    `Membresía: ${payload.membershipPlanName || '—'}`,
    `Sede de matrícula: ${payload.sedeName || '—'}`,
    `Monto esperado: ${payload.expectedAmountText || '—'}`,
    `Método de pago: ${payload.metodo}`,
    `Tipo de pago: ${payload.paymentType === 'otro' ? 'OTRO' : 'PAGO MEMBRESIA'}`
  ];

  if (payload.paymentType === 'otro') {
    lines.push(`Detalle del pago: ${payload.detallePago}`);
  } else {
    lines.push(`Mes pagado: ${formatMonthLabel(payload.mesPagado)} (${payload.mesPagado})`);
  }

  lines.push(`Monto: ${payload.montoTexto}`);

  if (payload.codigoTransaccion) {
    lines.push(`Código de transacción: ${payload.codigoTransaccion}`);
  }

  lines.push('');
  lines.push(`Archivo: ${uploadResult.fileURL}`);
  lines.push(`Ruta Storage: ${uploadResult.filePath}`);

  if (paymentId) {
    lines.push(`ID registro: ${paymentId}`);
  }

  return lines.filter(Boolean).join('\n');
}

function openWhatsAppWithMessage(message) {
  const whatsappNumber = getCachedAcademySettings()?.payments?.whatsappNumber || '50600000000';
  const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

/* ==========================================================================
   Validación de negocio
   ========================================================================== */

function buildValidatedPayload() {
  const nombre = normalizeWhitespace(pfName?.value);
  const cedula = sanitizeCedula(pfCedula?.value);
  const metodo = sanitizeText(payMethod?.value);
  const paymentType = sanitizeText(payType?.value || 'membresia').toLowerCase();
  const codigoTransaccion = sanitizeTransactionCode(payCode?.value);
  const { montoTexto, montoNumero } = readAmountPayload();
  const membership = getUserMembership(currentUserData || {});

  if (!nombre || !isValidDetailText(nombre, 80)) {
    throw new Error('Ingresa un nombre válido.');
  }

  if (!isValidCedula(cedula)) {
    throw new Error('Ingresa una cédula válida.');
  }

  if (!metodo) {
    throw new Error('Selecciona un método de pago.');
  }

  if (!selectedFile) {
    throw new Error('Debes adjuntar una imagen de comprobante.');
  }

  if (!isAllowedImageType(selectedFile)) {
    throw new Error('El archivo seleccionado no es una imagen permitida.');
  }

  if (!isAllowedFileSize(selectedFile, MAX_RECEIPT_SIZE_MB * 1024 * 1024)) {
    throw new Error(`La imagen supera el tamaño máximo permitido de ${MAX_RECEIPT_SIZE_MB} MB.`);
  }

  const payload = {
    nombre,
    cedula,
    metodo,
    monto: montoNumero,
    montoTexto,
    codigoTransaccion,
    paymentType,
    email: currentUser?.email || '',
    membershipPlanId: membership.planId,
    membershipPlanName: membership.planName,
    sedeId: membership.sedeId,
    sedeName: membership.sedeName,
    expectedAmount: membership.monthlyAmount,
    expectedAmountText: formatCRC(membership.monthlyAmount)
  };

  if (paymentType === 'otro') {
    const detallePago = normalizeWhitespace(payOtherDetail?.value);

    if (!isValidDetailText(detallePago, 120)) {
      throw new Error('Ingresa un detalle de pago válido.');
    }

    payload.detallePago = detallePago;
  } else {
    const mesPagado = sanitizeText(payMonth?.value);

    if (!isValidMonthValue(mesPagado)) {
      throw new Error('Selecciona un mes válido.');
    }

    payload.mesPagado = mesPagado;
    payload.mesPagadoHuman = formatMonthLabel(mesPagado);
  }

  return payload;
}

/* ==========================================================================
   Storage + Firestore
   ========================================================================== */

async function uploadPaymentReceipt(uid, file, payload) {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const safeName = `${Date.now()}-${sanitizeText(file.name).replace(/[^\w.-]/g, '_')}`;
  const filePath = `payments/${uid}/${year}/${month}/${safeName}`;
  const storageRef = ref(storage, filePath);

  await uploadBytes(storageRef, file, {
    contentType: file.type || 'image/jpeg',
    customMetadata: {
      uid,
      email: payload.email || '',
      paymentType: payload.paymentType || 'membresia',
      mesPagado: payload.mesPagado || '',
      monto: payload.montoTexto || ''
    }
  });

  const fileURL = await getDownloadURL(storageRef);

  return {
    filePath,
    fileURL
  };
}

async function createPaymentRecord(uid, payload, uploadResult) {
  const docPayload = {
    uid,
    nombre: payload.nombre,
    cedula: payload.cedula,
    email: payload.email || '',
    metodo: payload.metodo,
    monto: payload.monto,
    montoTexto: payload.montoTexto,
    paymentType: payload.paymentType,
    membershipPlanId: payload.membershipPlanId || '',
    membershipPlanName: payload.membershipPlanName || '',
    membershipTypeSnapshot: payload.membershipPlanName || '',
    sedeId: payload.sedeId || '',
    sedeName: payload.sedeName || '',
    expectedAmount: payload.expectedAmount || null,
    expectedAmountText: payload.expectedAmountText || '',
    codigoTransaccion: payload.codigoTransaccion || '',
    fileURL: uploadResult.fileURL,
    filePath: uploadResult.filePath,
    status: 'pendiente',
    createdAt: serverTimestamp()
  };

  if (payload.paymentType === 'otro') {
    docPayload.detallePago = payload.detallePago;
  } else {
    docPayload.mesPagado = payload.mesPagado;
    docPayload.mesPagadoHuman = payload.mesPagadoHuman;
    docPayload.mes = payload.mesPagado;
  }

  const paymentDoc = await addDoc(collection(db, 'payments'), docPayload);
  return paymentDoc.id;
}

/* ==========================================================================
   Carga de sesión
   ========================================================================== */

async function hydrateUserForm(user) {
  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);
  currentUserData = userSnap.exists() ? userSnap.data() : null;

  if (sessionEmail) {
    sessionEmail.textContent = `Sesión: ${user.email || '—'}`;
  }

  if (currentUserData) {
    const membership = getUserMembership(currentUserData);
    if (expectedPaymentHint) {
      expectedPaymentHint.textContent = `Monto esperado según membresía ${membership.planName}: ${formatCRC(membership.monthlyAmount)}. Sede de matrícula: ${membership.sedeName}.`;
    }
    if (payAmount && !payAmount.value) {
      payAmount.placeholder = String(membership.monthlyAmount);
    }

    if (pfName && !pfName.value) {
      pfName.value = normalizeWhitespace(currentUserData.nombre || '');
    }

    if (pfCedula && !pfCedula.value) {
      pfCedula.value = sanitizeCedula(currentUserData.cedula || '');
    }
  }
}

/* ==========================================================================
   Eventos
   ========================================================================== */

payType?.addEventListener('change', updatePayTypeUI);
payAmount?.addEventListener('input', enforceAmountInputFormat);

payFile?.addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  assignSelectedFile(file);
});

drop?.addEventListener('click', () => {
  payFile?.click();
});

drop?.addEventListener('dragover', (event) => {
  event.preventDefault();
  drop.classList.add('drag');
});

drop?.addEventListener('dragleave', () => {
  drop.classList.remove('drag');
});

drop?.addEventListener('drop', (event) => {
  event.preventDefault();
  drop.classList.remove('drag');

  const file = event.dataTransfer?.files?.[0];
  assignSelectedFile(file);
});

form?.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!currentUser) {
    showAlert('Tu sesión no está disponible. Intenta iniciar sesión nuevamente.', 'error');
    return;
  }

  try {
    setSubmittingState(true);

    const payload = buildValidatedPayload();
    const uploadResult = await uploadPaymentReceipt(currentUser.uid, selectedFile, payload);
    const paymentId = await createPaymentRecord(currentUser.uid, payload, uploadResult);
    const message = buildWhatsAppMessage(payload, uploadResult, paymentId);

    openWhatsAppWithMessage(message);

    showAlert('Comprobante registrado correctamente.', 'success');
    form.reset();
    clearPreview();
    updatePayTypeUI();

    if (currentUser) {
      await hydrateUserForm(currentUser);
    }
  } catch (error) {
    console.error('[client-pagos] Error al procesar pago:', error);
    showAlert(error.message || 'No se pudo procesar el comprobante.', 'error');
  } finally {
    setSubmittingState(false);
  }
});

/* ==========================================================================
   Init
   ========================================================================== */

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    location.href = appUrl('/index.html');
    return;
  }

  currentUser = user;
  updatePayTypeUI();
  renderPaymentSettingsHint();

  try {
    await hydrateUserForm(user);
  } catch (error) {
    console.error('[client-pagos] Error cargando perfil:', error);
    showAlert('No se pudieron cargar tus datos de perfil.', 'error');
  }
});
