// Tablas del Informe de Resultados. Una tabla por ensayo, con su método debajo:
//   Tratamiento | Repetición 1…n | Promedio ± DE   (o «Resultado final» en los cualitativos)
// Los parámetros y las bases (seca/húmeda) van como grupos de filas dentro de la tabla.
// El estilo copia el del PDF de referencia (Arial, verde CABA, filas que no se parten).
const { cleanUnit } = require('./readings');
const { computeFinal, standardDeviation } = require('./resultVersion.logic');

const GREEN = '2E8B35';
const PAGE_WIDTH = 9638;
const PENDING_TEXT = 'Por definir';
const BASIS_LABEL = { SECA: 'Base seca', HUMEDA: 'Base húmeda' };
const MIN_SIZE = 12;
const MAX_SIZE = 20;
const KEEP_TOGETHER_LIMIT = 28;

const escapeXml = (value) => String(value ?? '').replace(/[<>&"']/g, (c) => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
})[c]);

const comma = (value, decimals) => Number(value).toFixed(decimals).replace('.', ',');
const numberOf = (value) => (value === null || value === undefined || value === '' ? null : Number(value));
const text = (value) => (typeof value === 'string' ? value.trim() : '');

// ---------- parámetros de un análisis ----------
function fromVersion(version) {
  return version.parameters.map((p) => ({
    name: p.name,
    kind: p.kind,
    unit: text(p.unit),
    basis: p.basis ?? null,
    finalMode: p.finalMode,
    finalNumber: numberOf(p.finalNumber),
    finalText: p.finalText ?? null,
    measurements: p.measurements.map((m) => ({
      repetition: m.repetition, valueNumber: numberOf(m.valueNumber), valueText: m.valueText ?? null, lessThan: m.lessThan === true,
    })),
  }));
}

// Resultados anteriores a las versiones: lecturas { dry, wet } o un número con su texto.
function legacyMeasurements(cells) {
  return cells.flatMap((raw, index) => {
    if (!raw) return [];
    const n = numberOf(raw.n);
    const t = text(raw.t);
    if (n !== null && !t) {
      return [{ repetition: index + 1, valueNumber: n, valueText: String(raw.n).replace('.', ','), lessThan: false }];
    }
    if (/^<\s*\d/.test(t)) {
      const digits = t.replace(/^<\s*/, '');
      return [{ repetition: index + 1, valueNumber: Number(digits.replace(',', '.')), valueText: digits.replace('.', ','), lessThan: true }];
    }
    return t ? [{ repetition: index + 1, valueNumber: null, valueText: t, lessThan: false }] : [];
  });
}

function legacyParameters(analysis) {
  const { result } = analysis;
  if (!result) return [];
  const name = analysis.service.name;
  const build = (cells, basis, unit, label = name) => {
    const measurements = legacyMeasurements(cells);
    if (!measurements.length) return [];
    const qualitative = measurements.some((m) => m.valueNumber === null);
    return [{
      name: label, kind: qualitative ? 'CUALITATIVO' : 'NUMERICO', unit: qualitative ? '' : cleanUnit(unit),
      basis: qualitative ? null : basis, finalMode: 'PROMEDIO', finalNumber: null, finalText: null, measurements,
    }];
  };
  if (result.readings) {
    const dry = result.readings.dry || [];
    const wet = result.readings.wet || [];
    const hasWet = wet.some(Boolean);
    return [...build(dry, hasWet ? 'SECA' : null, result.unit), ...build(wet, 'HUMEDA', result.unit)];
  }
  const first = build([{ n: result.resultNumber, t: result.resultText }], null, result.unit);
  const second = numberOf(result.resultNumber2) !== null
    ? build([{ n: result.resultNumber2 }], null, result.unit2, `${name} (${text(result.unit2)})`)
    : [];
  return [...first, ...second];
}

// ---------- resultado final de una fila ----------
function finalOf(parameter) {
  const final = computeFinal(parameter);
  if (final.pending) return { text: PENDING_TEXT, pending: true };
  if (parameter.kind === 'CUALITATIVO') return { text: final.text, pending: false };
  if (parameter.finalMode === 'MANUAL') return { text: final.text || comma(final.number, 2), pending: false };
  const values = parameter.measurements.filter((m) => m.valueNumber !== null).map((m) => m.valueNumber);
  // Con una sola repetición no hay desviación.
  return {
    text: values.length > 1 ? `${comma(final.number, 2)} ± ${comma(standardDeviation(values), 2)}` : comma(final.number, 2),
    pending: false,
  };
}

