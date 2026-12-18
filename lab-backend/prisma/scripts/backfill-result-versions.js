// Copia los resultados anteriores (tabla Result) al formato por versiones y fija el estado de revisión.
//
//   node prisma/scripts/backfill-result-versions.js           → MODO PRUEBA: solo cuenta, no escribe nada
//   node prisma/scripts/backfill-result-versions.js --apply   → escribe, en una sola transacción
//
// Requisitos: la migración 20261218120000_result_versions_review ya aplicada y `npx prisma generate` hecho.
// Es repetible: los análisis que ya tienen versiones se omiten. No borra ni modifica Result ni ResultFile.
//
// Reglas:
//   - Resultado de una muestra TERMINADA → versión 1 «Aprobado» (ya salió en un informe emitido).
//   - Resultado de una muestra abierta con el análisis terminado → versión 1 «Por revisar».
//   - Las filas de ResultFile se copian a ResultVersionFile (misma ruta en disco).
//   - No se inventan métodos ni unidades: el método es el que ya tenía el análisis (si lo tenía).
const { prisma, pool } = require('../../src/db/prisma');
const { legacyParameters } = require('../../src/services/reportTables');

const APPLY = process.argv.includes('--apply');

async function main() {
  if (!prisma.resultVersion) {
    throw new Error('El cliente de Prisma no conoce las tablas nuevas. Aplica la migración y ejecuta `npx prisma generate`.');
  }
  const analyses = await prisma.sampleService.findMany({
    where: { result: { isNot: null }, resultVersions: { none: {} } },
    include: {
      service: { select: { name: true } },
      sample: { select: { sampleCode: true, status: true } },
      result: { include: { archivos: true } },
    },
    orderBy: { id: 'asc' },
  });
  const withoutResult = await prisma.sampleService.count({
    where: { status: 'DONE', result: null, resultVersions: { none: {} } },
  });

  const plan = analyses.map((analysis) => {
    const finished = analysis.sample.status === 'TERMINADO';
    const parameters = legacyParameters(analysis);
    return { analysis, finished, parameters, state: finished ? 'APROBADO' : 'POR_REVISAR' };
  });

  const empty = plan.filter((p) => !p.parameters.length);
  console.log(`Análisis con resultado antiguo y sin versión: ${plan.length}`);
  console.log(`  → Aprobado (muestra terminada): ${plan.filter((p) => p.finished).length}`);
  console.log(`  → Por revisar (muestra abierta): ${plan.filter((p) => !p.finished).length}`);
  console.log(`  Sin valores legibles (se copian solo con su estado, sin parámetros): ${empty.length}`);
  console.log(`Análisis terminados sin ningún resultado guardado (no se tocan): ${withoutResult}`);
  for (const p of empty) console.log(`  - ${p.analysis.sample.sampleCode} · ${p.analysis.service.name}`);

  if (!APPLY) {
    console.log('\nMODO PRUEBA: no se escribió nada. Para aplicar: --apply');
    return;
  }

  await prisma.$transaction(async (tx) => {
    for (const { analysis, parameters, state } of plan) {
      const { result } = analysis;
      await tx.resultVersion.create({
        data: {
          sampleServiceId: analysis.id,
          versionNumber: 1,
          state,
          method: analysis.method || null,
          analysisDate: result.recordedAt,
          observations: result.observaciones || null,
          createdById: result.recordedBy,
          submittedAt: result.recordedAt,
          parameters: {
            create: parameters.map((p, index) => ({
              position: index + 1,
              name: p.name,
              kind: p.kind,
              unit: p.unit || null,
              basis: p.basis || null,
              finalMode: 'PROMEDIO',
              measurements: {
                create: p.measurements.map((m) => ({
                  repetition: m.repetition,
                  valueNumber: m.valueNumber,
                  valueText: m.valueText,
                  lessThan: m.lessThan === true,
                })),
              },
            })),
          },
          files: { create: result.archivos.map((f) => ({ filename: f.filename, path: f.path, createdAt: f.createdAt })) },
          events: { create: [{ action: 'ENVIADO', byUserId: result.recordedBy, comment: 'Copiado de un resultado anterior a las versiones.' }] },
        },
      });
      await tx.sampleService.update({ where: { id: analysis.id }, data: { reviewStatus: state } });
    }
  });
  console.log(`\nListo: ${plan.length} análisis copiados.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
