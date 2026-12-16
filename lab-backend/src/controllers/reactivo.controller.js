const { prisma } = require("../db/prisma");
const { assertReleased } = require('../services/sampleVisibility');
const {
  REACTIVO_UNITS,
  MAX_INPUT_DECIMALS,
  compareDecimals,
  convertQuantity,
  normalizeDecimal,
  parseScaled,
  formatScaled,
} = require("../services/reactivoUnits");

function validateStockMinimum(value, unit) {
  const normalized = normalizeDecimal(value ?? '0', { maxDecimals: MAX_INPUT_DECIMALS });
  if (compareDecimals(normalized, '0') < 0) throw new Error('El stock mínimo no puede ser negativo');
  if (unit === 'UNIDAD' && parseScaled(normalized) % (10n ** 30n) !== 0n) {
    throw new Error('El stock mínimo en Unidad debe ser entero');
  }
  return normalized;
}

function formatReactivoCode(sequence) {
  return `REAC-${sequence.toString().padStart(3, '0')}`;
}

// Listar reactivos
async function getReactivos(req, res, next) {
  try {
    const { q, categoria } = req.query;
    const where = {
      ...(req.user?.role === 'ANALYST' ? { isActive: true } : {}),
      ...(q ? { nombre: { contains: q, mode: "insensitive" } } : {}),
      ...(categoria ? { categoriaId: categoria } : {}),
    };

    const reactivos = await prisma.reactivo.findMany({
      where,
      orderBy: { nombre: "asc" },
      include: {
        categoria: true,
        _count: { select: { movimientos: true } }
      }
    });
    res.json(reactivos);
  } catch (e) { next(e); }
}

// Obtener un reactivo
async function getReactivo(req, res, next) {
  try {
    const reactivo = await prisma.reactivo.findUnique({
      where: { id: req.params.id },
      include: {
        movimientos: {
          orderBy: { createdAt: "desc" },
          take: 20
        }
      }
    });
    if (!reactivo) return res.status(404).json({ message: "Reactivo no encontrado" });
    res.json(reactivo);
  } catch (e) { next(e); }
}

// Crear reactivo
async function postReactivo(req, res, next) {
  try {
    const { nombre, categoriaId, unidad, stockMinimo } = req.body;

    if (typeof nombre !== 'string' || !nombre.trim() || !categoriaId || !unidad) {
      return res.status(400).json({ message: "Campos obligatorios faltantes" });
    }
    if (!REACTIVO_UNITS[unidad]) return res.status(400).json({ message: 'Unidad base no válida' });

    let minimum;
    try {
      minimum = validateStockMinimum(stockMinimo, unidad);
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }

    const reactivo = await prisma.$transaction(async (tx) => {
      const [counter] = await tx.$queryRaw`
        UPDATE "ReactivoCodigoCounter"
        SET "lastValue" = "lastValue" + 1
        WHERE "id" = 'singleton'
        RETURNING "lastValue"
      `;
      if (!counter) {
        const error = new Error('No está inicializado el contador de códigos de reactivos');
        error.statusCode = 503;
        throw error;
      }
      return tx.reactivo.create({
        data: {
          codigo: formatReactivoCode(counter.lastValue),
          nombre: nombre.trim(),
          categoriaId,
          unidad,
          stockMinimo: minimum,
          stockActual: '0',
        },
        include: { categoria: true },
      });
    });
    res.status(201).json(reactivo);
  } catch (e) {
    if (e.code === 'P2002') return res.status(400).json({ message: "El código ya existe" });
    next(e);
  }
}

