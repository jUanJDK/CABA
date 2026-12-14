// Una muestra está en Producción solo si tiene uno de estos estados. Es una lista
// explícita: cualquier otro estado (EN_ESPERA o uno futuro) queda fuera por defecto.
const RELEASED_SAMPLE_STATUSES = ['EN_COLA', 'EN_PROCESO', 'LISTO_PARA_INFORME', 'TERMINADO'];
const RELEASED_REQUEST_STATUSES = ['OPEN', 'IN_PROGRESS', 'READY_REPORT', 'DONE', 'CANCELLED'];

const isReleased = (status) => RELEASED_SAMPLE_STATUSES.includes(status);

function assertReleased(status) {
  if (isReleased(status)) return;
  const error = new Error('La muestra no está liberada a Producción: está en espera de que el cliente acepte la cotización.');
  error.statusCode = 409;
  throw error;
}

module.exports = { RELEASED_SAMPLE_STATUSES, RELEASED_REQUEST_STATUSES, isReleased, assertReleased };
