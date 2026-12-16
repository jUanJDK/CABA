const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const JSZip = require('jszip');
const { PDFDocument, StandardFonts, PageSizes, rgb } = require('pdf-lib');
const { prisma } = require('../db/prisma');

const execFileAsync = promisify(execFile);
const TEMPLATE_PATH = path.join(__dirname, '../../templates/formato_solicitud_analisis.docx');
const XML_TEXT_NODE = /(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g;

function escapeXml(value) {
  return String(value ?? '').replace(/[<>&"']/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;',
  })[character]);
}

function replaceRegexInTextNodes(xml, regex, replacements) {
  const nodes = [];
  const joined = xml.replace(XML_TEXT_NODE, (whole, open, value, close) => {
    nodes.push({ open, value, close });
    return whole;
  });
  const text = nodes.map((node) => node.value).join('');
  const matches = [...text.matchAll(regex)];
  if (matches.length < replacements.length) {
    throw new Error(`La plantilla no contiene todos los espacios requeridos (${matches.length}/${replacements.length})`);
  }

  const offsets = [];
  let offset = 0;
  for (const node of nodes) {
    offsets.push({ start: offset, end: offset + node.value.length });
    offset += node.value.length;
  }
  const editsByNode = nodes.map(() => []);
  matches.slice(0, replacements.length).forEach((match, matchIndex) => {
    const start = match.index;
    const end = start + match[0].length;
    let first = true;
    offsets.forEach((nodeOffset, nodeIndex) => {
      const overlapStart = Math.max(start, nodeOffset.start);
      const overlapEnd = Math.min(end, nodeOffset.end);
      if (overlapStart >= overlapEnd) return;
      editsByNode[nodeIndex].push({
        start: overlapStart - nodeOffset.start,
        end: overlapEnd - nodeOffset.start,
        value: first ? escapeXml(replacements[matchIndex]) : '',
      });
      first = false;
    });
  });

  let nodeIndex = 0;
  return joined.replace(XML_TEXT_NODE, (whole, open, original, close) => {
    const edits = editsByNode[nodeIndex++].sort((a, b) => a.start - b.start);
    if (!edits.length) return whole;
    let cursor = 0;
    let value = '';
    for (const edit of edits) {
      value += original.slice(cursor, edit.start) + edit.value;
      cursor = edit.end;
    }
    value += original.slice(cursor);
    return `${open}${value}${close}`;
  });
}

function setCellText(cellXml, value) {
  const safeText = escapeXml(value);
  let usedFirst = false;
  let updated = cellXml.replace(XML_TEXT_NODE, (whole, open, _text, close) => {
    if (usedFirst) return `${open}${close}`;
    usedFirst = true;
    return `${open}${safeText}${close}`;
  });
  if (!usedFirst) {
    updated = updated.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/, (paragraph) => (
      paragraph.replace('</w:p>', `<w:r><w:t xml:space="preserve">${safeText}</w:t></w:r></w:p>`)
    ));
  }
  return updated;
}

function fillRow(rowXml, values) {
  let cellIndex = 0;
  return rowXml.replace(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g, (cell) => (
    setCellText(cell, values[cellIndex++] ?? '')
  ));
}

function setCheckbox(cellXml, selectedIndex) {
  let index = 0;
  return cellXml.replace(XML_TEXT_NODE, (whole, open, text, close) => {
    const value = text.replace(/□/g, () => (index++ === selectedIndex ? '☒' : '□'));
    return `${open}${value}${close}`;
  });
}

function replaceLabelValue(cellXml, label, value) {
  const escaped = escapeXml(value);
  let replaced = false;
  return cellXml.replace(XML_TEXT_NODE, (whole, open, text, close) => {
    if (replaced || !text.includes(label)) return whole;
    replaced = true;
    return `${open}${text.replace(label, `${label} ${escaped}`)}${close}`;
  });
}

function prependCellText(cellXml, value) {
  let done = false;
  return cellXml.replace(XML_TEXT_NODE, (whole, open, text, close) => {
    if (done) return whole;
    done = true;
    return `${open}${escapeXml(value)}${text}${close}`;
  });
}

