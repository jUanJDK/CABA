const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const { convertDocxToPdf } = require('./requestDocument.service');

const TEMPLATE_PATH = path.join(__dirname, '../../templates/acuerdo_confidencialidad.docx');
const XML_TEXT_NODE = /(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g;
const BLANK = /_{3,}/g;
const EXPECTED_BLANKS = 18;
const ARCHIVE_DIR = () => process.env.ACUERDOS_DIR || path.join(__dirname, '../../storage/acuerdos');

// El primer Word generado se guarda; las descargas siguientes salen de esa copia,
// aunque después cambien la ficha del cliente o la plantilla.
async function archivedDocx(key, build) {
  const file = path.join(ARCHIVE_DIR(), `${key.replace(/[^A-Za-z0-9-]/g, '_')}.docx`);
  try {
    return await fs.promises.readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const partial = `${file}.${process.pid}-${Date.now()}.tmp`;
  await fs.promises.writeFile(partial, await build());
  try {
    await fs.promises.link(partial, file); // falla si otra petición ya lo guardó
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    await fs.promises.rm(partial, { force: true });
  }
  return fs.promises.readFile(file);
}

function escapeXml(value) {
  return String(value ?? '').replace(/[<>&"']/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  })[c]);
}

// Rellena, en orden de aparición, los espacios en blanco (líneas de guiones bajos)
// del formato. Un valor null o vacío deja la línea en blanco para llenarla a mano.
function fillBlanks(documentXml, values) {
  const total = [...documentXml.matchAll(XML_TEXT_NODE)]
    .reduce((sum, m) => sum + (m[2].match(BLANK) || []).length, 0);
  if (total !== values.length) {
    throw new Error(`La plantilla del acuerdo tiene ${total} espacios y se esperaban ${values.length}`);
  }
  let index = 0;
  return documentXml.replace(XML_TEXT_NODE, (whole, open, text, close) => {
    const replaced = text.replace(BLANK, (blank) => {
      const value = values[index++];
      return value ? escapeXml(value) : blank;
    });
    return `${open}${replaced}${close}`;
  });
}

function blankValues({ codigo, fechaEmision, usuarioNombre, usuarioCedula, laboratorioNombre, laboratorioCargo }) {
  // Orden en el formato: N.º, fecha de emisión, comparecientes (nombre y cédula),
  // lugar y fecha de firma (4), bloque del laboratorio (5) y bloque del usuario (5).
  return [
    codigo, fechaEmision,
    usuarioNombre, usuarioCedula,
    null, null, null, null,
    null, laboratorioNombre, laboratorioCargo, null, null,
    null, usuarioNombre, null, usuarioCedula, null,
  ];
}

async function buildDocx(data) {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    const err = new Error('No se encuentra la plantilla del acuerdo de confidencialidad (templates/acuerdo_confidencialidad.docx).');
    err.statusCode = 500;
    throw err;
  }
  const zip = await JSZip.loadAsync(await fs.promises.readFile(TEMPLATE_PATH));
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('La plantilla Word no contiene word/document.xml');
  zip.file('word/document.xml', fillBlanks(await documentFile.async('string'), blankValues(data)));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function generateAcuerdoPdf(data, { format = 'pdf', archiveKey } = {}) {
  const docx = archiveKey ? await archivedDocx(archiveKey, () => buildDocx(data)) : await buildDocx(data);
  if (format === 'docx') return docx;

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'caba-acuerdo-'));
  try {
    const docxPath = path.join(dir, 'acuerdo.docx');
    await fs.promises.writeFile(docxPath, docx);
    try {
      return await convertDocxToPdf(docxPath, dir);
    } catch (error) {
      const err = new Error('No se pudo generar el PDF del acuerdo. Verifica que LibreOffice esté instalado e inténtalo otra vez.');
      err.statusCode = 500;
      err.cause = error;
      throw err;
    }
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

module.exports = { generateAcuerdoPdf, fillBlanks, blankValues, EXPECTED_BLANKS };
