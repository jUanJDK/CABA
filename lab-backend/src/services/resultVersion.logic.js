// Lógica pura de los resultados por versión: validación de lo que envía el analista, resultado
// final de cada parámetro y reglas de estado. No toca la base de datos.

const QUALITATIVE_OPTIONS = ['Presencia', 'Ausencia', 'Positivo', 'Negativo'];
const MAX_PARAMETERS = 30;
const MAX_REPETITIONS = 20;
const NUMBER = /^-?\d+([.,]\d+)?$/;
const LESS_THAN_NUMBER = /^<?\s*-?\d+([.,]\d+)?$/;

function requestError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

const toNumber = (text) => Number(String(text).trim().replace(',', '.'));
const clean = (value) => (typeof value === 'string' ? value.trim() : '');

// ---------- estadística ----------
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;

// Desviación estándar de la muestra (n − 1), la que reproduce el ejemplo del laboratorio.
function standardDeviation(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
}

// Resultado final de un parámetro ya validado.
//  - Manual: lo que escribió el analista.
//  - Promedio (numérico): el promedio de las repeticiones. Con valores «menor que» no se calcula.
//  - Cualitativo: la opción común, si todas las repeticiones coinciden.
// «pending» indica que el laboratorio debe definir el resultado.
function computeFinal(parameter) {
  if (parameter.finalMode === 'MANUAL') {
    if (parameter.kind === 'NUMERICO') {
      const hasNumber = parameter.finalNumber !== null && parameter.finalNumber !== undefined;
      return hasNumber || parameter.finalText
        ? { number: hasNumber ? parameter.finalNumber : null, text: parameter.finalText ?? null, pending: false }
        : { number: null, text: null, pending: true };
    }
    return parameter.finalText
      ? { number: null, text: parameter.finalText, pending: false }
      : { number: null, text: null, pending: true };
  }
  const filled = parameter.measurements.filter((m) => m.valueText || m.valueNumber !== null);
  if (!filled.length) return { number: null, text: null, pending: true };
  if (parameter.kind === 'CUALITATIVO') {
    const options = [...new Set(filled.map((m) => m.valueText))];
    return options.length === 1
      ? { number: null, text: options[0], pending: false }
      : { number: null, text: null, pending: true };
  }
  if (filled.some((m) => m.lessThan)) return { number: null, text: null, pending: true };
  return { number: mean(filled.map((m) => m.valueNumber)), text: null, pending: false };
}

