const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeIdentification, matchIdentification, identificationChanged } = require('./clientIdentification');

const others = [
  { id: '1', name: 'Persona', cedula: '130-000000.1' },
  { id: '2', name: 'Extranjera', cedula: 'ab 12345' },
  { id: '3', name: 'Antiguo', cedula: null },
];

test('ignora espacios, mayúsculas, guiones y puntos', () => {
  assert.equal(normalizeIdentification(' ab-12.3 45 '), 'AB12345');
  assert.equal(matchIdentification('1300000001', others).duplicate.id, '1');
  assert.equal(matchIdentification('AB-12345', others).duplicate.id, '2');
  assert.equal(matchIdentification('1300000002', others).duplicate, null);
});

test('el RUC de persona natural solo avisa, en ambos sentidos', () => {
  const asRuc = matchIdentification('1300000001001', others);
  assert.equal(asRuc.duplicate, null);
  assert.deepEqual(asRuc.related.map((c) => c.id), ['1']);
  const asCedula = matchIdentification('1300000001', [{ id: '9', cedula: '1300000001001' }]);
  assert.equal(asCedula.duplicate, null);
  assert.equal(asCedula.related.length, 1);
});

test('no relaciona otros sufijos ni identificaciones con letras', () => {
  assert.equal(matchIdentification('1300000001002', others).related.length, 0);
  assert.equal(matchIdentification('AB12345001', others).related.length, 0);
});

test('solo cuenta como cambio si la identificación normalizada es distinta', () => {
  assert.equal(identificationChanged('130-000000.1', '1300000001'), false);
  assert.equal(identificationChanged('1300000001', undefined), false);
  assert.equal(identificationChanged(null, '1300000001'), true);
});
