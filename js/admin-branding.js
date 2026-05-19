// ./js/admin-branding.js
// Panel de personalización white-label para la academia.

import { gateAdminPage } from './role-guard.js';
import { showAlert } from './showAlert.js';
import { confirmDialog } from './modal-utils.js';
import {
  applyAcademyBranding,
  getCachedAcademySettings,
  loadAcademySettings,
  saveAcademySettings,
  uploadAcademyLogo
} from './config/branding-service.js';
import { getRuntimeConfig } from './config/runtime-config.js';

await gateAdminPage();

const defaults = getRuntimeConfig();
let membershipState = normalizeMembershipSettings(defaults.membershipSettings || {});
let isHydrating = false;
let isDirty = false;

const els = {
  form: document.getElementById('brandingForm'),
  academyName: document.getElementById('academyName'),
  systemName: document.getElementById('systemName'),
  shortName: document.getElementById('shortName'),
  logoUrl: document.getElementById('logoUrl'),
  themeMode: document.getElementById('themeMode'),
  primaryColor: document.getElementById('primaryColor'),
  accentColor: document.getElementById('accentColor'),
  latePaymentFeeCrc: document.getElementById('latePaymentFeeCrc'),
  sedeRows: document.getElementById('sedeRows'),
  planRows: document.getElementById('planRows'),
  addSedeBtn: document.getElementById('addSedeBtn'),
  addPlanBtn: document.getElementById('addPlanBtn'),
  whatsappNumber: document.getElementById('whatsappNumber'),
  sinpePhone: document.getElementById('sinpePhone'),
  accountHolder: document.getElementById('accountHolder'),
  bankName: document.getElementById('bankName'),
  paymentInstructions: document.getElementById('paymentInstructions'),
  logoFile: document.getElementById('brandingLogoFile'),
  logoStatus: document.getElementById('brandingLogoStatus'),
  previewLogo: document.getElementById('brandingPreviewLogo'),
  previewShortName: document.getElementById('previewShortName'),
  previewSystemName: document.getElementById('previewSystemName'),
  previewAcademyName: document.getElementById('previewAcademyName'),
  restoreDefaults: document.getElementById('restoreBrandingDefaults'),
  saveBtn: document.getElementById('saveBrandingBtn'),
  saveStatus: document.getElementById('adminBrandingSaveStatus')
};

function clean(value, fallback = '') {
  return String(value ?? fallback).trim();
}

function onlyDigits(value) {
  return String(value ?? '').replace(/[^0-9]/g, '');
}

function setValue(input, value = '') {
  if (input) input.value = value ?? '';
}

