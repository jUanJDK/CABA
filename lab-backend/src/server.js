require("dotenv").config();
// En producción no se arranca con un secreto de sesión débil.
if (process.env.NODE_ENV === "production" && (process.env.JWT_SECRET || "").length < 32) {
  throw new Error("JWT_SECRET debe tener al menos 32 caracteres en producción");
}

const { app } = require("./app");

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
