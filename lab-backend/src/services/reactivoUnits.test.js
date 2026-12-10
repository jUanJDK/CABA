const test = require('node:test');
const assert = require('node:assert/strict');
const {
  addDecimals,
  compareDecimals,
  convertQuantity,
  normalizeDecimal,
  parseScaled,
  formatScaled,
  subtractDecimals,
} = require('./reactivoUnits');

test('convierte cantidades de volumen exactamente a la unidad base', () => {
  assert.equal(convertQuantity('250', 'MILILITROS', 'LITROS'), '0.25');
  assert.equal(convertQuantity('500', 'MILILITROS', 'LITROS'), '0.5');
  assert.equal(convertQuantity('100', 'MILILITROS', 'LITROS'), '0.1');
});

test('convierte masa sin errores de coma flotante', () => {
  assert.equal(convertQuantity('1.25', 'KILOGRAMOS', 'GRAMOS'), '1250');
  assert.equal(convertQuantity('250', 'MILIGRAMOS', 'GRAMOS'), '0.25');
  assert.equal(convertQuantity('0.25', 'GRAMOS', 'MILIGRAMOS'), '250');
});

test('rechaza mezclas entre masa, volumen y unidad', () => {
  assert.throws(() => convertQuantity('1', 'KILOGRAMOS', 'LITROS'), /No se pueden mezclar/);
  assert.throws(() => convertQuantity('1', 'UNIDAD', 'GRAMOS'), /No se pueden mezclar/);
});

test('Unidad solo acepta cantidades enteras', () => {
  assert.equal(convertQuantity('12', 'UNIDAD', 'UNIDAD'), '12');
  assert.throws(() => convertQuantity('1.5', 'UNIDAD', 'UNIDAD'), /deben ser enteras/);
});

test('suma y resta exactas evitan los residuos típicos de Number', () => {
  assert.equal(addDecimals('0.1', '0.2'), '0.3');
  assert.equal(addDecimals('0', convertQuantity('500', 'MILILITROS', 'LITROS')), '0.5');
  assert.equal(subtractDecimals('0.5', convertQuantity('100', 'MILILITROS', 'LITROS')), '0.4');
  assert.equal(subtractDecimals('0.4', '0.1'), '0.3');
  assert.equal(compareDecimals('0.3', '0.300000000000000000000000000001'), -1);
});

test('rechaza precisión que no cabe sin redondeo', () => {
  assert.throws(() => normalizeDecimal('0.1234567890123456789012345678901'), /hasta 30 decimales/);
  assert.throws(() => convertQuantity(`0.${'0'.repeat(29)}1`, 'MICROLITROS', 'LITROS'), /excede la precisión decimal permitida/);
});

test('formato escalado conserva todos los 30 decimales admitidos', () => {
  assert.equal(formatScaled(parseScaled('0.000000000000000000000000000001')), '0.000000000000000000000000000001');
});

test('no acepta cantidades IEEE-754 ni valores que exceden NUMERIC(65,30)', () => {
  assert.throws(() => normalizeDecimal(0.1), /Cantidad decimal no válida/);
  assert.throws(() => normalizeDecimal('100000000000000000000000000000000000'), /máximo de 35 dígitos enteros/);
});
