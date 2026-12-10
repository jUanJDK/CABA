const SCALE_DIGITS = 30;
const SCALE = 10n ** BigInt(SCALE_DIGITS);
const MAX_INPUT_DECIMALS = SCALE_DIGITS;

const UNIT_METADATA = Object.freeze({
  KILOGRAMOS: { family: 'MASS', factor: 1_000_000n },
  GRAMOS: { family: 'MASS', factor: 1_000n },
  MILIGRAMOS: { family: 'MASS', factor: 1n },
  LITROS: { family: 'VOLUME', factor: 1_000_000n },
  MILILITROS: { family: 'VOLUME', factor: 1_000n },
  MICROLITROS: { family: 'VOLUME', factor: 1n },
  UNIDAD: { family: 'COUNT', factor: 1n },
});

export function getCompatibleUnits(baseUnit) {
  const family = UNIT_METADATA[baseUnit]?.family;
  return Object.keys(UNIDADES).filter((unit) => UNIT_METADATA[unit]?.family === family);
}

export const UNIDADES = Object.freeze({
  KILOGRAMOS: 'kg',
  GRAMOS: 'g',
  MILIGRAMOS: 'mg',
  LITROS: 'L',
  MILILITROS: 'mL',
  MICROLITROS: 'µL',
  UNIDAD: 'Unidad',
});

export function parseQuantity(value, maxDecimals = SCALE_DIGITS) {
  const text = String(value ?? '').trim();
  const match = text.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) throw new Error('Ingresa un número decimal válido');
  const decimals = match[3] || '';
  if (decimals.length > maxDecimals) throw new Error(`Máximo ${maxDecimals} decimales`);
  const sign = match[1] === '-' ? -1n : 1n;
  return sign * (BigInt(match[2]) * SCALE + BigInt((decimals || '0').padEnd(SCALE_DIGITS, '0')));
}

export function formatQuantity(value, { comma = true } = {}) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / SCALE;
  const fraction = (absolute % SCALE).toString().padStart(SCALE_DIGITS, '0').replace(/0+$/, '');
  const formatted = `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
  return comma ? formatted.replace('.', ',') : formatted;
}

export function normalizeQuantity(value, maxDecimals = MAX_INPUT_DECIMALS) {
  return formatQuantity(parseQuantity(value, maxDecimals), { comma: false });
}

export function compareQuantities(left, right) {
  const a = parseQuantity(left);
  const b = parseQuantity(right);
  return a < b ? -1 : a > b ? 1 : 0;
}

export function greaterThanFraction(value, base, numerator, denominator) {
  return parseQuantity(value) * BigInt(denominator) > parseQuantity(base) * BigInt(numerator);
}

export function addQuantities(left, right) {
  return formatQuantity(parseQuantity(left) + parseQuantity(right), { comma: false });
}

export function subtractQuantities(left, right) {
  return formatQuantity(parseQuantity(left) - parseQuantity(right), { comma: false });
}

export function convertQuantity(value, fromUnit, toUnit) {
  const source = UNIT_METADATA[fromUnit];
  const target = UNIT_METADATA[toUnit];
  if (!source || !target) throw new Error('Unidad no válida');
  if (source.family !== target.family) throw new Error('Las unidades no son compatibles');
  const scaled = parseQuantity(value, MAX_INPUT_DECIMALS);
  if (scaled <= 0n) throw new Error('La cantidad debe ser mayor que cero');
  if ((source.family === 'COUNT') && scaled % SCALE !== 0n) throw new Error('La cantidad en Unidad debe ser entera');
  const numerator = scaled * source.factor;
  if (numerator % target.factor !== 0n) throw new Error('La conversión excede la precisión permitida');
  return formatQuantity(numerator / target.factor, { comma: false });
}

export function convertStoredQuantity(value, fromUnit, toUnit) {
  const source = UNIT_METADATA[fromUnit];
  const target = UNIT_METADATA[toUnit];
  if (!source || !target) throw new Error('Unidad no válida');
  if (source.family !== target.family) throw new Error('Las unidades no son compatibles');
  const scaled = parseQuantity(value, SCALE_DIGITS);
  const numerator = scaled * source.factor;
  if (numerator % target.factor !== 0n) throw new Error('La conversión excede la precisión permitida');
  return formatQuantity(numerator / target.factor, { comma: false });
}

export function hasValidQuantityPrecision(value, unit) {
  try {
    const scaled = parseQuantity(value, MAX_INPUT_DECIMALS);
    return scaled > 0n && (UNIT_METADATA[unit]?.family !== 'COUNT' || scaled % SCALE === 0n);
  } catch {
    return false;
  }
}

export function labelUnidad(unit) {
  return UNIDADES[unit] || unit || '';
}
