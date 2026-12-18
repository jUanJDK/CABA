// Los documentos del laboratorio se descargan en PDF (por defecto) o en Word.
const TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function requestedFormat(req) {
  return req.query.formato === 'docx' ? 'docx' : 'pdf';
}

function sendDocument(res, buffer, name, format, { inline = false } = {}) {
  const filename = `${name}.${format}`.replace(/[^a-zA-Z0-9._-]/g, '_');
  res.setHeader('Content-Type', TYPES[format]);
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename}"`);
  res.send(Buffer.from(buffer));
}

module.exports = { requestedFormat, sendDocument };
