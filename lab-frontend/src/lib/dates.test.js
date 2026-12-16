/* global process */
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, parseDay, localDay } from './dates.js';

process.env.TZ = 'America/Guayaquil';

test('la prueba corre con la hora de Ecuador', () => {
  assert.equal(new Date('2026-12-01T12:00:00Z').getTimezoneOffset(), 300);
});

test('una fecha sin hora no retrocede un día', () => {
  assert.equal(formatDate('2026-12-01T00:00:00.000Z'), '01-12-2026');
  assert.equal(formatDate('2026-01-01'), '01-01-2026');
  assert.equal(localDay(parseDay('2026-12-01')), '2026-12-01');
  assert.equal(localDay(parseDay('2026-12-01T00:00:00.000Z')), '2026-12-01');
});

test('un momento con hora se muestra en hora local', () => {
  assert.match(formatDate('2026-12-02T03:30:00.000Z'), /^01-12-2026/);
  assert.match(formatDate('2027-01-10T17:00:00.000Z'), /^10-01-2027/);
  assert.equal(localDay(new Date('2026-12-02T03:30:00.000Z')), '2026-12-01');
  assert.equal(formatDate(null), 'N/A');
  assert.equal(parseDay(''), null);
});