// Actualizar reactivo
async function putReactivo(req, res, next) {
  try {
    const { nombre, categoriaId, unidad, stockMinimo, isActive } = req.body;
    const reactivo = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw`
        SELECT "id" FROM "Reactivo" WHERE "id" = ${req.params.id} FOR UPDATE
      `;
      if (!locked.length) {
        const error = new Error('Reactivo no encontrado');
        error.statusCode = 404;
        throw error;
      }

      const existing = await tx.reactivo.findUnique({ where: { id: req.params.id } });
      if (unidad != null && !REACTIVO_UNITS[unidad]) {
        const error = new Error('Unidad base no válida');
        error.statusCode = 400;
        throw error;
      }
      if (unidad && unidad !== existing.unidad) {
        const movementCount = await tx.movimientoReactivo.count({ where: { reactivoId: existing.id } });
        if (movementCount > 0 || compareDecimals(existing.stockActual, '0') !== 0) {
          const error = new Error('La unidad base no se puede cambiar después de registrar movimientos o stock');
          error.statusCode = 400;
          throw error;
        }
      }

      let minimum;
      try {
        minimum = stockMinimo != null
          ? validateStockMinimum(stockMinimo, unidad || existing.unidad)
          : undefined;
      } catch (error) {
        error.statusCode = 400;
        throw error;
      }

      return tx.reactivo.update({
        where: { id: existing.id },
        data: {
          ...(nombre !== undefined ? { nombre: typeof nombre === 'string' ? nombre.trim() : nombre } : {}),
          ...(categoriaId !== undefined ? { categoriaId } : {}),
          ...(unidad !== undefined ? { unidad } : {}),
          ...(minimum !== undefined ? { stockMinimo: minimum } : {}),
          ...(isActive != null ? { isActive } : {}),
          // Códigos históricos se mantienen exactamente como están.
        },
        include: { categoria: true },
      });
    });
    res.json(reactivo);
  } catch (e) { next(e); }
}

