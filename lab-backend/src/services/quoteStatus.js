// Reglas de cambio de estado de una cotización.
// «Convertida» no aparece como destino: solo la pone la conversión a solicitud.
const ALLOWED_TRANSITIONS = {
  DRAFT: ['SENT', 'APPROVED', 'CANCELLED'],
  SENT: ['APPROVED', 'CANCELLED'],
  APPROVED: ['CANCELLED'],
  CANCELLED: [],
  CONVERTED: [],
};

const STATUS_LABELS = {
  DRAFT: 'Borrador',
  SENT: 'Enviada',
  APPROVED: 'Aceptada',
  CANCELLED: 'Anulada',
  CONVERTED: 'Convertida',
};

function ruleError(message, statusCode = 409) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function assertStatusChange({ from, to, acuerdoFirmado, validUntil, hasRequest, requestWaiting = false, now = new Date() }) {
  if (!Object.hasOwn(STATUS_LABELS, to)) throw ruleError('Estado no válido', 400);
  if (to === 'CONVERTED') {
    throw ruleError('Una cotización solo pasa a «Convertida» al crear su solicitud.');
  }
  // Una solicitud en espera (muestra ya recibida) aún necesita la respuesta del cliente:
  // su cotización puede enviarse y aceptarse. Cualquier otra con solicitud queda fija.
  if (hasRequest && !(requestWaiting && ['SENT', 'APPROVED'].includes(to))) {
    throw ruleError('Esta cotización ya tiene una solicitud; no se puede anular ni cambiar de estado.');
  }
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
    throw ruleError(`Una cotización en estado «${STATUS_LABELS[from]}» no puede pasar a «${STATUS_LABELS[to]}».`);
  }
  if (to === 'APPROVED') {
    if (!acuerdoFirmado) {
      throw ruleError('El cliente debe tener firmado el acuerdo de confidencialidad antes de aceptar la cotización.');
    }
    if (validUntil && new Date(validUntil) < now) {
      throw ruleError('La cotización está vencida y no puede aceptarse.');
    }
  }
}

function assertConvertible(status) {
  if (status === 'CONVERTED') throw ruleError('Esta cotización ya fue convertida.');
  if (status !== 'APPROVED') {
    throw ruleError('Solo una cotización aceptada por el cliente puede convertirse en solicitud.');
  }
}

module.exports = { assertStatusChange, assertConvertible };
