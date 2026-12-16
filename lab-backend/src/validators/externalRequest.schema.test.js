const test = require('node:test');
const assert = require('node:assert/strict');
const { createExternalRequestSchema, reviewExternalRequestSchema } = require('./externalRequest.schema');

const validSubmission = () => ({
  requesterName: 'Persona de prueba',
  cedulaRuc: '1710034065',
  address: 'Calle 1',
  city: 'Portoviejo',
  province: 'Manabí',
  canton: 'Portoviejo',
  phone: '+593 99 123 4567',
  email: 'persona@example.com',
  conservation: 'REFRIGERADA',
  sampleProvince: 'Manabí',
  sampleCanton: 'Portoviejo',
  sampleType: 'Alimento',
  personalDataConsent: true,
  samples: [{ sampleName: 'Lote A', serviceCodes: ['001 MICR'] }],
});

test('la lista blanca elimina campos internos y fija solo los datos públicos', () => {
  const result = createExternalRequestSchema.safeParse({
    ...validSubmission(),
    status: 'APPROVED',
    reviewStatus: 'APPROVED',
    clientId: '00000000-0000-4000-8000-000000000000',
    receptadoPorId: '00000000-0000-4000-8000-000000000000',
    aceptada: true,
    website: '',
  });
  assert.equal(result.success, true);
  assert.equal('status' in result.data, false);
  assert.equal('reviewStatus' in result.data, false);
  assert.equal('clientId' in result.data, false);
  assert.equal('receptadoPorId' in result.data, false);
  assert.equal('aceptada' in result.data, false);
});

test('rechaza correo inválido, teléfono inválido y textos que superan el máximo', () => {
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), email: 'mal-correo' }).success, false);
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), phone: '12abc' }).success, false);
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), requesterName: 'x'.repeat(201) }).success, false);
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), observations: 'x'.repeat(5001) }).success, false);
});

test('requiere consentimiento y un análisis no repetido por muestra', () => {
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), personalDataConsent: false }).success, false);
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), samples: [{ sampleName: 'A', serviceCodes: ['X', 'X'] }] }).success, false);
});

test('observación requiere una nota; aprobación solo cambia el estado permitido', () => {
  assert.equal(reviewExternalRequestSchema.safeParse({ reviewStatus: 'OBSERVED' }).success, false);
  assert.equal(reviewExternalRequestSchema.safeParse({ reviewStatus: 'APPROVED' }).success, true);
  assert.equal(reviewExternalRequestSchema.safeParse({ reviewStatus: 'PENDING_REVIEW' }).success, false);
});

test('exige una cédula o RUC válidos, o un pasaporte declarado', () => {
  const { cedulaRuc, ...without } = validSubmission();
  assert.equal(createExternalRequestSchema.safeParse(without).success, false);
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), cedulaRuc: '   ' }).success, false);
  assert.equal(createExternalRequestSchema.safeParse({ ...validSubmission(), cedulaRuc: 'AB123456', tipoIdentificacion: 'PASAPORTE' }).success, true);
});

test('los errores del formulario público salen en español, con el campo y sin repetirse', () => {
  const { describeIssues, spanishError } = require('./externalRequest.schema');
  const result = createExternalRequestSchema.safeParse(
    { requesterName: ' ', phone: 'abc', email: 'x@y', samples: [{ sampleName: ' ', serviceCodes: [] }] },
    { error: spanishError },
  );
  const issues = describeIssues(result.error.issues);
  const messages = issues.map((issue) => issue.message).join('\n');
  assert.match(messages, /Persona o empresa: debe tener al menos 2 caracteres/);
  assert.match(messages, /Muestra 1, Identificación: es obligatorio/);
  assert.match(messages, /Correo electrónico: escribe un correo válido/);
  assert.equal(issues.filter((issue) => issue.field === 'phone').length, 1);
  assert.doesNotMatch(messages, /expected|Invalid|Too /);
});