function dateForDocument(value) {
  if (!value) return '';
  const iso = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  const [year, month, day] = iso.split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

function spacedField(value) {
  const text = value == null ? '' : String(value);
  return text ? `\u00a0${text}\u00a0\u00a0` : '\u00a0\u00a0';
}

function sampleCells(sample) {
  const analyses = (sample.services || [])
    .map(({ service }) => service ? `${service.code} - ${service.name}` : '')
    .filter(Boolean)
    .join('; ');
  const lotDate = [sample.lote, dateForDocument(sample.fechaElaboracion)].filter(Boolean).join(' / ');
  return [sample.sampleCode, sample.sampleName, analyses, lotDate];
}

function rowsOf(tableXml) {
  return [...tableXml.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)].map((match) => match[0]);
}

function rebuildTableRows(tableXml, rows) {
  const matches = [...tableXml.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)];
  if (matches.length === 0) throw new Error('La tabla de muestras de la plantilla está vacía');
  const start = matches[0].index;
  const last = matches.at(-1);
  const end = last.index + last[0].length;
  return tableXml.slice(0, start) + rows.join('') + tableXml.slice(end);
}

function addRepeatingHeader(rowXml) {
  if (rowXml.includes('<w:tblHeader')) return rowXml;
  if (rowXml.includes('<w:trPr')) {
    return rowXml.replace('</w:trPr>', '<w:tblHeader w:val="true"/></w:trPr>');
  }
  return rowXml.replace(/(<w:tr\b[^>]*>)/, '$1<w:trPr><w:tblHeader w:val="true"/></w:trPr>');
}

function keepRowTogether(rowXml) {
  if (rowXml.includes('<w:cantSplit')) return rowXml;
  if (rowXml.includes('<w:trPr')) {
    return rowXml.replace('</w:trPr>', '<w:cantSplit/></w:trPr>');
  }
  return rowXml.replace(/(<w:tr\b[^>]*>)/, '$1<w:trPr><w:cantSplit/></w:trPr>');
}

function makeContinuationTable(templateTable, samples) {
  const rows = rowsOf(templateTable);
  const header = addRepeatingHeader(rows[0]);
  const rowTemplate = rows[1];
  const dataRows = samples.map((sample) => keepRowTogether(fillRow(rowTemplate, sampleCells(sample))));
  return rebuildTableRows(templateTable, [header, ...dataRows]);
}

