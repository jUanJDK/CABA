const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTables, fillBody, formatResult } = require('./resultsReport.service');

test('formatResult usa coma decimal y cae al texto', () => {
  assert.equal(formatResult({ resultNumber: '77.0152' }), '77,0152');
  assert.equal(formatResult({ resultNumber: '31.984' }), '31,9840');
  assert.equal(formatResult({ resultNumber: null, resultText: 'Ausente' }), 'Ausente');
  assert.equal(formatResult(null), '');
});

test('buildTables agrupa por servicio, una fila por muestra y columna por repetición', () => {
  const mk = (id, name, rows) => ({ id, sampleName: name, sampleCode: `C${id}`, services: rows });
  const a = (serviceId, repeticion, n) => ({ serviceId, repeticion, service: { name: `S${serviceId}` }, result: { resultNumber: n, unit: '%' } });
  const tables = buildTables([mk(1, 'T0', [a('x', 1, '1.5'), a('x', 2, '2.5')]), mk(2, 'T65', [a('x', 3, '3.5')])]);
  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0].rows.map((r) => r.label), ['T0', 'T65']);
  assert.deepEqual(tables[0].rows[0].values, ['1,5000', '2,5000']);
  assert.equal(tables[0].rows[1].values[2], '3,5000');
});

test('buildTables separa el segundo resultado en su propia tabla', () => {
  const mk = (repeticion) => ({ serviceId: 'x', repeticion, method: 'AOAC', service: { name: 'FDN' },
    result: { resultNumber: '77', unit: '% base seca', resultNumber2: '16', unit2: '% base húmeda' } });
  const tables = buildTables([{ id: 1, sampleName: 'T0', services: [mk(1), mk(2)] }]);
  assert.deepEqual(tables.map((t) => [t.unit, t.method, t.rows[0].values]), [
    ['% base seca', 'AOAC', ['77,0000', '77,0000']],
    ['% base húmeda', 'AOAC', ['16,0000', '16,0000']],
  ]);
});

test('buildTables reparte las lecturas en columnas y muestra número y texto', () => {
  const analysis = { serviceId: 'x', repeticion: 1, service: { name: 'FDN' }, result: { unit: '%', resultNumber: '0.5',
    readings: { dry: [{ n: '0.5', t: 'Negativo' }, null, { n: null, t: '< 0,01' }], wet: [{ n: '2' }, null, null] } } };
  const tables = buildTables([{ id: 1, sampleName: 'T0', services: [analysis] }]);
  assert.deepEqual(tables.map((t) => [t.unit, [...t.rows[0].values]]), [
    ['% base seca', ['0,5000 (Negativo)', '', '< 0,01']],
    ['% base húmeda', ['2,0000', '', '']],
  ]);
});

test('una unidad que no es porcentaje y sin base húmeda queda tal cual', () => {
  const analysis = { serviceId: 'x', repeticion: 1, service: { name: 'S' }, result: { unit: 'ml', readings: { dry: [{ n: '1' }], wet: [] } } };
  assert.equal(buildTables([{ id: 1, sampleName: 'T0', services: [analysis] }])[0].unit, 'ml');
});

test('fillBody repite el bloque por servicio y escapa XML', () => {
  const row = '<w:tr><w:tc><w:p><w:r><w:t>{{tratamiento}}</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>{{r1}}</w:t></w:r></w:p></w:tc></w:tr>';
  const xml = `<w:body><w:p><w:r><w:t>{{servicio}}</w:t></w:r></w:p><w:tbl>${row}</w:tbl><w:sectPr/></w:body>`;
  const out = fillBody(xml, [
    { name: 'A&B', unit: '%', rows: [{ label: 'T0', values: ['1'] }, { label: 'T1', values: ['2'] }] },
    { name: 'C', unit: '%', rows: [{ label: 'T0', values: ['3'] }] },
  ]);
  assert.equal((out.match(/<w:tbl>/g) || []).length, 2);
  assert.ok(out.includes('A&amp;B'));
  assert.equal((out.match(/<w:tr>/g) || []).length, 3);
  assert.ok(!out.includes('{{'));
});
