// Una fecha sin hora ("2026-12-01" o medianoche UTC) es un día del calendario: no se
// convierte a la hora local, porque en Ecuador (UTC-5) pasaría al día anterior.
const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})(?:$|T00:00:00(?:\.000)?Z$)/;

export function parseDay(value) {
  if (!value) return null;
  const day = CALENDAR_DAY.exec(String(value));
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
}

// Fecha local de hoy u otro momento en formato AAAA-MM-DD.
export function localDay(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDate(value) {
  if (!value) return 'N/A';
  const day = CALENDAR_DAY.exec(String(value));
  if (day) return `${day[3]}-${day[2]}-${day[1]}`;
  return new Date(value).toLocaleDateString('es-CL', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

// Hoy en Ecuador (AAAA-MM-DD), para no admitir fechas futuras.
export const todayInEcuador = () => new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