function cellText(measurement, kind) {
  if (!measurement) return '';
  if (kind === 'CUALITATIVO') return measurement.valueText || '';
  const shown = measurement.valueText ?? comma(measurement.valueNumber, 4);
  return measurement.lessThan ? `< ${shown}` : shown;
}

// ---------- modelo ----------
// samples: muestras con sus análisis (service, result, y la última versión aprobada en resultVersions).
function buildReportModel(samples) {
  const ensayos = new Map();
  const blockers = [];
  const warnings = [];

  for (const sample of samples) {
    const sampleLabel = sample.sampleName || sample.sampleCode;
    for (const analysis of sample.services) {
      const version = analysis.resultVersions?.[0] ?? null;
      const parameters = version ? fromVersion(version) : legacyParameters(analysis);
      if (!parameters.length) continue;
      if (!ensayos.has(analysis.serviceId)) {
        ensayos.set(analysis.serviceId, { serviceId: analysis.serviceId, name: analysis.service.name, methods: new Set(), groups: new Map(), missingMethod: false });
      }
      const ensayo = ensayos.get(analysis.serviceId);
      const method = text(version?.method) || text(analysis.method) || text(analysis.service.method);
      if (method) ensayo.methods.add(method);
      else ensayo.missingMethod = true;

      const repeated = sample.services.filter((a) => a.serviceId === analysis.serviceId).length > 1;
      const label = repeated ? `${sampleLabel} (análisis ${analysis.repeticion})` : sampleLabel;
      for (const parameter of parameters) {
        const key = `${parameter.name.toLowerCase()}|${parameter.basis ?? ''}`;
        if (!ensayo.groups.has(key)) {
          ensayo.groups.set(key, { name: parameter.name, basis: parameter.basis, kind: parameter.kind, units: new Set(), missingUnit: false, rows: [] });
        }
        const group = ensayo.groups.get(key);
        if (parameter.kind === 'NUMERICO') {
          if (parameter.unit) group.units.add(parameter.unit);
          else group.missingUnit = true;
        }
        group.rows.push({ label, parameter, final: finalOf(parameter) });
      }
    }
  }

  const list = [...ensayos.values()].map((ensayo) => {
    const groups = [...ensayo.groups.values()].map((group) => ({ ...group, unit: [...group.units][0] ?? '' }));
    if (ensayo.missingMethod) blockers.push(`${ensayo.name}: falta el método de ensayo. Escríbelo en el servicio o pide al analista que lo indique.`);
    if (ensayo.methods.size > 1) {
      blockers.push(`${ensayo.name}: las muestras tienen métodos distintos (${[...ensayo.methods].join('; ')}). Un ensayo lleva un solo método en el informe.`);
    }
    for (const group of groups) {
      const where = `${ensayo.name}${groups.length > 1 || group.basis ? ` · ${group.basis ? `${group.name} (${BASIS_LABEL[group.basis].toLowerCase()})` : group.name}` : ''}`;
      if (group.missingUnit) blockers.push(`${where}: falta la unidad.`);
      if (group.units.size > 1) blockers.push(`${where}: tiene unidades distintas (${[...group.units].join('; ')}).`);
      for (const row of group.rows.filter((r) => r.final.pending)) {
        warnings.push(`${where}, ${row.label}: el resultado final queda «${PENDING_TEXT}». El laboratorio debe definirlo.`);
      }
    }
    return { serviceId: ensayo.serviceId, name: ensayo.name, method: [...ensayo.methods][0] ?? '', groups };
  });
  return { ensayos: list, blockers, warnings };
}

// ---------- geometría ----------
const longest = (texts, min = 4) => Math.max(min, ...texts.map((t) => String(t).length));

// Mayor tamaño de letra (en medios puntos) con el que cabe el texto más largo en una casilla.
function fitSize(width, chars) {
  for (let size = MAX_SIZE; size > MIN_SIZE; size -= 1) {
    if (chars * 0.58 * (size / 2) * 20 + 140 <= width) return size;
  }
  return MIN_SIZE;
}

