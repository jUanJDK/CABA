const crypto = require('node:crypto');
const { prisma } = require('../db/prisma');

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
        city: data.city,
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
          analyses: { include: { service: { select: { code: true, name: true, area: true } } } },
        },
      },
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

module.exports = {
  createExternalSubmission,
  getExternalSubmission,
  listExternalSubmissions,
  reviewExternalSubmission,
};
