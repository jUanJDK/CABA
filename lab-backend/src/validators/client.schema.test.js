const test = require('node:test');
const assert = require('node:assert/strict');
const { createClientSchema, updateClientSchema } = require('./client.schema');

test('crear un cliente exige identificación', () => {
  assert.equal(createClientSchema.safeParse({ name: 'Cliente' }).success, false);
  assert.equal(createClientSchema.safeParse({ name: 'Cliente', cedula: '  ' }).success, false);
  assert.equal(createClientSchema.safeParse({ name: 'Cliente', cedula: ' AB123 ' }).data.cedula, 'AB123');
});

test('editar permite omitir la identificación, pero no vaciarla', () => {
  assert.equal(updateClientSchema.safeParse({ phone: '099' }).success, true);
  assert.equal(updateClientSchema.safeParse({ cedula: '' }).success, false);
  assert.equal(updateClientSchema.safeParse({ cedula: null }).success, false);
});
