const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const { authMiddleware } = require('./middlewares/auth.middleware');
const { uploadAccessMiddleware } = require('./middlewares/uploadAccess.middleware');

function requireUploadSessionHeader(req, res, next) {
  if (!req.headers.authorization?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Inicia sesión para consultar este archivo' });
  }
  return next();
}

// Crear carpetas necesarias al arrancar
const uploadDirs = [
  '../uploads/equipos',
  '../uploads/acuerdos',
  '../uploads/templates',
  '../uploads/evidencias',
];
uploadDirs.forEach(dir => {
  const fullPath = path.join(__dirname, dir);
  if (!fs.existsSync(fullPath)) fs.mkdirSync(fullPath, { recursive: true });
});

const authRoutes = require("./routes/auth.routes");
const clientRoutes = require("./routes/client.routes");
const serviceRoutes = require("./routes/service.routes");
const quoteRoutes = require("./routes/quote.routes");
const requestRoutes = require("./routes/request.routes");
const sampleRoutes = require("./routes/sample.routes");
const sampleServiceRoutes = require("./routes/sampleService.routes");
const settingsRoutes = require("./routes/settings.routes");
const reactivoRoutes = require("./routes/reactivo.routes");
const razonRoutes = require("./routes/razon.routes");
const equipoRoutes = require("./routes/equipo.routes");
const userRoutes = require("./routes/user.routes");
const notificationRoutes = require("./routes/notification.routes");
const documentoRoutes = require("./routes/documento.routes");
const mensajeRoutes = require("./routes/mensaje.routes");
const reportRoutes = require("./routes/report.routes");
const categoriaReactivoRoutes = require('./routes/categoriaReactivo.routes');
const acuerdoRoutes = require('./routes/acuerdo.routes');
const publicExternalRequestRoutes = require('./routes/publicExternalRequest.routes');
const adminExternalRequestRoutes = require('./routes/adminExternalRequest.routes');


const { errorMiddleware } = require("./middlewares/error.middleware");

const app = express();

const trustProxyHops = process.env.TRUST_PROXY_HOPS || '0';
if (!/^\d+$/.test(trustProxyHops) || Number(trustProxyHops) > 10) {
  throw new Error('TRUST_PROXY_HOPS debe ser un entero entre 0 y 10');
}
app.set('trust proxy', Number(trustProxyHops) || false);

const corsOptions = {
  origin: [
    'http://localhost:5173',
    'http://192.168.18.150',
    'https://lab-frotend.vercel.app',
    'https://lab-frotend-n9mzqtyg7-janerson-s-projects.vercel.app',
    'https://caba-livid.vercel.app',
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));
// Este router debe preceder al parser global para imponer un límite propio al formulario externo.
app.use('/public/requests', publicExternalRequestRoutes);
app.use('/public', require('./routes/public.routes'));
app.use(express.json());

app.use(
  "/uploads",
  requireUploadSessionHeader,
  authMiddleware,
  uploadAccessMiddleware,
  express.static(path.join(__dirname, "../uploads")),
);
app.get("/health", (req, res) => res.json({ ok: true }));

app.use("/auth", authRoutes);
app.use("/clients", clientRoutes);
app.use("/services", serviceRoutes);
app.use("/quotes", quoteRoutes);
app.use("/requests", requestRoutes);
app.use("/samples", sampleRoutes);
app.use("/", sampleServiceRoutes);
app.use("/quotes", quoteRoutes);
app.use("/settings", settingsRoutes);
app.use('/categorias-reactivo', categoriaReactivoRoutes);
app.use("/reactivos", reactivoRoutes);
app.use("/razones", razonRoutes);
app.use("/equipos", equipoRoutes);
app.use("/users", userRoutes);
app.use("/notifications", notificationRoutes);
app.use("/documentos", documentoRoutes);
app.use("/mensajes", mensajeRoutes);
app.use("/reports", reportRoutes);
app.use('/acuerdos', acuerdoRoutes);
app.use('/admin/external-requests', adminExternalRequestRoutes);

app.use(errorMiddleware);

module.exports = { app };
