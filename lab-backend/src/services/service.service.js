const { prisma } = require("../db/prisma");
const { Prisma } = require("@prisma/client");

const MAX_CREATE_ATTEMPTS = 5;

function nextCodeForArea(services, area) {
  const matchingCodes = services
    .map(({ code }) => new RegExp(`^(\\d{3}) ${area}$`).exec(code))
    .filter(Boolean)
    .map((match) => Number(match[1]));
  const next = Math.max(0, ...matchingCodes) + 1;
  if (next > 999) {
    throw Object.assign(new Error(`No quedan códigos de tres dígitos disponibles para ${area}.`), { status: 409 });
  }
  return `${String(next).padStart(3, "0")} ${area}`;
}

async function listServices(q) {
  const where = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
        ],
      }
    : undefined;

  return prisma.service.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: { quoteItems: true, sampleLinks: true} 
      }
    }
  });
}

async function createService(data) {
  for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const servicesInArea = await tx.service.findMany({
          where: {
            OR: [
              { area: data.area },
              { code: { endsWith: ` ${data.area}` } },
            ],
          },
          select: { code: true },
        });
        const code = nextCodeForArea(servicesInArea, data.area);
        return tx.service.create({
          data: {
            area: data.area,
            code,
            name: data.name,
            method: data.method || null,
            priceExternal: String(data.priceExternal),
            priceStudent: String(data.priceStudent),
            isActive: data.isActive,
          },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const retryable = error.code === "P2034" || error.code === "P2002";
      if (!retryable || attempt === MAX_CREATE_ATTEMPTS - 1) throw error;
    }
  }
}

async function updateService(id, data) {
  const payload = { ...data };
  delete payload.code;
  if (payload.priceExternal != null) payload.priceExternal = String(payload.priceExternal);
  if (payload.priceStudent != null) payload.priceStudent = String(payload.priceStudent);

  return prisma.service.update({ where: { id }, data: payload });
}

module.exports = { listServices, createService, updateService };
