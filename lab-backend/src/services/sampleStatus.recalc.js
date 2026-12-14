const { RELEASED_SAMPLE_STATUSES, isReleased } = require("./sampleVisibility");
const { prisma } = require("../db/prisma");

// Función para determinar el estado de la muestra basado en los estados de sus análisis
function computeSampleStatusFromAnalyses(analysisStatuses) {
  if (analysisStatuses.length === 0) return null;

  const allDone = analysisStatuses.every((s) => s === "DONE");
  const hasRunning = analysisStatuses.some((s) => s === "RUNNING");
  const hasDone = analysisStatuses.some((s) => s === "DONE");

  if (allDone) return "LISTO_PARA_INFORME";
  if (hasRunning || hasDone) return "EN_PROCESO";
  return "EN_COLA";
}

// Para cerrar una solicitud solo cuentan las muestras liberadas a Producción;
// las que están en espera se ignoran.
const COUNTED_SAMPLE_STATUSES = RELEASED_SAMPLE_STATUSES;

async function recalculateRequestStatus(tx, requestId) {
  const request = await tx.request.findUnique({
    where: { id: requestId },
    select: { id: true, status: true },
  });
  if (!request || request.status === "CANCELLED") return request;

  const samples = await tx.sample.findMany({
    where: { requestId, status: { in: COUNTED_SAMPLE_STATUSES } },
    select: { status: true },
  });
  if (samples.length === 0) return request;

  let nextStatus;
  if (samples.every((sample) => sample.status === "TERMINADO")) {
    nextStatus = "DONE";
  } else if (samples.some((sample) => sample.status === "LISTO_PARA_INFORME")) {
    nextStatus = "READY_REPORT";
  } else if (samples.some((sample) => sample.status === "EN_PROCESO")) {
    nextStatus = "IN_PROGRESS";
  } else {
    nextStatus = "OPEN";
  }

  if (request.status === nextStatus) return request;
  return tx.request.update({ where: { id: requestId }, data: { status: nextStatus } });
}

// Recalcula el estado de una muestra y actualiza si es necesario
async function recalcSampleStatusInTransaction(tx, sampleId, changedByUserId) {
    const sample = await tx.sample.findUnique({
      where: { id: sampleId },
      select: { id: true, status: true, requestId: true },
    });
    if (!sample) return null;
    // Un recálculo nunca libera una muestra en espera.
    if (!isReleased(sample.status)) return { sample, changed: false };

    if (sample.status === "TERMINADO") return { sample, changed: false };

    const analyses = await tx.sampleService.findMany({
      where: { sampleId },
      select: { status: true },
    });

    const nextStatus = computeSampleStatusFromAnalyses(
      analyses.map((a) => a.status),
    );
    if (!nextStatus) return { sample, changed: false };
    if (nextStatus === sample.status) {
      await recalculateRequestStatus(tx, sample.requestId);
      return { sample, changed: false };
    }

    const updated = await tx.sample.update({
      where: { id: sampleId },
      data: { status: nextStatus },
    });

    // Historial (ajusta nombres de campos según tu modelo real)
    await tx.sampleStatusHistory.create({
      data: {
        sampleId,
        fromStatus: sample.status,
        toStatus: nextStatus,
        note: "Auto: estado recalculado por avance de análisis",
        changedBy: changedByUserId,
      },
    });

    await recalculateRequestStatus(tx, sample.requestId);

    return { sample: updated, changed: true };
}

async function recalcAndUpdateSampleStatus(sampleId, changedByUserId) {
  return prisma.$transaction((tx) =>
    recalcSampleStatusInTransaction(tx, sampleId, changedByUserId),
  );
}

module.exports = {
  COUNTED_SAMPLE_STATUSES,
  computeSampleStatusFromAnalyses,
  recalculateRequestStatus,
  recalcAndUpdateSampleStatus,
  recalcSampleStatusInTransaction,
};
