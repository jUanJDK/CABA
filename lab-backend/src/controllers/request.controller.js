const { prisma } = require("../db/prisma");
const { createDirectRequestSchema } = require("../validators/request.schema");
const {
  createDirectRequest,
  listRequests,
  getSamplesByRequestId,
  getQuoteDraft,
} = require("../services/request.service");
const { generateRequestPdf } = require("../services/requestDocument.service");
const { generateResultsReport, checkResultsReport } = require("../services/resultsReport.service");
const { requestedFormat, sendDocument } = require("../services/documentFormat");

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
    const format = requestedFormat(req);
    const { buffer, requestNumber } = await generateRequestPdf(req.params.id, { format });
    sendDocument(res, buffer, `solicitud-${requestNumber}`, format);
  } catch (e) {
    next(e);
  }
}

async function getRequestReport(req, res, next) {
  try {
    const format = requestedFormat(req);
    const preview = req.query.vista === '1';
    const { buffer, requestNumber, versionNumber } = await generateResultsReport(req.params.id, {
      format, userId: req.user?.sub, preview,
    });
    if (preview) return sendDocument(res, buffer, `vista-previa-${requestNumber}`, format, { inline: true });
    sendDocument(res, buffer, `informe-${requestNumber}-v${versionNumber}`, format);
  } catch (e) {
    next(e);
  }
}

// Qué impide generar el informe y qué conviene revisar. No crea ningún documento.
async function getRequestReportCheck(req, res, next) {
  try {
    res.json(await checkResultsReport(req.params.id));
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
  getRequestReport,
  getRequestReportCheck,
  postDirectRequest,
  getRequests,
  getRequestById,
  getRequestSamples,
  getRequestPdf,
};
