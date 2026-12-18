const { prisma } = require('../db/prisma');

const ADMIN_ONLY_FOLDERS = new Set(['equipos', 'acuerdos', 'templates']);

async function uploadAccessMiddleware(req, res, next) {
  try {
    const parts = req.path.split('/').filter(Boolean);
    const [folder, parent, filename, extra] = parts;

    if (!folder || extra) return res.status(404).json({ message: 'Archivo no encontrado' });

    if (ADMIN_ONLY_FOLDERS.has(folder)) {
      if (req.user?.role !== 'ADMIN') {
        return res.status(403).json({ message: 'Solo ADMIN puede consultar estos archivos' });
      }
      if (!filename && !parent) return res.status(404).json({ message: 'Archivo no encontrado' });
      return next();
    }

    if (folder !== 'evidencias' || !parent || !filename) {
      return res.status(404).json({ message: 'Archivo no encontrado' });
    }

    const filePath = `/uploads/${parts.join('/')}`;
    const file = await prisma.resultFile.findFirst({
      where: { path: filePath },
      include: {
        result: {
          include: {
            sampleService: { select: { assignedToId: true } },
          },
        },
      },
    });

    // Las evidencias de los resultados por versión se guardan en otra tabla.
    let assignedToId = file?.result?.sampleService?.assignedToId;
    if (!file) {
      const versionFile = prisma.resultVersionFile
        ? await prisma.resultVersionFile.findFirst({
            where: { path: filePath },
            include: { version: { include: { sampleService: { select: { assignedToId: true } } } } },
          })
        : null;
      if (!versionFile) return res.status(404).json({ message: 'Archivo no encontrado' });
      assignedToId = versionFile.version?.sampleService?.assignedToId;
    }

    if (req.user?.role !== 'ADMIN' && assignedToId !== req.user?.sub) {
      return res.status(403).json({ message: 'No tienes permiso para consultar esta evidencia' });
    }

    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { uploadAccessMiddleware };
