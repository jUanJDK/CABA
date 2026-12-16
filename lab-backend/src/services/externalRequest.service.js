const crypto = require('node:crypto');
const { prisma } = require('../db/prisma');
const { createClientInTx } = require('./client.service');
const { matchIdentification, normalizeIdentification } = require('./clientIdentification');
const { assertSubmissionApproved, lockSubmission, ruleError } = require('./flowLinks');

function makeReference() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `EXT-${date}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

async function createExternalSubmission(data) {
  return prisma.$transaction(async (tx) => {
    const requestedCodes = [...new Set(data.samples.flatMap((sample) => sample.serviceCodes))];
    const services = await tx.service.findMany({
      where: { code: { in: requestedCodes }, isActive: true },
      select: { id: true, code: true },
    });
    const servicesByCode = new Map(services.map((service) => [service.code, service.id]));
    const invalid = requestedCodes.filter((code) => !servicesByCode.has(code));
    if (invalid.length) {
      const error = new Error('Uno o más análisis ya no están disponibles. Actualiza el catálogo y vuelve a intentarlo.');
      error.statusCode = 400;
      throw error;
    }

    const submission = await tx.externalRequestSubmission.create({
      data: {
        reference: makeReference(),
        // Estado y campos internos se asignan aquí; nunca se toman del body.
        reviewStatus: 'PENDING_REVIEW',
        requesterName: data.requesterName,
        cedulaRuc: data.cedulaRuc,
        address: data.address,
        city: data.city || '',
        province: data.province,
        canton: data.canton,
        phone: data.phone,
        email: data.email,
        researchTopic: data.researchTopic || null,
        tutor: data.tutor || null,
        conservation: data.conservation,
        sampleProvince: data.sampleProvince,
        sampleCanton: data.sampleCanton,
        sampleParish: data.sampleParish || null,
        sampleCollectedBy: data.sampleCollectedBy || null,
        sampleCollectedAt: data.sampleCollectedAt ? new Date(`${data.sampleCollectedAt}T00:00:00.000Z`) : null,
        sampleType: data.sampleType,
        container: data.container || null,
        quantityPerContainer: data.quantityPerContainer || null,
        observations: data.observations || null,
        deliveredByName: data.deliveredByName || null,
        deliveredByCedula: data.deliveredByCedula || null,
        personalDataConsent: true,
        consentedAt: new Date(),
        samples: {
          create: data.samples.map((sample) => ({
            sampleName: sample.sampleName,
            lote: sample.lote || null,
            fechaElaboracion: sample.fechaElaboracion ? new Date(`${sample.fechaElaboracion}T00:00:00.000Z`) : null,
            analyses: {
              create: sample.serviceCodes.map((code) => ({ serviceId: servicesByCode.get(code) })),
            },
          })),
        },
      },
      select: { reference: true, reviewStatus: true, email: true, phone: true, requesterName: true, _count: { select: { samples: true } } },
    });

    return { ...submission, samples: Array.from({ length: submission._count.samples }) };
  });
}

async function listExternalSubmissions(reviewStatus) {
  return prisma.externalRequestSubmission.findMany({
    ...(reviewStatus ? { where: { reviewStatus } } : {}),
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      reference: true,
      reviewStatus: true,
      requesterName: true,
      email: true,
      phone: true,
      createdAt: true,
      _count: { select: { samples: true } },
    },
  });
}

async function getExternalSubmission(id) {
  return prisma.externalRequestSubmission.findUnique({
    where: { id },
    include: {
      reviewedBy: { select: { id: true, fullName: true } },
      samples: {
        orderBy: { createdAt: 'asc' },
        include: {
          analyses: { include: { service: { select: { id: true, code: true, name: true, area: true, isActive: true } } } },
        },
      },
      client: { select: { id: true, name: true, cedula: true, isActive: true } },
      quote: { select: { id: true, quoteNumber: true, status: true } },
      request: { select: { id: true, requestNumber: true, status: true } },
    },
  });
}

async function reviewExternalSubmission(id, data, reviewerId) {
  return prisma.$transaction(async (tx) => {
    const changed = await tx.externalRequestSubmission.updateMany({
      where: { id, reviewStatus: { in: ['PENDING_REVIEW', 'OBSERVED'] } },
      data: {
        reviewStatus: data.reviewStatus,
        reviewObservation: data.observation || null,
        reviewedAt: new Date(),
        reviewedById: reviewerId,
      },
    });
    if (changed.count !== 1) {
      const exists = await tx.externalRequestSubmission.findUnique({ where: { id }, select: { id: true } });
      const error = new Error(exists
        ? 'Este envío ya fue aprobado o rechazado y no admite más cambios.'
        : 'Envío externo no encontrado');
      error.statusCode = exists ? 409 : 404;
      throw error;
    }
    return tx.externalRequestSubmission.findUnique({
      where: { id },
      select: { id: true, reference: true, reviewStatus: true, reviewObservation: true, reviewedAt: true, reviewedBy: { select: { id: true, fullName: true } } },
    });
  });
}

// Clientes con la misma identificación (ignorando espacios, guiones, puntos y mayúsculas).
async function findClientsByIdentification(db, cedula) {
  const others = await db.client.findMany({
    where: { cedula: { not: null } },
    select: { id: true, name: true, cedula: true, isActive: true, email: true, phone: true },
  });
  const target = normalizeIdentification(cedula);
  return {
    matches: others.filter((client) => normalizeIdentification(client.cedula) === target),
    related: matchIdentification(cedula, others).related,
  };
}

async function getSubmissionClientMatch(id) {
  const submission = await prisma.externalRequestSubmission.findUnique({ where: { id }, select: { cedulaRuc: true } });
  if (!submission) throw ruleError('Envío externo no encontrado', 404);
  return findClientsByIdentification(prisma, submission.cedulaRuc);
}

// Vincula el envío con un cliente existente (confirmado por ADMIN) o crea uno nuevo.
// Los datos del cliente existente no se modifican.
async function linkSubmissionClient(id, existingClientId) {
  return prisma.$transaction(async (tx) => {
    const submission = await lockSubmission(tx, id);
    assertSubmissionApproved(submission);
    if (submission.clientId) throw ruleError('Este envío ya tiene un cliente.');

    const { matches, related } = await findClientsByIdentification(tx, submission.cedulaRuc);
    let client;
    let warnings = [];
    // Un RUC de persona natural contiene la cédula: ADMIN puede confirmar que es el mismo cliente.
    const confirmed = [...matches, ...related].find((match) => match.id === existingClientId);
    if (confirmed || matches.length) {
      client = confirmed;
      if (!client) throw ruleError('Ya existe un cliente con esa identificación. Confirma cuál corresponde al envío.');
      if (!client.isActive) throw ruleError('Ese cliente está desactivado y no se puede usar.');
    } else {
      if (existingClientId) throw ruleError('Ese cliente no coincide con la identificación del envío.');
      const created = await createClientInTx(tx, {
        name: submission.requesterName,
        cedula: submission.cedulaRuc,
        address: submission.address,
        city: submission.city || null,
        province: submission.province,
        canton: submission.canton,
        phone: submission.phone,
        email: submission.email,
      });
      ({ warnings, ...client } = created);
    }

    await tx.externalRequestSubmission.update({ where: { id }, data: { clientId: client.id } });
    return { client: { id: client.id, name: client.name, cedula: client.cedula }, warnings };
  });
}

module.exports = {
  getSubmissionClientMatch,
  linkSubmissionClient,
  createExternalSubmission,
  getExternalSubmission,
  listExternalSubmissions,
  reviewExternalSubmission,
};
