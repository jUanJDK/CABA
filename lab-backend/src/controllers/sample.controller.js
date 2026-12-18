const { prisma } = require("../db/prisma");
const { z } = require('zod');
const { listSamplesByStatus, getSampleById, getKanbanSamples } = require("../services/request.service");
const {listSampleServices, updateSampleServiceStatus, asignarAnalista} = require("../services/sampleService.service");
const { setNoReactivesUsed } = require('../services/sampleService.service');
const { RELEASED_SAMPLE_STATUSES, assertReleased } = require('../services/sampleVisibility');
const { trackingKey } = require('../services/trackingKey');
const { saveResultVersion, listResultVersions, reviewResultVersion } = require('../services/resultVersion.service');
const { upload } = require("../middlewares/upload.middleware");


async function getSamples(req, res, next) {
  try {
    const status = req.query.status;
    const data = await listSamplesByStatus(status);
    res.json(data);
  } catch (e) { next(e); }
}

async function getSample(req, res, next) {
  try {
    const isAnalyst = req.user?.role === 'ANALYST';
    const data = await getSampleById(req.params.id, isAnalyst);
    if (!data) return res.status(404).json({ message: "Muestra no encontrada" });
    if (req.user?.role === 'ANALYST') {
      const assigned = await prisma.sampleService.count({
        where: { sampleId: data.id, assignedToId: req.user.sub },
      });
      if (!assigned) return res.status(403).json({ message: 'Solo puedes consultar muestras con análisis asignados a ti' });
    }
    if (isAnalyst) {
      return res.json({
        ...data,
        requestNumber: data.request?.requestNumber,
        clientName: data.request?.client?.name,
        trackingKey: trackingKey(data.sampleCode),
      });
    }
    res.json({ ...data, trackingKey: trackingKey(data.sampleCode) });
  } catch (e) { next(e); }
}

async function getSampleServices(req, res, next) {
  try {
    const { id } = req.params;
    if (req.user?.role === 'ANALYST') {
      const assigned = await prisma.sampleService.count({
        where: { sampleId: Number.parseInt(id, 10), assignedToId: req.user.sub },
      });
      if (!assigned) return res.status(403).json({ message: 'No tienes análisis asignados a esta muestra' });
    }
    const services = await listSampleServices(
      id,
      req.user?.role === 'ANALYST' ? req.user.sub : null,
    );
    res.json(services);
  } catch (e) {
    next(e);
  }
}

async function updateServiceStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['PENDING', 'RUNNING', 'DONE'].includes(status)) {
      return res.status(400).json({ message: 'Estado de análisis no válido' });
    }
    if (req.user?.role === 'ANALYST') {
      const current = req.sampleServiceAccess;
      if (!['PENDING', 'RUNNING'].includes(status) ||
          !((current.status === 'PENDING' && status === 'RUNNING') || (current.status === 'RUNNING' && status === 'PENDING'))) {
        return res.status(403).json({ message: 'Solo puedes iniciar un análisis pendiente o pausar uno en proceso' });
      }
    }
    const updated = await updateSampleServiceStatus(id, status, req.user?.sub);
    res.json(updated);
  } catch (e) {
    next(e);
  }
}

async function patchNoReactivesUsed(req, res, next) {
  try {
    const parsed = z.object({ noReactivesUsed: z.boolean() }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: 'Indica si este análisis no usó reactivos.' });
    const { assignedToId } = req.sampleServiceAccess;
    if (assignedToId && assignedToId !== req.user?.sub) {
      return res.status(403).json({ message: 'Solo el analista asignado responde sobre los reactivos de este análisis.' });
    }
    const updated = await setNoReactivesUsed(req.params.id, parsed.data.noReactivesUsed, req.user?.sub);
    res.json(updated);
  } catch (error) { next(error); }
}

// El formulario anterior fue reemplazado por las versiones de resultado.
async function postResult(req, res, next) {
  try {
    if (req.user?.role !== 'ANALYST') {
      return res.status(403).json({ message: 'El administrador revisa los resultados; solo el analista asignado los registra.' });
    }
    res.status(410).json({ message: 'Este formulario fue reemplazado. Actualiza la página para usar el nuevo «Registrar resultado».' });
  } catch (e) {
    next(e);
  }
}

function requireAnalystRole(req, res) {
  if (req.user?.role === 'ANALYST') return true;
  res.status(403).json({ message: 'El administrador revisa los resultados; solo el analista asignado los registra.' });
  return false;
}

async function postResultVersion(req, res, next) {
  try {
    if (!requireAnalystRole(req, res)) return;
    let payload;
    try {
      payload = JSON.parse(req.body?.payload || 'null');
    } catch {
      return res.status(400).json({ message: 'Los datos del resultado no son válidos.' });
    }
    const version = await saveResultVersion(req.params.id, payload, {
      userId: req.user.sub,
      submit: req.body?.submit === 'true' || req.body?.submit === true,
      files: req.files || [],
    });
    res.status(201).json(version);
  } catch (e) { next(e); }
}

async function getResultVersions(req, res, next) {
  try {
    res.json(await listResultVersions(req.params.id));
  } catch (e) { next(e); }
}

