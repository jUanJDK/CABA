const test = require('node:test');
const assert = require('node:assert/strict');
process.env.TRACKING_SECRET = 'secreto-de-prueba';
const { trackingKey, isValidTrackingKey } = require('./trackingKey');

test('la clave del QR solo sirve para su propia muestra', () => {
  const key = trackingKey('UTM-LAB-2026-0001');
  assert.equal(key.length, 16);
  assert.ok(isValidTrackingKey('UTM-LAB-2026-0001', key));
  assert.ok(!isValidTrackingKey('UTM-LAB-2026-0002', key));
  assert.ok(!isValidTrackingKey('UTM-LAB-2026-0001', undefined));
  assert.ok(!isValidTrackingKey('UTM-LAB-2026-0001', ['x']));
});
