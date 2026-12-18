const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const JSZip = require('jszip');
const { fillBlocks, fillMarkers } = require('./resultsReport.service');
const {
  buildReportModel, renderTables, reportNote, groupTitle, finalOf, PENDING_TEXT,
} = require('./reportTables');

// ---------- datos de prueba ----------
const measurements = (...values) => values.map((v, i) => ({
  repetition: i + 1,
  valueNumber: typeof v === 'number' ? v : null,
  valueText: typeof v === 'number' ? String(v).replace('.', ',') : v,
  lessThan: false,
}));
const param = (name, values, extra = {}) => ({
  name, kind: 'NUMERICO', unit: '%', basis: null, finalMode: 'PROMEDIO', finalNumber: null, finalText: null,
  measurements: measurements(...values), ...extra,
});
const version = (parameters, method = 'AOAC 973.18') => ({
  id: `v-${Math.random()}`, method,
  parameters: parameters.map((p) => ({ ...p, unit: p.unit, position: 1 })),
});
const analysis = (serviceId, name, parameters, { method = 'AOAC 973.18', serviceMethod = null, repeticion = 1 } = {}) => ({
  serviceId, repeticion, method: null, service: { name, method: serviceMethod },
  resultVersions: [version(parameters, method)], result: null,
});
const sample = (id, name, services) => ({ id, sampleName: name, sampleCode: `C${id}`, services });

// Datos del ejemplo del laboratorio (FDN, tratamientos T0 y T65).
const fdn = (t, dry, wet) => analysis('fdn', 'Fibra detergente neutra (FDN)', [
  param('FDN', dry, { basis: 'SECA' }), param('FDN', wet, { basis: 'HUMEDA' }),
], { method: 'ANKOM-AOAC 973.18' });
const SAMPLES = [
  sample(1, 'T0', [fdn('T0', [77.0152, 73.7622, 75.7541], [16.5567, 17.4603, 16.9864])]),
  sample(2, 'T65', [fdn('T65', [74.3101, 72.1446, 73.2154], [17.5171, 16.5399, 16.9854])]),
];

// ---------- modelo ----------
test('una tabla por ensayo, con el promedio y la desviación del ejemplo del laboratorio', () => {
  const model = buildReportModel(SAMPLES);
  assert.equal(model.ensayos.length, 1);
  assert.deepEqual(model.blockers, []);
  const [seca, humeda] = model.ensayos[0].groups;
  assert.equal(model.ensayos[0].method, 'ANKOM-AOAC 973.18');
  assert.equal(seca.rows[0].final.text, '75,51 ± 1,64');
  assert.equal(seca.rows[1].final.text, '73,22 ± 1,08');
  assert.equal(humeda.rows[0].final.text, '17,00 ± 0,45');
  assert.deepEqual(model.ensayos[0].groups.map((g) => groupTitle(model.ensayos[0], g)), ['Base seca (%)', 'Base húmeda (%)']);
});

test('cada parámetro es un grupo de filas, con sus propias repeticiones', () => {
  const model = buildReportModel([sample(1, 'T0', [analysis('hum', 'Humedad y materia seca', [
    param('Humedad', [78.502, 76.329, 76.821]), param('Materia seca', [21.498, 23.671]),
  ], { method: 'NTE INEN-ISO 1442' })])]);
  const [ensayo] = model.ensayos;
  assert.deepEqual(ensayo.groups.map((g) => groupTitle(ensayo, g)), ['Humedad (%)', 'Materia seca (%)']);
  assert.equal(ensayo.groups[0].rows[0].final.text, '77,22 ± 1,14');
  assert.equal(ensayo.groups[1].rows[0].parameter.measurements.length, 2);
});

test('un ensayo con un solo parámetro sin base muestra «Unidad: …»', () => {
  const model = buildReportModel([sample(1, 'M1', [analysis('ph', 'pH', [param('pH', [6.1, 6.2], { unit: 'pH' })], { method: 'AOAC 981.12' })])]);
  assert.equal(groupTitle(model.ensayos[0], model.ensayos[0].groups[0]), 'Unidad: pH');
});

test('con una sola repetición no se muestra desviación', () => {
  assert.equal(finalOf(param('pH', [6.1])).text, '6,10');
  assert.equal(finalOf(param('pH', [6.1, 6.3])).text, '6,20 ± 0,14');
});

