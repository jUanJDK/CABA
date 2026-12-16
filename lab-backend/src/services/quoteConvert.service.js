const { prisma } = require("../db/prisma");
const { assertConvertible } = require("./quoteStatus");
const { requestFieldsFromSubmission, requestFieldsFromClient, ruleError } = require("./flowLinks");

function nextRequestNumber() {
  // Simple por ahora. Si ya tienes correlativo real, reemplázalo.
  return `REQ-${Date.now()}`;
}

// Reemplaza la función nextSampleCode actual
async function generateSampleCode(tx) {
  const year = new Date().getFullYear();
  const prefix = `UTM-LAB-${year}-`;

  // Buscar el último código de este año
  const last = await tx.sample.findFirst({
    where: { sampleCode: { startsWith: prefix } },
    orderBy: { sampleCode: "desc" },
    select: { sampleCode: true },
  });

  let nextNumber = 1;
  if (last) {
    const lastNumber = parseInt(last.sampleCode.replace(prefix, ""), 10);
    if (!isNaN(lastNumber)) nextNumber = lastNumber + 1;
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
}

async function convertQuoteToRequest(quoteId, { samples, reception }, userId) {
  const numericId =
    typeof quoteId === "string" ? parseInt(quoteId, 10) : quoteId;
  if (isNaN(numericId)) {
    const err = new Error("ID de cotización inválido");
    err.statusCode = 400;
    throw err;
  }

  // Reemplaza la validación anterior de samples
  if (!Array.isArray(samples) || samples.length === 0) {
    const err = new Error("Debes enviar al menos 1 muestra.");
    err.statusCode = 400;
    throw err;
  }

  // Validar que cada muestra tenga serviceIds
  const invalidSamples = samples.filter(
    (s) => !Array.isArray(s.serviceIds) || s.serviceIds.length === 0,
  );
  if (invalidSamples.length > 0) {
    const err = new Error(
      "Cada muestra debe tener al menos un análisis asignado.",
    );
    err.statusCode = 400;
    throw err;
  }

  return prisma.$transaction(async (tx) => {
    // 1) Bloquear y traer cotización + items (usando numericId)
    await tx.$queryRaw`SELECT "id" FROM "Quote" WHERE "id" = ${numericId} FOR UPDATE`;
    const quote = await tx.quote.findUnique({
      where: { id: numericId },
      include: {
        client: true,
        items: {
          include: { service: true },
        },
      },
    });

    if (!quote) {
      const err = new Error("Cotización no encontrada.");
      err.statusCode = 404;
      throw err;
    }

    // Solo cotizaciones aceptadas y aún sin convertir
    assertConvertible(quote.status);

    if (!quote.items || quote.items.length === 0) {
      const err = new Error(
        "No puedes convertir una cotización sin análisis (items).",
      );
      err.statusCode = 400;
      throw err;
    }

    const submission = await tx.externalRequestSubmission.findUnique({ where: { quoteId: quote.id } });
    // La muestra se recibe en este momento; la fecha es la local del laboratorio.
    const now = new Date();
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

    // Sin formulario público no hay datos de recepción: los escribe ADMIN, no se suponen.
    let received = null;
    if (!submission) {
      if (!reception) throw ruleError("Completa la recepción de la muestra antes de convertir la cotización.", 400);
      if (samples.some((s) => !String(s.sampleName || "").trim())) {
        throw ruleError("Cada muestra necesita una identificación.", 400);
      }
      const receiver = await tx.user.findFirst({ where: { id: reception.receptadoPorId, isActive: true }, select: { id: true } });
      if (!receiver) throw ruleError("El usuario que recepta debe existir y estar activo", 400);
      const day = (value) => (value ? new Date(`${value}T00:00:00.000Z`) : null);
      const written = Object.fromEntries(Object.entries(reception).map(([key, value]) => [key, value === "" || value === undefined ? null : value]));
      received = {
        ...requestFieldsFromClient(quote.client),
        ...written,
        fechaToma: day(written.fechaToma),
        fechaRecepcion: day(written.fechaRecepcion),
      };
    }

    // 2) Crear Request (Solicitud)
    const request = await tx.request.create({
      data: {
        ...(submission
          ? { ...requestFieldsFromSubmission(submission), fechaRecepcion: today, receptadoPorId: userId }
          : received),
        numeroMuestras: samples.length,
        requestNumber: nextRequestNumber(),
        clientId: quote.clientId,
        quoteId: quote.id,
        status: "OPEN",
      },
    });
    if (submission && !submission.requestId) {
      await tx.externalRequestSubmission.update({ where: { id: submission.id }, data: { requestId: request.id } });
    }

    // Validar que no se excedan las cantidades cotizadas
    const serviceCount = {};
    for (const sample of samples) {
      for (const serviceId of sample.serviceIds) {
        serviceCount[serviceId] = (serviceCount[serviceId] || 0) + 1;
      }
    }

    for (const item of quote.items) {
      const usado = serviceCount[item.serviceId] || 0;
      if (usado > item.quantity) {
        const err = new Error(
          `El análisis "${item.service?.name || item.serviceId}" fue asignado ${usado} veces pero la cotización solo contempla ${item.quantity}.`,
        );
        err.statusCode = 400;
        throw err;
      }
    }

    // 3) Crear Samples (Muestras)
    const createdSamples = [];
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const sampleCode = await generateSampleCode(tx);
      const created = await tx.sample.create({
        data: {
          requestId: request.id,
          sampleCode,
          sampleName: s.sampleName || `Muestra ${i + 1}`,
          objetivoAnalisis: s.objetivoAnalisis || null,
          cantidadRecibida: s.cantidadRecibida || null,
          lote: s.lote || null,
          fechaElaboracion: s.fechaElaboracion ? new Date(`${String(s.fechaElaboracion).slice(0, 10)}T00:00:00.000Z`) : null,
          receivedAt: new Date(),
          status: "EN_COLA",
        },
      });
      createdSamples.push(created);
    }

    // 4) Copiar QuoteItems → SampleService para cada muestra
    // (cada muestra hereda los análisis cotizados)
    for (let i = 0; i < samples.length; i++) {
      const sampleData = samples[i];
      const createdSample = createdSamples[i];

      // Validar que los serviceIds enviados pertenecen a la cotización
      const validServiceIds = quote.items.map((item) => item.serviceId);
      const serviceIdsToAssign = sampleData.serviceIds?.filter((id) =>
        validServiceIds.includes(id),
      );

      if (!serviceIdsToAssign || serviceIdsToAssign.length === 0) {
        const err = new Error(
          `La muestra "${sampleData.sampleName}" debe tener al menos un análisis asignado.`,
        );
        err.statusCode = 400;
        throw err;
      }
      const repeticionCount = {};
      for (const serviceId of serviceIdsToAssign) {
        repeticionCount[serviceId] = (repeticionCount[serviceId] || 0) + 1;
        await tx.sampleService.create({
          data: {
            sampleId: createdSample.id,
            serviceId,
            repeticion: repeticionCount[serviceId],
            status: "PENDING",
            assignedTo: null,
          },
        });
      }
    }

    // 5) Marcar cotización como convertida
    await tx.quote.update({
      where: { id: quote.id },
      data: {
        status: "CONVERTED",
        updatedAt: new Date(),
      },
    });

    return {
      requestId: request.id,
      sampleIds: createdSamples.map((s) => s.id),
    };
  });
}

module.exports = { convertQuoteToRequest, generateSampleCode };
