const { prisma } = require("../src/db/prisma");
const catalog = require("./data/service-catalog.json");

async function main() {
  if (catalog.length !== 90) {
    throw new Error(`El catálogo debe tener 90 filas; contiene ${catalog.length}.`);
  }

  const codes = catalog.map((service) => service.code);
  if (new Set(codes).size !== codes.length) {
    throw new Error("El catálogo contiene códigos repetidos.");
  }

  const existing = await prisma.service.findMany({
    where: { code: { in: codes } },
    select: { code: true, name: true },
  });
  const byCode = new Map(existing.map((service) => [service.code, service]));
  const conflicts = catalog.filter((service) => {
    const current = byCode.get(service.code);
    return current && current.name !== service.name;
  });
  if (conflicts.length) {
    throw new Error(`Hay códigos ya usados por otro nombre; no se importó nada: ${conflicts.map((row) => `${row.code} (${byCode.get(row.code).name})`).join(", ")}`);
  }

  await prisma.$transaction(async (tx) => {
    for (const service of catalog) {
      const data = {
        area: service.area,
        name: service.name,
        priceExternal: service.priceExternal,
        priceStudent: service.priceStudent,
        isActive: service.isActive,
      };
      await tx.service.upsert({
        where: { code: service.code },
        create: { ...data, code: service.code },
        update: data,
      });
    }
  });

  const imported = await prisma.service.count({ where: { code: { in: codes } } });
  if (imported !== 90) throw new Error(`Se esperaban 90 análisis importados; se encontraron ${imported}.`);
  console.log(`Catálogo importado: ${imported} análisis. No se eliminó ningún servicio.`);
}

main()
  .catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
