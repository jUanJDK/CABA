const fs = require('fs');
const { requesterData } = require('./flowLinks');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const { prisma } = require('../db/prisma');
const { convertDocxToPdf } = require('./requestDocument.service');
const { buildReportModel, renderTables, reportNote } = require('./reportTables');

const TEMPLATE_PATH = path.join(__dirname, '../../templates/informe_resultados.docx');

function requestError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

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

function fillMarkers(xml, values) {
  return xml.replace(/\{\{(\w+)\}\}/g, (whole, key) => (
    Object.prototype.hasOwnProperty.call(values, key) ? escapeXml(values[key]) : ''
  ));
}

// Reemplaza el párrafo que contiene cada marcador de bloque por el XML generado.
function fillBlocks(documentXml, blocks) {
  return Object.entries(blocks).reduce((xml, [key, replacement]) => {
    const pattern = new RegExp(`<w:p(?: [^>]*)?>(?:(?!</w:p>)[\\s\\S])*\\{\\{${key}\\}\\}[\\s\\S]*?</w:p>`);
    if (!pattern.test(xml)) throw new Error(`La plantilla del informe no contiene el bloque {{${key}}}`);
    return xml.replace(pattern, () => replacement);
  }, documentXml);
}

async function loadRequest(requestId) {
  const id = Number(requestId);
  if (!Number.isInteger(id) || id <= 0) throw requestError('ID de solicitud inválido');
  const request = await prisma.request.findUnique({
    where: { id },
    include: {
      client: true,
      externalSubmission: { select: { sampleType: true } },
      reportVersions: { orderBy: { versionNumber: 'desc' }, select: { versionNumber: true, generatedAt: true, generatedById: true, format: true } },
      samples: {
        orderBy: { id: 'asc' },
        include: {
          services: {
            orderBy: [{ createdAt: 'asc' }, { repeticion: 'asc' }],
            include: {
              service: { select: { name: true, code: true, method: true } },
              result: true,
              _count: { select: { resultVersions: true } },
              // Solo cuenta la versión aprobada más reciente.
              resultVersions: {
                where: { state: 'APROBADO' },
                orderBy: { versionNumber: 'desc' },
                take: 1,
                include: { parameters: { orderBy: { position: 'asc' }, include: { measurements: { orderBy: { repetition: 'asc' } } } } },
              },
            },
          },
          history: { where: { toStatus: 'TERMINADO' }, orderBy: { changedAt: 'desc' }, take: 1 },
        },
      },
    },
  });
  if (!request) throw requestError('Solicitud no encontrada', 404);
  return request;
}

// Un análisis está aprobado si el administrador lo aprobó. Los de antes de las versiones, ya emitidos, cuentan como aprobados.
function isApproved(analysis, sample) {
  if (analysis.reviewStatus === 'APROBADO') return true;
  return analysis._count.resultVersions === 0 && sample.status === 'TERMINADO';
}

const REVIEW_LABEL = { PENDIENTE: 'Pendiente', POR_REVISAR: 'Por revisar', DEVUELTO: 'Devuelto', APROBADO: 'Aprobado' };

// Qué impide generar el informe y qué conviene revisar antes. No genera ningún documento.
function evaluate(request) {
  const { samples } = request;
  const blockers = [];
  if (!samples.length) blockers.push('La solicitud no tiene muestras.');

  const analyses = samples.flatMap((sample) => sample.services.map((analysis) => ({
    id: analysis.id,
    sampleId: sample.id,
    sampleLabel: sample.sampleName || sample.sampleCode,
    serviceName: analysis.service.name,
    status: analysis.status,
    reviewStatus: isApproved(analysis, sample) ? 'APROBADO' : analysis.reviewStatus,
    reviewLabel: REVIEW_LABEL[isApproved(analysis, sample) ? 'APROBADO' : analysis.reviewStatus],
    approved: isApproved(analysis, sample),
  })));
  for (const item of analyses.filter((a) => !a.approved)) {
    blockers.push(`${item.serviceName} (${item.sampleLabel}): ${item.reviewLabel === 'Pendiente' ? 'todavía no tiene resultado enviado' : `está «${item.reviewLabel}»`}. Debe estar aprobado.`);
  }
  const pending = samples.filter((s) => s.status !== 'TERMINADO');
  if (samples.length && pending.length) {
    blockers.push(`Falta emitir el informe de: ${pending.map((s) => s.sampleName || s.sampleCode).join(', ')}.`);
  }
  if (analyses.length === 0 && samples.length) blockers.push('Las muestras no tienen análisis.');

  const model = buildReportModel(samples);
  blockers.push(...model.blockers);
  return { blockers, warnings: model.warnings, analyses, model };
}

