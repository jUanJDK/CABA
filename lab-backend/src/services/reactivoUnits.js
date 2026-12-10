const SCALE_DIGITS = 30;
const SCALE = 10n ** BigInt(SCALE_DIGITS);
const MAX_INPUT_DECIMALS = SCALE_DIGITS;
const MAX_INTEGER_DIGITS = 35; // NUMERIC(65,30) en PostgreSQL

const REACTIVO_UNITS = Object.freeze({
  KILOGRAMOS: { family: 'MASS', factor: 1_000_000n },
  GRAMOS: { family: 'MASS', factor: 1_000n },
  MILIGRAMOS: { family: 'MASS', factor: 1n },
  LITROS: { family: 'VOLUME', factor: 1_000_000n },
  MILILITROS: { family: 'VOLUME', factor: 1_000n },
  MICROLITROS: { family: 'VOLUME', factor: 1n },
  UNIDAD: { family: 'COUNT', factor: 1n },
});
const REACTIVO_UNIT_LABELS = Object.freeze({
  KILOGRAMOS: 'kg',
  GRAMOS: 'g',
  MILIGRAMOS: 'mg',
  LITROS: 'L',
  MILILITROS: 'mL',
  MICROLITROS: 'µL',
  UNIDAD: 'Unidad',
});

function decimalText(value) {
  if (typeof value === 'number') throw new Error('Cantidad decimal no válida; envíala como texto decimal');
  if (value && typeof value.toFixed === 'function') return value.toFixed();
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'bigint') return value.toString();
  throw new Error('Cantidad decimal no válida');
}

function parseScaled(value, { maxDecimals = SCALE_DIGITS, allowNegative = false } = {}) {
  const text = decimalText(value);
  const match = text.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) throw new Error('Usa un número decimal con punto, sin separadores de miles');

  const sign = match[1] === '-' ? -1n : 1n;
  if (sign < 0n && !allowNegative) throw new Error('La cantidad no puede ser negativa');
  const fraction = match[3] || '';
  if (fraction.length > maxDecimals) {
    throw new Error(`Se permiten hasta ${maxDecimals} decimales`);
  }

  const whole = BigInt(match[2]);
  if (whole >= 10n ** BigInt(MAX_INTEGER_DIGITS)) {
    throw new Error(`La cantidad excede el máximo de ${MAX_INTEGER_DIGITS} dígitos enteros`);
  }
  const fractional = BigInt((fraction || '0').padEnd(SCALE_DIGITS, '0'));
  return sign * (whole * SCALE + fractional);
}

function formatScaled(value) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  if (absolute / SCALE >= 10n ** BigInt(MAX_INTEGER_DIGITS)) {
    throw new Error('La cantidad excede el límite de almacenamiento');
  }
  const whole = absolute / SCALE;
  const fraction = (absolute % SCALE).toString().padStart(SCALE_DIGITS, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

function normalizeDecimal(value, options) {
  return formatScaled(parseScaled(value, options));
}

function unitFamily(unit) {
  return REACTIVO_UNITS[unit]?.family || null;
}

function labelUnidad(unit) {
  return REACTIVO_UNIT_LABELS[unit] || unit || '';
}

function convertScaled(value, fromUnit, toUnit) {
  const from = REACTIVO_UNITS[fromUnit];
  const to = REACTIVO_UNITS[toUnit];
  if (!from || !to) throw new Error('Unidad no válida');
  if (from.family !== to.family) throw new Error('No se pueden mezclar masa, volumen y unidades');

  const numerator = value * from.factor;
  if (numerator % to.factor !== 0n) {
    throw new Error('La conversión excede la precisión decimal permitida');
  }
  const converted = numerator / to.factor;
  return converted;
}

function convertQuantity(value, fromUnit, toUnit) {
  const scaled = parseScaled(value, { maxDecimals: MAX_INPUT_DECIMALS });
  if (scaled <= 0n) throw new Error('La cantidad debe ser mayor que cero');
  if ((unitFamily(fromUnit) === 'COUNT' || unitFamily(toUnit) === 'COUNT') && scaled % SCALE !== 0n) {
    throw new Error('Las cantidades en Unidad deben ser enteras');
  }
  return formatScaled(convertScaled(scaled, fromUnit, toUnit));
}

function compareDecimals(left, right) {
  const a = parseScaled(left);
  const b = parseScaled(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

function addDecimals(left, right) {
  return formatScaled(parseScaled(left) + parseScaled(right));
}

function subtractDecimals(left, right) {
  return formatScaled(parseScaled(left) - parseScaled(right));
}

module.exports = {
  SCALE,
  SCALE_DIGITS,
  MAX_INPUT_DECIMALS,
  MAX_INTEGER_DIGITS,
  REACTIVO_UNITS,
  REACTIVO_UNIT_LABELS,
  addDecimals,
  compareDecimals,
  convertQuantity,
  convertScaled,
  decimalText,
  formatScaled,
  labelUnidad,
  normalizeDecimal,
  parseScaled,
  subtractDecimals,
  unitFamily,
};