function escapeHTML(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function slugify(value, fallback = 'item') {
  const base = String(value || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return base || fallback;
}

function uniqueId(baseId, usedIds) {
  const safeBase = slugify(baseId, 'item');
  let candidate = safeBase;
  let counter = 2;

  while (usedIds.has(candidate)) {
    candidate = `${safeBase}_${counter}`;
    counter += 1;
  }

  usedIds.add(candidate);
  return candidate;
}

function formatCurrency(amount, currency = 'CRC') {
  const value = Number(amount || 0);
  try {
    return new Intl.NumberFormat('es-CR', {
      style: 'currency',
      currency: clean(currency, 'CRC').toUpperCase(),
      maximumFractionDigits: 0
    }).format(value);
  } catch {
    return `${clean(currency, 'CRC').toUpperCase()} ${value.toLocaleString('es-CR')}`;
  }
}

function normalizeSedes(rawSedes = []) {
  const usedIds = new Set();
  const source = Array.isArray(rawSedes) && rawSedes.length
    ? rawSedes
    : [{ id: 'central', name: 'Sede Central', shortName: 'Central', currency: 'CRC' }];

  return source.map((sede, index) => {
    const name = clean(sede.name, `Sede ${index + 1}`);
    const id = uniqueId(sede.id || name, usedIds);

    return {
      id,
      name,
      shortName: clean(sede.shortName, name),
      currency: clean(sede.currency, 'CRC').toUpperCase()
    };
  });
}

function normalizePlans(rawPlans = [], sedes = []) {
  const validSedeIds = new Set(sedes.map((sede) => sede.id));
  const fallbackSedeIds = sedes.map((sede) => sede.id);
  const usedIds = new Set();
  const source = Array.isArray(rawPlans) && rawPlans.length
    ? rawPlans
    : [{ id: 'general', name: 'Membresía General', monthlyAmount: 30000, currency: 'CRC', allowedSedes: fallbackSedeIds }];

  return source.map((plan, index) => {
    const name = clean(plan.name, `Membresía ${index + 1}`);
    const id = uniqueId(plan.id || name, usedIds);
    const allowedSedes = Array.isArray(plan.allowedSedes)
      ? plan.allowedSedes.filter((sedeId) => validSedeIds.has(sedeId))
      : [];

    return {
      id,
      name,
      monthlyAmount: Math.max(0, Number(plan.monthlyAmount || 0)),
      currency: clean(plan.currency, 'CRC').toUpperCase(),
      allowedSedes: allowedSedes.length ? allowedSedes : fallbackSedeIds,
      description: clean(plan.description, 'Acceso según las sedes seleccionadas.'),
      scheduleRules: Array.isArray(plan.scheduleRules) ? plan.scheduleRules : []
    };
  });
}

function normalizeMembershipSettings(settings = {}) {
  const sedes = normalizeSedes(settings.sedes || []);
  const plans = normalizePlans(settings.plans || [], sedes);

  return {
    defaultSedeId: sedes.some((sede) => sede.id === settings.defaultSedeId)
      ? settings.defaultSedeId
      : sedes[0]?.id || 'central',
    defaultPlanId: plans.some((plan) => plan.id === settings.defaultPlanId)
      ? settings.defaultPlanId
      : plans[0]?.id || 'general',
    latePaymentFeeCrc: Math.max(0, Number(settings.latePaymentFeeCrc ?? 3000)),
    sedes,
    plans
  };
}

function setSaveStatus(state = 'idle', text = 'Sin cambios pendientes') {
  if (!els.saveStatus) return;

  els.saveStatus.dataset.state = state;
  els.saveStatus.textContent = text;
}

function markDirty() {
  if (isHydrating) return;

  isDirty = true;
  els.form?.classList.add('is-dirty');
  setSaveStatus('dirty', 'Cambios sin guardar');
}

function markSaved() {
  isDirty = false;
  els.form?.classList.remove('is-dirty');
  setSaveStatus('saved', `Guardado ${new Date().toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit' })}`);
}

function syncMembershipStateFromDom() {
  const sedes = Array.from(els.sedeRows?.querySelectorAll('[data-sede-row]') || []).map((row, index) => {
    const currentId = row.dataset.sedeId || '';
    const name = clean(row.querySelector('[data-sede-name]')?.value, `Sede ${index + 1}`);
    return {
      id: currentId || slugify(name, `sede_${index + 1}`),
      name,
      shortName: clean(row.querySelector('[data-sede-short-name]')?.value, name),
      currency: clean(row.querySelector('[data-sede-currency]')?.value, 'CRC').toUpperCase()
    };
  });

  const normalizedSedes = normalizeSedes(sedes);
  const validSedeIds = new Set(normalizedSedes.map((sede) => sede.id));

  const plans = Array.from(els.planRows?.querySelectorAll('[data-plan-row]') || []).map((row, index) => {
    const currentId = row.dataset.planId || '';
    const name = clean(row.querySelector('[data-plan-name]')?.value, `Membresía ${index + 1}`);
    const allowedSedes = Array.from(row.querySelectorAll('[data-plan-sede-checkbox]:checked'))
      .map((checkbox) => checkbox.value)
      .filter((sedeId) => validSedeIds.has(sedeId));

    return {
      id: currentId || slugify(name, `plan_${index + 1}`),
      name,
      monthlyAmount: Math.max(0, Number(row.querySelector('[data-plan-amount]')?.value || 0)),
      currency: clean(row.querySelector('[data-plan-currency]')?.value, 'CRC').toUpperCase(),
      allowedSedes,
      description: clean(row.querySelector('[data-plan-description]')?.value, 'Acceso según las sedes seleccionadas.'),
      scheduleRules: membershipState.plans.find((plan) => plan.id === currentId)?.scheduleRules || []
    };
  });

  membershipState = normalizeMembershipSettings({
    defaultSedeId: membershipState.defaultSedeId,
    defaultPlanId: membershipState.defaultPlanId,
    latePaymentFeeCrc: els.latePaymentFeeCrc?.value || membershipState.latePaymentFeeCrc,
    sedes: normalizedSedes,
    plans
  });
}

function renderSedeRows() {
  if (!els.sedeRows) return;

  if (!membershipState.sedes.length) {
    els.sedeRows.innerHTML = '<p class="admin-branding-empty">No hay sedes configuradas.</p>';
    return;
  }

  els.sedeRows.innerHTML = membershipState.sedes.map((sede, index) => `
    <details class="admin-branding-repeater admin-branding-subaccordion" data-sede-row data-sede-id="${escapeHTML(sede.id)}" ${index === 0 ? 'open' : ''}>
      <summary class="admin-branding-subaccordion__summary">
        <span>
          <strong>${escapeHTML(sede.name)}</strong>
          <small>${escapeHTML(sede.shortName)} · ${escapeHTML(sede.currency)}</small>
        </span>
        <i class="bi bi-chevron-down" aria-hidden="true"></i>
      </summary>
      <div class="admin-branding-repeater__grid">
        <label class="admin-branding-field">
          <span>Nombre</span>
          <input data-sede-name type="text" value="${escapeHTML(sede.name)}" maxlength="80" />
        </label>
        <label class="admin-branding-field">
          <span>Nombre corto</span>
          <input data-sede-short-name type="text" value="${escapeHTML(sede.shortName)}" maxlength="40" />
        </label>
        <label class="admin-branding-field">
          <span>Moneda</span>
          <input data-sede-currency type="text" value="${escapeHTML(sede.currency)}" maxlength="8" />
        </label>
      </div>
      <button type="button" class="admin-branding-remove-btn" data-remove-sede="${escapeHTML(sede.id)}">
        Eliminar sede
      </button>
    </details>
  `).join('');
}

function renderPlanRows() {
  if (!els.planRows) return;

  if (!membershipState.plans.length) {
    els.planRows.innerHTML = '<p class="admin-branding-empty">No hay membresías configuradas.</p>';
    return;
  }

  const sedeCheckboxes = (plan) => membershipState.sedes.map((sede) => `
    <label class="admin-branding-check-chip">
      <input data-plan-sede-checkbox type="checkbox" value="${escapeHTML(sede.id)}" ${plan.allowedSedes.includes(sede.id) ? 'checked' : ''} />
      <span>${escapeHTML(sede.name)}</span>
    </label>
  `).join('');

  const sedeSummary = (plan) => {
    const names = membershipState.sedes
      .filter((sede) => plan.allowedSedes.includes(sede.id))
      .map((sede) => sede.shortName || sede.name);
    return names.length ? names.join(', ') : 'Sin sedes';
  };

  els.planRows.innerHTML = membershipState.plans.map((plan, index) => `
    <details class="admin-branding-repeater admin-branding-subaccordion" data-plan-row data-plan-id="${escapeHTML(plan.id)}" ${index === 0 ? 'open' : ''}>
      <summary class="admin-branding-subaccordion__summary">
        <span>
          <strong>${escapeHTML(plan.name)}</strong>
          <small>${escapeHTML(formatCurrency(plan.monthlyAmount, plan.currency))} · ${escapeHTML(sedeSummary(plan))}</small>
        </span>
        <i class="bi bi-chevron-down" aria-hidden="true"></i>
      </summary>
      <div class="admin-branding-repeater__grid admin-branding-repeater__grid--plan">
        <label class="admin-branding-field">
          <span>Nombre</span>
          <input data-plan-name type="text" value="${escapeHTML(plan.name)}" maxlength="80" />
        </label>
        <label class="admin-branding-field">
          <span>Monto mensual</span>
          <input data-plan-amount type="number" min="0" step="500" inputmode="numeric" value="${escapeHTML(plan.monthlyAmount)}" />
        </label>
        <label class="admin-branding-field">
          <span>Moneda</span>
          <input data-plan-currency type="text" value="${escapeHTML(plan.currency)}" maxlength="8" />
        </label>
      </div>
      <div class="admin-branding-repeater__footer">
        <fieldset class="admin-branding-field admin-branding-fieldset">
          <legend>Sedes incluidas</legend>
          <div class="admin-branding-check-grid">
            ${sedeCheckboxes(plan)}
          </div>
        </fieldset>
        <label class="admin-branding-field">
          <span>Descripción</span>
          <input data-plan-description type="text" value="${escapeHTML(plan.description)}" maxlength="180" />
        </label>
        <button type="button" class="admin-branding-remove-btn" data-remove-plan="${escapeHTML(plan.id)}">
          Eliminar membresía
        </button>
      </div>
    </details>
  `).join('');
}

function renderMembershipSettings(settings = membershipState) {
  membershipState = normalizeMembershipSettings(settings);
  setValue(els.latePaymentFeeCrc, membershipState.latePaymentFeeCrc);
  renderSedeRows();
  renderPlanRows();
}

function readForm() {
  syncMembershipStateFromDom();

  return {
    academyName: clean(els.academyName?.value, defaults.academyName),
    systemName: clean(els.systemName?.value, defaults.systemName),
    shortName: clean(els.shortName?.value, defaults.shortName),
    logoUrl: clean(els.logoUrl?.value, defaults.logoUrl),
    themeMode: els.themeMode?.value === 'light' ? 'light' : 'dark',
    branding: {
      primaryColor: els.primaryColor?.value || defaults.branding.primaryColor,
      accentColor: els.accentColor?.value || defaults.branding.accentColor,
      buttonColor: '#22C55E'
    },
    payments: {
      whatsappNumber: onlyDigits(els.whatsappNumber?.value),
      sinpePhone: onlyDigits(els.sinpePhone?.value),
      accountHolder: clean(els.accountHolder?.value),
      bankName: clean(els.bankName?.value),
      instructions: clean(els.paymentInstructions?.value)
    },
    membershipSettings: membershipState
  };
}

function renderPreview(settings = readForm()) {
  if (els.previewLogo) els.previewLogo.src = settings.logoUrl || defaults.logoUrl;
  if (els.previewShortName) els.previewShortName.textContent = settings.shortName || defaults.shortName;
  if (els.previewSystemName) els.previewSystemName.textContent = settings.systemName || defaults.systemName;
  if (els.previewAcademyName) els.previewAcademyName.textContent = settings.academyName || defaults.academyName;

  applyAcademyBranding(settings);
}

function fillForm(settings) {
  isHydrating = true;

  setValue(els.academyName, settings.academyName);
  setValue(els.systemName, settings.systemName);
  setValue(els.shortName, settings.shortName);
  setValue(els.logoUrl, settings.logoUrl);
  setValue(els.themeMode, settings.themeMode || 'dark');
  setValue(els.primaryColor, settings.branding?.primaryColor || defaults.branding.primaryColor);
  setValue(els.accentColor, settings.branding?.accentColor || defaults.branding.accentColor);
  setValue(els.whatsappNumber, settings.payments?.whatsappNumber || '');
  setValue(els.sinpePhone, settings.payments?.sinpePhone || '');
  setValue(els.accountHolder, settings.payments?.accountHolder || '');
  setValue(els.bankName, settings.payments?.bankName || '');
  setValue(els.paymentInstructions, settings.payments?.instructions || '');
  renderMembershipSettings(settings.membershipSettings || defaults.membershipSettings);
  renderPreview(settings);

  isHydrating = false;
}

async function init() {
  try {
    setSaveStatus('loading', 'Cargando ajustes...');
    const settings = await loadAcademySettings();
    fillForm(settings);
    markSaved();
  } catch (error) {
    console.warn('[admin-branding] fallback config:', error);
    fillForm(getCachedAcademySettings());
    setSaveStatus('dirty', 'Usando configuración local');
  }
}

function handleBasicInputChange() {
  renderPreview();
  markDirty();
}

[
  els.academyName,
  els.systemName,
  els.shortName,
  els.logoUrl,
  els.themeMode,
  els.primaryColor,
  els.accentColor,
  els.latePaymentFeeCrc,
  els.whatsappNumber,
  els.sinpePhone,
  els.accountHolder,
  els.bankName,
  els.paymentInstructions
].forEach((input) => {
  input?.addEventListener('input', handleBasicInputChange);
  input?.addEventListener('change', handleBasicInputChange);
});

els.sedeRows?.addEventListener('input', () => {
  syncMembershipStateFromDom();
  renderPreview();
  markDirty();
});

els.sedeRows?.addEventListener('change', () => {
  syncMembershipStateFromDom();
  renderPreview();
  markDirty();
});

els.sedeRows?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-sede]');
  if (!button) return;

  syncMembershipStateFromDom();
  if (membershipState.sedes.length <= 1) {
    showAlert('Debe existir al menos una sede.', 'error');
    return;
  }

  const sedeId = button.dataset.removeSede;
  membershipState.sedes = membershipState.sedes.filter((sede) => sede.id !== sedeId);
  membershipState.plans = membershipState.plans.map((plan) => ({
    ...plan,
    allowedSedes: plan.allowedSedes.filter((id) => id !== sedeId)
  }));
  renderMembershipSettings(membershipState);
  renderPreview();
  markDirty();
});