test('un valor «menor que» no se promedia: queda por definir y avisa', () => {
  const lt = param('Aerobios', [10, 12], { unit: 'UFC/g' });
  lt.measurements[0].lessThan = true;
  const model = buildReportModel([sample(1, 'M1', [analysis('aer', 'Aerobios mesófilos', [lt], { method: 'ISO 4833' })])]);
  assert.equal(model.ensayos[0].groups[0].rows[0].final.text, PENDING_TEXT);
  assert.equal(model.warnings.length, 1);
  assert.match(model.warnings[0], /Por definir/);
});

test('cualitativo: la última columna es «Resultado final», sin promedio', () => {
  const q = (values) => param('Salmonella', values, { kind: 'CUALITATIVO', unit: '' });
  const model = buildReportModel([
    sample(1, 'M1', [analysis('sal', 'Salmonella', [q(['Ausencia', 'Ausencia'])], { method: 'ISO 6579' })]),
    sample(2, 'M2', [analysis('sal', 'Salmonella', [q(['Ausencia', 'Presencia'])], { method: 'ISO 6579' })]),
  ]);
  const [seca] = model.ensayos[0].groups;
  assert.equal(seca.rows[0].final.text, 'Ausencia');
  assert.equal(seca.rows[1].final.text, PENDING_TEXT);
  assert.equal(groupTitle(model.ensayos[0], seca), '');
  const xml = renderTables(model);
  assert.match(xml, /Resultado final/);
  assert.doesNotMatch(xml, /Promedio/);
});

test('el método y la unidad son obligatorios: si faltan, el informe se bloquea', () => {
  const noMethod = buildReportModel([sample(1, 'M1', [analysis('ph', 'pH', [param('pH', [6])], { method: '' })])]);
  assert.match(noMethod.blockers.join(' '), /falta el método/);
  const noUnit = buildReportModel([sample(1, 'M1', [analysis('ph', 'pH', [param('pH', [6], { unit: '' })])])]);
  assert.match(noUnit.blockers.join(' '), /falta la unidad/);
});

test('el método del servicio sirve cuando el análisis no trae uno', () => {
  const model = buildReportModel([sample(1, 'M1', [analysis('ph', 'pH', [param('pH', [6])], { method: '', serviceMethod: 'AOAC 981.12' })])]);
  assert.deepEqual(model.blockers, []);
  assert.equal(model.ensayos[0].method, 'AOAC 981.12');
});

test('un mismo ensayo con métodos o unidades distintos entre muestras se bloquea', () => {
  const methods = buildReportModel([
    sample(1, 'M1', [analysis('ph', 'pH', [param('pH', [6])], { method: 'A' })]),
    sample(2, 'M2', [analysis('ph', 'pH', [param('pH', [6])], { method: 'B' })]),
  ]);
  assert.match(methods.blockers.join(' '), /métodos distintos/);
  const units = buildReportModel([
    sample(1, 'M1', [analysis('x', 'X', [param('x', [1], { unit: '%' })])]),
    sample(2, 'M2', [analysis('x', 'X', [param('x', [1], { unit: 'mg/kg' })])]),
  ]);
  assert.match(units.blockers.join(' '), /unidades distintas/);
});

test('un análisis repetido en la muestra sale como filas distintas', () => {
  const model = buildReportModel([sample(1, 'M1', [
    analysis('ph', 'pH', [param('pH', [6])], { repeticion: 1 }),
    analysis('ph', 'pH', [param('pH', [7])], { repeticion: 2 }),
  ])]);
  assert.deepEqual(model.ensayos[0].groups[0].rows.map((r) => r.label), ['M1 (análisis 1)', 'M1 (análisis 2)']);
});

test('resultados anteriores a las versiones siguen saliendo', () => {
  const legacy = { serviceId: 'p', repeticion: 1, method: 'AOAC 1', service: { name: 'Proteína', method: null }, resultVersions: [],
    result: { unit: '%', readings: { dry: [{ n: '10', t: '' }, { n: '12', t: '' }, null], wet: [] }, resultNumber: '10', resultText: null } };
  const model = buildReportModel([sample(1, 'T0', [legacy])]);
  assert.equal(model.ensayos[0].groups[0].rows[0].final.text, '11,00 ± 1,41');
  const old = { ...legacy, result: { unit: '%', readings: null, resultNumber: '5.5', resultText: null, resultNumber2: '7', unit2: 'mg/kg' } };
  const names = buildReportModel([sample(1, 'T0', [old])]).ensayos[0].groups.map((g) => g.name);
  assert.deepEqual(names, ['Proteína', 'Proteína (mg/kg)']);
});

