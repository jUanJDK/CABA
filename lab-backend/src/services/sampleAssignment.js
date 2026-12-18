// Resume quién tiene asignados los análisis de una muestra, para la tarjeta de Producción.
// level: NONE (ninguno asignado), PARTIAL (algunos) o ALL (todos).
function summarizeAssignment(analyses) {
  const total = analyses.length;
  if (total === 0) return null;
  const assigned = analyses.filter((a) => a.assignedToId);
  const names = [...new Set(assigned.map((a) => a.assignedUser?.fullName).filter(Boolean))];
  const level = assigned.length === 0 ? 'NONE' : assigned.length === total ? 'ALL' : 'PARTIAL';
  return { total, assigned: assigned.length, analysts: names, level };
}

module.exports = { summarizeAssignment };
