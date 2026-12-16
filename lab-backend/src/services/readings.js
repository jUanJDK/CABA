// Hasta 3 lecturas en base seca y 3 en base húmeda dentro de un mismo análisis.
const MAX_READINGS = 3;
const NUMBER = /^-?\d+([.,]\d+)?$/;

function readingError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function parseCell(cell) {
  const n = String(cell?.n ?? '').trim().replace(',', '.');
  const t = String(cell?.t ?? '').trim();
  if (n && !NUMBER.test(n)) throw readingError(`«${n}» no es un número. Escríbelo en la casilla de texto.`);
  if (t.length > 100) throw readingError('El texto de una lectura admite hasta 100 caracteres.');
  return n || t ? { n: n || null, t: t || null } : null;
}

function parseReadings(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { throw readingError('Las lecturas no tienen un formato válido.'); }
  }
  const column = (list = []) => {
    if (!Array.isArray(list) || list.length > MAX_READINGS) throw readingError('Se admiten hasta 3 lecturas.');
    return Array.from({ length: MAX_READINGS }, (_, i) => parseCell(list[i]));
  };
  const readings = { dry: column(data?.dry), wet: column(data?.wet) };
  if (!readings.dry.some(Boolean)) throw readingError('Ingresa al menos una lectura en base seca.');
  return readings;
}

// La unidad es una sola; «base seca» y «base húmeda» las pone el informe.
const cleanUnit = (unit) => String(unit ?? '').replace(/\s*(en\s+)?base\s+(seca|h[uú]meda)\s*$/i, '').trim();

module.exports = { MAX_READINGS, parseReadings, cleanUnit };
