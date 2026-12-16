// Día (AAAA-MM-DD) en Ecuador, UTC-5 sin horario de verano.
const ecuadorDay = (date) => new Date(date.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

module.exports = { ecuadorDay };
