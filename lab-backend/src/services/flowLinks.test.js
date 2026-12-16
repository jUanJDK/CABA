const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSubmissionAllows, assertRequestQuotable } = require('./flowLinks');

const approved = { reviewStatus: 'APPROVED', clientId: 'c1', requestId: null, quoteId: null };

test('un envío aprobado con cliente puede cotizarse o registrar su muestra', () => {
  assert.doesNotThrow(() => assertSubmissionAllows('quote', approved, 'c1'));
  assert.doesNotThrow(() => assertSubmissionAllows('request', approved, 'c1'));
});

test('un envío sin aprobar, sin cliente o con otro cliente no avanza', () => {
  assert.throws(() => assertSubmissionAllows('quote', { ...approved, reviewStatus: 'REJECTED' }, 'c1'), /aprobado/);
  assert.throws(() => assertSubmissionAllows('quote', { ...approved, clientId: null }, 'c1'), /cliente/);
  assert.throws(() => assertSubmissionAllows('request', approved, 'c2'), /no coincide/);
});

test('un envío no genera dos solicitudes ni dos cotizaciones', () => {
  for (const action of ['quote', 'request']) {
    assert.throws(() => assertSubmissionAllows(action, { ...approved, requestId: 1 }, 'c1'), /solicitud/);
    assert.throws(() => assertSubmissionAllows(action, { ...approved, quoteId: 1 }, 'c1'), /cotización/);
  }
});

test('solo se cotiza una solicitud en espera y sin cotización', () => {
  const waiting = { status: 'EN_ESPERA', clientId: 'c1', quoteId: null };
  assert.doesNotThrow(() => assertRequestQuotable(waiting, 'c1'));
  assert.throws(() => assertRequestQuotable({ ...waiting, status: 'OPEN' }, 'c1'), /en espera/);
  assert.throws(() => assertRequestQuotable({ ...waiting, quoteId: 3 }, 'c1'), /ya tiene/);
  assert.throws(() => assertRequestQuotable(waiting, 'c2'), /no coincide/);
});
