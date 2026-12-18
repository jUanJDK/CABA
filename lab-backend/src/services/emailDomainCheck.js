const dns = require('node:dns').promises;

const TIMEOUT_MS = 3000;
// Códigos que significan «el dominio no existe o no recibe correo».
const MISSING = new Set(['ENOTFOUND', 'ENODATA']);

function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Devuelve false solo si el DNS confirma que el dominio no existe o no recibe correo.
// Cualquier otro fallo (red, tiempo agotado) deja pasar el correo.
async function emailDomainExists(email, resolver = dns) {
  const domain = String(email).split('@').pop().trim().toLowerCase();
  if (!domain) return false;
  try {
    const mx = await withTimeout(resolver.resolveMx(domain));
    // «Null MX» (RFC 7505): el dominio declara que no recibe correo.
    if (mx.length === 1 && mx[0].exchange === '') return false;
    if (mx.length > 0) return true;
  } catch (error) {
    if (!MISSING.has(error.code)) return true;
  }
  try {
    const addresses = await withTimeout(resolver.resolve4(domain));
    return addresses.length > 0;
  } catch (error) {
    return !MISSING.has(error.code);
  }
}

module.exports = { emailDomainExists };
