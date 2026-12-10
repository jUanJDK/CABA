const nodemailer = require('nodemailer');

function getSmtpConfiguration() {
  const required = [
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM',
    'PUBLIC_REQUEST_ADMIN_EMAIL',
  ];
  if (required.some((key) => !process.env[key]?.trim())) return null;

  const port = Number.parseInt(process.env.SMTP_PORT, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  return {
    host: process.env.SMTP_HOST.trim(),
    port,
    secure: process.env.SMTP_SECURE?.trim().toLowerCase() === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    from: process.env.SMTP_FROM,
    to: process.env.PUBLIC_REQUEST_ADMIN_EMAIL,
  };
}

async function notifyAdminOfExternalRequest(submission) {
  const config = getSmtpConfiguration();
  if (!config) return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };

  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
  });

  await transport.sendMail({
    from: config.from,
    to: config.to,
    subject: `Nueva solicitud externa pendiente: ${submission.reference}`,
    text: [
      'Se recibió una solicitud externa que requiere revisión de ADMIN.',
      `Referencia: ${submission.reference}`,
      `Solicitante: ${submission.requesterName}`,
      `Correo: ${submission.email}`,
      `Teléfono: ${submission.phone}`,
      `Muestras: ${submission.samples.length}`,
      'Ingresa al sistema para revisar el envío.',
    ].join('\n'),
  });

  return { sent: true };
}

module.exports = { getSmtpConfiguration, notifyAdminOfExternalRequest };
