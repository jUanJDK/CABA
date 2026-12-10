const test = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const { getSmtpConfiguration, notifyAdminOfExternalRequest } = require('./externalRequestEmail.service');

const SMTP_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'PUBLIC_REQUEST_ADMIN_EMAIL'];

test('SMTP ausente desactiva el aviso sin lanzar error', async () => {
  const previous = Object.fromEntries(SMTP_KEYS.map((key) => [key, process.env[key]]));
  try {
    SMTP_KEYS.forEach((key) => delete process.env[key]);
    assert.equal(getSmtpConfiguration(), null);
    assert.deepEqual(await notifyAdminOfExternalRequest({}), { sent: false, reason: 'SMTP_NOT_CONFIGURED' });
  } finally {
    SMTP_KEYS.forEach((key) => previous[key] === undefined ? delete process.env[key] : process.env[key] = previous[key]);
  }
});

test('un error simulado de SMTP queda aislado en el servicio para que el controlador lo capture', async () => {
  const previous = Object.fromEntries(SMTP_KEYS.map((key) => [key, process.env[key]]));
  const createTransport = nodemailer.createTransport;
  try {
    Object.assign(process.env, {
      SMTP_HOST: 'smtp.invalid', SMTP_PORT: '587', SMTP_SECURE: 'false',
      SMTP_USER: 'test-user', SMTP_PASS: 'test-pass', SMTP_FROM: 'test@example.invalid',
      PUBLIC_REQUEST_ADMIN_EMAIL: 'admin@example.invalid',
    });
    nodemailer.createTransport = () => ({ sendMail: async () => { throw Object.assign(new Error('simulated'), { code: 'ETIMEDOUT' }); } });
    await assert.rejects(notifyAdminOfExternalRequest({ reference: 'EXT-TEST', samples: [], requesterName: 'Test', email: 'test@example.invalid', phone: '0999999999' }), /simulated/);
  } finally {
    nodemailer.createTransport = createTransport;
    SMTP_KEYS.forEach((key) => previous[key] === undefined ? delete process.env[key] : process.env[key] = previous[key]);
  }
});
