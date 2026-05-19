// ./js/business/sedes-config.js
// Configuración central de sedes, membresías, montos y acceso a horarios.
// En Academix, estos valores pueden venir de app_settings/main.membershipSettings.

import { getCachedAcademySettings } from '../config/branding-service.js';
import { getRuntimeConfig } from '../config/runtime-config.js';

const RUNTIME_CONFIG = getRuntimeConfig();
const DEFAULT_MEMBERSHIP_SETTINGS = RUNTIME_CONFIG.membershipSettings || {};

export const DEFAULT_SEDE_ID = DEFAULT_MEMBERSHIP_SETTINGS.defaultSedeId || 'central';
export const DEFAULT_MEMBERSHIP_PLAN_ID = DEFAULT_MEMBERSHIP_SETTINGS.defaultPlanId || 'general';
export const LATE_PAYMENT_FEE_CRC = Number(DEFAULT_MEMBERSHIP_SETTINGS.latePaymentFeeCrc ?? 3000);

export const SEDES = Object.fromEntries(
  normalizeSedes(DEFAULT_MEMBERSHIP_SETTINGS.sedes || []).map((sede) => [sede.id, sede])
);

export const MEMBERSHIP_PLANS = Object.fromEntries(
  normalizePlans(DEFAULT_MEMBERSHIP_SETTINGS.plans || [], Object.values(SEDES)).map((plan) => [plan.id, plan])
);

const LEGACY_GENERAL_PLAN_LABELS = new Set(['', 'general', 'plaza real', 'belen', 'belén']);

