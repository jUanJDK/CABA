const test = require('node:test');
const assert = require('node:assert/strict');
const { isReleased, assertReleased } = require('./sampleVisibility');

test('solo los estados liberados están en Producción', () => {
  for (const status of ['EN_COLA', 'EN_PROCESO', 'LISTO_PARA_INFORME', 'TERMINADO']) assert.equal(isReleased(status), true);
  for (const status of ['EN_ESPERA', 'ESTADO_FUTURO', undefined]) assert.equal(isReleased(status), false);
  assert.throws(() => assertReleased('EN_ESPERA'), { statusCode: 409 });
});
