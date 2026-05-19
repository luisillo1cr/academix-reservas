// ./js/config/branding-service.js
// Carga, guarda y aplica la personalización visual/pública de la academia.

import { db, storage } from '../firebase-config.js';
import { doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import { ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js';
import { getRuntimeConfig } from './runtime-config.js';
import { appUrl } from '../app-version.js';

const SETTINGS_COLLECTION = 'app_settings';
const SETTINGS_DOC_ID = 'main';
const DEFAULT_CONFIG = getRuntimeConfig();

let cachedSettings = mergeAcademySettings(DEFAULT_CONFIG, null);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, override) {
  const output = { ...base };

  Object.entries(override || {}).forEach(([key, value]) => {
    if (isPlainObject(value) && isPlainObject(output[key])) {
      output[key] = deepMerge(output[key], value);
      return;
    }

    if (value !== undefined && value !== null) {
      output[key] = value;
    }
  });

  return output;
}

function sanitizeHexColor(value, fallback) {
  const raw = String(value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
}

function sanitizePhone(value, fallback = '') {
  const cleaned = String(value || '').replace(/[^0-9]/g, '');
  return cleaned || fallback;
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

function sanitizeCurrency(value, fallback = 'CRC') {
  const normalized = String(value || fallback).trim().toUpperCase();
  return normalized || fallback;
}

function normalizeSedes(rawSedes = [], fallbackSedes = []) {
  const source = Array.isArray(rawSedes) && rawSedes.length ? rawSedes : fallbackSedes;
  const usedIds = new Set();

  return source.map((sede, index) => {
    const name = String(sede?.name || `Sede ${index + 1}`).trim();
    const id = uniqueId(sede?.id || name, usedIds);

    return {
      id,
      name,
      shortName: String(sede?.shortName || name).trim(),
      currency: sanitizeCurrency(sede?.currency, 'CRC')
    };
  });
}

function normalizePlans(rawPlans = [], fallbackPlans = [], sedes = []) {
  const source = Array.isArray(rawPlans) && rawPlans.length ? rawPlans : fallbackPlans;
  const validSedeIds = new Set(sedes.map((sede) => sede.id));
  const defaultSedeIds = sedes.map((sede) => sede.id);
  const usedIds = new Set();

  return source.map((plan, index) => {
    const name = String(plan?.name || `Membresía ${index + 1}`).trim();
    const id = uniqueId(plan?.id || name, usedIds);
    const rawAllowed = Array.isArray(plan?.allowedSedes) ? plan.allowedSedes : [];
    const allowedSedes = rawAllowed.filter((sedeId) => validSedeIds.has(sedeId));
    const scheduleRules = Array.isArray(plan?.scheduleRules)
      ? plan.scheduleRules.map((rule) => ({ ...rule }))
      : [];

    return {
      id,
      name,
      monthlyAmount: Math.max(0, Number(plan?.monthlyAmount || 0)),
      currency: sanitizeCurrency(plan?.currency, 'CRC'),
      allowedSedes: allowedSedes.length ? allowedSedes : defaultSedeIds,
      description: String(plan?.description || 'Acceso según las sedes seleccionadas para esta membresía.').trim(),
      scheduleRules
    };
  });
}

function normalizeMembershipSettings(saved = {}, defaults = {}) {
  const fallbackSedes = Array.isArray(defaults.sedes) ? defaults.sedes : [];
  const fallbackPlans = Array.isArray(defaults.plans) ? defaults.plans : [];
  const sedes = normalizeSedes(saved?.sedes, fallbackSedes);
  const plans = normalizePlans(saved?.plans, fallbackPlans, sedes);
  const defaultSedeId = sedes.some((sede) => sede.id === saved?.defaultSedeId)
    ? saved.defaultSedeId
    : (sedes[0]?.id || 'central');
  const defaultPlanId = plans.some((plan) => plan.id === saved?.defaultPlanId)
    ? saved.defaultPlanId
    : (plans[0]?.id || 'general');
  const latePaymentFeeCrc = Math.max(0, Number(saved?.latePaymentFeeCrc ?? defaults?.latePaymentFeeCrc ?? 3000));

  return {
    defaultSedeId,
    defaultPlanId,
    latePaymentFeeCrc,
    sedes,
    plans
  };
}

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return null;

  const value = Number.parseInt(clean, 16);
  if (!Number.isFinite(value)) return null;

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255
  };
}

function resolveAssetUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  return appUrl(raw.startsWith('/') ? raw : `/${raw}`);
}

