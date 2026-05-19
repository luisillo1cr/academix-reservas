// ./js/core/validators.js

/**
 * Normaliza texto de entrada:
 * - convierte null/undefined a string vacío
 * - recorta espacios
 */
export function sanitizeText(value) {
  return String(value ?? '').trim();
}

/**
 * Colapsa espacios internos repetidos.
 */
export function normalizeWhitespace(value) {
  return sanitizeText(value).replace(/\s+/g, ' ');
}

/**
 * Valida que un texto no esté vacío.
 */
export function isNonEmptyText(value) {
  return normalizeWhitespace(value).length > 0;
}

/**
 * Valida longitud máxima de texto.
 */
export function hasMaxLength(value, max) {
  return normalizeWhitespace(value).length <= max;
}

/**
 * Limpia cédula a un formato conservador.
 * Mantiene solo números y guiones.
 */
export function sanitizeCedula(value) {
  return sanitizeText(value).replace(/[^\d-]/g, '');
}

/**
 * Valida cédula con criterio flexible.
 * No impone un formato único rígido porque puede variar operativamente.
 */
export function isValidCedula(value) {
  const cedula = sanitizeCedula(value);
  return cedula.length >= 6 && cedula.length <= 20;
}

/**
 * Valida monto positivo.
 */
export function isValidPositiveAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0;
}

/**
 * Valida mes formato YYYY-MM.
 */
export function isValidMonthValue(value) {
  return /^\d{4}-\d{2}$/.test(String(value ?? '').trim());
}

/**
 * Valida texto corto/mediano descriptivo.
 */
export function isValidDetailText(value, max = 120) {
  const text = normalizeWhitespace(value);
  return text.length >= 3 && text.length <= max;
}

/**
 * Valida tipo MIME permitido para comprobantes.
 */
export function isAllowedImageType(file) {
  if (!file) return false;
  return /^image\/(png|jpeg|jpg|webp)$/i.test(file.type);
}

/**
 * Valida tamaño de archivo.
 */
export function isAllowedFileSize(file, maxBytes = 10 * 1024 * 1024) {
  if (!file) return false;
  return file.size > 0 && file.size <= maxBytes;
}

/**
 * Sanitiza código de transacción a formato seguro para almacenamiento/mensajes.
 */
export function sanitizeTransactionCode(value) {
  return sanitizeText(value).replace(/[^\w\-./]/g, '');
}