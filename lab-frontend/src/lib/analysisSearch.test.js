import test from 'node:test';
import assert from 'node:assert/strict';
import { filterAnalysisCatalog } from './analysisSearch.js';

const catalog = [
  { name: 'Cenizas', code: '001 FQ', area: 'FQ' },
  { name: 'Proteína', code: '002 FQ', area: 'FQMA' },
  { name: 'Coliformes totales', code: 'MICR-09', area: 'MICR' },
];

test('busca por nombre parcial sin distinguir mayúsculas ni tildes', () => {
  assert.deepEqual(filterAnalysisCatalog(catalog, 'ceniz'), [catalog[0]]);
  assert.deepEqual(filterAnalysisCatalog(catalog, 'CENIZAS'), [catalog[0]]);
  assert.deepEqual(filterAnalysisCatalog(catalog, 'proteina'), [catalog[1]]);
});

test('busca por código y grupo con coincidencia parcial', () => {
  assert.deepEqual(filterAnalysisCatalog(catalog, 'micr-0'), [catalog[2]]);
  assert.deepEqual(filterAnalysisCatalog(catalog, 'fqma'), [catalog[1]]);
});

test('devuelve catálogo vacío para búsquedas sin coincidencias', () => {
  assert.deepEqual(filterAnalysisCatalog(catalog, 'análisis inexistente'), []);
});