function continuationTitle(requestNumber) {
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="16"/></w:rPr><w:t>CONTINUACIÓN DE SOLICITUD ${escapeXml(requestNumber)}</w:t></w:r></w:p>`;
}

function pageBreak() {
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

function fillWordXml(documentXml, request) {
  let tableIndex = 0;
  let sampleTableTemplate;

  let updated = documentXml.replace(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g, (tableXml) => {
    const current = tableIndex++;
    if (current === 0) {
      const rows = rowsOf(tableXml);
      // El formato original combina los datos de solicitud y la primera tabla.
      // Separamos la tabla de muestras para que su encabezado pueda repetirse
      // correctamente si una celda con texto largo hace que ocupe otra página.
      return rebuildTableRows(tableXml, rows.slice(0, 5));
    }
    if (current === 1) {
      sampleTableTemplate = tableXml;
      let sampleTables = makeContinuationTable(tableXml, request.samples.slice(0, 14));
      const remainingSamples = request.samples.slice(14, 26);
      if (remainingSamples.length) {
        sampleTables += makeContinuationTable(sampleTableTemplate, remainingSamples);
      }
      for (let start = 26; start < request.samples.length; start += 26) {
        const pageSamples = request.samples.slice(start, start + 26);
        sampleTables += pageBreak()
          + continuationTitle(request.requestNumber)
          + makeContinuationTable(sampleTableTemplate, pageSamples);
      }
      return sampleTables;
    }
    if (current === 2) {
      const date = dateForDocument(request.fechaRecepcion);
      let rowIndex = 0;
      return tableXml.replace(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g, (rowXml) => {
        const currentRow = rowIndex++;
        if (currentRow === 0) return rowXml;
        let cellIndex = 0;
        return rowXml.replace(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g, (cellXml) => {
          const currentCell = cellIndex++;
          if (currentCell === 0) return replaceLabelValue(cellXml, 'Nombre:', request.recibidoPorNombre || '');
          if (currentCell === 1) {
            let cell = replaceLabelValue(cellXml, 'Nombre:', request.entregadoPorNombre || '');
            return replaceLabelValue(cell, 'N° CI:', request.entregadoPorCedula || '');
          }
          let cell = prependCellText(cellXml, `Nombre: ${request.receptadoPor?.fullName || ''}    `);
          cell = setCheckbox(cell, request.aceptada == null ? -1 : request.aceptada ? 0 : 1);
          cell = replaceLabelValue(cell, 'Fecha:', date);
          return replaceLabelValue(cell, 'No. de Muestras:', request.numeroMuestras);
        });
      });
    }
    return tableXml;
  });

  if (tableIndex < 3) throw new Error('La plantilla DOCX no tiene la estructura de tablas esperada');

  let firstTableRow = 0;
  updated = updated.replace(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g, (tableXml) => {
    if (firstTableRow++ !== 0) return tableXml;
    let rowIndex = 0;
    return tableXml.replace(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g, (rowXml) => {
      if (rowIndex++ !== 3) return rowXml;
      let cell = setCheckbox(rowXml, request.conservacion === 'AMBIENTE' ? 0 : request.conservacion === 'REFRIGERADA' ? 1 : 2);
      return replaceRegexInTextNodes(cell, /_+/g, [
          spacedField(request.procedenciaProvincia),
          spacedField(request.procedenciaCanton),
          spacedField(request.procedenciaParroquia),
          spacedField(request.responsableToma),
          spacedField(dateForDocument(request.fechaToma)),
          spacedField(request.tipoMuestra),
          spacedField(request.envase),
        request.cantidadPorEnvase || '',
      ]);
    });
  });

  let firstDataParagraph = true;
  updated = updated.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paragraph) => {
    const visibleText = [...paragraph.matchAll(XML_TEXT_NODE)].map((match) => match[2]).join('');
    if (visibleText.includes('Fecha de recepción de muestra:')) {
      return replaceRegexInTextNodes(paragraph, /_+/g, [dateForDocument(request.fechaRecepcion)]);
    }
    if (visibleText.includes('Observaciones:') && firstDataParagraph) {
      firstDataParagraph = false;
      if (!request.observaciones) return paragraph;
      // El formato actualizado ya no trae puntos para rellenar: se escribe tras la etiqueta.
      if (!/\.{15,}|…{5,}/.test(visibleText)) return replaceLabelValue(paragraph, 'Observaciones:', request.observaciones);
      return replaceRegexInTextNodes(paragraph, /\.{15,}|…{5,}/g, [request.observaciones]);
    }
    return paragraph;
  });

  let clientTable = 0;
  updated = updated.replace(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>/g, (tableXml) => {
    if (clientTable++ !== 0) return tableXml;
    let rowIndex = 0;
    return tableXml.replace(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g, (rowXml) => {
      if (rowIndex++ !== 1) return rowXml;
      let cellIndex = 0;
      return rowXml.replace(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g, (cellXml) => {
        if (cellIndex++ !== 0) return cellXml;
        return replaceRegexInTextNodes(cellXml, /_+/g, [
          spacedField(request.solicitanteNombre),
          spacedField(request.solicitanteDireccion),
          spacedField(request.solicitanteProvincia),
          spacedField(request.solicitanteCanton),
          spacedField(request.solicitanteTelefono),
          spacedField(request.solicitanteCorreo),
          spacedField(request.temaInvestigacion),
          request.tutor ?? '',
        ]);
      });
    });
  });

  return updated;
}

function displayValue(value) {
  return value == null || value === '' ? '—' : String(value);
}

function wrapText(text, font, size, maxWidth) {
  const words = String(text || '—').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !line) line = candidate;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrapped(page, text, x, y, width, font, size, color = rgb(0.12, 0.12, 0.12), maxLines = 3) {
  const lines = wrapText(displayValue(text), font, size, width).slice(0, maxLines);
  lines.forEach((line, index) => page.drawText(line, { x, y: y - index * (size + 1.2), size, font, color }));
}

async function renderFallbackPdf(request, templateZip) {
  const document = await PDFDocument.create();
  document.setTitle(`Solicitud de análisis ${request.requestNumber}`);
  document.setAuthor('Centro de Análisis Biológicos Agroalimentario');
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  let logoLeft, logoRight;
  try {
    const first = await templateZip.file('word/media/image1.png')?.async('nodebuffer');
    const second = await templateZip.file('word/media/image2.png')?.async('nodebuffer');
    if (first) logoLeft = await document.embedPng(first);
    if (second) logoRight = await document.embedPng(second);
  } catch { /* PDF fallback remains available without template images. */ }

  const [pageWidth, pageHeight] = PageSizes.A4;
  const margin = 32;
  const lineColor = rgb(0.2, 0.2, 0.2);
  const green = rgb(0, 0.48, 0.2);
  const gray = rgb(0.35, 0.35, 0.35);
  const dateText = dateForDocument(request.fechaRecepcion);

  const addHeader = (page, continuation = false) => {
    page.drawRectangle({ x: margin, y: pageHeight - 68, width: pageWidth - margin * 2, height: 52, borderWidth: 1, borderColor: lineColor });
    if (logoLeft) page.drawImage(logoLeft, { x: margin + 8, y: pageHeight - 60, width: 48, height: 36 });
    if (logoRight) page.drawImage(logoRight, { x: pageWidth - margin - 52, y: pageHeight - 60, width: 44, height: 36 });
    page.drawText('CENTRO DE ANÁLISIS BIOLÓGICOS AGROALIMENTARIO', { x: 115, y: pageHeight - 36, size: 9, font: bold, color: green });
    page.drawText(continuation ? `SOLICITUD DE ANÁLISIS — CONTINUACIÓN ${request.requestNumber}` : 'SOLICITUD DE ANÁLISIS', { x: 200, y: pageHeight - 53, size: 10, font: bold, color: green });
  };

  const drawFieldLine = (page, label, value, x, y, width, size = 8) => {
    page.drawText(`${label}:`, { x, y, size, font: bold, color: gray });
    drawWrapped(page, value, x + 105, y, width - 105, font, size, lineColor, 2);
  };

  const drawSharedRows = (page, samples, yTop, rowHeight = 18) => {
    const x = margin;
    const widths = [92, 145, 190, 104];
    const labels = ['CÓDIGO DE MUESTRA LABORATORIO', 'IDENTIFICACIÓN (TRATAMIENTOS)', 'ANÁLISIS SOLICITADOS', 'LOTE / FECHA'];
    const headerHeight = 28;
    const tableWidth = widths.reduce((sum, width) => sum + width, 0);
    page.drawRectangle({ x, y: yTop - headerHeight, width: tableWidth, height: headerHeight, color: rgb(0.92, 0.95, 0.92), borderWidth: 0.8, borderColor: lineColor });
    let colX = x;
    labels.forEach((label, i) => {
      drawWrapped(page, label, colX + 3, yTop - 10, widths[i] - 6, bold, 6.2, lineColor, 2);
      if (i > 0) page.drawLine({ start: { x: colX, y: yTop }, end: { x: colX, y: yTop - headerHeight - samples.length * rowHeight }, thickness: 0.6, color: lineColor });
      colX += widths[i];
    });
    let y = yTop - headerHeight;
    for (const sample of samples) {
      y -= rowHeight;
      page.drawLine({ start: { x, y }, end: { x: x + tableWidth, y }, thickness: 0.5, color: lineColor });
      const cells = sampleCells(sample);
      let cellX = x;
      cells.forEach((value, i) => {
        drawWrapped(page, value, cellX + 3, y + rowHeight - 8, widths[i] - 6, font, 6.5, lineColor, 2);
        cellX += widths[i];
      });
    }
    page.drawRectangle({ x, y: yTop - headerHeight - samples.length * rowHeight, width: tableWidth, height: headerHeight + samples.length * rowHeight, borderWidth: 0.8, borderColor: lineColor });
    return yTop - headerHeight - samples.length * rowHeight;
  };

  const page1 = document.addPage(PageSizes.A4);
  addHeader(page1);
  page1.drawText(`Fecha de recepción de muestra: ${dateText}`, { x: margin, y: pageHeight - 86, size: 8, font: bold });
  page1.drawRectangle({ x: margin, y: pageHeight - 214, width: pageWidth - margin * 2, height: 116, borderWidth: 0.8, borderColor: lineColor });
  page1.drawText('DATOS DEL CLIENTE', { x: margin + 8, y: pageHeight - 112, size: 9, font: bold, color: green });
  drawFieldLine(page1, 'Solicitante', request.solicitanteNombre, margin + 8, pageHeight - 130, 520);
  drawFieldLine(page1, 'Dirección', request.solicitanteDireccion, margin + 8, pageHeight - 145, 520);
  drawFieldLine(page1, 'Provincia / Cantón', `${request.solicitanteProvincia} / ${request.solicitanteCanton}`, margin + 8, pageHeight - 160, 520);
  drawFieldLine(page1, 'Teléfono / Correo', `${request.solicitanteTelefono} / ${request.solicitanteCorreo}`, margin + 8, pageHeight - 175, 520);
  drawFieldLine(page1, 'Tema / Tutor', `${request.temaInvestigacion} / ${request.tutor}`, margin + 8, pageHeight - 190, 520);
  page1.drawRectangle({ x: margin, y: pageHeight - 337, width: pageWidth - margin * 2, height: 110, borderWidth: 0.8, borderColor: lineColor });
  page1.drawText('DATOS DE LA MUESTRA (COMPARTIDOS)', { x: margin + 8, y: pageHeight - 241, size: 9, font: bold, color: green });
  drawFieldLine(page1, 'Conservación', request.conservacion, margin + 8, pageHeight - 260, 520);
  drawFieldLine(page1, 'Procedencia', `${request.procedenciaProvincia} / ${request.procedenciaCanton} / ${request.procedenciaParroquia}`, margin + 8, pageHeight - 275, 520);
  drawFieldLine(page1, 'Responsable / toma', `${request.responsableToma} / ${dateForDocument(request.fechaToma)}`, margin + 8, pageHeight - 290, 520);
  drawFieldLine(page1, 'Tipo / envase', `${request.tipoMuestra} / ${request.envase}`, margin + 8, pageHeight - 305, 520);
  drawFieldLine(page1, 'Cantidad por envase', request.cantidadPorEnvase, margin + 8, pageHeight - 320, 520);
  page1.drawText('TIPOS DE ANÁLISIS', { x: margin, y: pageHeight - 357, size: 9, font: bold, color: green });
  drawSharedRows(page1, request.samples.slice(0, 14), pageHeight - 366, 17);

  const page2 = document.addPage(PageSizes.A4);
  addHeader(page2, request.samples.length > 14);
  const remainingMain = request.samples.slice(14, 26);
  let lowerY = drawSharedRows(page2, remainingMain, pageHeight - 88, 19);
  const continuationPages = [];
  for (let start = 26; start < request.samples.length; start += 26) {
    const page = document.addPage(PageSizes.A4);
    addHeader(page, true);
    const chunk = request.samples.slice(start, start + 26);
    lowerY = drawSharedRows(page, chunk, pageHeight - 88, 17);
    continuationPages.push({ page, lowerY });
  }

  const signoffPage = continuationPages.length ? document.addPage(PageSizes.A4) : page2;
  const signoffStart = continuationPages.length ? pageHeight - 88 : lowerY - 24;
  if (continuationPages.length) addHeader(signoffPage, true);
  const noteY = signoffStart - 24;
  page2.drawText('1 Espacio de uso exclusivo para Personal del Laboratorio.', { x: margin, y: pageHeight - 380, size: 6.5, font, color: gray });
  page2.drawText('2 Análisis solicitado: registrar los métodos según la orden de trabajo; detallar excepciones en observaciones.', { x: margin, y: pageHeight - 391, size: 6.5, font, color: gray });
  const obsPage = continuationPages.length ? signoffPage : page2;
  const obsY = continuationPages.length ? noteY : Math.min(lowerY - 70, pageHeight - 435);
  obsPage.drawText('Observaciones:', { x: margin, y: obsY, size: 8, font: bold, color: gray });
  drawWrapped(obsPage, request.observaciones, margin + 80, obsY, pageWidth - 120, font, 7.5, lineColor, 3);
  const signatureY = obsY - 55;
  const signatureWidth = (pageWidth - margin * 2) / 3;
  const signatureLabels = [
    `Recibido por: ${request.recibidoPorNombre || ''}\nFirma: _____________________`,
    `Entregado por: ${request.entregadoPorNombre || ''}\nCI: ${request.entregadoPorCedula || ''}\nFirma: _____________________`,
    `Receptado por: ${request.receptadoPor?.fullName || ''}\nAceptado: ${request.aceptada == null ? '[ ] SÍ   [ ] NO' : request.aceptada ? '[X] SÍ   [ ] NO' : '[ ] SÍ   [X] NO'}\nFecha: ${dateText}  Muestras: ${request.numeroMuestras}`,
  ];
  signatureLabels.forEach((label, index) => {
    const x = margin + index * signatureWidth;
    obsPage.drawRectangle({ x, y: signatureY - 48, width: signatureWidth - 4, height: 58, borderWidth: 0.7, borderColor: lineColor });
    label.split('\n').forEach((line, lineIndex) => pageText(obsPage, line, x + 5, signatureY - 5 - lineIndex * 12, font, 6.5));
  });
  obsPage.drawText('Para estudiantes UTM-FA enviar anteproyecto al correo: diego.segovia@utm.edu.ec', { x: margin, y: Math.max(24, signatureY - 64), size: 6.5, font, color: gray });
  return Buffer.from(await document.save());

  function pageText(page, text, x, y, embeddedFont, size) {
    page.drawText(text, { x, y, font: embeddedFont, size, color: lineColor });
  }
}

async function convertDocxToPdf(docxPath, outputDirectory) {
  const command = process.env.LIBREOFFICE_BIN || 'libreoffice';
  const profile = path.join(outputDirectory, 'lo-profile');
  await fs.promises.mkdir(profile, { recursive: true });
  await execFileAsync(command, [
    '--headless',
    `-env:UserInstallation=file://${profile}`,
    '--convert-to', 'pdf',
    '--outdir', outputDirectory,
    docxPath,
  ], { timeout: 90000, maxBuffer: 1024 * 1024, windowsHide: true });
  const pdfPath = path.join(outputDirectory, `${path.basename(docxPath, '.docx')}.pdf`);
  return fs.promises.readFile(pdfPath);
}