els.planRows?.addEventListener('input', () => {
  syncMembershipStateFromDom();
  renderPreview();
  markDirty();
});

els.planRows?.addEventListener('change', () => {
  syncMembershipStateFromDom();
  renderPreview();
  markDirty();
});

els.planRows?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove-plan]');
  if (!button) return;

  syncMembershipStateFromDom();
  if (membershipState.plans.length <= 1) {
    showAlert('Debe existir al menos una membresía.', 'error');
    return;
  }

  membershipState.plans = membershipState.plans.filter((plan) => plan.id !== button.dataset.removePlan);
  renderMembershipSettings(membershipState);
  renderPreview();
  markDirty();
});

els.addSedeBtn?.addEventListener('click', () => {
  syncMembershipStateFromDom();
  const nextNumber = membershipState.sedes.length + 1;
  membershipState.sedes.push({
    id: `sede_${nextNumber}`,
    name: `Sede ${nextNumber}`,
    shortName: `Sede ${nextNumber}`,
    currency: 'CRC'
  });
  renderMembershipSettings(membershipState);
  renderPreview();
  markDirty();
});

els.addPlanBtn?.addEventListener('click', () => {
  syncMembershipStateFromDom();
  const nextNumber = membershipState.plans.length + 1;
  membershipState.plans.push({
    id: `plan_${nextNumber}`,
    name: `Membresía ${nextNumber}`,
    monthlyAmount: 30000,
    currency: 'CRC',
    allowedSedes: membershipState.sedes.map((sede) => sede.id),
    description: 'Acceso según las sedes seleccionadas.',
    scheduleRules: []
  });
  renderMembershipSettings(membershipState);
  renderPreview();
  markDirty();
});

