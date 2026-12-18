// Resultados por versión: guardar (borrador o envío a revisión), consultar el historial y revisar.
const { prisma } = require('../db/prisma');
const { recalcSampleStatusInTransaction } = require('./sampleStatus.recalc');
const { lockMutableSampleService } = require('./sampleService.service');
const logic = require('./resultVersion.logic');

const VERSION_INCLUDE = {
  parameters: { orderBy: { position: 'asc' }, include: { measurements: { orderBy: { repetition: 'asc' } } } },
  files: { orderBy: { createdAt: 'asc' } },
  events: { orderBy: { createdAt: 'asc' } },
};

async function latestVersion(tx, sampleServiceId) {
  return tx.resultVersion.findFirst({
    where: { sampleServiceId },
    orderBy: { versionNumber: 'desc' },
    select: { id: true, state: true, versionNumber: true },
  });
}

// Guarda lo que envía el analista. Con `submit` pasa a «Por revisar»; si no, queda como borrador.
// Una versión devuelta no se edita: la corrección es una versión nueva y la anterior se conserva.
async function saveResultVersion(sampleServiceId, rawPayload, { userId, submit = false, files = [] }) {
  const data = logic.parsePayload(rawPayload, { submit });
  return prisma.$transaction(async (tx) => {
    const locked = await lockMutableSampleService(tx, sampleServiceId);
    const analysis = await tx.sampleService.findUnique({
      where: { id: sampleServiceId },
      select: { status: true, startedAt: true },
    });
    const latest = await latestVersion(tx, sampleServiceId);
    const plan = logic.planSave(latest?.state);
    const now = new Date();

    const versionData = {
      method: data.method,
      analysisDate: data.analysisDate,
      observations: data.observations,
      state: submit ? 'POR_REVISAR' : 'BORRADOR',
      submittedAt: submit ? now : null,
    };
    let versionId;
    if (plan === 'create') {
      const created = await tx.resultVersion.create({
        data: {
          ...versionData,
          sampleServiceId,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          createdById: userId,
        },
      });
      versionId = created.id;
    } else {
      await tx.resultParameter.deleteMany({ where: { versionId: latest.id } });
      await tx.resultVersion.update({ where: { id: latest.id }, data: versionData });
      versionId = latest.id;
    }

    for (const parameter of data.parameters) {
      const final = logic.computeFinal(parameter);
      await tx.resultParameter.create({
        data: {
          versionId,
          position: parameter.position,
          name: parameter.name,
          kind: parameter.kind,
          unit: parameter.unit,
          basis: parameter.basis,
          finalMode: parameter.finalMode,
          // En modo promedio se guarda el valor calculado; en manual, lo que escribió el analista.
          finalNumber: parameter.finalMode === 'MANUAL' ? parameter.finalNumber : final.number,
          finalText: parameter.finalMode === 'MANUAL' ? parameter.finalText : final.text,
          measurements: {
            create: parameter.measurements.map((m) => ({
              repetition: m.repetition, valueNumber: m.valueNumber, valueText: m.valueText, lessThan: m.lessThan,
            })),
          },
        },
      });
    }

    if (files.length) {
      await tx.resultVersionFile.createMany({
        data: files.map((f) => ({
          versionId,
          filename: f.originalname,
          path: `/uploads/evidencias/sample-${locked.sampleId}/${f.filename}`,
        })),
      });
    }

    if (submit) {
      await tx.resultVersion.updateMany({
        where: { sampleServiceId, id: { not: versionId }, state: 'DEVUELTO' },
        data: { state: 'REEMPLAZADO' },
      });
      await tx.resultReviewEvent.create({ data: { versionId, action: 'ENVIADO', byUserId: userId } });
      await tx.sampleService.update({
        where: { id: sampleServiceId },
        data: { status: 'DONE', finishedAt: now, startedAt: analysis.startedAt ?? now, reviewStatus: 'POR_REVISAR' },
      });
      // Resumen en el resultado de siempre, para las pantallas que lo leen.
      const [first] = data.parameters;
      const firstFinal = logic.computeFinal(first);
      const summary = {
        resultNumber: firstFinal.number,
        resultText: first.kind === 'CUALITATIVO' ? firstFinal.text : null,
        unit: first.unit,
        isFinal: true,
        observaciones: data.observations,
        recordedBy: userId,
      };
      await tx.result.upsert({
        where: { sampleServiceId },
        create: { sampleServiceId, ...summary },
        update: { ...summary, recordedAt: now },
      });
    } else if (analysis.status === 'PENDING') {
      await tx.sampleService.update({
        where: { id: sampleServiceId },
        data: { status: 'RUNNING', startedAt: analysis.startedAt ?? now },
      });
    }
    await recalcSampleStatusInTransaction(tx, locked.sampleId, userId);
    return tx.resultVersion.findUnique({ where: { id: versionId }, include: VERSION_INCLUDE });
  });
}

// Historial completo: la versión más reciente primero.
async function listResultVersions(sampleServiceId) {
  return prisma.resultVersion.findMany({
    where: { sampleServiceId },
    orderBy: { versionNumber: 'desc' },
    include: VERSION_INCLUDE,
  });
}

// El administrador aprueba, o devuelve al analista con un comentario obligatorio.
async function reviewResultVersion(sampleServiceId, { userId, action, comment }) {
  return prisma.$transaction(async (tx) => {
    const locked = await lockMutableSampleService(tx, sampleServiceId);
    const latest = await latestVersion(tx, sampleServiceId);
    if (!latest) throw logic.requestError('Este análisis todavía no tiene resultados enviados.', 409);
    const plan = logic.planReview(latest.state, action, comment);

    await tx.resultVersion.update({ where: { id: latest.id }, data: { state: plan.versionState } });
    await tx.resultReviewEvent.create({
      data: { versionId: latest.id, action, comment: plan.comment, byUserId: userId },
    });
    const data = { reviewStatus: plan.reviewStatus };
    if (action === 'DEVUELTO') Object.assign(data, { status: 'RUNNING', finishedAt: null });
    await tx.sampleService.update({ where: { id: sampleServiceId }, data });
    await recalcSampleStatusInTransaction(tx, locked.sampleId, userId);
    return tx.resultVersion.findUnique({ where: { id: latest.id }, include: VERSION_INCLUDE });
  });
}

module.exports = { saveResultVersion, listResultVersions, reviewResultVersion, VERSION_INCLUDE };