function groupTitle(ensayo, group) {
  const names = new Set(ensayo.groups.map((g) => g.name.toLowerCase()));
  if (group.kind === 'CUALITATIVO') return ensayo.groups.length > 1 ? group.name : '';
  const unit = group.unit ? ` (${group.unit})` : '';
  if (group.basis) {
    return names.size === 1 ? `${BASIS_LABEL[group.basis]}${unit}` : `${group.name}, ${BASIS_LABEL[group.basis].toLowerCase()}${unit}`;
  }
  if (ensayo.groups.length === 1) return group.unit ? `Unidad: ${group.unit}` : '';
  return `${group.name}${unit}`;
}

function tableGeometry(ensayo) {
  const rows = ensayo.groups.flatMap((g) => g.rows);
  const reps = Math.max(1, ...rows.flatMap((r) => r.parameter.measurements.map((m) => m.repetition)));
  const allQualitative = ensayo.groups.every((g) => g.kind === 'CUALITATIVO');
  const finalHeader = allQualitative ? 'Resultado final' : reps === 1 ? 'Resultado' : 'Promedio ± DE';
  const labels = rows.map((r) => r.label);
  const finals = rows.map((r) => r.final.text);
  const first = Math.min(2600, Math.max(1500, longest(labels, 11) * 105 + 200));
  const finalWidth = Math.min(2800, Math.max(1500, longest([...finals, finalHeader], 8) * 112 + 200));
  const repWidth = Math.floor((PAGE_WIDTH - first - finalWidth) / reps);
  const wide = repWidth >= 1500;
  const repHeader = (i) => (wide ? `Repetición ${i}` : `R${i}`);
  const cells = rows.flatMap((r) => r.parameter.measurements.map((m) => cellText(m, r.parameter.kind)));
  const size = fitSize(repWidth, longest([...cells, repHeader(reps)], 6));
  return { rows, reps, finalHeader, first, finalWidth, repWidth, repHeader, size, sizeFinal: fitSize(finalWidth, longest([...finals, finalHeader], 8)) };
}

// ---------- XML ----------
const MARGIN = (side = 90) => `<w:tcMar><w:top w:type="dxa" w:w="60"/><w:left w:type="dxa" w:w="${side}"/><w:bottom w:type="dxa" w:w="60"/><w:right w:type="dxa" w:w="${side}"/></w:tcMar>`;
const FONT = '<w:rFonts w:ascii="Arial" w:cs="Arial" w:eastAsia="Arial" w:hAnsi="Arial"/>';

function cell({ width, content = '', size, bold = false, color, fill, span, keepNext = true, align = 'center' }) {
  const props = [
    `<w:tcW w:type="dxa" w:w="${width}"/>`,
    span ? `<w:gridSpan w:val="${span}"/>` : '',
    fill ? `<w:shd w:fill="${fill}" w:color="auto" w:val="clear"/>` : '',
    MARGIN(width < 760 ? 40 : 90),
    '<w:vAlign w:val="center"/>',
  ].join('');
  const run = `<w:r><w:rPr>${FONT}${bold ? '<w:b/><w:bCs/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(content)}</w:t></w:r>`;
  return `<w:tc><w:tcPr>${props}</w:tcPr><w:p><w:pPr>${keepNext ? '<w:keepNext/>' : ''}<w:spacing w:before="0" w:after="0"/><w:jc w:val="${align}"/></w:pPr>${run}</w:p></w:tc>`;
}

const row = (cells, header = false) => `<w:tr><w:trPr><w:cantSplit/>${header ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;

function table(grid, rows) {
  return '<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="9638"/><w:tblLayout w:type="fixed"/><w:tblBorders>'
    + `<w:top w:val="single" w:color="${GREEN}" w:sz="12"/><w:left w:val="none" w:color="auto" w:sz="0"/>`
    + `<w:bottom w:val="single" w:color="${GREEN}" w:sz="8"/><w:right w:val="none" w:color="auto" w:sz="0"/>`
    + '<w:insideH w:val="single" w:color="BFCFBF" w:sz="4"/><w:insideV w:val="none" w:color="auto" w:sz="0"/></w:tblBorders></w:tblPr>'
    + `<w:tblGrid>${grid.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}

