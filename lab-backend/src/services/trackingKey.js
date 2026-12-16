const crypto = require('crypto');

// Clave del enlace QR: sin ella no se puede consultar una muestra cambiando el número.
// Si cambia el secreto, las etiquetas ya impresas dejan de funcionar.
function trackingKey(sampleCode) {
  const secret = process.env.TRACKING_SECRET || process.env.JWT_SECRET;
  return crypto.createHmac('sha256', secret).update(`seguimiento:${sampleCode}`).digest('base64url').slice(0, 16);
}

function isValidTrackingKey(sampleCode, key) {
  if (typeof key !== 'string') return false;
  const expected = Buffer.from(trackingKey(sampleCode));
  const received = Buffer.from(key);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

module.exports = { trackingKey, isValidTrackingKey };
