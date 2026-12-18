const { prisma } = require("../db/prisma");
const { DEFAULT_MAX_DISCOUNT_PERCENT } = require("../services/quoteTotals");

async function getLabInfo(req, res, next) {
  try {
    const responsible = await prisma.user.findFirst({
      where: { role: 'ADMIN', isActive: true },
      select: { fullName: true, email: true }
    });

    res.json({
      labName: 'Laboratorio CABA - FCZ UTM',
      responsible: responsible?.fullName || 'Responsable del Laboratorio',
      responsibleEmail: responsible?.email || ''
    });
  } catch (e) {
    next(e);
  }
}

async function getIva(req, res, next) {
  try {
    let config = await prisma.configuracionSistema.findUnique({
      where: { clave: 'iva_percent' }
    });

    // Si no existe, crearlo con 15% por defecto (IVA Ecuador 2024)
    if (!config) {
      config = await prisma.configuracionSistema.create({
        data: { clave: 'iva_percent', valor: '15' }
      });
    }

    res.json({ iva: parseFloat(config.valor) });
  } catch (e) {
    next(e);
  }
}

async function updateIva(req, res, next) {
  try {
    const { iva } = req.body;
    const ivaNum = parseFloat(iva);

    if (isNaN(ivaNum) || ivaNum < 0 || ivaNum > 100) {
      return res.status(400).json({ message: 'IVA inválido (0-100)' });
    }

    const config = await prisma.configuracionSistema.upsert({
      where: { clave: 'iva_percent' },
      update: { valor: String(ivaNum) },
      create: { clave: 'iva_percent', valor: String(ivaNum) }
    });

    res.json({ iva: parseFloat(config.valor) });
  } catch (e) {
    next(e);
  }
}

const DISCOUNT_KEY = 'descuento_max_percent';

// Tope de descuento permitido en una cotización (en %). Por defecto 30.
async function getDescuentoMax(req, res, next) {
  try {
    const config = await prisma.configuracionSistema.findUnique({ where: { clave: DISCOUNT_KEY } });
    res.json({ maxPercent: config ? parseFloat(config.valor) : DEFAULT_MAX_DISCOUNT_PERCENT });
  } catch (e) {
    next(e);
  }
}

async function updateDescuentoMax(req, res, next) {
  try {
    const value = Number(req.body?.maxPercent);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      return res.status(400).json({ message: 'El máximo de descuento debe estar entre 0 y 100.' });
    }
    const config = await prisma.configuracionSistema.upsert({
      where: { clave: DISCOUNT_KEY },
      update: { valor: String(value) },
      create: { clave: DISCOUNT_KEY, valor: String(value) },
    });
    res.json({ maxPercent: parseFloat(config.valor) });
  } catch (e) {
    next(e);
  }
}

module.exports = { getLabInfo, getIva, updateIva, getDescuentoMax, updateDescuentoMax };
