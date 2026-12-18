const test = require('node:test');
const assert = require('node:assert/strict');
const { computeTotals } = require('./quoteTotals');

const lines = [{ unit: 10, quantity: 2 }, { unit: 5.5, quantity: 2 }]; // subtotal 31

test('sin descuento calcula igual que antes: IVA sobre el subtotal', () => {
  const r = computeTotals({ lines, ivaPercent: 15 });
  assert.equal(r.subtotal, 31);
  assert.equal(r.discountAmount, 0);
  assert.equal(r.discount, null);
  assert.equal(r.ivaAmount, 4.65);
  assert.equal(r.total, 35.65);
});

test('porcentaje: el IVA se calcula sobre la base ya descontada', () => {
  const r = computeTotals({ lines, ivaPercent: 15, discount: { type: 'PERCENT', value: 10, reason: 'Cliente habitual' } });
  assert.equal(r.discountAmount, 3.1);
  assert.equal(r.base, 27.9);
  assert.equal(r.ivaAmount, 4.19); // 27.9 × 0.15 = 4.185
  assert.equal(r.total, 32.09);
});

test('monto fijo', () => {
  const r = computeTotals({ lines, ivaPercent: 0, discount: { type: 'AMOUNT', value: 5, reason: 'Convenio' } });
  assert.equal(r.discountAmount, 5);
  assert.equal(r.total, 26);
});

test('descuento en cero o vacío se ignora, sin pedir motivo', () => {
  for (const value of [0, '', null, '0']) {
    const r = computeTotals({ lines, discount: { type: 'PERCENT', value } });
    assert.equal(r.discount, null);
    assert.equal(r.total, 31);
  }
});

test('exige el motivo', () => {
  assert.throws(() => computeTotals({ lines, discount: { type: 'PERCENT', value: 5, reason: '  ' } }), /motivo/);
});

test('respeta el tope configurado, en porcentaje y en monto', () => {
  assert.throws(() => computeTotals({ lines, maxDiscountPercent: 30, discount: { type: 'PERCENT', value: 31, reason: 'x y z' } }), /máximo permitido/);
  assert.throws(() => computeTotals({ lines, maxDiscountPercent: 30, discount: { type: 'AMOUNT', value: 10, reason: 'x y z' } }), /máximo permitido/);
  assert.doesNotThrow(() => computeTotals({ lines, maxDiscountPercent: 30, discount: { type: 'PERCENT', value: 30, reason: 'x y z' } }));
});

test('un monto no puede superar el subtotal ni el 100 %', () => {
  assert.throws(() => computeTotals({ lines, maxDiscountPercent: 100, discount: { type: 'AMOUNT', value: 40, reason: 'x y z' } }), /mayor que el subtotal/);
  assert.throws(() => computeTotals({ lines, maxDiscountPercent: 100, discount: { type: 'PERCENT', value: 101, reason: 'x y z' } }), /100 %/);
});

test('tipo inválido, valor negativo y subtotal cero', () => {
  assert.throws(() => computeTotals({ lines, discount: { type: 'OTRO', value: 5, reason: 'x y z' } }), /porcentaje o un monto/);
  assert.throws(() => computeTotals({ lines, discount: { type: 'PERCENT', value: -5, reason: 'x y z' } }), /válido/);
  assert.throws(() => computeTotals({ lines: [{ unit: 0, quantity: 3 }], discount: { type: 'PERCENT', value: 5, reason: 'x y z' } }), /nada que descontar/);
});

test('100 % deja total en cero y el error lleva código 400', () => {
  const r = computeTotals({ lines, ivaPercent: 15, maxDiscountPercent: 100, discount: { type: 'PERCENT', value: 100, reason: 'Cortesía' } });
  assert.equal(r.total, 0);
  try { computeTotals({ lines, discount: { type: 'PERCENT', value: 99, reason: 'x y z' } }); } catch (e) { assert.equal(e.statusCode, 400); }
});
