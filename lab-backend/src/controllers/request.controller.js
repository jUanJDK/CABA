const { prisma } = require("../db/prisma");
const { createDirectRequestSchema } = require("../validators/request.schema");
const {
  createDirectRequest,
  listRequests,
  getSamplesByRequestId,
  getQuoteDraft,
} = require("../services/request.service");
const { generateRequestPdf } = require("../services/requestDocument.service");

async function postDirectRequest(req, res, next) {
  const parsed = createDirectRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Datos de solicitud inválidos",
      issues: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  try {
    const created = await createDirectRequest(parsed.data, req.user?.sub);
    res.status(201).json(created);
  } catch (e) {
    next(e);
  }
}

async function getRequests(req, res, next) {
  try {
    const q = req.query.q?.trim();
    const take = req.query.take ? Number(req.query.take) : 20;
    const data = await listRequests({ q, take });
    res.json(data);
  } catch (e) {
    next(e);
  }
}

async function getRequestById(req, res, next) {
  try {
    const { id } = req.params;
    const request = await prisma.request.findUnique({
      where: { id: parseInt(id) },
      include: { 
        client: true, 
        receptadoPor: { select: { id: true, fullName: true, email: true } },
        samples: {
          include: {
            services: { include: { service: { select: { id: true, name: true, code: true } } } },
          },
        },
        quote: true,
      },
    });
    if (!request) return res.status(404).json({ message: "Solicitud no encontrada" });
    
    res.json({
      ...request,
      client: request.client.name,
      quoteNumber: request.quote?.quoteNumber ?? null
    });
  } catch (e) {
    next(e);
  }
}

async function getRequestSamples(req, res, next) {
  try {
    const { id } = req.params;
    const samples = await getSamplesByRequestId(id);
    res.json(samples);
  } catch (e) {
    next(e);
  }
}

async function getRequestPdf(req, res, next) {
  try {
    const { buffer, requestNumber } = await generateRequestPdf(req.params.id);
    const filename = `solicitud-${requestNumber}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (e) {
    next(e);
  }
}

async function getRequestQuoteDraft(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "ID de solicitud inválido" });
  try {
    res.json(await getQuoteDraft(id));
  } catch (e) {
    next(e);
  }
}

module.exports = {
  getRequestQuoteDraft,
  postDirectRequest,
  getRequests,
  getRequestById,
  getRequestSamples,
  getRequestPdf,
};
