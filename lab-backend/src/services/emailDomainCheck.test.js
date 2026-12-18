const test = require('node:test');
const assert = require('node:assert/strict');
const { emailDomainExists } = require('./emailDomainCheck');

const fail = (code) => async () => { throw Object.assign(new Error(code), { code }); };
const resolver = (mx, a) => ({ resolveMx: mx, resolve4: a });

test('acepta un dominio con registro MX', async () => {
  assert.equal(await emailDomainExists('a@real.com', resolver(async () => [{ exchange: 'mx.real.com', priority: 10 }], fail('ENODATA'))), true);
});

test('rechaza un dominio que no existe', async () => {
  assert.equal(await emailDomainExists('a@falso.com', resolver(fail('ENOTFOUND'), fail('ENOTFOUND'))), false);
});

test('acepta un dominio sin MX pero con dirección A', async () => {
  assert.equal(await emailDomainExists('a@solo-a.com', resolver(fail('ENODATA'), async () => ['1.2.3.4'])), true);
});

test('rechaza un dominio con MX nulo', async () => {
  assert.equal(await emailDomainExists('a@nomail.com', resolver(async () => [{ exchange: '', priority: 0 }], fail('ENODATA'))), false);
});

test('si el DNS falla por red, deja pasar el correo', async () => {
  assert.equal(await emailDomainExists('a@x.com', resolver(fail('ECONNREFUSED'), fail('ECONNREFUSED'))), true);
});
