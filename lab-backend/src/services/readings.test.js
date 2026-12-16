const test = require('node:test');
const assert = require('node:assert/strict');
const { parseReadings, cleanUnit } = require('./readings');

test('parseReadings admite número, texto o ambos y completa las 3 casillas', () => {
  const r = parseReadings(JSON.stringify({ dry: [{ n: '0,5', t: 'Negativo' }, { t: '< 0,01' }] }));
  assert.deepEqual(r.dry, [{ n: '0.5', t: 'Negativo' }, { n: null, t: '< 0,01' }, null]);
  assert.deepEqual(r.wet, [null, null, null]);
});

test('parseReadings rechaza datos no válidos', () => {
  assert.throws(() => parseReadings({ dry: [] }), /al menos una lectura/);
  assert.throws(() => parseReadings({ dry: [{ n: 'abc' }] }), /no es un número/);
  assert.throws(() => parseReadings({ dry: [{ n: 1 }, {}, {}, {}] }), /hasta 3/);
});

test('cleanUnit quita «base seca» si la escriben a mano', () => {
  assert.equal(cleanUnit('% base seca'), '%');
  assert.equal(cleanUnit('% en base húmeda'), '%');
  assert.equal(cleanUnit('mg/L'), 'mg/L');
});
