const { prisma } = require('../db/prisma');

async function requireSampleServiceAccess(req, res, next) {
  try {
    const sampleService = await prisma.sampleService.findUnique({
      where: { id: req.params.id },
      select: { id: true, sampleId: true, assignedToId: true, status: true },
    });

    if (!sampleService) {
      return res.status(404).json({ message: 'Análisis de muestra no encontrado' });
    }

    if (
      req.user?.role !== 'ADMIN' &&
      (req.user?.role !== 'ANALYST' || sampleService.assignedToId !== req.user.sub)
    ) {
      return res.status(403).json({ message: 'Solo puedes acceder a análisis que tienes asignados' });
    }

    req.sampleServiceAccess = sampleService;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { requireSampleServiceAccess };
