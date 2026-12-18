const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parsePayload, computeFinal, planSave, planReview, standardDeviation, mean,
} = require('./resultVersion.logic');

const numeric = (extra = {}) => ({
  name: 'FDN', kind: 'NUMERICO', unit: '%', basis: 'SECA',
  measurements: [{ value: '77,0152' }, { value: '73,7622' }, { value: '75,7541' }], ...extra,
});
const payload = (parameters, extra = {}) => ({ method: 'AOAC 973.18', analysisDate: '2026-07-13', parameters, ...extra });

test('el promedio y la desviación de muestra reproducen el ejemplo del laboratorio', () => {
  const values = [77.0152, 73.7622, 75.7541];
  assert.equal(mean(values).toFixed(2), '75.51');
  assert.equal(standardDeviation(values).toFixed(2), '1.64');
});

test('un envío válido conserva lo escrito y numera las repeticiones', () => {
  const parsed = parsePayload(payload([numeric()]), { submit: true });
  const [p] = parsed.parameters;
  assert.equal(p.measurements.length, 3);
  assert.deepEqual(p.measurements.map((m) => m.repetition), [1, 2, 3]);
  assert.equal(p.measurements[0].valueText, '77,0152');
  assert.equal(p.measurements[0].valueNumber, 77.0152);
  assert.equal(parsed.method, 'AOAC 973.18');
  assert.equal(parsed.analysisDate.toISOString().slice(0, 10), '2026-07-13');
});

test('cada parámetro puede tener un número distinto de repeticiones', () => {
  const parsed = parsePayload(payload([
    numeric({ name: 'Humedad', basis: null, measurements: [{ value: '78,502' }, { value: '76,329' }, { value: '76,821' }] }),
    numeric({ name: 'Materia seca', basis: null, measurements: [{ value: '21,498' }, { value: '23,671' }] }),
  ]), { submit: true });
  assert.deepEqual(parsed.parameters.map((p) => p.measurements.length), [3, 2]);
});

test('rechaza valores que no son números, opciones inválidas y nombres repetidos', () => {
  assert.throws(() => parsePayload(payload([numeric({ measurements: [{ value: '12a' }] })])), /no es un número/);
  assert.throws(() => parsePayload(payload([{ name: 'Salmonella', kind: 'CUALITATIVO', measurements: [{ value: 'Quizás' }] }])), /opción válida/);
  assert.throws(() => parsePayload(payload([numeric(), numeric()])), /repetido/);
  assert.throws(() => parsePayload(payload([])), /al menos un parámetro/);
  assert.throws(() => parsePayload(payload([numeric({ name: '  ' })])), /nombre del parámetro/);
  assert.throws(() => parsePayload(payload([{ name: 'X', kind: 'CUALITATIVO', basis: 'SECA', measurements: [{ value: 'Ausencia' }] }])), /no lleva base/);
});

test('un borrador admite campos incompletos, pero enviar exige unidad, método y repeticiones completas', () => {
  const draft = { parameters: [numeric({ unit: '', measurements: [{ value: '' }, { value: '5' }] })] };
  assert.doesNotThrow(() => parsePayload(draft));
  assert.throws(() => parsePayload(payload([numeric({ unit: '' })]), { submit: true }), /elige la unidad/);
  assert.throws(() => parsePayload(payload([numeric({ measurements: [{ value: '' }, { value: '5' }] })]), { submit: true }), /completa todas las repeticiones/);
  assert.throws(() => parsePayload(payload([numeric()], { method: '' }), { submit: true }), /método de ensayo/);
});

test('una unidad no se exige en los cualitativos', () => {
  const parsed = parsePayload(payload([{ name: 'Salmonella', kind: 'CUALITATIVO', measurements: [{ value: 'Ausencia' }, { value: 'Ausencia' }] }]), { submit: true });
  assert.equal(parsed.parameters[0].unit, null);
});

test('la fecha debe ser válida', () => {
  assert.throws(() => parsePayload(payload([numeric()], { analysisDate: '13/07/2026' })), /fecha/);
});

test('promedio automático: se calcula con las repeticiones numéricas', () => {
  const [p] = parsePayload(payload([numeric()])).parameters;
  const final = computeFinal(p);
  assert.equal(final.pending, false);
  assert.equal(final.number.toFixed(2), '75.51');
});

test('un valor «menor que» no se promedia: el laboratorio debe definir el resultado', () => {
  const [p] = parsePayload(payload([numeric({ measurements: [{ value: '10', lessThan: true }, { value: '12' }] })])).parameters;
  assert.equal(computeFinal(p).pending, true);
});

test('resultado final manual: se respeta aunque haya «menor que»', () => {
  const [p] = parsePayload(payload([numeric({ measurements: [{ value: '10', lessThan: true }], finalMode: 'MANUAL', finalValue: '10' })])).parameters;
  const final = computeFinal(p);
  assert.equal(final.pending, false);
  assert.equal(final.number, 10);
});

test('cualitativo: coinciden, o queda por definir', () => {
  const q = (values, extra = {}) => parsePayload(payload([{ name: 'Salmonella', kind: 'CUALITATIVO', measurements: values.map((value) => ({ value })), ...extra }])).parameters[0];
  assert.deepEqual(computeFinal(q(['Ausencia', 'Ausencia'])), { number: null, text: 'Ausencia', pending: false });
  assert.equal(computeFinal(q(['Ausencia', 'Presencia'])).pending, true);
  assert.equal(computeFinal(q(['Ausencia', 'Presencia'], { finalMode: 'MANUAL', finalValue: 'Presencia' })).text, 'Presencia');
});

test('sin repeticiones llenas no hay resultado final', () => {
  const [p] = parsePayload({ parameters: [numeric({ measurements: [{ value: '' }] })] }).parameters;
  assert.equal(computeFinal(p).pending, true);
});

test('guardar: crea, actualiza el borrador o se niega según el estado', () => {
  assert.equal(planSave(null), 'create');
  assert.equal(planSave('DEVUELTO'), 'create');
  assert.equal(planSave('BORRADOR'), 'update');
  assert.throws(() => planSave('POR_REVISAR'), /en revisión/);
  assert.throws(() => planSave('APROBADO'), /aprobado/);
});

test('revisión: aprobar solo lo enviado y devolver exige comentario', () => {
  assert.equal(planReview('POR_REVISAR', 'APROBADO').versionState, 'APROBADO');
  assert.throws(() => planReview('BORRADOR', 'APROBADO'), /por revisar/);
  assert.throws(() => planReview('POR_REVISAR', 'DEVUELTO', '  '), /comentario/);
  assert.equal(planReview('APROBADO', 'DEVUELTO', 'Revisa la repetición 2').reviewStatus, 'DEVUELTO');
  assert.throws(() => planReview('BORRADOR', 'DEVUELTO', 'x'), /enviado a revisión/);
  assert.throws(() => planReview('POR_REVISAR', 'OTRA'), /no válida/);
});

test('el resultado final manual admite «< valor» para los límites de detección', () => {
  const [p] = parsePayload(payload([numeric({ measurements: [{ value: '10', lessThan: true }], finalMode: 'MANUAL', finalValue: '<10' })])).parameters;
  assert.equal(p.finalText, '< 10');
  assert.equal(p.finalNumber, 10);
  assert.throws(() => parsePayload(payload([numeric({ finalMode: 'MANUAL', finalValue: 'diez' })])), /resultado final/);
});
