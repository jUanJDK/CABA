const CANTONS = require('../data/ecuador.json');

const OUTSIDE = 'Fuera de Ecuador';
const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

// strict: el formulario público exige una provincia de la lista. En las pantallas
// internas se admiten textos antiguos, pero no un cantón de otra provincia.
function locationError(province, canton, { strict = false } = {}) {
  if (!normalize(province) || normalize(province) === normalize(OUTSIDE)) return null;
  const found = Object.keys(CANTONS).find((name) => normalize(name) === normalize(province));
  if (!found) return strict ? 'Elige una provincia de la lista' : null;
  return CANTONS[found].some((name) => normalize(name) === normalize(canton))
    ? null : `El cantón no pertenece a ${found}`;
}

module.exports = { OUTSIDE, locationError };
