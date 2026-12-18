// Totales de una cotización: un solo cálculo para crear y editar.
//   subtotal − descuento = base;  IVA = base × IVA %;  total = base + IVA
// El descuento es de toda la cotización (porcentaje o monto) y exige un motivo.

const DISCOUNT_TYPES = ['PERCENT', 'AMOUNT'];
const MIN_REASON_LENGTH = 3;
const DEFAULT_MAX_DISCOUNT_PERCENT = 30;

// Redondea a centavos, mitad hacia arriba. Math.round(n * 100) falla con 4,185 (4,1849999…).
function to2(n) {
  return Math.round(Number((n * 100).toPrecision(12))) / 100;
}

function ruleError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

// Devuelve { type, value, amount, reason } o null si no hay descuento.
function resolveDiscount(discount, subtotal, maxPercent) {
  if (!discount || discount.value === '' || discount.value == null || Number(discount.value) === 0) return null;

  const value = Number(discount.value);
  if (!DISCOUNT_TYPES.includes(discount.type)) throw ruleError('Elige si el descuento es un porcentaje o un monto.');
  if (!Number.isFinite(value) || value < 0) throw ruleError('El descuento no es un número válido.');
  const reason = String(discount.reason ?? '').trim();
  if (reason.length < MIN_REASON_LENGTH) throw ruleError('Escribe el motivo del descuento.');
  if (subtotal <= 0) throw ruleError('No hay nada que descontar: el subtotal es 0.');

  let amount;
  if (discount.type === 'PERCENT') {
    if (value > 100) throw ruleError('El descuento no puede pasar de 100 %.');
    amount = to2(subtotal * (value / 100));
  } else {
    if (value > subtotal) throw ruleError('El descuento no puede ser mayor que el subtotal.');
    amount = to2(value);
  }

  const percent = (amount / subtotal) * 100;
  if (percent > maxPercent + 1e-9) {
    throw ruleError(`El descuento (${to2(percent)} %) supera el máximo permitido de ${maxPercent} %.`);
  }
  return { type: discount.type, value: to2(value), amount, reason };
}

function computeTotals({ lines, ivaPercent = 0, discount = null, maxDiscountPercent = DEFAULT_MAX_DISCOUNT_PERCENT }) {
  const items = lines.map(({ unit, quantity }) => ({
    unitPriceApplied: to2(unit),
    lineSubtotal: to2(unit * quantity),
  }));
  const subtotal = to2(lines.reduce((sum, { unit, quantity }) => sum + unit * quantity, 0));

  const applied = resolveDiscount(discount, subtotal, maxDiscountPercent);
  const discountAmount = applied?.amount ?? 0;
  const base = to2(subtotal - discountAmount);
  const ivaAmount = to2(base * (Number(ivaPercent) / 100));
  const total = to2(base + ivaAmount);

  return { items, subtotal, discount: applied, discountAmount, base, ivaAmount, total };
}

module.exports = { computeTotals, DEFAULT_MAX_DISCOUNT_PERCENT, DISCOUNT_TYPES };
