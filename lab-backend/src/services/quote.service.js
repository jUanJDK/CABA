const { prisma } = require("../db/prisma");
const { assertActiveClient } = require("./clientState");
const {
  assertSubmissionAllows,
  assertRequestQuotable,
  lockSubmission,
  lockRequest,
  ruleError,
} = require("./flowLinks");

function to2(n) {
  return Math.round(n * 100) / 100;
}

const { computeTotals, DEFAULT_MAX_DISCOUNT_PERCENT } = require("./quoteTotals");

// Tope de descuento (en %) configurado en Ajustes; 30 si nunca se cambió.
async function getMaxDiscountPercent(db = prisma) {
  const config = await db.configuracionSistema.findUnique({ where: { clave: "descuento_max_percent" } });
  const value = config ? parseFloat(config.valor) : NaN;
  return Number.isFinite(value) ? value : DEFAULT_MAX_DISCOUNT_PERCENT;
}

function unitPrice(service, priceList) {
  return Number(priceList === "ESTUDIANTE" ? service.priceStudent : service.priceExternal);
}

// Columnas de descuento para guardar. Si el descuento no cambió, conserva quién y cuándo lo puso.
function discountColumns(totals, userId, previous = null) {
  const d = totals.discount;
  if (!d) {
    return { discountType: null, discountValue: null, discountAmount: "0", discountReason: null, discountById: null, discountAt: null };
  }
  const unchanged =
    previous &&
    previous.discountType === d.type &&
    Number(previous.discountValue) === d.value &&
    (previous.discountReason ?? "") === d.reason;
  return {
    discountType: d.type,
    discountValue: String(d.value),
    discountAmount: String(totals.discountAmount),
    discountReason: d.reason,
    discountById: unchanged ? previous.discountById : userId ?? null,
    discountAt: unchanged ? previous.discountAt : new Date(),
  };
}

function generateQuoteNumber() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `COT-${y}${m}${day}-${rand}`;
}

async function createQuote({
  clientId,
  priceList,
  ivaPercent = 0,
  validUntil,
  items,
  externalSubmissionId,
  requestId,
  discount = null,
  userId = null,
}) {
  // 1) validar cliente
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) {
    const err = new Error("Cliente no existe");
    err.statusCode = 400;
    throw err;
  }
  assertActiveClient(client);

  // 2) traer servicios en lote
  const serviceIds = items.map((i) => i.serviceId);
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds }, isActive: true },
    select: {
      id: true,
      priceExternal: true,
      priceStudent: true,
      name: true,
      code: true,
    },
  });

  const map = new Map(services.map((s) => [s.id, s]));
  for (const it of items) {
    if (!map.has(it.serviceId)) {
      const err = new Error("Uno o más servicios no existen o están inactivos");
      err.statusCode = 400;
      throw err;
    }
  }

  const ivaPct = Number(ivaPercent ?? 0);
  if (Number.isNaN(ivaPct) || ivaPct < 0 || ivaPct > 100) {
    const err = new Error("ivaPercent inválido (0-100)");
    err.statusCode = 400;
    throw err;
  }

  // 3) calcular totales (un solo cálculo, con descuento y tope)
  const totals = computeTotals({
    lines: items.map((it) => ({ unit: unitPrice(map.get(it.serviceId), priceList), quantity: it.quantity })),
    ivaPercent: ivaPct,
    discount,
    maxDiscountPercent: await getMaxDiscountPercent(),
  });
  const computedItems = items.map((it, i) => ({
    serviceId: it.serviceId,
    quantity: it.quantity,
    unitPriceApplied: totals.items[i].unitPriceApplied,
    lineSubtotal: totals.items[i].lineSubtotal,
  }));
  const { subtotal, ivaAmount, total } = totals;

  // 4) guardar transacción
  const quoteNumber = generateQuoteNumber();

  return prisma.$transaction(async (tx) => {
    let linkedSubmissionId = externalSubmissionId;
    if (externalSubmissionId) {
      assertSubmissionAllows("quote", await lockSubmission(tx, externalSubmissionId), clientId);
    }
    if (requestId) {
      const request = await lockRequest(tx, requestId);
      assertRequestQuotable(request, clientId);
      if (request.externalSubmission?.quoteId) throw ruleError("El envío de esta solicitud ya tiene una cotización.");
      linkedSubmissionId = request.externalSubmission?.id;
    }

    const created = await tx.quote.create({
    data: {
      quoteNumber,
      clientId,
      priceList,
      ivaPercent: String(to2(ivaPct)),
      subtotal: String(subtotal),
      ivaAmount: String(ivaAmount),
      total: String(total),
      ...discountColumns(totals, userId),
      validUntil: validUntil ? new Date(validUntil) : null,
      items: {
        create: computedItems.map((ci) => ({
          serviceId: ci.serviceId,
          quantity: ci.quantity,
          unitPriceApplied: String(ci.unitPriceApplied),
          lineSubtotal: String(ci.lineSubtotal),
        })),
      },
    },
    include: {
      client: true,
      items: { include: { service: true } },
    },
    });

    if (requestId) {
      await tx.request.update({ where: { id: requestId }, data: { quoteId: created.id } });
    }
    if (linkedSubmissionId) {
      await tx.externalRequestSubmission.update({ where: { id: linkedSubmissionId }, data: { quoteId: created.id } });
    }
    return created;
  });
}

