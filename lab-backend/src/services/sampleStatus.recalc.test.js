const test = require('node:test');
const assert = require('node:assert/strict');
const {
  COUNTED_SAMPLE_STATUSES,
  computeSampleStatusFromAnalyses,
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
