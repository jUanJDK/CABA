const { prisma } = require("../db/prisma");
const { recalcSampleStatusInTransaction } = require('./sampleStatus.recalc');
const { assertReleased, isReleased } = require('./sampleVisibility');
const { Prisma } = require('@prisma/client');
const { parseReadings, cleanUnit } = require('./readings');

function requestError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function lockMutableSampleService(tx, id) {
  const found = await tx.sampleService.findUnique({ where: { id }, select: { id: true, sampleId: true } });
  if (!found) throw requestError('Análisis de muestra no encontrado', 404);
  const sampleRows = await tx.$queryRaw`SELECT "id", "status" FROM "Sample" WHERE "id" = ${found.sampleId} FOR UPDATE`;
  const analysisRows = await tx.$queryRaw`SELECT "id" FROM "SampleService" WHERE "id" = ${id} FOR UPDATE`;
  if (!analysisRows.length) throw requestError('Análisis de muestra no encontrado', 404);
  assertReleased(sampleRows[0]?.status);
  if (sampleRows[0]?.status === 'TERMINADO') {
    throw requestError('La muestra está terminada; sus análisis y consumos ya no se pueden modificar.', 409);
  }
  return { ...found, sampleStatus: sampleRows[0]?.status };
}

async function lockMutableSample(tx, sampleId) {
  const rows = await tx.$queryRaw`SELECT "id", "status" FROM "Sample" WHERE "id" = ${sampleId} FOR UPDATE`;
  if (!rows.length) throw requestError('Muestra no encontrada', 404);
  assertReleased(rows[0].status);
  if (rows[0].status === 'TERMINADO') {
    throw requestError('La muestra está terminada; sus análisis ya no se pueden modificar.', 409);
  }
  return rows[0];
}

async function assignServicesToSample(sampleId, serviceIds) {
  const numericId =
    typeof sampleId === "string" ? parseInt(sampleId, 10) : sampleId;
  if (isNaN(numericId)) {
    const e = new Error("ID de muestra inválido");
    e.statusCode = 400;
    throw e;
  }
  return prisma.$transaction(async (tx) => {
    await lockMutableSample(tx, numericId);
    const services = await tx.service.findMany({
      where: { id: { in: serviceIds }, isActive: true }, select: { id: true },
    });
    if (services.length !== serviceIds.length) {
      throw requestError('Uno o más análisis no existen o están inactivos', 400);
    }

    for (const serviceId of serviceIds) {
      const existing = await tx.sampleService.count({ where: { sampleId: numericId, serviceId } });
      await tx.sampleService.create({
        data: { sampleId: numericId, serviceId, repeticion: existing + 1, status: 'PENDING' },
      });
    }

    return tx.sampleService.findMany({
      where: { sampleId: numericId },
      include: { service: true, result: { include: { archivos: true } } },
      orderBy: { createdAt: 'asc' },
    });
  });
}

