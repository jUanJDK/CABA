const { z } = require('zod');
const { prisma } = require('../db/prisma');
const { createExternalRequestSchema, reviewExternalRequestSchema } = require('../validators/externalRequest.schema');
const {
  createExternalSubmission,
  getExternalSubmission,
  listExternalSubmissions,
  reviewExternalSubmission,
} = require('../services/externalRequest.service');
const { getSmtpConfiguration, notifyAdminOfExternalRequest } = require('../services/externalRequestEmail.service');

async function getPublicCatalog(_req, res, next) {
  try {
    const services = await prisma.service.findMany({
      where: { isActive: true },
      orderBy: [{ area: 'asc' }, { name: 'asc' }],
      select: { code: true, name: true, area: true },
    });
    res.json(services);
  } catch (error) { next(error); }
}

function honeypot(req, res, next) {
  if (typeof req.body?.website === 'string' && req.body.website.trim()) {
    return res.status(202).json({ ok: true });
  }
  return next();
}

async function postPublicSubmission(req, res, next) {
  const parsed = createExternalRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Revisa los datos del formulario.',
      issues: parsed.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }

  try {
    const submission = await createExternalSubmission(parsed.data);
    if (getSmtpConfiguration()) {
      try {
        await notifyAdminOfExternalRequest(submission);
      } catch (mailError) {
        // El guardado ya fue confirmado. Un fallo SMTP no cambia la respuesta al cliente.
        console.error('No se pudo enviar la notificación SMTP de solicitud externa:', mailError.code || 'SMTP_ERROR');
      }
    }
    return res.status(201).json({
      ok: true,
      reference: submission.reference,
      status: 'PENDING_REVIEW',
      message: 'Solicitud recibida. Quedó pendiente de revisión por el laboratorio.',
    });
  } catch (error) { return next(error); }
}

async function getAdminSubmissions(req, res, next) {
  try {
    const parsed = z.enum(['PENDING_REVIEW', 'APPROVED', 'OBSERVED', 'REJECTED']).optional().safeParse(req.query.status);
    if (!parsed.success) return res.status(400).json({ message: 'Estado de revisión no válido' });
    res.json(await listExternalSubmissions(parsed.data));
  } catch (error) { next(error); }
}

async function getAdminSubmission(req, res, next) {
  try {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: 'Identificador de envío no válido' });
    const submission = await getExternalSubmission(id.data);
    if (!submission) return res.status(404).json({ message: 'Envío externo no encontrado' });
    res.json(submission);
  } catch (error) { next(error); }
}

async function patchAdminReview(req, res, next) {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ message: 'Identificador de envío no válido' });
  const parsed = reviewExternalRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Revisa la decisión de ADMIN.',
      issues: parsed.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }
  try {
    res.json(await reviewExternalSubmission(id.data, parsed.data, req.user.sub));
  } catch (error) { next(error); }
}

module.exports = {
  getPublicCatalog,
  getAdminSubmission,
  getAdminSubmissions,
  honeypot,
  patchAdminReview,
  postPublicSubmission,
};