async function checkResultsReport(requestId) {
  const request = await loadRequest(requestId);
  const { blockers, warnings, analyses } = evaluate(request);
  return {
    ready: blockers.length === 0,
    blockers,
    warnings,
    analyses,
    versions: request.reportVersions,
  };
}

// Informe de una solicitud completa. Con `preview` no queda registrado como versión.
async function generateResultsReport(requestId, { format = 'pdf', userId = null, preview = false } = {}) {
  const request = await loadRequest(requestId);
  const { blockers, warnings, model } = evaluate(request);
  if (blockers.length) {
    const error = requestError(`No se puede generar el informe. ${blockers.join(' ')}`);
    error.blockers = blockers;
    throw error;
  }
  if (!fs.existsSync(TEMPLATE_PATH)) throw requestError('No se encontró la plantilla DOCX del Informe de Resultados', 500);

  const { samples } = request;
  const analyses = samples.flatMap((s) => s.services);
  const versionsUsed = analyses.map((a) => a.resultVersions?.[0]).filter(Boolean);
  const analysisDates = [
    ...versionsUsed.map((v) => v.analysisDate),
    ...analyses.filter((a) => !a.resultVersions?.[0]).map((a) => a.startedAt),
  ].filter(Boolean).sort((a, b) => a - b);
  const lastIssue = samples.flatMap((s) => s.history).sort((a, b) => b.changedAt - a.changedAt)[0];
  const reviewer = lastIssue
    ? await prisma.user.findUnique({ where: { id: lastIssue.changedBy }, select: { fullName: true } })
    : null;
  const receivedDates = samples.map((s) => s.receivedAt).filter(Boolean).sort((a, b) => a - b);
  // Si las muestras tienen datos distintos, el encabezado los lista todos.
  const distinct = (field) => [...new Set(samples.map((s) => s[field]).filter(Boolean))].join('; ');
  const values = {
    cliente: requesterData(request).solicitanteNombre,
    fecha_recibido: formatDate(request.fechaRecepcion ?? receivedDates[0]),
    fecha_analisis: formatDate(analysisDates[0]),
    // La fecha del informe la pone el sistema, no se escribe a mano.
    fecha_reporte: formatDate(new Date()),
    direccion: requesterData(request).solicitanteDireccion ?? '',
    telefono: requesterData(request).solicitanteTelefono ?? '',
    muestra: request.tipoMuestra ?? request.externalSubmission?.sampleType ?? distinct('sampleName'),
    cantidad: distinct('cantidadRecibida') || request.cantidadPorEnvase || '',
    objetivo: distinct('objetivoAnalisis') || request.temaInvestigacion || '',
    numero_informe: request.requestNumber,
    // Si falta algún nombre, queda el espacio de la plantilla para escribirlo en el Word.
    analista: [...new Set(analyses.map((a) => a.assignedTo).filter(Boolean))].join(', ') || '[Nombre del analista]',
    responsable: reviewer?.fullName || '[Nombre del responsable]',
  };

  const zip = await JSZip.loadAsync(await fs.promises.readFile(TEMPLATE_PATH));
  for (const part of ['word/header1.xml', 'word/footer1.xml']) {
    const file = zip.file(part);
    if (file) zip.file(part, fillMarkers(await file.async('string'), values));
  }
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('La plantilla Word no contiene word/document.xml');
  const withBlocks = fillBlocks(await documentFile.async('string'), { tablas_resultados: renderTables(model) });
  zip.file('word/document.xml', fillMarkers(withBlocks, { ...values, nota: reportNote(model) }));

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'caba-informe-'));
  let buffer;
  try {
    const docx = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    if (format === 'docx') {
      buffer = docx;
    } else {
      const docxPath = path.join(dir, `informe-${request.requestNumber}.docx`);
      await fs.promises.writeFile(docxPath, docx);
      try {
        buffer = await convertDocxToPdf(docxPath, dir);
      } catch (error) {
        const err = requestError('No se pudo generar el PDF del informe. Verifica que LibreOffice esté instalado e inténtalo otra vez.', 500);
        err.cause = error;
        throw err;
      }
    }
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }

  let versionNumber = null;
  if (!preview) {
    const record = await prisma.$transaction(async (tx) => {
      const last = await tx.reportVersion.findFirst({ where: { requestId: request.id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } });
      return tx.reportVersion.create({
        data: {
          requestId: request.id,
          versionNumber: (last?.versionNumber ?? 0) + 1,
          generatedById: userId ?? 'system',
          format,
          resultVersionIds: versionsUsed.map((v) => v.id),
        },
      });
    });
    versionNumber = record.versionNumber;
  }
  return { buffer, requestNumber: request.requestNumber, versionNumber, warnings };
}

module.exports = { generateResultsReport, checkResultsReport, fillBlocks, fillMarkers, formatDate };
