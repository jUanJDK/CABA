const router = require("express").Router();
const { rateLimit } = require("express-rate-limit");
const { login, me } = require("../controllers/auth.controller");
const { authMiddleware } = require("../middlewares/auth.middleware");

// Solo cuentan los intentos fallidos, para frenar la prueba de contraseñas.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Demasiados intentos fallidos. Espera 15 minutos e inténtalo otra vez." },
});

router.post("/login", loginLimiter, login);
router.get("/me", authMiddleware, me);

module.exports = router;