function rgba(hex, alpha) {
  const rgb = hexToRgb(hex);
  return rgb ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})` : `rgba(37, 99, 235, ${alpha})`;
}

function componentToHex(value) {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
}

function rgbToHex({ r, g, b }) {
  return `#${componentToHex(r)}${componentToHex(g)}${componentToHex(b)}`.toUpperCase();
}

function mixHex(hexA, hexB, weight = 0.5) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return hexA;

  const ratio = Math.max(0, Math.min(1, weight));
  return rgbToHex({
    r: a.r + (b.r - a.r) * ratio,
    g: a.g + (b.g - a.g) * ratio,
    b: a.b + (b.b - a.b) * ratio
  });
}

function getRelativeLuminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;

  const convert = (channel) => {
    const value = channel / 255;
    return value <= 0.03928
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  };

  return (0.2126 * convert(rgb.r)) + (0.7152 * convert(rgb.g)) + (0.0722 * convert(rgb.b));
}

function contrastRatio(hexA, hexB) {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function getReadableBrandColor(hex, themeMode = 'dark') {
  const safe = sanitizeHexColor(hex, '#2563EB');
  const bg = themeMode === 'light' ? '#FFFFFF' : '#111317';
  const mixTarget = themeMode === 'light' ? '#000000' : '#FFFFFF';

  if (contrastRatio(safe, bg) >= 4.5) return safe.toUpperCase();

  const steps = [0.18, 0.28, 0.38, 0.48, 0.58, 0.68];
  for (const step of steps) {
    const candidate = mixHex(safe, mixTarget, step);
    if (contrastRatio(candidate, bg) >= 4.5) return candidate;
  }

  return themeMode === 'light' ? '#1D4ED8' : '#60A5FA';
}

function getTextOnBrand(hex) {
  const whiteContrast = contrastRatio(hex, '#FFFFFF');
  const darkContrast = contrastRatio(hex, '#07140B');
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#07140B';
}

function isLegacyYellow(hex) {
  const normalized = String(hex || '').trim().toUpperCase();
  return ['#DAC614', '#D9C514', '#F7D046', '#E7D617', '#FFD43B', '#C7B70F', '#F0DD1E', '#CDB810'].includes(normalized);
}

export function mergeAcademySettings(defaults = DEFAULT_CONFIG, savedSettings = null) {
  const merged = deepMerge(defaults, savedSettings || {});

  let primaryColor = sanitizeHexColor(merged.branding?.primaryColor, defaults.branding.primaryColor);
  let accentColor = sanitizeHexColor(merged.branding?.accentColor, defaults.branding.accentColor);

  // Migración suave del demo: evita conservar amarillos heredados de versiones anteriores/primeras pruebas.
  if (isLegacyYellow(primaryColor)) {
    primaryColor = defaults.branding.primaryColor;
  }

  if (isLegacyYellow(accentColor)) {
    accentColor = defaults.branding.accentColor;
  }

  merged.branding = {
    primaryColor,
    accentColor,
    // Los botones semánticos no son parte del branding editable.
    // Verde/rojo/advertencia se mantienen fijos para no romper estados ni accesibilidad.
    buttonColor: '#22C55E'
  };

  merged.payments = {
    ...defaults.payments,
    ...(savedSettings?.payments || {}),
    whatsappNumber: sanitizePhone(savedSettings?.payments?.whatsappNumber, defaults.payments.whatsappNumber),
    sinpePhone: sanitizePhone(savedSettings?.payments?.sinpePhone, defaults.payments.sinpePhone)
  };

  merged.membershipSettings = normalizeMembershipSettings(
    savedSettings?.membershipSettings || merged.membershipSettings,
    defaults.membershipSettings || {}
  );

  merged.themeMode = ['dark', 'light'].includes(merged.themeMode) ? merged.themeMode : defaults.themeMode;
  merged.academyName = String(merged.academyName || defaults.academyName).trim();
  merged.systemName = String(merged.systemName || defaults.systemName).trim();
  merged.shortName = String(merged.shortName || defaults.shortName).trim();
  merged.logoUrl = String(merged.logoUrl || defaults.logoUrl).trim();

  return merged;
}

export function getCachedAcademySettings() {
  return cachedSettings;
}

export async function loadAcademySettings() {
  try {
    const snap = await getDoc(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID));
    cachedSettings = mergeAcademySettings(DEFAULT_CONFIG, snap.exists() ? snap.data() : null);
  } catch (error) {
    console.warn('[branding-service] No se pudo cargar app_settings/main. Se usan valores por defecto.', error);
    cachedSettings = mergeAcademySettings(DEFAULT_CONFIG, null);
  }

  return cachedSettings;
}

