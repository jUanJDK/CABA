const { prisma } = require("../db/prisma");
const { generateSampleCode: generateLabSampleCode } = require("./quoteConvert.service");
const { RELEASED_SAMPLE_STATUSES, isReleased, assertReleased } = require("./sampleVisibility");
const { summarizeAssignment } = require("./sampleAssignment");
const { assertActiveClient } = require("./clientState");
const { assertSubmissionAllows, requestFieldsFromSubmission, assertRequestQuotable, lockSubmission } = require("./flowLinks");

function pad(n, len = 4) {
  return String(n).padStart(len, "0");
}

// Formato YYYYMMDD
function ymd(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

// Generar un número de solicitud único con formato RQ-YYYYMMDD-XXXX
async function nextRequestNumber() {
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `RQ-${ymd()}-${rand}`;
}

// Generar un código de muestra único basado en el número de solicitud y un índice
async function generateSampleCode(requestNumber, index) {
  return `${requestNumber}-S${pad(index, 2)}`;
}

// Listar solicitudes con búsqueda opcional por número de solicitud o nombre de cliente
async function listRequests({ q, take = 20 } = {}) {
  const where = q
    ? {
        OR: [
          { requestNumber: { contains: q, mode: "insensitive" } },
          { client: { name: { contains: q, mode: "insensitive" } } },
        ],
      }
    : undefined;

  return prisma.request.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take,
    include: {
      client: true,
      quote: true,
      samples: true,
    },
  });
}

