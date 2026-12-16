const fs = require('fs');
const { requesterData } = require('./flowLinks');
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
  // Las fechas sin hora llegan a medianoche UTC: se leen en UTC para no restar un día.
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0) {
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  }
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

const hasNumber = (value) => value !== null && value !== undefined;

// En el informe los valores numéricos van siempre con 4 decimales.
function formatNumber(value) {
  return Number(value).toFixed(4).replace('.', ',');
}

function formatResult(result) {
  if (!result) return '';
  if (hasNumber(result.resultNumber)) return formatNumber(result.resultNumber);
  return result.resultText ?? '';
}

function fillMarkers(xml, values) {
  return xml.replace(/\{\{(\w+)\}\}/g, (whole, key) => (
    Object.prototype.hasOwnProperty.call(values, key) ? escapeXml(values[key]) : ''
  ));
}

// Una tabla por servicio y unidad (p. ej. base seca y base húmeda), una fila por
// muestra (tratamiento) y una columna por repetición (1 a 3).
function buildTables(samples) {
  const tables = new Map();
  const add = (sample, analysis, unit, value) => {
    const key = `${analysis.serviceId}|${String(unit || '').trim().toLowerCase()}`;
    if (!tables.has(key)) {
      tables.set(key, {
        name: analysis.service.name,
        method: analysis.service.method || '',
        unit: String(unit || '').trim(),
        rows: new Map(),
      });
    }
    const { rows } = tables.get(key);
    if (!rows.has(sample.id)) {
      rows.set(sample.id, { label: sample.sampleName || sample.sampleCode, values: [] });
    }
    const index = analysis.repeticion - 1;
    if (index >= 0 && index < MAX_REPETITIONS) rows.get(sample.id).values[index] = value;
  };

  // Primero todos los primeros resultados y después los segundos, para ordenar las tablas.
  for (const second of [false, true]) {
    for (const sample of samples) {
      for (const analysis of sample.services) {
        const { result } = analysis;
        if (!result) continue;
        if (!second) add(sample, analysis, result.unit, formatResult(result));
        else if (hasNumber(result.resultNumber2)) add(sample, analysis, result.unit2, formatNumber(result.resultNumber2));
      }
    }
  }
  return [...tables.values()].map((t) => ({ ...t, rows: [...t.rows.values()] }));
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
    const filled = fillMarkers(block.replace(rowMatch[0], rows), { servicio: table.name, unidad: table.unit });
    if (!table.method) return filled;
    // La línea del método usa la misma letra que las filas de la tabla, sin negrita.
    const style = (rowMatch[0].match(/<w:r>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/)?.[1] ?? '').replace(/<w:b(Cs)?\/>/g, '');
    return `${filled}<w:p><w:r>${style}<w:t>${escapeXml(`Método de ensayo: ${table.method}`)}</w:t></w:r></w:p>`;
  });
  return documentXml.slice(0, start) + rendered.join('<w:p/>') + documentXml.slice(end);
}

// Informe de una solicitud completa: una tabla por análisis y una fila por muestra.
async function generateResultsReport(requestId, { format = 'pdf' } = {}) {
  const id = Number(requestId);
  if (!Number.isInteger(id) || id <= 0) {
    const err = new Error('ID de solicitud inválido');
    err.statusCode = 400;
    throw err;
  }
  const request = await prisma.request.findUnique({
    where: { id },
    include: {
      client: true,
      externalSubmission: { select: { sampleType: true } },
      samples: {
        orderBy: { id: 'asc' },
        include: {
          services: {
            orderBy: [{ createdAt: 'asc' }, { repeticion: 'asc' }],
            include: { service: { select: { name: true, method: true } }, result: true },
          },
          history: { where: { toStatus: 'TERMINADO' }, orderBy: { changedAt: 'desc' }, take: 1 },
        },
      },
    },
  });
  if (!request) {
    const err = new Error('Solicitud no encontrada');
    err.statusCode = 404;
    throw err;
  }
  const { samples } = request;
  const pending = samples.filter((s) => s.status !== 'TERMINADO');
  if (!samples.length || pending.length) {
    const err = new Error(samples.length
      ? `El informe se genera cuando todas las muestras tienen el informe emitido. Faltan: ${pending.map((s) => s.sampleName || s.sampleCode).join(', ')}.`
      : 'La solicitud no tiene muestras.');
    err.statusCode = 400;
    throw err;
  }
  if (!fs.existsSync(TEMPLATE_PATH)) {
    const err = new Error('No se encontró la plantilla DOCX del Informe de Resultados');
    err.statusCode = 500;
    throw err;
  }

  // El revisor es quien emitió el último informe, no quien descarga.
  const lastIssue = samples.flatMap((s) => s.history).sort((a, b) => b.changedAt - a.changedAt)[0];
  const reviewer = lastIssue
    ? await prisma.user.findUnique({ where: { id: lastIssue.changedBy }, select: { fullName: true } })
    : null;

  const analyses = samples.flatMap((s) => s.services);
  const startedDates = analyses.map((a) => a.startedAt).filter(Boolean).sort((a, b) => a - b);
  const receivedDates = samples.map((s) => s.receivedAt).filter(Boolean).sort((a, b) => a - b);
  // Si las muestras tienen datos distintos, el encabezado los lista todos.
  const distinct = (field) => [...new Set(samples.map((s) => s[field]).filter(Boolean))].join('; ');
  const values = {
    cliente: requesterData(request).solicitanteNombre,
    fecha_recibido: formatDate(request.fechaRecepcion ?? receivedDates[0]),
    fecha_analisis: formatDate(startedDates[0]),
    fecha_reporte: formatDate(lastIssue?.changedAt ?? new Date()),
    direccion: requesterData(request).solicitanteDireccion ?? '',
    telefono: requesterData(request).solicitanteTelefono ?? '',
    muestra: request.tipoMuestra ?? request.externalSubmission?.sampleType ?? distinct('sampleName'),
    cantidad: distinct('cantidadRecibida') || request.cantidadPorEnvase || '',
    objetivo: distinct('objetivoAnalisis') || request.temaInvestigacion || '',
    revisor: reviewer?.fullName ?? '',
  };

  const zip = await JSZip.loadAsync(await fs.promises.readFile(TEMPLATE_PATH));
  const headerFile = zip.file('word/header1.xml');
  if (headerFile) zip.file('word/header1.xml', fillMarkers(await headerFile.async('string'), values));
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('La plantilla Word no contiene word/document.xml');
  zip.file('word/document.xml', fillBody(await documentFile.async('string'), buildTables(samples)));

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'caba-informe-'));
  try {
    const docxPath = path.join(dir, `informe-${request.requestNumber}.docx`);
    const docx = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    if (format === 'docx') return { buffer: docx, requestNumber: request.requestNumber };
    await fs.promises.writeFile(docxPath, docx);
    let buffer;
    try {
      buffer = await convertDocxToPdf(docxPath, dir);
    } catch (error) {
      const err = new Error('No se pudo generar el PDF del informe. Verifica que LibreOffice esté instalado e inténtalo otra vez.');
      err.statusCode = 500;
      err.cause = error;
      throw err;
    }
    return { buffer, requestNumber: request.requestNumber };
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

module.exports = { generateResultsReport, buildTables, fillBody, fillMarkers, formatResult, formatDate };
