// Mismas reglas que el servidor (services/identificationCheck.js).
const PROVINCE_CODES = /^(0[1-9]|1\d|2[0-4]|30)/;

function validCedula(digits) {
  if (!/^\d{10}$/.test(digits) || !PROVINCE_CODES.test(digits) || digits[2] > '5') return false;
  const sum = [...digits.slice(0, 9)].reduce((total, d, i) => {
    const value = Number(d) * (i % 2 === 0 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return (10 - (sum % 10)) % 10 === Number(digits[9]);
}

// Del RUC solo se revisa la forma: el SRI no garantiza el dígito verificador.
function validRuc(digits) {
  return /^\d{13}$/.test(digits) && PROVINCE_CODES.test(digits) && !digits.endsWith('000');
}

// Devuelve el problema o null. type: 'CEDULA_RUC' (por defecto) o 'PASAPORTE'.
export function identificationError(value, type = 'CEDULA_RUC') {
  const clean = String(value ?? '').replace(/[\s.-]/g, '');
  if (type === 'PASAPORTE') {
    return /^(?=.*\d)[A-Za-z0-9]{5,20}$/.test(clean) ? null : 'El pasaporte debe tener de 5 a 20 letras y números';
  }
  if (validCedula(clean) || validRuc(clean)) return null;
  return 'La cédula (10 dígitos) o el RUC (13) no es válido. Si es extranjero, elige «Pasaporte»';
}

// Quien entrega puede usar cédula o pasaporte sin indicar cuál.
export function deliveryIdError(value) {
  const clean = String(value ?? '').replace(/[\s.-]/g, '');
  if (!clean) return null;
  if (/^\d{10}$/.test(clean)) return validCedula(clean) ? null : 'La cédula de quien entrega no es válida';
  return identificationError(clean, 'PASAPORTE') && !validRuc(clean) ? 'La identificación de quien entrega no es válida' : null;
}
