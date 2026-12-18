const { prisma } = require("../db/prisma");

const { createQuoteSchema } = require("../validators/quote.schema");
const {
  createQuote,
  getQuoteById,
  listQuotes,
} = require("../services/quote.service");
const { convertQuoteToRequest } = require("../services/quoteConvert.service");
const { quoteReceptionSchema } = require("../validators/request.schema");
const { updateQuote, deleteDraftQuote } = require('../services/quote.service');
const { assertStatusChange } = require("../services/quoteStatus");
const { lockRequest, releaseWaitingRequest } = require("../services/flowLinks");

async function cancelarVencidas() {
  const hoy = new Date();
  await prisma.quote.updateMany({
    where: {
      status: { in: ['DRAFT', 'SENT'] },
      validUntil: { lt: hoy },
      // Una cotización con solicitud no se anula, tampoco por vencimiento.
      request: { is: null }
    },
    data: { status: 'CANCELLED' }
  });
}

async function postQuote(req, res, next) {
  try {
    const body = createQuoteSchema.parse(req.body);
    const created = await createQuote({ ...body, userId: req.user?.sub ?? null });
    res.status(201).json(created);
  } catch (e) {
    next(e);
  }
}

async function getQuote(req, res, next) {
  try {
    await cancelarVencidas();
    const q = await getQuoteById(req.params.id);
    if (!q)
      return res.status(404).json({ message: "Cotización no encontrada" });
    res.json(q);
  } catch (e) {
    next(e);
  }
}

async function convertQuote(req, res, next) {
  try {
    const { id } = req.params;
    const { samples, reception } = req.body;
    const userId = req.user?.sub || null;

    let parsed = null;
    if (reception !== undefined) {
      parsed = quoteReceptionSchema.safeParse(reception);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Datos de recepción inválidos",
          issues: parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
        });
      }
    }

    const result = await convertQuoteToRequest(id, { samples, reception: parsed?.data }, userId);
    res.status(201).json(result);
  } catch (e) {
    next(e);
  }
}

async function getQuotes(req, res, next) {
  try {
    await cancelarVencidas();
    const q = req.query.q?.trim();
    const take = req.query.take ? Number(req.query.take) : 20;
    const data = await listQuotes({
      q,
      take: Number.isFinite(take) ? take : 20,
    });
    res.json(data);
  } catch (e) {
    next(e);
  }
}

async function updateQuoteStatus(req, res, next) {
  try {
    const { status } = req.body;
    const quoteId = parseInt(req.params.id, 10);
    if (isNaN(quoteId)) {
      return res.status(400).json({ message: "ID de cotización inválido" });
    }

    const updatedQuote = await prisma.$transaction(async (tx) => {
      // Bloquea la cotización para no cruzarse con una conversión simultánea.
      await tx.$queryRaw`SELECT "id" FROM "Quote" WHERE "id" = ${quoteId} FOR UPDATE`;
      const quote = await tx.quote.findUnique({
        where: { id: quoteId },
        select: {
          status: true,
          validUntil: true,
          client: { select: { acuerdoFirmado: true } },
          request: { select: { id: true } },
        },
      });
      if (!quote) {
        const error = new Error("Cotización no encontrada");
        error.statusCode = 404;
        throw error;
      }
      // Bloquea la solicitud y vuelve a leer su estado antes de decidir.
      const request = quote.request ? await lockRequest(tx, quote.request.id) : null;
      const requestWaiting = request?.status === "EN_ESPERA";
      assertStatusChange({
        requestWaiting,
        from: quote.status,
        to: status,
        acuerdoFirmado: quote.client.acuerdoFirmado,
        validUntil: quote.validUntil,
        hasRequest: Boolean(quote.request),
      });
      if (requestWaiting && status === "APPROVED") {
        await releaseWaitingRequest(tx, request.id, req.user?.sub ?? "system");
        // La solicitud ya existe, así que la cotización queda como convertida.
        return tx.quote.update({ where: { id: quoteId }, data: { status: "CONVERTED" } });
      }
      return tx.quote.update({ where: { id: quoteId }, data: { status } });
    });

    res.json(updatedQuote);
  } catch (error) {
    next(error);
  }
}

async function putQuote(req, res, next) {
  try {
    const body = createQuoteSchema.parse(req.body);
    const updated = await updateQuote(req.params.id, { ...body, userId: req.user?.sub ?? null });
    res.json(updated);
  } catch (e) {
    next(e);
  }
}

async function removeQuote(req, res, next) {
  try {
    const deleted = await deleteDraftQuote(req.params.id);
    res.json({ message: `Cotización ${deleted.quoteNumber} borrada`, ...deleted });
  } catch (e) {
    next(e);
  }
}

module.exports = { postQuote, getQuote, getQuotes, convertQuote, updateQuoteStatus, putQuote, removeQuote };