function stripAccents(value = '') {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function slugify(value, fallback = 'item') {
  const base = stripAccents(value || fallback)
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

function normalizeCurrency(value, fallback = 'CRC') {
  return String(value || fallback).trim().toUpperCase() || fallback;
}

function normalizeSedes(rawSedes = []) {
  const source = Array.isArray(rawSedes) && rawSedes.length
    ? rawSedes
    : [{ id: 'central', name: 'Sede Central', shortName: 'Central', currency: 'CRC' }];
  const usedIds = new Set();

  return source.map((sede, index) => {
    const name = String(sede?.name || `Sede ${index + 1}`).trim();
    const id = uniqueId(sede?.id || name, usedIds);

    return {
      id,
      name,
      shortName: String(sede?.shortName || name).trim(),
      currency: normalizeCurrency(sede?.currency, 'CRC')
    };
  });
}

function normalizePlans(rawPlans = [], sedes = []) {
  const source = Array.isArray(rawPlans) && rawPlans.length
    ? rawPlans
    : [{ id: 'general', name: 'Membresía General', monthlyAmount: 30000, currency: 'CRC', allowedSedes: sedes.map((sede) => sede.id), scheduleRules: [] }];
  const usedIds = new Set();
  const validSedeIds = new Set(sedes.map((sede) => sede.id));
  const fallbackSedeIds = sedes.map((sede) => sede.id);

  return source.map((plan, index) => {
    const name = String(plan?.name || `Membresía ${index + 1}`).trim();
    const id = uniqueId(plan?.id || name, usedIds);
    const allowedSedes = Array.isArray(plan?.allowedSedes)
      ? plan.allowedSedes.filter((sedeId) => validSedeIds.has(sedeId))
      : [];

    return {
      id,
      name,
      monthlyAmount: Math.max(0, Number(plan?.monthlyAmount || 0)),
      currency: normalizeCurrency(plan?.currency, 'CRC'),
      allowedSedes: allowedSedes.length ? allowedSedes : fallbackSedeIds,
      description: String(plan?.description || 'Acceso según las sedes seleccionadas para esta membresía.').trim(),
      scheduleRules: Array.isArray(plan?.scheduleRules)
        ? plan.scheduleRules.map((rule) => ({ ...rule }))
        : []
    };
  });
}

function getMembershipSettings() {
  const settings = getCachedAcademySettings()?.membershipSettings || DEFAULT_MEMBERSHIP_SETTINGS;
  const sedes = normalizeSedes(settings.sedes || DEFAULT_MEMBERSHIP_SETTINGS.sedes || []);
  const plans = normalizePlans(settings.plans || DEFAULT_MEMBERSHIP_SETTINGS.plans || [], sedes);
  const defaultSedeId = sedes.some((sede) => sede.id === settings.defaultSedeId)
    ? settings.defaultSedeId
    : (sedes[0]?.id || DEFAULT_SEDE_ID);
  const defaultPlanId = plans.some((plan) => plan.id === settings.defaultPlanId)
    ? settings.defaultPlanId
    : (plans[0]?.id || DEFAULT_MEMBERSHIP_PLAN_ID);
  const latePaymentFeeCrc = Math.max(0, Number(settings.latePaymentFeeCrc ?? LATE_PAYMENT_FEE_CRC));

  return { defaultSedeId, defaultPlanId, latePaymentFeeCrc, sedes, plans };
}

function getSedesMap() {
  return Object.fromEntries(getMembershipSettings().sedes.map((sede) => [sede.id, sede]));
}

function getPlansMap() {
  return Object.fromEntries(getMembershipSettings().plans.map((plan) => [plan.id, plan]));
}

export function getSedeOptions() {
  return getMembershipSettings().sedes;
}

export function getMembershipPlanOptions() {
  return getMembershipSettings().plans;
}

export function normalizeSedeId(value) {
  const raw = String(value || '').trim();
  const normalized = stripAccents(raw).toLowerCase();
  const sedes = getSedeOptions();

  const directMatch = sedes.find((sede) => sede.id === raw || sede.id === normalized);
  if (directMatch) return directMatch.id;

  const semanticMatch = sedes.find((sede) => {
    const aliases = [sede.id, sede.name, sede.shortName].map((item) => stripAccents(item).toLowerCase());
    return aliases.includes(normalized);
  });

  if (semanticMatch) return semanticMatch.id;

  if (['plaza', 'plaza real', 'alajuela', 'alajuela - plaza real'].includes(normalized)) {
    return sedes.find((sede) => ['plaza_real', 'central'].includes(sede.id))?.id || getMembershipSettings().defaultSedeId;
  }

  if (['belen', 'belén'].includes(normalized)) {
    return sedes.find((sede) => sede.id === 'belen')?.id || getMembershipSettings().defaultSedeId;
  }

  return getMembershipSettings().defaultSedeId;
}

export function getSedeById(value) {
  const sedesMap = getSedesMap();
  const sedeId = normalizeSedeId(value);
  return sedesMap[sedeId] || getSedeOptions()[0] || { id: DEFAULT_SEDE_ID, name: 'Sede Central', shortName: 'Central', currency: 'CRC' };
}

export function normalizeMembershipPlanId(value) {
  const raw = String(value || '').trim();
  const normalized = stripAccents(raw).toLowerCase();
  const plans = getMembershipPlanOptions();

  const directMatch = plans.find((plan) => plan.id === raw || plan.id === normalized);
  if (directMatch) return directMatch.id;

  const semanticMatch = plans.find((plan) => {
    const aliases = [plan.id, plan.name].map((item) => stripAccents(item).toLowerCase());
    return aliases.includes(normalized);
  });

  if (semanticMatch) return semanticMatch.id;

  const amount = Number(raw.replace(/[^0-9]/g, ''));
  if (Number.isFinite(amount) && amount > 0) {
    const byAmount = plans.find((plan) => Number(plan.monthlyAmount) === amount);
    if (byAmount) return byAmount.id;
  }

  if (['basica', 'basico', 'basic', 'plaza', 'plaza_real', 'plaza real'].includes(normalized)) {
    return plans.find((plan) => ['basica', 'general'].includes(plan.id))?.id || getMembershipSettings().defaultPlanId;
  }

  if (['extendida', 'extended', 'belen', 'belén'].includes(normalized)) {
    return plans.find((plan) => plan.id === 'extendida')?.id || getMembershipSettings().defaultPlanId;
  }

  return '';
}

export function getMembershipPlanById(value) {
  const plansMap = getPlansMap();
  const planId = normalizeMembershipPlanId(value) || getMembershipSettings().defaultPlanId;
  return plansMap[planId] || getMembershipPlanOptions()[0] || {
    id: DEFAULT_MEMBERSHIP_PLAN_ID,
    name: 'Membresía General',
    monthlyAmount: 30000,
    currency: 'CRC',
    allowedSedes: [getMembershipSettings().defaultSedeId],
    description: 'Acceso general.',
    scheduleRules: []
  };
}

function inferPlanIdFromUser(user = {}, sedeId = DEFAULT_SEDE_ID) {
  const membership = user.membership && typeof user.membership === 'object'
    ? user.membership
    : {};

  const explicitPlan = normalizeMembershipPlanId(
    membership.planId ||
    membership.membershipPlanId ||
    membership.membershipType ||
    membership.planName ||
    user.membershipPlanId ||
    user.planId ||
    user.membresia ||
    user.membershipType ||
    user.tipoMembresia
  );

  if (explicitPlan) return explicitPlan;

  const amount = Number(
    membership.monthlyAmount ??
    user.monthlyAmount ??
    user.montoMensual ??
    user.membershipAmount ??
    user.montoMembresia
  );

  if (Number.isFinite(amount)) {
    const byAmount = getMembershipPlanOptions().find((plan) => Number(plan.monthlyAmount) === amount);
    if (byAmount) return byAmount.id;
  }

  return getDefaultPlanIdForSede(sedeId);
}

export function getDefaultPlanIdForSede(sedeId) {
  const settings = getMembershipSettings();
  const normalizedSedeId = normalizeSedeId(sedeId || settings.defaultSedeId);
  const planForSede = settings.plans.find((plan) => plan.allowedSedes.includes(normalizedSedeId));

  return planForSede?.id || settings.defaultPlanId;
}

export function getScheduleSede(item = {}) {
  const sedeId = normalizeSedeId(
    item.sedeId ||
    item.locationId ||
    item.sede ||
    item.location ||
    item.siteId ||
    getMembershipSettings().defaultSedeId
  );
  const sede = getSedeById(sedeId);

  return {
    sedeId: sede.id,
    sedeName: item.sedeName || item.locationName || sede.name,
    sedeShortName: sede.shortName
  };
}

export function getUserMembership(user = {}) {
  const membership = user.membership && typeof user.membership === 'object'
    ? user.membership
    : {};

  const sedeId = normalizeSedeId(
    membership.sedeId ||
    membership.registeredSedeId ||
    user.sedeId ||
    user.sedeMatriculaId ||
    user.membershipSedeId ||
    user.sede ||
    user.locationId ||
    getMembershipSettings().defaultSedeId
  );

  const sede = getSedeById(sedeId);
  const planId = inferPlanIdFromUser(user, sedeId);
  const plan = getMembershipPlanById(planId);

  const rawPlanName = String(
    membership.planName ||
    membership.membershipType ||
    user.membresia ||
    user.membershipType ||
    user.tipoMembresia ||
    ''
  ).trim();
  const normalizedPlanName = stripAccents(rawPlanName).toLowerCase();
  const planName = LEGACY_GENERAL_PLAN_LABELS.has(normalizedPlanName) ? plan.name : rawPlanName || plan.name;

  return {
    sedeId: sede.id,
    sedeName: membership.sedeName || membership.registeredSedeName || user.sedeName || user.sedeMatriculaNombre || sede.name,
    sedeShortName: sede.shortName,
    registeredSedeId: sede.id,
    registeredSedeName: membership.sedeName || membership.registeredSedeName || user.sedeName || user.sedeMatriculaNombre || sede.name,
    planId: plan.id,
    planName,
    monthlyAmount: plan.monthlyAmount,
    currency: membership.currency || user.currency || plan.currency || sede.currency,
    allowedSedes: [...plan.allowedSedes],
    description: plan.description,
    scheduleRules: (plan.scheduleRules || []).map((rule) => ({ ...rule }))
  };
}

export function buildMembershipPatch(sedeId, extra = {}) {
  const sede = getSedeById(sedeId);
  const plan = getMembershipPlanById(extra.planId || getDefaultPlanIdForSede(sede.id));
  const planName = extra.planName || plan.name;

  return {
    sedeId: sede.id,
    sedeName: sede.name,
    sedeShortName: sede.shortName,
    sedeMatriculaId: sede.id,
    sedeMatriculaNombre: sede.name,
    registeredSedeId: sede.id,
    registeredSedeName: sede.name,
    membershipPlanId: plan.id,
    membershipType: planName,
    tipoMembresia: planName,
    membresia: planName,
    monthlyAmount: plan.monthlyAmount,
    montoMensual: plan.monthlyAmount,
    membershipAmount: plan.monthlyAmount,
    montoMembresia: plan.monthlyAmount,
    currency: plan.currency,
    allowedSedes: [...plan.allowedSedes],
    membership: {
      sedeId: sede.id,
      sedeName: sede.name,
      registeredSedeId: sede.id,
      registeredSedeName: sede.name,
      planId: plan.id,
      planName,
      membershipType: planName,
      monthlyAmount: plan.monthlyAmount,
      currency: plan.currency,
      allowedSedes: [...plan.allowedSedes],
      description: plan.description
    }
  };
}

export function formatCRC(value) {
  const amount = Number(value || 0);

  return new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency: 'CRC',
    maximumFractionDigits: 0
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function getCostaRicaNow() {
  return new Date(
    new Date().toLocaleString('en-US', { timeZone: 'America/Costa_Rica' })
  );
}

export function parsePaymentMonth(value) {
  const parts = String(value || '').split('-').map(Number);
  if (parts.length !== 2 || parts.some(n => !Number.isFinite(n))) return null;

  const [year, month] = parts;
  if (year < 2000 || month < 1 || month > 12) return null;

  return { year, month };
}

/**
 * Fecha límite para pagar mensualidad sin recargo.
 * Regla de negocio: día 30, o último día válido cuando el mes no tiene día 30.
 */
export function getPaymentDueDateForMonth(value) {
  const parsed = parsePaymentMonth(value);
  if (!parsed) return null;

  const { year, month } = parsed;
  const lastDay = new Date(year, month, 0).getDate();
  const dueDay = Math.min(30, lastDay);

  return new Date(year, month - 1, dueDay, 23, 59, 59, 999);
}

export function shouldApplyLatePaymentFee(monthStr, referenceDate = getCostaRicaNow()) {
  const dueDate = getPaymentDueDateForMonth(monthStr);
  if (!dueDate) return false;

  return dueDate < referenceDate;
}

function formatDateIsoLocal(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function buildMembershipPaymentBreakdown(membershipOrUser = {}, monthStr = '', referenceDate = getCostaRicaNow()) {
  const membership = membershipOrUser?.planId && Number.isFinite(Number(membershipOrUser?.monthlyAmount))
    ? membershipOrUser
    : getUserMembership(membershipOrUser);

  const settings = getMembershipSettings();
  const baseAmount = Number(membership.monthlyAmount || 0);
  const dueDate = getPaymentDueDateForMonth(monthStr);
  const lateFee = shouldApplyLatePaymentFee(monthStr, referenceDate) ? settings.latePaymentFeeCrc : 0;
  const safeBaseAmount = Number.isFinite(baseAmount) ? baseAmount : 0;

  return {
    baseAmount: safeBaseAmount,
    lateFee,
    totalAmount: safeBaseAmount + lateFee,
    hasLateFee: lateFee > 0,
    dueDate,
    dueDateIso: formatDateIsoLocal(dueDate),
    feeLabel: lateFee > 0 ? `Recargo por atraso de ${formatCRC(lateFee)}` : ''
  };
}

export function buildSedeOptionsHtml(selectedValue = DEFAULT_SEDE_ID, { includeAll = false, allLabel = 'Todas las sedes' } = {}) {
  const selected = normalizeSedeId(selectedValue);
  const allOption = includeAll ? `<option value="all">${allLabel}</option>` : '';

  return `${allOption}${getSedeOptions().map((sede) => `
    <option value="${sede.id}" ${sede.id === selected && !includeAll ? 'selected' : ''}>
      ${sede.name}
    </option>
  `).join('')}`;
}

export function buildMembershipPlanOptionsHtml(selectedValue = DEFAULT_MEMBERSHIP_PLAN_ID) {
  const selected = normalizeMembershipPlanId(selectedValue) || getMembershipSettings().defaultPlanId;

  return getMembershipPlanOptions().map((plan) => `
    <option value="${plan.id}" ${plan.id === selected ? 'selected' : ''}>
      ${plan.name} · ${formatCRC(plan.monthlyAmount)}
    </option>
  `).join('');
}

export function buildMembershipSnapshot(sedeId, extra = {}) {
  const sede = getSedeById(sedeId);
  const plan = getMembershipPlanById(extra.planId || getDefaultPlanIdForSede(sede.id));
  const planName = extra.planName || plan.name;

  return {
    sedeId: sede.id,
    sedeName: sede.name,
    sedeShortName: sede.shortName,
    sedeMatriculaId: sede.id,
    sedeMatriculaNombre: sede.name,
    registeredSedeId: sede.id,
    registeredSedeName: sede.name,
    planId: plan.id,
    membershipPlanId: plan.id,
    planName,
    membershipType: planName,
    tipoMembresia: planName,
    monthlyAmount: plan.monthlyAmount,
    montoMensual: plan.monthlyAmount,
    membershipAmount: plan.monthlyAmount,
    montoMembresia: plan.monthlyAmount,
    currency: plan.currency,
    allowedSedes: [...plan.allowedSedes],
    description: plan.description
  };
}

export function normalizeScheduleTime(value = '') {
  const [hourRaw = '', minuteRaw = '00'] = String(value || '').trim().split(':');
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return String(value || '').trim();

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function canMembershipAccessSchedule(membershipOrUser = {}, block = {}) {
  const membership = membershipOrUser?.planId && Array.isArray(membershipOrUser?.allowedSedes)
    ? membershipOrUser
    : getUserMembership(membershipOrUser);

  const blockSedeId = normalizeSedeId(block.sedeId || block.locationId || block.sede || getMembershipSettings().defaultSedeId);
  const blockDay = Number(block.dayOfWeek);
  const blockTime = normalizeScheduleTime(block.startTime || block.time || block.hora || '');

  if (!membership.allowedSedes.includes(blockSedeId)) return false;

  // Para academias genéricas, si la membresía no define reglas horarias finas,
  // se permite cualquier horario activo dentro de las sedes incluidas.
  if (!Array.isArray(membership.scheduleRules) || membership.scheduleRules.length === 0) {
    return true;
  }

  return membership.scheduleRules.some((rule) => (
    normalizeSedeId(rule.sedeId) === blockSedeId &&
    Number(rule.dayOfWeek) === blockDay &&
    normalizeScheduleTime(rule.startTime) === blockTime
  ));
}

export function getMembershipAccessSummary(membershipOrUser = {}) {
  const membership = membershipOrUser?.planId && Array.isArray(membershipOrUser?.allowedSedes)
    ? membershipOrUser
    : getUserMembership(membershipOrUser);

  return membership.description || getMembershipPlanById(membership.planId).description;
}
