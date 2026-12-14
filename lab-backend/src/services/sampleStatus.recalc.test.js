const test = require('node:test');
const assert = require('node:assert/strict');
const {
  COUNTED_SAMPLE_STATUSES,
  computeSampleStatusFromAnalyses,
  recalculateRequestStatus,
} = require('./sampleStatus.recalc');

test('recalcula el estado de la muestra cuando un análisis avanza o retrocede', () => {
  assert.equal(computeSampleStatusFromAnalyses(['PENDING', 'PENDING']), 'EN_COLA');
  assert.equal(computeSampleStatusFromAnalyses(['RUNNING', 'PENDING']), 'EN_PROCESO');
  assert.equal(computeSampleStatusFromAnalyses(['DONE', 'PENDING']), 'EN_PROCESO');
  assert.equal(computeSampleStatusFromAnalyses(['DONE', 'DONE']), 'LISTO_PARA_INFORME');
  assert.equal(computeSampleStatusFromAnalyses([]), null);
});

test('solo estados activos y terminados cuentan para cerrar una solicitud', () => {
  assert.deepEqual(COUNTED_SAMPLE_STATUSES, [
    'EN_COLA',
    'EN_PROCESO',
    'LISTO_PARA_INFORME',
    'TERMINADO',
  ]);
});

// Simula la base para comprobar cuándo se cierra una solicitud.
function fakeTx(requestStatus, sampleStatuses) {
  const updates = [];
  return {
    updates,
    request: {
      findUnique: async () => ({ id: 1, status: requestStatus }),
      update: async ({ data }) => { updates.push(data.status); return { id: 1, ...data }; },
    },
    sample: {
      findMany: async ({ where }) => sampleStatuses
        .filter((status) => where.status.in.includes(status)).map((status) => ({ status })),
    },
  };
}

test('una solicitud solo termina con al menos una muestra que cuenta y todas terminadas', async () => {
  for (const samples of [[], ['EN_ESPERA'], ['EN_ESPERA', 'EN_ESPERA']]) {
    const tx = fakeTx('EN_ESPERA', samples);
    await recalculateRequestStatus(tx, 1);
    assert.deepEqual(tx.updates, [], `sin muestras que cuenten: ${samples}`);
  }
  const done = fakeTx('OPEN', ['TERMINADO', 'EN_ESPERA']);
  await recalculateRequestStatus(done, 1);
  assert.deepEqual(done.updates, ['DONE']);
  const open = fakeTx('OPEN', ['TERMINADO', 'EN_COLA']);
  await recalculateRequestStatus(open, 1);
  assert.equal(open.updates.includes('DONE'), false);
});
