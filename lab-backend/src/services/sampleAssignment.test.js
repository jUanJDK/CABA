const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeAssignment } = require('./sampleAssignment');

const a = (id, name) => ({ assignedToId: id, assignedUser: id ? { fullName: name } : null });

test('sin análisis no hay resumen', () => {
  assert.equal(summarizeAssignment([]), null);
});

test('ningún análisis asignado', () => {
  assert.deepEqual(summarizeAssignment([a(null), a(null)]), { total: 2, assigned: 0, analysts: [], level: 'NONE' });
});

test('asignación parcial', () => {
  const r = summarizeAssignment([a('1', 'Ana'), a(null), a('1', 'Ana')]);
  assert.equal(r.level, 'PARTIAL');
  assert.equal(r.assigned, 2);
  assert.deepEqual(r.analysts, ['Ana']);
});

test('todos asignados, sin repetir nombres', () => {
  const r = summarizeAssignment([a('1', 'Ana'), a('2', 'Luis'), a('1', 'Ana')]);
  assert.equal(r.level, 'ALL');
  assert.deepEqual(r.analysts, ['Ana', 'Luis']);
});