// Registrar movimiento (ingreso o consumo)
async function postMovimiento(req, res, next) {
  try {
    const { reactivoId, tipo, razonId, cantidad, unidad, sampleServiceId, observaciones } = req.body;
    const userId = req.user?.sub ?? 'system';

    if (!reactivoId || !tipo || !cantidad) {
      return res.status(400).json({ message: "Campos obligatorios faltantes" });
    }

    if (!['INGRESO', 'CONSUMO'].includes(tipo)) {
      return res.status(400).json({ message: 'Tipo de movimiento no válido' });
    }

    if (req.user?.role === 'ANALYST') {
      if (tipo !== 'CONSUMO') {
        return res.status(403).json({ message: 'ANALYST solo puede registrar consumos, no ingresos' });
      }
      if (!sampleServiceId) {
        return res.status(400).json({ message: 'Asocia el consumo a uno de tus análisis asignados' });
      }
      const assignedAnalysis = await prisma.sampleService.findUnique({
        where: { id: sampleServiceId },
        select: { id: true, assignedToId: true },
      });
      if (!assignedAnalysis) return res.status(404).json({ message: 'Análisis de muestra no encontrado' });
      if (assignedAnalysis.assignedToId !== userId) {
        return res.status(403).json({ message: 'Solo puedes registrar consumo para un análisis que tienes asignado' });
      }
    }

    let cantidadOriginal;
    try {
      cantidadOriginal = normalizeDecimal(cantidad, { maxDecimals: MAX_INPUT_DECIMALS });
      if (compareDecimals(cantidadOriginal, '0') <= 0) throw new Error('La cantidad debe ser mayor que cero');
    } catch (error) {
      return res.status(400).json({ message: error.message || 'Cantidad inválida' });
    }

    const movimiento = await prisma.$transaction(async (tx) => {
      if (tipo === 'CONSUMO' && sampleServiceId) {
        const foundAnalysis = await tx.sampleService.findUnique({
          where: { id: sampleServiceId }, select: { id: true, sampleId: true },
        });
        if (!foundAnalysis) {
          const error = new Error('Análisis de muestra no encontrado');
          error.statusCode = 404;
          throw error;
        }
        const sampleRows = await tx.$queryRaw`SELECT "id", "status" FROM "Sample" WHERE "id" = ${foundAnalysis.sampleId} FOR UPDATE`;
        const analysisRows = await tx.$queryRaw`SELECT "id", "noReactivesUsed", "assignedToId" FROM "SampleService" WHERE "id" = ${sampleServiceId} FOR UPDATE`;
        if (analysisRows[0]?.assignedToId && analysisRows[0].assignedToId !== userId) {
          const error = new Error('Solo el analista asignado registra los reactivos de este análisis.');
          error.statusCode = 403;
          throw error;
        }
        assertReleased(sampleRows[0]?.status);
        if (sampleRows[0]?.status === 'TERMINADO') {
          const error = new Error('La muestra está terminada; no se pueden registrar más consumos.');
          error.statusCode = 409;
          throw error;
        }
        if (analysisRows[0].noReactivesUsed) {
          const error = new Error('Este análisis está marcado como «no usó reactivos». Desmarca esa opción antes de registrar un consumo.');
          error.statusCode = 400;
          throw error;
        }
      }

      const locked = await tx.$queryRaw`
        SELECT "id" FROM "Reactivo" WHERE "id" = ${reactivoId} FOR UPDATE
      `;
      if (!locked.length) {
        const error = new Error('Reactivo no encontrado');
        error.statusCode = 404;
        throw error;
      }
      const reactivo = await tx.reactivo.findUnique({ where: { id: reactivoId } });
      const unidadMovimiento = unidad || reactivo.unidad;
      if (!REACTIVO_UNITS[unidadMovimiento]) {
        const error = new Error('Unidad de movimiento no válida');
        error.statusCode = 400;
        throw error;
      }

      let cantidadConvertida;
      try {
        cantidadConvertida = convertQuantity(cantidadOriginal, unidadMovimiento, reactivo.unidad);
      } catch (error) {
        error.statusCode = 400;
        throw error;
      }

      if (req.user?.role === 'ANALYST') {
        const assignedAnalysis = sampleServiceId
          ? await tx.sampleService.findUnique({ where: { id: sampleServiceId }, select: { assignedToId: true } })
          : null;
        if (!assignedAnalysis) {
          const error = new Error(sampleServiceId
            ? 'Análisis de muestra no encontrado'
            : 'Asocia el consumo a uno de tus análisis asignados');
          error.statusCode = sampleServiceId ? 404 : 400;
          throw error;
        }
        if (assignedAnalysis.assignedToId !== userId) {
          const error = new Error('Solo puedes registrar consumo para un análisis que tienes asignado');
          error.statusCode = 403;
          throw error;
        }
      }

      const stockActual = parseScaled(reactivo.stockActual);
      const cantidadBase = parseScaled(cantidadConvertida);
      const nuevoStockScaled = tipo === 'INGRESO'
        ? stockActual + cantidadBase
        : stockActual - cantidadBase;
      if (tipo === 'CONSUMO' && nuevoStockScaled < 0n) {
        const error = new Error('Stock insuficiente en la unidad base del reactivo');
        error.statusCode = 400;
        throw error;
      }

      await tx.reactivo.update({
        where: { id: reactivo.id },
        data: { stockActual: formatScaled(nuevoStockScaled) },
      });

      return tx.movimientoReactivo.create({
        data: {
          reactivoId,
          tipo,
          razonId: razonId || null,
          cantidad: cantidadConvertida,
          cantidadOriginal,
          unidadOriginal: unidadMovimiento,
          sampleServiceId: sampleServiceId || null,
          registradoPor: userId,
          observaciones: observaciones || null,
        },
        include: { reactivo: true, razon: true },
      });
    });

    res.status(201).json(movimiento);
  } catch (e) { next(e); }
}

// Obtener movimientos de un reactivo
async function getMovimientos(req, res, next) {
  try {
    const movimientos = await prisma.movimientoReactivo.findMany({
      where: { reactivoId: req.params.id },
      orderBy: { createdAt: "desc" },
      include: { reactivo: true }
    });
    res.json(movimientos);
  } catch (e) { next(e); }
}

module.exports = { getReactivos, getReactivo, postReactivo, putReactivo, postMovimiento, getMovimientos };
