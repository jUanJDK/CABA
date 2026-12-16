// Reglas del flujo comercial: un envío externo genera como máximo un cliente,
// una solicitud y una cotización.
function ruleError(message, statusCode = 409) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function assertSubmissionApproved(submission) {
  if (!submission) throw ruleError('Envío externo no encontrado', 404);
  if (submission.reviewStatus !== 'APPROVED') {
    throw ruleError('Solo un envío externo aprobado puede continuar.');
  }
}

// action: 'quote' (la muestra no ha llegado) o 'request' (muestra recibida).
function assertSubmissionAllows(action, submission, clientId) {
  assertSubmissionApproved(submission);
  if (!submission.clientId) throw ruleError('Primero crea o confirma el cliente del envío.');
  if (submission.clientId !== clientId) throw ruleError('El cliente no coincide con el del envío.');
  if (submission.requestId) {
    throw ruleError(action === 'quote'
      ? 'Este envío ya tiene una solicitud; cotízala desde la solicitud.'
      : 'Este envío ya tiene una solicitud.');
  }
  if (submission.quoteId) throw ruleError('Este envío ya tiene una cotización.');
}

function assertRequestQuotable(request, clientId) {
  if (!request) throw ruleError('Solicitud no encontrada', 404);
  if (request.quoteId) throw ruleError('Esta solicitud ya tiene una cotización.');
  if (request.status !== 'EN_ESPERA') throw ruleError('Solo se cotiza una solicitud que está en espera.');
  if (request.clientId !== clientId) throw ruleError('El cliente no coincide con el de la solicitud.');
}

// Bloquean la fila para que dos pulsaciones simultáneas no creen dos registros.
async function lockSubmission(tx, id) {
  await tx.$queryRaw`SELECT "id" FROM "ExternalRequestSubmission" WHERE "id" = ${id} FOR UPDATE`;
  return tx.externalRequestSubmission.findUnique({ where: { id } });
}

async function lockRequest(tx, id) {
  await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${id} FOR UPDATE`;
  return tx.request.findUnique({ where: { id }, include: { externalSubmission: true } });
}

// El cliente aceptó el precio: la solicitud en espera y sus muestras entran a Producción.
async function releaseWaitingRequest(tx, requestId, userId) {
  const samples = await tx.sample.findMany({
    where: { requestId, status: 'EN_ESPERA' },
    select: { id: true },
  });
  await tx.request.update({ where: { id: requestId }, data: { status: 'OPEN' } });
  for (const { id } of samples) {
    await tx.sample.update({ where: { id }, data: { status: 'EN_COLA' } });
    await tx.sampleStatusHistory.create({
      data: {
        sampleId: id,
        fromStatus: 'EN_ESPERA',
        toStatus: 'EN_COLA',
        changedBy: userId,
        note: 'Cotización aceptada por el cliente',
      },
    });
  }
}

// Sin formulario, la solicitud guarda una copia de la ficha tal como está hoy,
// para que editar al cliente después no cambie documentos ya creados.
function requestFieldsFromClient(client) {
  return {
    solicitanteNombre: client.name,
    solicitanteCedula: client.cedula,
    solicitanteDireccion: client.address,
    solicitanteCiudad: client.city,
    solicitanteProvincia: client.province,
    solicitanteCanton: client.canton,
    solicitanteTelefono: client.phone,
    solicitanteCorreo: client.email,
  };
}

// Si la solicitud tiene su copia, un campo vacío se queda vacío. Solo las solicitudes
// antiguas sin copia leen la ficha del cliente.
function requesterData(request) {
  const own = request.solicitanteNombre != null;
  const source = own ? request : requestFieldsFromClient(request.client);
  return Object.fromEntries(Object.keys(requestFieldsFromClient({})).map((key) => [key, source[key] ?? null]));
}

// Todo lo que el cliente escribió en el formulario pasa a la solicitud. Se usa lo que
// escribió en ese envío aunque su ficha de cliente tenga datos anteriores.
function requestFieldsFromSubmission(s) {
  return {
    solicitanteNombre: s.requesterName,
    solicitanteCedula: s.cedulaRuc,
    solicitanteDireccion: s.address,
    solicitanteCiudad: s.city,
    solicitanteProvincia: s.province,
    solicitanteCanton: s.canton,
    solicitanteTelefono: s.phone,
    solicitanteCorreo: s.email,
    temaInvestigacion: s.researchTopic,
    tutor: s.tutor,
    conservacion: s.conservation,
    procedenciaProvincia: s.sampleProvince,
    procedenciaCanton: s.sampleCanton,
    procedenciaParroquia: s.sampleParish,
    responsableToma: s.sampleCollectedBy,
    fechaToma: s.sampleCollectedAt,
    tipoMuestra: s.sampleType,
    envase: s.container,
    cantidadPorEnvase: s.quantityPerContainer,
    observaciones: s.observations,
    entregadoPorNombre: s.deliveredByName,
    entregadoPorCedula: s.deliveredByCedula,
  };
}

module.exports = {
  requestFieldsFromClient,
  requesterData,
  requestFieldsFromSubmission,
  releaseWaitingRequest,
  ruleError,
  assertSubmissionApproved,
  assertSubmissionAllows,
  assertRequestQuotable,
  lockSubmission,
  lockRequest,
};