// Obtener una solicitud por ID con sus relaciones
async function getRequestById(id) {
  const numericId = typeof id === "string" ? parseInt(id, 10) : id;
  if (isNaN(numericId)) {
    const err = new Error("ID de solicitud inválido");
    err.statusCode = 400;
    throw err;
  }

  return prisma.request.findUnique({
    where: { id: numericId },
    include: {
      client: true,
      quote: true,
      samples: {
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

// Obtener muestras de una solicitud (si prefieres un endpoint separado)
async function getSamplesByRequestId(requestId) {
  const numericId =
    typeof requestId === "string" ? parseInt(requestId, 10) : requestId;
  if (isNaN(numericId)) {
    const err = new Error("ID de solicitud inválido");
    err.statusCode = 400;
    throw err;
  }

  return prisma.sample.findMany({
    where: { requestId: numericId },
    orderBy: { createdAt: "desc" },
    include: {
      services: { include: { service: { select: { id: true, name: true, code: true } } } },
    },
  });
}

// Crear una nueva solicitud con muestras asociadas
async function createRequest(
  { clientId, quoteId = null, samples = [] },
  userId,
) {
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) {
    const err = new Error("Cliente no existe");
    err.statusCode = 400;
    throw err;
  }

  if (quoteId) {
    const q = await prisma.quote.findUnique({ where: { id: quoteId } });
    if (!q) {
      const err = new Error("Cotización no existe");
      err.statusCode = 400;
      throw err;
    }
  }

  if (!samples.length) {
    const err = new Error("Debes registrar al menos 1 muestra");
    err.statusCode = 400;
    throw err;
  }

  const requestNumber = await nextRequestNumber();

  // Crear Request + Samples + Historial inicial EN_COLA
  const created = await prisma.request.create({
    data: {
      requestNumber,
      clientId,
      quoteId,
      status: "OPEN",
      samples: {
        create: samples.map((s, idx) => ({
          sampleCode: `${requestNumber}-S${pad(idx + 1, 2)}`,
          sampleName: s.sampleName ?? null,
          objetivoAnalisis: s.objetivoAnalisis ?? null,
          cantidadRecibida: s.cantidadRecibida ?? null,
          status: "EN_COLA",
          history: {
            create: [
              {
                fromStatus: null,
                toStatus: "EN_COLA",
                changedBy: userId,
                note: "Recepción de muestra",
              },
            ],
          },
        })),
      },
    },
    include: { client: true, samples: { include: { history: true } } },
  });

  return created;
}

async function createDirectRequest(data, createdById) {
  if (!createdById) {
    const err = new Error("Usuario autenticado no válido");
    err.statusCode = 401;
    throw err;
  }

  const waiting = data.modo !== "SIN_COTIZACION";
  const sampleStatus = waiting ? "EN_ESPERA" : "EN_COLA";

  return prisma.$transaction(async (tx) => {
    let submission = null;
    if (data.externalSubmissionId) {
      submission = await lockSubmission(tx, data.externalSubmissionId);
      assertSubmissionAllows("request", submission, data.clientId);
    }

    const client = await tx.client.findUnique({ where: { id: data.clientId } });
    if (!client) {
      const err = new Error("Cliente no existe");
      err.statusCode = 404;
      throw err;
    }
    assertActiveClient(client);

    const receiver = await tx.user.findFirst({
      where: { id: data.receptadoPorId, isActive: true },
      select: { id: true },
    });
    if (!receiver) {
      const err = new Error("El usuario que recepta debe existir y estar activo");
      err.statusCode = 400;
      throw err;
    }

    const requestedServiceIds = [...new Set(data.samples.flatMap((sample) => sample.serviceIds))];
    const availableServices = await tx.service.findMany({
      where: { id: { in: requestedServiceIds }, isActive: true },
      select: { id: true },
    });
    const availableServiceIds = new Set(availableServices.map((service) => service.id));
    const invalidServiceIds = requestedServiceIds.filter((id) => !availableServiceIds.has(id));
    if (invalidServiceIds.length > 0) {
      const err = new Error("Uno o más análisis no existen o están inactivos en el catálogo");
      err.statusCode = 400;
      throw err;
    }

    let requestNumber;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = await nextRequestNumber();
      const existing = await tx.request.findUnique({
        where: { requestNumber: candidate },
        select: { id: true },
      });
      if (!existing) {
        requestNumber = candidate;
        break;
      }
    }
    if (!requestNumber) {
      const err = new Error("No se pudo generar un número único para la solicitud");
      err.statusCode = 503;
      throw err;
    }

    const request = await tx.request.create({
      data: {
        requestNumber,
        clientId: client.id,
        status: waiting ? "EN_ESPERA" : "OPEN",
        solicitanteNombre: client.name,
        solicitanteCedula: client.cedula,
        solicitanteDireccion: client.address,
        solicitanteCiudad: client.city,
        solicitanteProvincia: data.solicitanteProvincia || null,
        solicitanteCanton: data.solicitanteCanton || null,
        solicitanteTelefono: client.phone,
        solicitanteCorreo: client.email,
        // Con envío del formulario, mandan los datos que el cliente escribió ahí.
        ...(submission ? {
          solicitanteNombre: submission.requesterName,
          solicitanteCedula: submission.cedulaRuc,
          solicitanteDireccion: submission.address,
          solicitanteCiudad: submission.city,
          solicitanteTelefono: submission.phone,
          solicitanteCorreo: submission.email,
        } : {}),
        temaInvestigacion: data.temaInvestigacion || null,
        tutor: data.tutor || null,
        conservacion: data.conservacion,
        procedenciaProvincia: data.procedenciaProvincia,
        procedenciaCanton: data.procedenciaCanton,
        procedenciaParroquia: data.procedenciaParroquia || null,
        responsableToma: data.responsableToma || null,
        fechaToma: data.fechaToma ? new Date(`${data.fechaToma}T00:00:00.000Z`) : null,
        tipoMuestra: data.tipoMuestra,
        envase: data.envase || null,
        cantidadPorEnvase: data.cantidadPorEnvase || null,
        observaciones: data.observaciones || null,
        recibidoPorNombre: data.recibidoPorNombre || null,
        entregadoPorNombre: data.entregadoPorNombre || null,
        entregadoPorCedula: data.entregadoPorCedula || null,
        receptadoPorId: receiver.id,
        aceptada: data.aceptada,
        fechaRecepcion: new Date(`${data.fechaRecepcion}T00:00:00.000Z`),
        numeroMuestras: data.samples.length,
      },
    });

    for (const sampleData of data.samples) {
      const sampleCode = await generateLabSampleCode(tx);
      await tx.sample.create({
        data: {
          requestId: request.id,
          sampleCode,
          sampleName: sampleData.sampleName,
          lote: sampleData.lote || null,
          fechaElaboracion: sampleData.fechaElaboracion
            ? new Date(`${sampleData.fechaElaboracion}T00:00:00.000Z`)
            : null,
          status: sampleStatus,
          history: {
            create: [{
              fromStatus: null,
              toStatus: sampleStatus,
              changedBy: createdById,
              note: "Recepción de muestra",
            }],
          },
          services: {
            create: sampleData.serviceIds.map((serviceId) => ({
              serviceId,
              repeticion: 1,
              status: "PENDING",
            })),
          },
        },
      });
    }

    if (data.externalSubmissionId) {
      await tx.externalRequestSubmission.update({
        where: { id: data.externalSubmissionId },
        data: { requestId: request.id },
      });
    }

    return tx.request.findUnique({
      where: { id: request.id },
      include: {
        client: true,
        receptadoPor: { select: { id: true, fullName: true, email: true } },
        samples: {
          orderBy: { createdAt: "asc" },
          include: {
            history: true,
            services: { include: { service: true } },
          },
        },
      },
    });
  });
}

// Análisis de una solicitud en espera, agrupados para precargar su cotización.
async function getQuoteDraft(id) {
  const request = await prisma.request.findUnique({
    where: { id },
    include: {
      client: true,
      samples: { include: { services: { include: { service: { select: { name: true, isActive: true } } } } } },
    },
  });
  assertRequestQuotable(request, request?.clientId);

  const items = new Map();
  for (const link of request.samples.flatMap((sample) => sample.services)) {
    const item = items.get(link.serviceId)
      ?? { serviceId: link.serviceId, serviceName: link.service.name, isActive: link.service.isActive, quantity: 0 };
    item.quantity += 1;
    items.set(link.serviceId, item);
  }
  return {
    requestId: request.id,
    requestNumber: request.requestNumber,
    clientId: request.clientId,
    items: [...items.values()],
  };
}

// Listar muestras por estado con información de solicitud y cliente
async function listSamplesByStatus(status) {
  return prisma.sample.findMany({
    where: status && isReleased(status)
      ? { status }
      : { status: { in: status ? [] : RELEASED_SAMPLE_STATUSES } },
    orderBy: { receivedAt: "desc" },
    include: {
      request: { include: { client: true } },
    },
  });
}

// Obtener una muestra por ID con su historial y datos relacionados
async function getSampleById(id, analystView = false) {
  const numericId = typeof id === "string" ? parseInt(id, 10) : id;
  if (isNaN(numericId)) {
    const err = new Error("ID de muestra inválido");
    err.statusCode = 400;
    throw err;
  }
  const current = await prisma.sample.findUnique({ where: { id: numericId }, select: { status: true } });
  if (!current || !isReleased(current.status)) return null;

  if (analystView) {
    return prisma.sample.findUnique({
      where: { id: numericId },
      select: {
        id: true,
        requestId: true,
        sampleCode: true,
        sampleName: true,
        objetivoAnalisis: true,
        cantidadRecibida: true,
        receivedAt: true,
        status: true,
        request: {
          select: {
            requestNumber: true,
            client: { select: { name: true } },
          },
        },
      },
    });
  }

  return prisma.sample.findUnique({
    where: { id: numericId },
    include: {
      request: { include: { client: true } },
      history: { orderBy: { changedAt: "desc" } },
    },
  });
}

// Cambiar el estado de una muestra con validación de transición y creación de historial
async function getKanbanSamples() {
  const allSamples = await prisma.sample.findMany({
    where: { status: { in: RELEASED_SAMPLE_STATUSES } },
    include: {
      request: {
        include: { client: true },
      },
      services: {
        select: { status: true, assignedToId: true, assignedUser: { select: { fullName: true } } },
      },
    },
    orderBy: { receivedAt: "asc" },
  });

  const grouped = {
    EN_COLA: [],
    EN_PROCESO: [],
    LISTO_PARA_INFORME: [],
    TERMINADO: [],
  };

  for (const sample of allSamples) {
    const total = sample.services.length;
    const completed = sample.services.filter((s) => s.status === "DONE").length;

    const mapped = {
      id: sample.id,
      sampleCode: sample.sampleCode,
      sampleName: sample.sampleName,
      objetivoAnalisis: sample.objetivoAnalisis,
      cantidadRecibida: sample.cantidadRecibida,
      status: sample.status,
      receivedAt: sample.receivedAt,
      clientName: sample.request?.client?.name ?? null,
      analysesProgress: total > 0 ? { total, completed } : null,
      assignment: summarizeAssignment(sample.services),
    };

    if (grouped[sample.status]) {
      grouped[sample.status].push(mapped);
    }
  }

  return grouped;
}

module.exports = {
  createRequest,
  createDirectRequest,
  listSamplesByStatus,
  getSampleById,
  listRequests,
  getRequestById,
  getSamplesByRequestId,
  getKanbanSamples,
  getQuoteDraft,
};
