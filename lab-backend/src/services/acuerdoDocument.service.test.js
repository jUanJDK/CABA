const test = require('node:test');
const assert = require('node:assert/strict');
const { fillBlanks, blankValues, EXPECTED_BLANKS } = require('./acuerdoDocument.service');

test('blankValues cubre todos los espacios del formato', () => {
  assert.equal(blankValues({}).length, EXPECTED_BLANKS);
});

test('fillBlanks rellena en orden, deja en blanco los null y escapa XML', () => {
  const xml = '<w:t>A ____ B ______</w:t><w:t>____</w:t>';
  const out = fillBlanks(xml, ['x&y', null, 'z']);
  assert.equal(out, '<w:t>A x&amp;y B ______</w:t><w:t>z</w:t>');
});

test('fillBlanks falla si la cantidad de espacios no coincide', () => {
  assert.throws(() => fillBlanks('<w:t>____</w:t>', ['a', 'b']), /espacios/);
});

test('la copia del acuerdo no cambia aunque cambien los datos', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const { generateAcuerdoPdf } = require('./acuerdoDocument.service');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caba-test-'));
  process.env.ACUERDOS_DIR = dir;
  try {
    const data = { codigo: 'T-1', fechaEmision: '01/01/2026', usuarioNombre: 'Nombre original', usuarioCedula: '1', laboratorioNombre: 'L', laboratorioCargo: 'C' };
    const options = { format: 'docx', archiveKey: 'T-1-cliente' };
    const first = await generateAcuerdoPdf(data, options);
    const second = await generateAcuerdoPdf({ ...data, usuarioNombre: 'Nombre cambiado' }, options);
    assert.ok(first.equals(second));
    assert.deepEqual(fs.readdirSync(dir), ['T-1-cliente.docx']);
  } finally {
    delete process.env.ACUERDOS_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
