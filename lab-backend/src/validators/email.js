const { z } = require("zod");

// Correo de un usuario: sin espacios, en minúsculas y con formato válido.
// «Juan@Lab.com » y «juan@lab.com» son el mismo correo.
const emailSchema = z.string().trim().toLowerCase().max(254).email();

// Devuelve el correo normalizado o lanza un error 400 con un mensaje claro.
function normalizeEmail(value) {
  const parsed = emailSchema.safeParse(typeof value === "string" ? value : "");
  if (!parsed.success) {
    const error = new Error("Escribe un correo válido, por ejemplo nombre@dominio.com");
    error.statusCode = 400;
    throw error;
  }
  return parsed.data;
}

module.exports = { emailSchema, normalizeEmail };
