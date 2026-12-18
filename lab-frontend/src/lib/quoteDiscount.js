// Cálculo de totales de cotización para mostrar en pantalla.
// El servidor vuelve a calcular todo; esto solo da la vista previa.

const round2 = (n) => Math.round(Number((n * 100).toPrecision(12))) / 100;

export function previewTotals({ subtotal, ivaPercent, discount, maxPercent = 30 }) {
  const sub = round2(subtotal || 0);
  let discountAmount = 0;
  let error = null;

  const value = Number(String(discount?.value ?? '').replace(',', '.'));
  if (discount?.type && Number.isFinite(value) && value > 0) {
    discountAmount =
      discount.type === 'PERCENT' ? round2((sub * value) / 100) : round2(value);
    if (discount.type === 'PERCENT' && value > maxPercent) {
      error = `El descuento máximo permitido es ${maxPercent} %.`;
    } else if (sub > 0 && discountAmount > sub) {
      error = 'El descuento no puede ser mayor que el subtotal.';
    } else if (sub > 0 && (discountAmount / sub) * 100 > maxPercent + 1e-9) {
      error = `El descuento máximo permitido es ${maxPercent} % del subtotal.`;
    } else if ((discount.reason || '').trim().length < 3) {
      error = 'Escribe el motivo del descuento.';
    }
  }

  const base = round2(Math.max(sub - discountAmount, 0));
  const iva = round2(base * ((ivaPercent || 0) / 100));
  return {
    subtotal: sub,
    discountAmount,
    base,
    iva,
    total: round2(base + iva),
    error,
  };
}

// Convierte el estado del formulario en lo que espera la API.
export function discountPayload(discount) {
  const value = Number(String(discount?.value ?? '').replace(',', '.'));
  if (!discount?.type || !Number.isFinite(value) || value <= 0) return null;
  return { type: discount.type, value, reason: (discount.reason || '').trim() };
}

export function discountFromQuote(quote) {
  if (!quote?.discountType) return { type: 'PERCENT', value: '', reason: '' };
  return {
    type: quote.discountType,
    value: String(quote.discountValue ?? ''),
    reason: quote.discountReason || '',
  };
}
