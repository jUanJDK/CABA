// Reglas contra identificaciones repetidas. El valor se guarda tal como se escribe;
// la normalización solo se usa para comparar.
function normalizeIdentification(value) {
  return String(value ?? '').replace(/[\s.-]/g, '').toUpperCase();
}

// RUC de persona natural: 13 dígitos terminados en 001, cuyos 10 primeros son la cédula.
function isCedulaRucPair(a, b) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return /^\d{10}$/.test(short) && /^\d{10}001$/.test(long) && long.startsWith(short);
}

// Clasifica los demás clientes frente a la identificación que se quiere guardar.
function matchIdentification(value, others) {
  const target = normalizeIdentification(value);
  let duplicate = null;
  const related = [];
  for (const other of others) {
    const current = normalizeIdentification(other.cedula);
    if (!current) continue;
    if (current === target) duplicate ??= other;
    else if (isCedulaRucPair(target, current)) related.push(other);
  }
  return { duplicate, related };
}

// Solo se revisa al crear o cuando la identificación cambia de verdad.
function identificationChanged(previous, next) {
  return next !== undefined && normalizeIdentification(previous) !== normalizeIdentification(next);
}

module.exports = { normalizeIdentification, matchIdentification, identificationChanged };
