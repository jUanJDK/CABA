// Las fechas de los documentos, con el reloj del servidor en hora de Ecuador.
process.env.TZ = 'America/Guayaquil';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ecuadorDay } = require('./ecuadorDay');
const { dateForDocument } = require('./requestDocument.service');
const { formatDate } = require('./resultsReport.service');

const day = new Date('2026-12-01T00:00:00.000Z'); // así llega una fecha sin hora

test('solicitud e informe no retroceden un día', () => {
  assert.equal(new Date('2026-12-01T12:00:00Z').getTimezoneOffset(), 300);
  assert.equal(dateForDocument(day), '01/12/2026');
  assert.equal(formatDate(day), '01/12/2026');
});

test('un momento de la noche pertenece al día de Ecuador', () => {
  const night = new Date('2026-12-02T03:30:00.000Z');
  assert.equal(formatDate(night), '01/12/2026');
  assert.equal(ecuadorDay(night), '2026-12-01');
});
