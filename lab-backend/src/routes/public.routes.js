const router = require("express").Router();
const { rateLimit } = require("express-rate-limit");
const { getSamplePublic } = require("../controllers/public.controller");

// La página de seguimiento se actualiza cada 30 segundos; el límite deja margen.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false });

// Sin authMiddleware: acceso público con la clave del QR.
router.get("/samples/:sampleCode", limiter, getSamplePublic);

module.exports = router;
