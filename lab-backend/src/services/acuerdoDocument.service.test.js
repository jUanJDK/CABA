const test = require('node:test');
const assert = require('node:assert/strict');
const { fillBlanks, blankValues, EXPECTED_BLANKS } = require('./acuerdoDocument.service');

test('blankValues cubre todos los espacios del formato', () => {
  assert.equal(blankValues({}).length, EXPECTED_BLANKS);
});

test('fillBlanks rellena en orden, deja en blanco los null y escapa XML', () => {
  const xml = '<w:t>A ____ B ______</w:t><w:t>____</w:t>';
  const out = fillBlanks(xml, ['x&y', null, 'z']);
  assert.equal(out, '<w:t>A x&amp;y B ______</w:t><w:t>z</w:t>');
});

test('fillBlanks falla si la cantidad de espacios no coincide', () => {
  assert.throws(() => fillBlanks('<w:t>____</w:t>', ['a', 'b']), /espacios/);
});