async function generateRequestPdf(id, { format = 'pdf' } = {}) {
  const numericId = Number.parseInt(id, 10);
  if (!Number.isInteger(numericId)) {
    const err = new Error('ID de solicitud inválido');
    err.statusCode = 400;
    throw err;
  }
  const request = await prisma.request.findUnique({
    where: { id: numericId },
    include: {
      client: true,
      receptadoPor: { select: { id: true, fullName: true, email: true } },
      samples: {
        orderBy: { createdAt: 'asc' },
        include: { services: { include: { service: { select: { code: true, name: true } } } } },
      },
    },
  });
  if (!request) {
    const err = new Error('Solicitud no encontrada');
    err.statusCode = 404;
    throw err;
  }

  if (!fs.existsSync(TEMPLATE_PATH)) {
    const err = new Error('No se encontró la plantilla DOCX de Solicitud de Análisis');
    err.statusCode = 500;
    throw err;
  }

  const templateBytes = await fs.promises.readFile(TEMPLATE_PATH);
  const zip = await JSZip.loadAsync(templateBytes);
  const headerFile = zip.file('word/header1.xml');
  if (headerFile) {
    const headerXml = await headerFile.async('string');
    const adjustedHeader = headerXml.replace(
      /(<w:tblpPr\b[^>]*\bw:tblpY=")\d+(")/,
      (_match, before, after) => `${before}800${after}`,
    );
    if (adjustedHeader !== headerXml) zip.file('word/header1.xml', adjustedHeader);
  }
  const documentRequest = {
    ...request,
    solicitanteNombre: request.solicitanteNombre ?? request.client.name,
    solicitanteCedula: request.solicitanteCedula ?? request.client.cedula,
    solicitanteDireccion: request.solicitanteDireccion ?? request.client.address,
    solicitanteCiudad: request.solicitanteCiudad ?? request.client.city,
    solicitanteTelefono: request.solicitanteTelefono ?? request.client.phone,
    solicitanteCorreo: request.solicitanteCorreo ?? request.client.email,
    numeroMuestras: request.numeroMuestras ?? request.samples.length,
  };
  const documentFile = zip.file('word/document.xml');
  if (!documentFile) throw new Error('La plantilla Word no contiene word/document.xml');
  let sourceXml = await documentFile.async('string');
  // LibreOffice lets overflowing table rows occupy the floating header area
  // unless the body margin reserves enough room for the original letterhead.
  sourceXml = sourceXml.replace(
    /(<w:pgMar\b[^>]*\bw:top=")\d+(")/,
    (_match, before, after) => `${before}1450${after}`,
  );
  const filledXml = fillWordXml(sourceXml, documentRequest);
  zip.file('word/document.xml', filledXml);

  const temporaryDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'caba-request-'));
  try {
    const docxPath = path.join(temporaryDirectory, `solicitud-${request.requestNumber}.docx`);
    const docx = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    if (format === 'docx') return { buffer: docx, generatedBy: 'plantilla', requestNumber: request.requestNumber };
    await fs.promises.writeFile(docxPath, docx);
    try {
      return { buffer: await convertDocxToPdf(docxPath, temporaryDirectory), generatedBy: 'libreoffice', requestNumber: request.requestNumber };
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Conversión DOCX falló; se usa PDF de respaldo:', error.message);
      return { buffer: await renderFallbackPdf(documentRequest, zip), generatedBy: 'pdf-lib-fallback', requestNumber: request.requestNumber };
    }
  } finally {
    await fs.promises.rm(temporaryDirectory, { recursive: true, force: true });
  }
}

module.exports = { generateRequestPdf, convertDocxToPdf };
