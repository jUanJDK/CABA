const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { prisma } = require('../db/prisma');
const { isReleased } = require('../services/sampleVisibility');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    // La ruta recibe el ID del análisis asignado; la evidencia se guarda bajo el ID real de la muestra.
    prisma.sampleService.findUnique({
      where: { id: req.params.id },
      select: { sampleId: true, sample: { select: { status: true } } },
    }).then((sampleService) => {
      if (!sampleService) return cb(new Error('Análisis de muestra no encontrado'));
      if (!isReleased(sampleService.sample.status)) {
        return cb(Object.assign(new Error('La muestra no está liberada a Producción; no se pueden añadir archivos.'), { statusCode: 409 }));
      }
      if (sampleService.sample.status === 'TERMINADO') {
        return cb(new Error('La muestra está terminada; no se pueden añadir archivos.'));
      }
      const uploadDir = path.join(__dirname, "../../uploads/evidencias", `sample-${sampleService.sampleId}`);
      fs.mkdirSync(uploadDir, { recursive: true });
      return cb(null, uploadDir);
    }).catch(cb);
  },
  filename: (req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname);
    const nameWithoutExt = path.basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9]/g, '_')
      .substring(0, 30);
    cb(null, `${nameWithoutExt}-${unique}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const allowed = [".xlsx", ".xls", ".csv", ".pdf", ".png", ".jpg", ".jpeg"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error("Tipo de archivo no permitido"), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

module.exports = { upload };