const title = (name) => `<w:p><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/></w:pPr><w:r><w:rPr>${FONT}<w:b/><w:bCs/><w:color w:val="222222"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t xml:space="preserve">${escapeXml(name)}</w:t></w:r></w:p>`;
const methodLine = (method) => `<w:p><w:pPr><w:spacing w:before="100" w:after="160"/></w:pPr><w:r><w:rPr>${FONT}<w:b/><w:bCs/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">Método de ensayo: </w:t></w:r><w:r><w:rPr>${FONT}<w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">${escapeXml(method)}</w:t></w:r></w:p>`;
const plain = (content) => `<w:p><w:r><w:rPr>${FONT}<w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">${escapeXml(content)}</w:t></w:r></w:p>`;

function renderEnsayo(ensayo, geometry, size) {
  const { rows, reps, finalHeader, first, finalWidth, repWidth, repHeader } = geometry;
  const columns = 1 + reps + 1;
  const lines = rows.length + ensayo.groups.filter((g) => groupTitle(ensayo, g)).length;
  const together = lines <= KEEP_TOGETHER_LIMIT;
  const widths = [first, ...Array.from({ length: reps }, () => repWidth), finalWidth];
  // El resto de la tabla cabe justo en la página: lo que sobra de la división va a la última repetición.
  widths[widths.length - 2] += PAGE_WIDTH - widths.reduce((a, b) => a + b, 0);
  const head = [
    cell({ width: first, content: 'Tratamiento', size, bold: true, fill: 'E8F3E8' }),
    ...Array.from({ length: reps }, (_, i) => cell({ width: widths[1 + i], content: repHeader(i + 1), size, bold: true, fill: 'E8F3E8' })),
    cell({ width: finalWidth, content: finalHeader, size, bold: true, fill: 'E8F3E8' }),
  ];
  const body = [];
  for (const group of ensayo.groups) {
    const heading = groupTitle(ensayo, group);
    if (heading) {
      body.push(row([cell({ width: PAGE_WIDTH, content: heading, size, bold: true, color: GREEN, fill: 'F0F7F0', span: columns, align: 'left', keepNext: together })]));
    }
    for (const entry of group.rows) {
      const byRepetition = new Map(entry.parameter.measurements.map((m) => [m.repetition, m]));
      body.push(row([
        cell({ width: first, content: entry.label, size, bold: true, keepNext: together }),
        ...Array.from({ length: reps }, (_, i) => cell({
          width: widths[1 + i], content: cellText(byRepetition.get(i + 1), entry.parameter.kind), size, keepNext: together,
        })),
        cell({ width: finalWidth, content: entry.final.text, size, bold: true, color: entry.final.pending ? 'B45309' : undefined, keepNext: together }),
      ]));
    }
  }
  return title(ensayo.name) + table(widths, [row(head, true), ...body]) + methodLine(ensayo.method);
}

// Todas las tablas usan el mismo tamaño de letra: el que le cabe a la más ancha.
function renderTables(model) {
  if (!model.ensayos.length) return plain('Sin resultados registrados.');
  const geometries = model.ensayos.map(tableGeometry);
  const size = Math.min(...geometries.map((g) => Math.min(g.size, g.sizeFinal)));
  return model.ensayos.map((ensayo, i) => renderEnsayo(ensayo, geometries[i], size)).join('');
}

// ---------- nota al pie ----------
function reportNote(model) {
  const groups = model.ensayos.flatMap((e) => e.groups);
  const parts = [];
  if (groups.some((g) => g.kind === 'NUMERICO' && g.rows.some((r) => r.parameter.measurements.length > 1 && !r.final.pending))) {
    parts.push('Promedio ± DE: promedio y desviación estándar de las repeticiones.');
  }
  if (groups.some((g) => g.basis)) {
    parts.push('Base seca: sin contar el agua de la muestra. Base húmeda: en la muestra tal como se recibió.');
  }
  return parts.join(' ');
}

module.exports = {
  PENDING_TEXT, buildReportModel, legacyParameters, fromVersion, finalOf, cellText, groupTitle, renderTables, reportNote,
};
