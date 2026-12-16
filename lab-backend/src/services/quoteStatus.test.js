const test = require('node:test');
const assert = require('node:assert/strict');
const { assertStatusChange, assertConvertible } = require('./quoteStatus');

const change = (from, to, extra = {}) => () =>
  assertStatusChange({ from, to, acuerdoFirmado: true, validUntil: null, hasRequest: false, ...extra });

test('permite los cambios de estado previstos', () => {
  for (const [from, to] of [
    ['DRAFT', 'SENT'], ['DRAFT', 'APPROVED'], ['DRAFT', 'CANCELLED'],
    ['SENT', 'APPROVED'], ['SENT', 'CANCELLED'], ['APPROVED', 'CANCELLED'],
  ]) assert.doesNotThrow(change(from, to), `${from} -> ${to}`);
});

test('rechaza retrocesos, reactivaciones y «Convertida» a mano', () => {
  assert.throws(change('APPROVED', 'DRAFT'), /no puede pasar/);
  assert.throws(change('CANCELLED', 'APPROVED'), /no puede pasar/);
  assert.throws(change('APPROVED', 'CONVERTED'), /al crear su solicitud/);
  assert.throws(change('DRAFT', 'OTRO'), { statusCode: 400 });
});

test('una cotización con solicitud no cambia de estado', () => {
  assert.throws(change('CONVERTED', 'CANCELLED', { hasRequest: true }), /ya tiene una solicitud/);
  assert.throws(change('APPROVED', 'CANCELLED', { hasRequest: true }), /ya tiene una solicitud/);
});

test('aceptar exige acuerdo firmado y cotización vigente', () => {
  assert.throws(change('DRAFT', 'APPROVED', { acuerdoFirmado: false }), /acuerdo de confidencialidad/);
  assert.throws(change('DRAFT', 'APPROVED', { validUntil: new Date(Date.now() - 1000) }), /vencida/);
  assert.doesNotThrow(change('DRAFT', 'APPROVED', { validUntil: new Date(Date.now() + 60000) }));
});

test('solo se convierte una cotización aceptada', () => {
  assert.doesNotThrow(() => assertConvertible('APPROVED'));
  for (const status of ['DRAFT', 'SENT', 'CANCELLED']) {
    assert.throws(() => assertConvertible(status), /aceptada/);
  }
  assert.throws(() => assertConvertible('CONVERTED'), /ya fue convertida/);
});

require('node:test')('una cotización de solicitud en espera puede enviarse y aceptarse, no anularse', () => {
  const assert = require('node:assert/strict');
  const { assertStatusChange } = require('./quoteStatus');
  const base = { from: 'DRAFT', acuerdoFirmado: true, hasRequest: true, requestWaiting: true };
  assert.doesNotThrow(() => assertStatusChange({ ...base, to: 'SENT' }));
  assert.doesNotThrow(() => assertStatusChange({ ...base, to: 'APPROVED' }));
  assert.throws(() => assertStatusChange({ ...base, to: 'CANCELLED' }), /ya tiene una solicitud/);
  assert.throws(() => assertStatusChange({ ...base, to: 'APPROVED', acuerdoFirmado: false }), /acuerdo/);
  assert.throws(() => assertStatusChange({ ...base, to: 'APPROVED', requestWaiting: false }), /ya tiene una solicitud/);
});