// ---------- XML ----------
const sizes = (xml) => [...new Set([...xml.matchAll(/<w:sz w:val="(\d+)"\/>/g)].map((m) => m[1]))];

test('todas las tablas usan el mismo tamaño de letra', () => {
  const model = buildReportModel([
    ...SAMPLES,
    sample(3, 'Muestra con un nombre bastante largo', [analysis('ph', 'pH', [param('pH', [6, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7], { unit: 'pH' })], { method: 'AOAC 981.12' })]),
  ]);
  const xml = renderTables(model);
  // Los títulos (22) y el método (20) son aparte; las celdas comparten un solo tamaño.
  const cellSizes = [...xml.matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].flatMap((m) => [...m[0].matchAll(/<w:sz w:val="(\d+)"\/>/g)].map((x) => x[1]));
  assert.equal(new Set(cellSizes).size, 1);
  assert.ok(sizes(xml).length >= 1);
});

test('cada tabla va con su método debajo y no se parte entre páginas', () => {
  const xml = renderTables(buildReportModel(SAMPLES));
  assert.match(xml, /Método de ensayo: <\/w:t>[\s\S]*ANKOM-AOAC 973\.18/);
  assert.ok(xml.indexOf('</w:tbl>') < xml.indexOf('Método de ensayo'));
  assert.match(xml, /<w:cantSplit\/>/);
  assert.match(xml, /<w:tblHeader\/>/);
  assert.ok((xml.match(/<w:keepNext\/>/g) || []).length > 5);
  assert.match(xml, /Tratamiento/);
  assert.match(xml, /Repetición 1/);
  assert.match(xml, /Promedio ± DE/);
});

test('con una sola repetición la columna final se llama «Resultado»', () => {
  const xml = renderTables(buildReportModel([sample(1, 'M1', [analysis('ph', 'pH', [param('pH', [6.1])])])]));
  assert.match(xml, />Resultado</);
  assert.doesNotMatch(xml, /±/);
});

test('el XML escapa los textos del analista', () => {
  const xml = renderTables(buildReportModel([sample(1, 'A & <B>', [analysis('ph', 'pH', [param('pH', [6])], { method: 'x < y & "z"' })])]));
  assert.match(xml, /A &amp; &lt;B&gt;/);
  assert.match(xml, /x &lt; y &amp; &quot;z&quot;/);
});

test('la nota se ajusta a los datos', () => {
  assert.match(reportNote(buildReportModel(SAMPLES)), /Promedio ± DE.*Base seca.*Base húmeda/);
  assert.equal(reportNote(buildReportModel([sample(1, 'M1', [analysis('ph', 'pH', [param('pH', [6.1])])])])), '');
});

test('la plantilla se llena por completo y no deja marcadores', async () => {
  const zip = await JSZip.loadAsync(fs.readFileSync(path.join(__dirname, '../../templates/informe_resultados.docx')));
  const values = {
    cliente: 'Cliente & Cía', numero_informe: 'UTM-LAB-2026-0001', direccion: 'Chone', telefono: '099', muestra: 'Pasto',
    objetivo: 'Bromatológico', cantidad: '50 g', fecha_recibido: '13/07/2026', fecha_analisis: '13/07/2026', fecha_reporte: '20/07/2026',
    analista: 'Ana', responsable: 'Luis',
  };
  const model = buildReportModel(SAMPLES);
  const withBlocks = fillBlocks(await zip.file('word/document.xml').async('string'), { tablas_resultados: renderTables(model) });
  const xml = fillMarkers(withBlocks, { ...values, nota: reportNote(model) });
  assert.doesNotMatch(xml, /\{\{/);
  assert.match(xml, /Cliente &amp; Cía/);
  assert.doesNotMatch(xml, /Resumen de resultados|Métodos de ensayo<\/w:t>/);
  for (const part of ['word/header1.xml', 'word/footer1.xml']) {
    assert.doesNotMatch(fillMarkers(await zip.file(part).async('string'), values), /\{\{/);
  }
});