export function applyAcademyBranding(settings = cachedSettings) {
  const config = mergeAcademySettings(DEFAULT_CONFIG, settings);
  cachedSettings = config;

  const root = document.documentElement;
  const { primaryColor, accentColor } = config.branding;
  const semanticSuccess = '#22C55E';
  const semanticDanger = '#EF4444';
  const semanticWarning = '#F59E0B';
  const readablePrimary = getReadableBrandColor(primaryColor, config.themeMode);
  const onPrimary = getTextOnBrand(readablePrimary);

  root.dataset.theme = config.themeMode;

  // Branding editable: identidad visual y acentos seguros.
  root.style.setProperty('--tenant-primary', primaryColor);
  root.style.setProperty('--tenant-primary-readable', readablePrimary);
  root.style.setProperty('--tenant-on-primary', onPrimary);
  root.style.setProperty('--tenant-accent', accentColor);
  root.style.setProperty('--tenant-primary-soft', rgba(readablePrimary, 0.14));
  root.style.setProperty('--tenant-primary-border', rgba(readablePrimary, 0.34));
  root.style.setProperty('--tenant-accent-soft', rgba(accentColor, 0.14));

  // Tokens oficiales de la capa visual consolidada.
  root.style.setProperty('--ax-brand', readablePrimary);
  root.style.setProperty('--ax-brand-raw', primaryColor);
  root.style.setProperty('--ax-brand-soft', rgba(readablePrimary, 0.14));
  root.style.setProperty('--ax-brand-border', rgba(readablePrimary, 0.34));
  root.style.setProperty('--ax-brand-contrast', onPrimary);

  // Tokens semánticos fijos. No se controlan desde el color picker.
  root.style.setProperty('--semantic-success', semanticSuccess);
  root.style.setProperty('--semantic-success-soft', rgba(semanticSuccess, 0.16));
  root.style.setProperty('--semantic-danger', semanticDanger);
  root.style.setProperty('--semantic-danger-soft', rgba(semanticDanger, 0.14));
  root.style.setProperty('--semantic-warning', semanticWarning);
  root.style.setProperty('--semantic-warning-soft', rgba(semanticWarning, 0.16));
  root.style.setProperty('--tenant-button', semanticSuccess);

  // Compatibilidad con tokens existentes del sistema.
  root.style.setProperty('--color-accent', readablePrimary);
  root.style.setProperty('--color-accent-strong', readablePrimary);
  root.style.setProperty('--color-accent-soft', rgba(readablePrimary, 0.14));
  root.style.setProperty('--color-accent-border', rgba(readablePrimary, 0.34));
  root.style.setProperty('--accent', readablePrimary);
  root.style.setProperty('--accent-2', accentColor);
  root.style.setProperty('--app-accent', readablePrimary);
  root.style.setProperty('--app-accent-soft', rgba(readablePrimary, 0.14));
  root.style.setProperty('--shell-accent', readablePrimary);
  root.style.setProperty('--brand-yellow', readablePrimary);
  root.style.setProperty('--auth-yellow', readablePrimary);
  root.style.setProperty('--auth-yellow-2', accentColor);

  // Estados y acciones se mantienen estables.
  root.style.setProperty('--color-success', semanticSuccess);
  root.style.setProperty('--color-success-soft', rgba(semanticSuccess, 0.16));
  root.style.setProperty('--accent-green', semanticSuccess);
  root.style.setProperty('--app-success', semanticSuccess);
  root.style.setProperty('--brand-green', semanticSuccess);
  root.style.setProperty('--color-warning', semanticWarning);
  root.style.setProperty('--color-warning-soft', rgba(semanticWarning, 0.16));
  root.style.setProperty('--accent-warning', semanticWarning);
  root.style.setProperty('--app-warning', semanticWarning);

  // Tokens específicos de páginas heredadas. Solo acentos de marca.
  root.style.setProperty('--admin-yellow', readablePrimary);
  root.style.setProperty('--admin-yellow-strong', readablePrimary);
  root.style.setProperty('--admin-yellow-soft', rgba(readablePrimary, 0.12));
  root.style.setProperty('--admin-success', semanticSuccess);
  root.style.setProperty('--client-yellow', readablePrimary);
  root.style.setProperty('--client-yellow-strong', readablePrimary);
  root.style.setProperty('--client-yellow-soft', rgba(readablePrimary, 0.12));
  root.style.setProperty('--client-success', semanticSuccess);
  root.style.setProperty('--client-success-soft', rgba(semanticSuccess, 0.16));
  root.style.setProperty('--monthly-accent', readablePrimary);
  root.style.setProperty('--monthly-accent-strong', readablePrimary);
  root.style.setProperty('--monthly-accent-soft', rgba(readablePrimary, 0.12));
  root.style.setProperty('--monthly-success', semanticSuccess);
  root.style.setProperty('--admin-users-accent', readablePrimary);
  root.style.setProperty('--admin-users-accent-soft', rgba(readablePrimary, 0.12));
  root.style.setProperty('--admin-users-success', semanticSuccess);
  root.style.setProperty('--cal-yellow', readablePrimary);
  root.style.setProperty('--cal-yellow-strong', readablePrimary);
  root.style.setProperty('--cal-success', semanticSuccess);
  root.style.setProperty('--rp-yellow', readablePrimary);
  root.style.setProperty('--rp-green', semanticSuccess);
  root.style.setProperty('--access-yellow', readablePrimary);
  root.style.setProperty('--access-yellow-strong', readablePrimary);
  root.style.setProperty('--access-green', semanticSuccess);

  document.querySelectorAll('[data-academy-logo]').forEach((img) => {
    img.setAttribute('src', resolveAssetUrl(config.logoUrl));
    img.setAttribute('alt', config.systemName);
  });

  document.querySelectorAll('[data-system-name]').forEach((node) => {
    node.textContent = config.systemName;
  });

  document.querySelectorAll('[data-academy-name]').forEach((node) => {
    node.textContent = config.academyName;
  });

  document.querySelectorAll('[data-short-name]').forEach((node) => {
    node.textContent = config.shortName;
  });

  document.title = document.title.replace(/Academix Reservas|Academix Demo Academy|Academix/g, config.systemName);

  window.dispatchEvent(new CustomEvent('academix:settings-applied', { detail: config }));
}

export async function saveAcademySettings(settings = {}) {
  const normalized = mergeAcademySettings(cachedSettings, settings);
  const payload = {
    academyName: normalized.academyName,
    systemName: normalized.systemName,
    shortName: normalized.shortName,
    logoUrl: normalized.logoUrl,
    themeMode: normalized.themeMode,
    branding: normalized.branding,
    payments: normalized.payments,
    membershipSettings: normalized.membershipSettings,
    contact: normalized.contact || {},
    updatedAt: serverTimestamp()
  };

  await setDoc(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID), payload, { merge: true });
  cachedSettings = normalized;
  applyAcademyBranding(normalized);
  return normalized;
}

export async function uploadAcademyLogo(file) {
  if (!file) throw new Error('No se seleccionó ningún logo.');
  if (!/^image\//i.test(file.type || '')) throw new Error('El logo debe ser una imagen.');
  if (file.size > 3 * 1024 * 1024) throw new Error('El logo no puede superar 3 MB.');

  const extension = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `branding/logo-${Date.now()}.${extension}`;
  const storageRef = ref(storage, path);

  await uploadBytes(storageRef, file, {
    contentType: file.type || 'image/png'
  });

  return getDownloadURL(storageRef);
}