async function postReview(req, res, next) {
  try {
    const version = await reviewResultVersion(req.params.id, {
      userId: req.user.sub,
      action: req.body?.action,
      comment: req.body?.comment,
    });
    res.json(version);
  } catch (e) { next(e); }
}

async function emitReport(req, res, next) {
  try {
    const sampleId = parseInt(req.params.id, 10);
    if (isNaN(sampleId)) {
      return res.status(400).json({ message: 'ID de muestra inválido' });
    }

    const userId = req.user?.sub ?? 'system';

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Sample" WHERE "id" = ${sampleId} FOR UPDATE`;
      const sample = await tx.sample.findUnique({
        where: { id: sampleId },
        select: { id: true, status: true, requestId: true }
      });

      if (!sample) {
        const e = new Error('Muestra no encontrada');
        e.statusCode = 404;
        throw e;
      }

      assertReleased(sample.status);

      if (sample.status !== 'LISTO_PARA_INFORME') {
        const e = new Error('La muestra debe estar en LISTO_PARA_INFORME para emitir informe');
        e.statusCode = 400;
        throw e;
      }

      await tx.$queryRaw`SELECT "id" FROM "SampleService" WHERE "sampleId" = ${sampleId} ORDER BY "id" FOR UPDATE`;

      const analyses = await tx.sampleService.findMany({
        where: { sampleId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          status: true,
          noReactivesUsed: true,
          reviewStatus: true,
          method: true,
          service: { select: { code: true, name: true, method: true } },
          movimientosReactivos: {
            where: { tipo: 'CONSUMO' },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (analyses.length === 0) {
        const e = new Error('No se puede emitir el informe: la muestra no tiene análisis asignados. Asigna al menos un análisis y complétalo.');
        e.statusCode = 400;
        throw e;
      }
      const blocked = analyses.flatMap((analysis) => {
        const label = `${analysis.service.code} — ${analysis.service.name}`;
        if (analysis.status !== 'DONE') {
          return [`${label}: está ${analysis.status}. Completa y guarda su resultado.`];
        }
        if (analysis.reviewStatus !== 'APROBADO') {
          return [`${label}: el administrador debe aprobar su resultado antes de emitir el informe.`];
        }
        if (!analysis.noReactivesUsed && analysis.movimientosReactivos.length === 0) {
          return [`${label}: no tiene consumo de reactivos. El analista debe registrar el consumo o responder «No usé reactivos».`];
        }
        return [];
      });
      if (blocked.length) {
        const e = new Error(`No se puede emitir el informe. ${blocked.join(' ')}`);
        e.statusCode = 400;
        throw e;
      }

      // Los análisis sin método propio guardan el del servicio al emitir, para que el informe
      // emitido no cambie si luego se edita el servicio.
      for (const analysis of analyses) {
        if (!analysis.method && analysis.service.method) {
          await tx.sampleService.update({ where: { id: analysis.id }, data: { method: analysis.service.method } });
        }
      }

      const updated = await tx.sample.update({
        where: { id: sampleId },
        data: { status: 'TERMINADO' }
      });

      await tx.sampleStatusHistory.create({
        data: {
          sampleId,
          fromStatus: 'LISTO_PARA_INFORME',
          toStatus: 'TERMINADO',
          note: 'Informe emitido',
          changedBy: userId // 👈 usar la variable extraída
        }
      });

      const { recalculateRequestStatus } = require('../services/sampleStatus.recalc');
      await recalculateRequestStatus(tx, sample.requestId);

      return updated;
    });

    res.json(result);
  } catch (e) {
    next(e);
  }
}

async function getKanban(req, res, next) {
  try {
    const data = await getKanbanSamples();
    res.json(data);
  } catch (e) {
    next(e);
  }
}

async function assignAnalista(req, res, next) {
  try {
    const { id } = req.params;
    const { userId } = req.body;

    if (!userId) return res.status(400).json({ message: 'userId requerido' });

    const updated = await asignarAnalista(id, userId);
    res.json(updated);
  } catch (e) { next(e); }
}

async function getMyAnalyses(req, res, next) {
  try {
    const userId = req.user?.sub;
    const analyses = await prisma.sampleService.findMany({
      where: { assignedToId: userId, sample: { status: { in: RELEASED_SAMPLE_STATUSES } } },
      include: {
        service: { select: { id: true, code: true, area: true, name: true, method: true } },
        result: { include: { archivos: true } },
        resultVersions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          select: {
            id: true, versionNumber: true, state: true,
            events: { where: { action: 'DEVUELTO' }, orderBy: { createdAt: 'desc' }, take: 1 },
          },
        },
        sample: {
          select: {
            id: true,
            sampleCode: true,
            sampleName: true,
            status: true,
            receivedAt: true,
            request: {
              select: {
                requestNumber: true,
                client: { select: { name: true } },
              },
            },
          },
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(analyses);
  } catch (e) { next(e); }
}

module.exports = { getSamples, getSample, getSampleServices, updateServiceStatus, patchNoReactivesUsed, postResult, postResultVersion, getResultVersions, postReview, emitReport, getKanban, assignAnalista, getMyAnalyses };
