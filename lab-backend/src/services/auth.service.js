const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { prisma } = require("../db/prisma");
const { emailSchema } = require("../validators/email");

async function loginService(email, password) {
  // El correo no distingue mayúsculas ni espacios sobrantes.
  const normalized = emailSchema.safeParse(email);
  const user = normalized.success
    ? await prisma.user.findFirst({ where: { email: { equals: normalized.data, mode: "insensitive" } } })
    : null;

  if (!user || !user.isActive) {
    const err = new Error("Credenciales inválidas");
    err.statusCode = 401;
    throw err;
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const err = new Error("Credenciales inválidas");
    err.statusCode = 401;
    throw err;
  }

  const token = jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
  );

  return {
    token,
    user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role },
  };
}

async function meService(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, email: true, role: true, isActive: true },
  });

  if (!user) {
    const err = new Error("Usuario no encontrado");
    err.statusCode = 404;
    throw err;
  }

  return user;
}

module.exports = { loginService, meService, prisma };
