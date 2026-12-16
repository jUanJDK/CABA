const test = require('node:test');
const assert = require('node:assert/strict');
const { identificationError, deliveryIdError } = require('./identificationCheck');
const { locationError } = require('./location');

test('cédula, RUC y pasaporte', () => {
  assert.equal(identificationError('1710034065'), null);
  assert.equal(identificationError('1710034065001'), null);
  assert.ok(identificationError('1710034064'));
  assert.ok(identificationError('abc'));
  assert.ok(identificationError('AB123456'));
  assert.equal(identificationError('AB123456', 'PASAPORTE'), null);
  assert.equal(deliveryIdError(''), null);
  assert.ok(deliveryIdError('0000000000'));
});

test('el cantón debe ser de la provincia', () => {
  assert.equal(locationError('Manabí', 'Chone', { strict: true }), null);
  assert.equal(locationError('manabi', 'chone'), null);
  assert.ok(locationError('Guayas', 'Chone'));
  assert.ok(locationError('Chone', 'Manabí', { strict: true }));
  assert.equal(locationError('Chone', 'Manabí'), null);
  assert.equal(locationError('Fuera de Ecuador', 'Lima', { strict: true }), null);
});

test('la lista del servidor y la de la pantalla son iguales', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
  assert.equal(read('../data/ecuador.json'), read('../../../lab-frontend/src/lib/ecuador.json'));
});
