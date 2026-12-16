const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const { prisma } = require('../db/prisma');
const { convertDocxToPdf } = require('./requestDocument.service');

const TEMPLATE_PATH = path.join(__dirname, '../../templates/informe_resultados.docx');
const MAX_REPETITIONS = 3;

function escapeXml(value) {
  return String(value ?? '').replace(/[<>&"']/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  })[c]);
}

function formatDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatResult(result) {
  if (!result) return '';
  if (result.resultNumber !== null && result.resultNumber !== undefined) {
    return String(result.resultNumber).replace('.', ',');
  }
  return result.resultText ?? '';
}

function fillMarkers(xml, values) {
  return xml.replace(/\{\{(\w+)\}\}/g, (whole, key) => (
    Object.prototype.hasOwnProperty.call(values, key) ? escapeXml(values[key]) : ''
  ));
}

// Agrupa los análisis por servicio: una tabla por servicio, una fila por muestra
// (tratamiento) y una columna por repetición (1 a 3).
function buildTables(samples) {
  const byService = new Map();
  for (const sample of samples) {
    for (const analysis of sample.services) {
      if (!analysis.result) continue;
      if (!byService.has(analysis.serviceId)) {
        byService.set(analysis.serviceId, {
          name: analysis.service.name,
          unit: analysis.result.unit || '',
          rows: new Map(),
        });
      }
      const table = byService.get(analysis.serviceId);
      if (!table.unit && analysis.result.unit) table.unit = analysis.result.unit;
      if (!table.rows.has(sample.id)) {
        table.rows.set(sample.id, { label: sample.sampleName || sample.sampleCode, values: [] });
      }
      const index = analysis.repeticion - 1;
      if (index >= 0 && index < MAX_REPETITIONS) {
        table.rows.get(sample.id).values[index] = formatResult(analysis.result);
      }
    }
  }
  return [...byService.values()].map((t) => ({ ...t, rows: [...t.rows.values()] }));
}

function fillBody(documentXml, tables) {
  const start = documentXml.search(/<w:p[ >](?:(?!<\/w:p>)[\s\S])*\{\{servicio\}\}/);
  const tableEnd = documentXml.indexOf('</w:tbl>', start);
  if (start < 0 || tableEnd < 0) throw new Error('La plantilla del informe no contiene el bloque de tabla esperado');
  const end = tableEnd + '</w:tbl>'.length;
  const block = documentXml.slice(start, end);

  const rowMatch = block.match(/<w:tr\b(?:(?!<\/w:tr>)[\s\S])*\{\{tratamiento\}\}[\s\S]*?<\/w:tr>/);
  if (!rowMatch) throw new Error('La plantilla del informe no contiene la fila de tratamientos');

  const rendered = tables.map((table) => {
    const rows = table.rows.map((row) => fillMarkers(rowMatch[0], {
      tratamiento: row.label,
      r1: row.values[0] ?? '',
      r2: row.values[1] ?? '',
      r3: row.values[2] ?? '',
    })).join('');
    return fillMarkers(block.replace(rowMatch[0], rows), { servicio: table.name, unidad: table.unit });
  });
  return documentXml.slice(0, start) + rendered.join('<w:p/>') + documentXml.slice(end);
}

async function generateResultsReportPdf(sampleId, { reviewerName } = {}) {
  const id = Number.parseInt(sampleId, 10);
  if (!Number.isInteger(id)) {
    const err = new Error('ID de muestra inválido');
    err.statusCode = 400;
    throw err;
  }
  const sample = await prisma.sample.findUnique({
    where: { id },
    include: {
      request: {
        include: {
          client: true,
          samples: {
            orderBy: { createdAt: 'asc' },
            include: {
              services: {
                orderBy: [{ createdAt: 'asc' }, { repeticion: 'asc' }],
                include: { service: { select: { name: true } }, result: true },
              },
            },
          },
        },
      },
      history: { where: { toStatus: 'TERMINADO' }, orderBy: { changedAt: 'desc' }, take: 1 },
    },
  });
  if (!sample) {
    const err = new Error('Muestra no encontrada');
    err.statusCode = 404;
    throw err;
  }
  if (sample.status !== 'TERMINADO') {
    const err = new Error('El informe de resultados solo está disponible cuando la muestra tiene el informe emitido.');
    err.statusCode = 400;
    throw err;
  }
  if (!fs.existsSync(TEMPLATE_PATH)) {
    const err = new Error('No se encontró la plantilla DOCX del Informe de Resultados');
    err.statusCode = 500;
    throw err;
  }

  const { request } = sample;
  const samples = request.samples;
  const analyses = samples.flatMap((s) => s.services);
  const startedDates = analyses.map((a) => a.startedAt).filter(Boolean).sort((a, b) => a - b);
  const receivedDates = samples.map((s) => s.receivedAt).filter(Boolean).sort((a, b) => a - b);
  const values = {
    cliente: request.solicitanteNombre ?? request.client.name,
    fecha_recibido: formatDate(receivedDates[0]),
    fecha_analisis: formatDate(startedDates[0]),
    fecha_reporte: formatDate(sample.history[0]?.changedAt ?? new Date()),
    direccion: request.solicitanteDireccion ?? request.client.address ?? '',
    muestra: request.tipoMuestra ?? sample.sampleName ?? '',
    cantidad: sample.cantidadRecibida ?? '',
    objetivo: sample.objetivoAnalisis ?? '',
    revisor: reviewerName ?? '',
  };

  const zip = await JSZip.loadAsync(await fs.promises.readFile(TEMPLATE_PATH));
  const headerFile = zip.file('word/header1.xml');
  if (headerFile) zip.file('word/header1.xml', fillMarkers(await headerFile.async('string'), values));
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('La plantilla Word no contiene word/document.xml');
  zip.file('word/document.xml', fillBody(await documentFile.async('string'), buildTables(samples)));

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'caba-informe-'));
  try {
    const docxPath = path.join(dir, `informe-${sample.sampleCode}.docx`);
    await fs.promises.writeFile(docxPath, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
    let buffer;
    try {
      buffer = await convertDocxToPdf(docxPath, dir);
    } catch (error) {
      const err = new Error('No se pudo generar el PDF del informe. Verifica que LibreOffice esté instalado e inténtalo otra vez.');
      err.statusCode = 500;
      err.cause = error;
      throw err;
    }
    return { buffer, sampleCode: sample.sampleCode };
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

module.exports = { generateResultsReportPdf, buildTables, fillBody, fillMarkers, formatResult };