async function listSampleServices(sampleId, assignedToId = null) {
  const numericId =
    typeof sampleId === "string" ? parseInt(sampleId, 10) : sampleId;
  if (isNaN(numericId)) {
    const e = new Error("ID de muestra inválido");
    e.statusCode = 400;
    throw e;
  }
  const sample = await prisma.sample.findUnique({ where: { id: numericId } });
  if (!sample || !isReleased(sample.status)) {
    const e = new Error("Muestra no encontrada");
    e.statusCode = 404;
    throw e;
  }
  return prisma.sampleService.findMany({
    where: { sampleId: numericId, ...(assignedToId ? { assignedToId } : {}) },
    include: {
      service: assignedToId
        ? { select: { id: true, code: true, area: true, name: true, method: true, parameterTemplates: { orderBy: { position: "asc" } } } }
        : { include: { parameterTemplates: { orderBy: { position: "asc" } } } },
      result: {
        include: { archivos: true },
      },
      resultVersions: {
        orderBy: { versionNumber: "desc" },
        include: {
          parameters: { orderBy: { position: "asc" }, include: { measurements: { orderBy: { repetition: "asc" } } } },
          files: { orderBy: { createdAt: "asc" } },
          events: { orderBy: { createdAt: "asc" } },
        },
      },
      movimientosReactivos: {
        include: { reactivo: true },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

async function updateSampleServiceStatus(id, status, changedByUserId) {
  return prisma.$transaction(async (tx) => {
    const locked = await lockMutableSampleService(tx, id);
    const existing = await tx.sampleService.findUnique({ where: { id } });
    if (status === "DONE") {
      throw requestError('Un análisis se termina enviando su resultado a revisión desde «Registrar resultado».', 400);
    }
    if (existing.reviewStatus === "POR_REVISAR" || existing.reviewStatus === "APROBADO") {
      throw requestError('Este análisis ya fue enviado a revisión. El administrador debe devolverlo antes de cambiar su estado.', 409);
    }
    const data = { status };
    if (status === "RUNNING" && !existing.startedAt) data.startedAt = new Date();
    if (status === "PENDING" || status === "RUNNING") data.finishedAt = null;
    if (status === "DONE") data.finishedAt = new Date();

    const updated = await tx.sampleService.update({
      where: { id },
      data,
      include: {
        service: true,
        result: { include: { archivos: true } },
        sample: true,
      },
    });
    const recalculated = await recalcSampleStatusInTransaction(tx, locked.sampleId, changedByUserId);
    return { ...updated, sample: recalculated?.sample || updated.sample };
  });
}

async function upsertResult(sampleServiceId, payload, userId, files = []) {
  return prisma.$transaction(async (tx) => {
    const ss = await lockMutableSampleService(tx, sampleServiceId);
    const second = payload.resultNumber2 != null && payload.resultNumber2 !== ""
      ? String(payload.resultNumber2)
      : null;
    if (second !== null) {
      const normalize = (value) => String(value || '').trim().toLowerCase();
      if (payload.resultNumber == null || payload.resultNumber === "") {
        throw requestError('Para registrar un segundo resultado primero ingresa el primero.', 400);
      }
      if (!normalize(payload.unit2) || normalize(payload.unit2) === normalize(payload.unit)) {
        throw requestError('El segundo resultado necesita una unidad distinta a la del primero.', 400);
      }
    }
    const data = {
      resultNumber2: second,
      unit2: second !== null ? payload.unit2.trim() : null,
      resultText: payload.resultText ?? null,
      resultNumber:
        payload.resultNumber != null && payload.resultNumber !== ""
          ? String(payload.resultNumber)
          : null,
      unit: payload.unit ?? null,
      isFinal: payload.isFinal === true || payload.isFinal === "true",
      observaciones: payload.observaciones ?? null,
      recordedBy: userId,
    };

    // Con lecturas, el primer valor se copia a los campos de siempre.
    data.readings = Prisma.DbNull;
    if (payload.readings) {
      const readings = parseReadings(payload.readings);
      if ([...readings.dry.slice(1), ...readings.wet.slice(1)].some(Boolean)) {
        const own = await tx.sampleService.findUnique({ where: { id: sampleServiceId }, select: { serviceId: true } });
        const repeated = await tx.sampleService.count({ where: { sampleId: ss.sampleId, serviceId: own.serviceId } });
        if (repeated > 1) {
          throw requestError('Este análisis ya está repetido en la muestra: registra una sola lectura en cada repetición.', 400);
        }
      }
      const first = readings.dry.find(Boolean);
      Object.assign(data, {
        readings, resultNumber: first.n, resultText: first.t,
        unit: cleanUnit(payload.unit) || null, resultNumber2: null, unit2: null,
      });
    }

    const result = await tx.result.upsert({
      where: { sampleServiceId },
      create: { sampleServiceId, ...data },
      update: { ...data, recordedAt: new Date() },
    });

    if (files.length > 0) {
      await tx.resultFile.createMany({
        data: files.map((f) => ({
          resultId: result.id,
          filename: f.originalname,
          path: `/uploads/evidencias/sample-${ss.sampleId}/${f.filename}`,
        })),
      });
    }

    await tx.sampleService.update({
      where: { id: sampleServiceId },
      data: { status: 'DONE', finishedAt: new Date() },
    });
    await recalcSampleStatusInTransaction(tx, ss.sampleId, userId);

    return tx.result.findUnique({ where: { id: result.id }, include: { archivos: true } });
  });
}

async function setNoReactivesUsed(sampleServiceId, value, changedByUserId) {
  return prisma.$transaction(async (tx) => {
    const locked = await lockMutableSampleService(tx, sampleServiceId);
    if (value) {
      const movementCount = await tx.movimientoReactivo.count({
        where: { sampleServiceId, tipo: 'CONSUMO' },
      });
      if (movementCount > 0) {
        throw requestError('No se puede marcar «Este análisis no usó reactivos» porque ya tiene consumos registrados.', 400);
      }
    }
    const updated = await tx.sampleService.update({
      where: { id: sampleServiceId },
      data: { noReactivesUsed: value },
      include: {
        service: true,
        movimientosReactivos: { where: { tipo: 'CONSUMO' }, select: { id: true } },
      },
    });
    const recalculated = await recalcSampleStatusInTransaction(tx, locked.sampleId, changedByUserId);
    return { ...updated, sampleStatus: recalculated?.sample?.status };
  });
}

async function asignarAnalista(sampleServiceId, userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, role: true },
  });

  if (!user) {
    const e = new Error("Usuario no encontrado");
    e.statusCode = 404;
    throw e;
  }

  if (user.role !== "ANALYST") {
    const e = new Error("Solo se pueden asignar analistas");
    e.statusCode = 400;
    throw e;
  }

  const sampleService = await prisma.sampleService.findUnique({
    where: { id: sampleServiceId },
    select: { sampleId: true },
  });
  if (!sampleService) throw requestError('Análisis de muestra no encontrado', 404);
  return prisma.$transaction(async (tx) => {
    await lockMutableSample(tx, sampleService.sampleId);
    await tx.$queryRaw`SELECT "id" FROM "SampleService" WHERE "id" = ${sampleServiceId} FOR UPDATE`;
    return tx.sampleService.update({
      where: { id: sampleServiceId },
      data: { assignedToId: user.id, assignedTo: user.fullName },
      include: { service: true, result: { include: { archivos: true } } },
    });
  });
}

module.exports = {
  lockMutableSampleService,
  assignServicesToSample,
  listSampleServices,
  updateSampleServiceStatus,
  upsertResult,
  setNoReactivesUsed,
  asignarAnalista,
};
