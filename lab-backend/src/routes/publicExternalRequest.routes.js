const express = require('express');
const { rateLimit } = require('express-rate-limit');
const controller = require('../controllers/externalRequest.controller');

const router = express.Router();
const submissionLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { ok: false, message: 'Se alcanzó el límite de envíos. Inténtalo nuevamente más tarde.' },
});

router.get('/catalog', controller.getPublicCatalog);
router.post(
  '/',
  express.json({ limit: '32kb' }),
  controller.honeypot,
  submissionLimit,
  controller.postPublicSubmission,
);

router.use((error, _req, res, next) => {
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ ok: false, message: 'El formulario supera el tamaño permitido.' });
  }
  if (error instanceof SyntaxError && Object.hasOwn(error, 'body')) {
    return res.status(400).json({ ok: false, message: 'El contenido del formulario no es válido.' });
  }
  return next(error);
});

module.exports = router;