async function getQuoteById(id) {
  const numericId = typeof id === "string" ? parseInt(id, 10) : id;

  if (isNaN(numericId)) {
    throw new Error("ID inválido");
  }

  return prisma.quote.findUnique({
    where: { id: numericId },
    include: {
      client: true,
      discountBy: { select: { id: true, fullName: true } },
      items: {
        include: { service: true },
      },
      externalSubmission: {
        include: {
          samples: {
            orderBy: { createdAt: 'asc' },
            select: { sampleName: true, lote: true, fechaElaboracion: true, analyses: { select: { serviceId: true } } },
          },
        },
      },
    },
  });
}

async function listQuotes({ q, take = 20 }) {
  return prisma.quote.findMany({
    where: q
      ? { quoteNumber: { contains: q, mode: "insensitive" } }
      : undefined,
    orderBy: { createdAt: "desc" },
    take,
    include: { client: true },
  });
}

async function updateQuote(id, { clientId, priceList, ivaPercent, validUntil, items, discount = null, userId = null }) {
  const numericId = parseInt(id, 10);
  
  const quote = await prisma.quote.findUnique({
    where: { id: numericId },
    include: { request: { select: { id: true } }, externalSubmission: { select: { id: true } } },
  });
  if (!quote) {
    const err = new Error("Cotización no encontrada");
    err.statusCode = 404;
    throw err;
  }
  if (quote.status !== 'DRAFT') {
    const err = new Error("Solo se pueden editar cotizaciones en borrador");
    err.statusCode = 400;
    throw err;
  }

  // Una cotización existente conserva su cliente; no se puede cambiar a uno desactivado.
  if (clientId !== quote.clientId) {
    if (quote.request || quote.externalSubmission) {
      throw ruleError("Esta cotización está enlazada a un envío o solicitud; no se puede cambiar su cliente.");
    }
    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (client) assertActiveClient(client);
  }

  const serviceIds = items.map(i => i.serviceId);
  const services = await prisma.service.findMany({
    where: { id: { in: serviceIds }, isActive: true },
    select: { id: true, priceExternal: true, priceStudent: true }
  });
  const map = new Map(services.map(s => [s.id, s]));

  for (const it of items) {
    if (!map.has(it.serviceId)) {
      const err = new Error("Uno o más servicios no existen o están inactivos");
      err.statusCode = 400;
      throw err;
    }
  }

  const ivaPct = Number(ivaPercent ?? 0);
  const totals = computeTotals({
    lines: items.map((it) => ({ unit: unitPrice(map.get(it.serviceId), priceList), quantity: it.quantity })),
    ivaPercent: ivaPct,
    discount,
    maxDiscountPercent: await getMaxDiscountPercent(),
  });
  const computedItems = items.map((it, i) => ({
    serviceId: it.serviceId,
    quantity: it.quantity,
    unitPriceApplied: totals.items[i].unitPriceApplied,
    lineSubtotal: totals.items[i].lineSubtotal,
  }));
  const { subtotal, ivaAmount, total } = totals;

  return prisma.quote.update({
    where: { id: numericId },
    data: {
      clientId,
      priceList,
      ivaPercent: String(to2(ivaPct)),
      subtotal: String(subtotal),
      ivaAmount: String(ivaAmount),
      total: String(total),
      ...discountColumns(totals, userId, quote),
      validUntil: validUntil ? new Date(validUntil) : null,
      items: {
        deleteMany: {},  // eliminar items anteriores
        create: computedItems.map(ci => ({
          serviceId: ci.serviceId,
          quantity: ci.quantity,
          unitPriceApplied: String(ci.unitPriceApplied),
          lineSubtotal: String(ci.lineSubtotal),
        }))
      }
    },
    include: { client: true, discountBy: { select: { id: true, fullName: true } }, items: { include: { service: true } } }
  });
}

function deleteRuleError(message) {
  const e = new Error(message);
  e.statusCode = 409;
  return e;
}

// Borra una cotización solo si sigue en borrador, sin solicitud ni acuerdos.
// Sus líneas se borran en cascada. Si venía de un envío público, ese envío
// queda aprobado y sin cotización (la columna se pone en null sola).
async function deleteDraftQuote(id) {
  const quoteId = Number(id);
  if (!Number.isInteger(quoteId)) {
    const e = new Error("ID de cotización inválido");
    e.statusCode = 400;
    throw e;
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Quote" WHERE "id" = ${quoteId} FOR UPDATE`;
    const quote = await tx.quote.findUnique({
      where: { id: quoteId },
      select: {
        quoteNumber: true,
        status: true,
        request: { select: { id: true } },
        _count: { select: { acuerdos: true } },
      },
    });
    if (!quote) {
      const e = new Error("Cotización no encontrada");
      e.statusCode = 404;
      throw e;
    }
    if (quote.status !== "DRAFT") {
      throw deleteRuleError("Solo se pueden borrar cotizaciones en borrador. Las demás solo se anulan.");
    }
    if (quote.request) {
      throw deleteRuleError("Esta cotización ya tiene una solicitud; no se puede borrar.");
    }
    if (quote._count.acuerdos > 0) {
      throw deleteRuleError("Esta cotización tiene un acuerdo de confidencialidad generado; no se puede borrar.");
    }
    await tx.quote.delete({ where: { id: quoteId } });
    return { id: quoteId, quoteNumber: quote.quoteNumber };
  });
}

module.exports = { createQuote, getQuoteById, listQuotes, updateQuote, deleteDraftQuote };