els.logoFile?.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    if (els.logoStatus) els.logoStatus.textContent = 'Subiendo logo...';
    const logoUrl = await uploadAcademyLogo(file);
    setValue(els.logoUrl, logoUrl);
    renderPreview();
    markDirty();
    showAlert('Logo subido correctamente. No olvides guardar los ajustes.', 'success');
    if (els.logoStatus) els.logoStatus.textContent = 'Logo listo. Guarda los ajustes para aplicarlo permanentemente.';
  } catch (error) {
    console.error('[admin-branding] logo upload failed:', error);
    showAlert(error.message || 'No se pudo subir el logo.', 'error');
    if (els.logoStatus) els.logoStatus.textContent = 'No se pudo subir el logo.';
  } finally {
    event.target.value = '';
  }
});

els.restoreDefaults?.addEventListener('click', () => {
  setValue(els.themeMode, defaults.themeMode || 'dark');
  setValue(els.primaryColor, defaults.branding.primaryColor);
  setValue(els.accentColor, defaults.branding.accentColor);
  renderPreview();
  markDirty();
});

els.form?.addEventListener('submit', async (event) => {
  event.preventDefault();

  const payload = readForm();

  if (!payload.academyName || !payload.systemName || !payload.shortName) {
    showAlert('Completa nombre de academia, sistema y nombre corto.', 'error');
    return;
  }

  if (!payload.membershipSettings.sedes.length || !payload.membershipSettings.plans.length) {
    showAlert('Configura al menos una sede y una membresía.', 'error');
    return;
  }

  try {
    if (els.saveBtn) {
      els.saveBtn.disabled = true;
      els.saveBtn.textContent = 'Guardando...';
    }
    setSaveStatus('saving', 'Guardando configuración...');

    const saved = await saveAcademySettings(payload);
    fillForm(saved);
    markSaved();
    showAlert('Ajustes guardados correctamente.', 'success');
  } catch (error) {
    console.error('[admin-branding] save failed:', error);
    setSaveStatus('dirty', 'No se pudo guardar. Reintenta.');
    showAlert('No se pudieron guardar los ajustes.', 'error');
  } finally {
    if (els.saveBtn) {
      els.saveBtn.disabled = false;
      els.saveBtn.textContent = 'Guardar ajustes';
    }
  }
});

document.addEventListener('click', async (event) => {
  if (!isDirty) return;

  const anchor = event.target.closest?.('a[href]');
  if (!anchor) return;

  const href = anchor.getAttribute('href') || '';
  if (!href || href.startsWith('#') || href.startsWith('javascript:') || anchor.target === '_blank' || anchor.hasAttribute('download')) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();

  const shouldLeave = await confirmDialog({
    title: 'Cambios sin guardar',
    message: 'Tienes cambios pendientes en los ajustes de academia. Si sales ahora, esos cambios no se guardarán.',
    confirmText: 'Salir sin guardar',
    cancelText: 'Seguir editando',
    variant: 'warning'
  });

  if (shouldLeave) {
    isDirty = false;
    window.location.href = anchor.href;
  }
}, true);

init();
