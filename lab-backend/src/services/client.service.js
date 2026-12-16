const { identificationError: validationMessage } = require("./identificationCheck");
const { prisma } = require("../db/prisma");
const {
  normalizeIdentification,
  matchIdentification,
  identificationChanged,
} = require("./clientIdentification");

async function listClients(q) {
  const where = q
    ? { name: { contains: q, mode: "insensitive" } }
    : undefined;

  return prisma.client.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: {  quotes: true, requests: true }
      }
    }
  });
}

function identificationError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Rechaza repetidos y devuelve los avisos de posible RUC de persona natural.
async function checkIdentification(tx, cedula, excludeId) {
  const normalized = normalizeIdentification(cedula);
  if (!normalized) throw identificationError("La cédula, RUC o pasaporte es obligatorio", 400);

  // Evita que dos altas simultáneas guarden la misma identificación.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${normalized}))`;
  const others = await tx.client.findMany({
    where: { cedula: { not: null }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true, name: true, cedula: true },
  });
  const { duplicate, related } = matchIdentification(cedula, others);
  if (duplicate) {
    throw identificationError(`Esa identificación ya pertenece al cliente «${duplicate.name}».`, 409);
  }
  return related.map((other) =>
    `Posible RUC de persona natural: coincide con «${other.name}» (${other.cedula}). Revisa que no sea el mismo cliente.`);
}

// La identificación solo se valida cuando la escriben o la cambian.
function assertValidIdentification(value, type) {
  const message = validationMessage(value, type);
  if (message) throw identificationError(message, 400);
}

async function createClientInTx(tx, data) {
  const warnings = await checkIdentification(tx, data.cedula);
  const client = await tx.client.create({ data });
  return { ...client, warnings };
}

async function createClient({ tipoIdentificacion, ...data }) {
  assertValidIdentification(data.cedula, tipoIdentificacion);
  return prisma.$transaction((tx) => createClientInTx(tx, data));
}

async function updateClient(id, { tipoIdentificacion, ...data }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.client.findUnique({ where: { id }, select: { cedula: true } });
    if (!current) throw identificationError("Cliente no encontrado", 404);
    if (identificationChanged(current.cedula, data.cedula)) assertValidIdentification(data.cedula, tipoIdentificacion);
    // Los repetidos antiguos se pueden editar mientras no cambien su identificación.
    const warnings = identificationChanged(current.cedula, data.cedula)
      ? await checkIdentification(tx, data.cedula, id)
      : [];
    const client = await tx.client.update({ where: { id }, data });
    return { ...client, warnings };
  });
}

module.exports = { listClients, createClient, createClientInTx, updateClient };
