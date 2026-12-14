// Un cliente desactivado se conserva, pero no admite cotizaciones ni solicitudes nuevas.
function assertActiveClient(client) {
  if (client.isActive !== false) return;
  const error = new Error('Este cliente está desactivado. Elige un cliente activo.');
  error.statusCode = 409;
  throw error;
}

module.exports = { assertActiveClient };