// ---------- validación del envío ----------
function parseDate(value) {
  if (value === undefined || value === null || value === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw requestError('La fecha de análisis no es válida.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw requestError('La fecha de análisis no es válida.');
  return date;
}

function parseMeasurement(raw, parameter, label) {
  const lessThan = raw?.lessThan === true;
  const text = clean(raw?.value === undefined || raw?.value === null ? '' : String(raw.value));
  if (parameter.kind === 'CUALITATIVO') {
    if (!text) return { valueNumber: null, valueText: null, lessThan: false };
    if (!QUALITATIVE_OPTIONS.includes(text)) throw requestError(`${label}: «${text}» no es una opción válida.`);
    return { valueNumber: null, valueText: text, lessThan: false };
  }
  if (!text) return { valueNumber: null, valueText: null, lessThan: false };
  if (!NUMBER.test(text)) throw requestError(`${label}: «${text}» no es un número.`);
  return { valueNumber: toNumber(text), valueText: text.replace('.', ','), lessThan };
}

// Valida y normaliza lo que envía el formulario.
// { method, analysisDate, observations, parameters: [{ name, kind, unit, basis, finalMode, finalValue,
//   measurements: [{ value, lessThan }] }] }
// Con `submit` también se exige que el resultado esté completo.
function parsePayload(raw, { submit = false } = {}) {
  if (!raw || typeof raw !== 'object') throw requestError('Faltan los datos del resultado.');
  const list = Array.isArray(raw.parameters) ? raw.parameters : [];
  if (!list.length) throw requestError('Agrega al menos un parámetro.');
  if (list.length > MAX_PARAMETERS) throw requestError(`Se admiten hasta ${MAX_PARAMETERS} parámetros.`);

  const seen = new Set();
  const parameters = list.map((item, index) => {
    const name = clean(item?.name);
    const label = name ? `«${name}»` : `El parámetro ${index + 1}`;
    if (!name) throw requestError(`Escribe el nombre del parámetro ${index + 1}.`);
    if (name.length > 120) throw requestError(`${label}: el nombre es demasiado largo.`);
    const kind = item?.kind === 'CUALITATIVO' ? 'CUALITATIVO' : item?.kind === 'NUMERICO' ? 'NUMERICO' : null;
    if (!kind) throw requestError(`${label}: elige si es numérico o cualitativo.`);
    const basis = item?.basis === 'SECA' || item?.basis === 'HUMEDA' ? item.basis : null;
    if (kind === 'CUALITATIVO' && basis) throw requestError(`${label}: un resultado cualitativo no lleva base.`);
    const key = `${name.toLowerCase()}|${basis ?? ''}`;
    if (seen.has(key)) throw requestError(`${label}: el parámetro está repetido${basis ? ' con la misma base' : ''}.`);
    seen.add(key);

    const unit = kind === 'NUMERICO' ? clean(item?.unit).slice(0, 30) || null : null;
    if (submit && kind === 'NUMERICO' && !unit) throw requestError(`${label}: elige la unidad.`);

    const rawMeasurements = Array.isArray(item?.measurements) ? item.measurements : [];
    if (!rawMeasurements.length) throw requestError(`${label}: agrega al menos una repetición.`);
    if (rawMeasurements.length > MAX_REPETITIONS) throw requestError(`${label}: se admiten hasta ${MAX_REPETITIONS} repeticiones.`);
    const measurements = rawMeasurements.map((m, i) => ({
      repetition: i + 1,
      ...parseMeasurement(m, { kind }, `${label}, repetición ${i + 1}`),
    }));
    if (submit && measurements.some((m) => m.valueNumber === null && !m.valueText)) {
      throw requestError(`${label}: completa todas las repeticiones o quita las que sobren.`);
    }

    const finalMode = item?.finalMode === 'MANUAL' ? 'MANUAL' : 'PROMEDIO';
    let finalNumber = null;
    let finalText = null;
    const finalRaw = clean(item?.finalValue === undefined || item?.finalValue === null ? '' : String(item.finalValue));
    if (finalMode === 'MANUAL' && finalRaw) {
      if (kind === 'CUALITATIVO') {
        if (!QUALITATIVE_OPTIONS.includes(finalRaw)) throw requestError(`${label}: el resultado final «${finalRaw}» no es una opción válida.`);
        finalText = finalRaw;
      } else if (LESS_THAN_NUMBER.test(finalRaw)) {
        // «< 10» se guarda como texto y el número queda para ordenar y comparar.
        const lower = finalRaw.startsWith('<');
        const digits = finalRaw.replace(/^<\s*/, '');
        finalNumber = toNumber(digits);
        finalText = `${lower ? '< ' : ''}${digits.replace('.', ',')}`;
      } else {
        throw requestError(`${label}: el resultado final «${finalRaw}» no es un número.`);
      }
    }
    return { position: index + 1, name, kind, unit, basis, finalMode, finalNumber, finalText, measurements };
  });

  const method = clean(raw.method).slice(0, 200) || null;
  if (submit && !method) throw requestError('Escribe el método de ensayo.');
  return {
    method,
    analysisDate: parseDate(raw.analysisDate),
    observations: clean(raw.observations).slice(0, 2000) || null,
    parameters,
  };
}

// ---------- estados ----------
// Qué hacer al guardar según la última versión del análisis.
function planSave(latestState) {
  if (!latestState || latestState === 'DEVUELTO') return 'create';
  if (latestState === 'BORRADOR') return 'update';
  if (latestState === 'POR_REVISAR') throw requestError('Este resultado ya está en revisión. Espera la decisión del administrador.', 409);
  if (latestState === 'APROBADO') throw requestError('Este resultado ya fue aprobado. Si hay que corregirlo, el administrador debe devolverlo.', 409);
  throw requestError('Este resultado no se puede modificar.', 409);
}

// Aprobar solo desde «Por revisar». Devolver desde «Por revisar» o «Aprobado», con comentario.
function planReview(latestState, action, comment) {
  if (action === 'APROBADO') {
    if (latestState !== 'POR_REVISAR') throw requestError('Solo se puede aprobar un resultado que esté por revisar.', 409);
    return { versionState: 'APROBADO', reviewStatus: 'APROBADO', comment: clean(comment) || null };
  }
  if (action === 'DEVUELTO') {
    if (latestState !== 'POR_REVISAR' && latestState !== 'APROBADO') {
      throw requestError('Solo se puede devolver un resultado enviado a revisión o aprobado.', 409);
    }
    if (!clean(comment)) throw requestError('Escribe el comentario para el analista: es obligatorio al devolver.');
    return { versionState: 'DEVUELTO', reviewStatus: 'DEVUELTO', comment: clean(comment).slice(0, 1000) };
  }
  throw requestError('Acción de revisión no válida.');
}

module.exports = {
  QUALITATIVE_OPTIONS, MAX_PARAMETERS, MAX_REPETITIONS,
  mean, standardDeviation, computeFinal, parsePayload, planSave, planReview, requestError,
};
