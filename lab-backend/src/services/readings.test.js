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
  assert.throws(() => parseReadings({ dry: Array.from({ length: 11 }, () => ({ n: 1 })) }), /hasta 10/);
});

test('cleanUnit quita «base seca» si la escriben a mano', () => {
  assert.equal(cleanUnit('% base seca'), '%');
  assert.equal(cleanUnit('% en base húmeda'), '%');
  assert.equal(cleanUnit('mg/L'), 'mg/L');
});

test('parseReadings admite más de 3 repeticiones y guarda al menos 3 casillas', () => {
  const six = parseReadings({ dry: Array.from({ length: 6 }, (_, i) => ({ n: String(i + 1) })) });
  assert.equal(six.dry.length, 6);
  assert.equal(six.dry[5].n, '6');
  assert.equal(parseReadings({ dry: [{ n: '1' }] }).dry.length, 3);
});

test('parseReadings guarda «menor que» y positivo/negativo como texto, y dos columnas de 10 repeticiones', () => {
  const r = parseReadings({ dry: [{ n: '', t: '< 0,01' }, { n: '', t: 'Negativo' }], wet: Array.from({ length: 10 }, () => ({ n: '1,5', t: '' })) });
  assert.deepEqual(r.dry.slice(0, 2), [{ n: null, t: '< 0,01' }, { n: null, t: 'Negativo' }]);
  assert.equal(r.wet.length, 10);
  assert.equal(r.wet[9].n, '1.5');
});
