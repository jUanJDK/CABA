const { prisma } = require("../db/prisma");
const bcrypt = require("bcrypt");
const { normalizeEmail } = require("../validators/email");

// Crear usuario
async function createUser(req, res, next) {
  try {
    const { fullName, password, role } = req.body;

    if (!fullName || !req.body.email || !password) {
      return res.status(400).json({ message: "Nombre, email y contraseña son obligatorios" });
    }
    const email = normalizeEmail(req.body.email);

    // Sin distinguir mayúsculas: «Juan@lab.com» y «juan@lab.com» son el mismo correo.
    const exists = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
    if (exists) return res.status(400).json({ message: "El email ya está registrado" });

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        fullName,
        email,
        passwordHash,
        role: role || 'ANALYST',
        isActive: true
      },
      select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true }
    });

    res.status(201).json(user);
  } catch (e) { next(e); }
}

// Actualizar usuario
async function updateUser(req, res, next) {
  try {
    const { fullName, role, isActive } = req.body;
    const email = req.body.email ? normalizeEmail(req.body.email) : null;
    if (email) {
      const taken = await prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" }, NOT: { id: req.params.id } },
        select: { id: true },
      });
      if (taken) return res.status(400).json({ message: "El email ya está en uso" });
    }

    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        ...(fullName ? { fullName } : {}),
        ...(email ? { email } : {}),
        ...(role ? { role } : {}),
        ...(isActive != null ? { isActive } : {}),
      },
      select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true }
    });

    res.json(user);
  } catch (e) {
    if (e.code === 'P2002') return res.status(400).json({ message: "El email ya está en uso" });
    next(e);
  }
}

// Restablecer contraseña
async function resetPassword(req, res, next) {
  try {
    const { password } = req.body;
    if (!password || password.length < 6) {
      return res.status(400).json({ message: "La contraseña debe tener al menos 6 caracteres" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.update({
      where: { id: req.params.id },
      data: { passwordHash }
    });

    res.json({ message: "Contraseña actualizada correctamente" });
  } catch (e) { next(e); }
}

// Cambiar mi contraseña
async function changeMyPassword(req, res, next) {
  try {
    const userId = req.user?.sub;
    const { passwordActual, passwordNueva } = req.body;

    if (!passwordActual || !passwordNueva) {
      return res.status(400).json({ message: 'Contraseña actual y nueva son obligatorias' });
    }
    if (passwordNueva.length < 6) {
      return res.status(400).json({ message: 'La nueva contraseña debe tener al menos 6 caracteres' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ message: 'Usuario de la sesión no encontrado' });
    const ok = await bcrypt.compare(passwordActual, user.passwordHash);
    if (!ok) return res.status(400).json({ message: 'Contraseña actual incorrecta' });

    const hash = await bcrypt.hash(passwordNueva, 10);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash: hash } });

    res.json({ message: 'Contraseña actualizada correctamente' });
  } catch (e) { next(e); }
}

// Obtener analistas
async function getAnalistas(req, res, next) {
  try {
    const analistas = await prisma.user.findMany({
      where: { role: 'ANALYST', isActive: true },
      select: { id: true, fullName: true, email: true, role: true }
    });
    res.json(analistas);
  } catch (e) { next(e); }
}

// Obtener todos los usuarios
async function getUsers(req, res, next) {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, fullName: true, email: true, role: true, createdAt: true }
    });
    res.json(users);
  } catch (e) { next(e); }
}

module.exports = { createUser, updateUser, resetPassword, getAnalistas, getUsers, changeMyPassword };
