const { z } = require('zod');
const { pastDate, checkLocations } = require('./fields');
const { identificationError, deliveryIdError } = require('../services/identificationCheck');

const optionalText = (max) => z.string().trim().max(max).optional().nullable();
const optionalDate = pastDate.optional().nullable();
const phone = z.string().trim().min(7).max(32)
  .regex(/^\+?[0-9 ()-]+$/, 'Usa solo números, espacios, paréntesis, guiones y un + inicial')
  .refine((value) => {
    const digits = value.replace(/\D/g, '').length;
    return digits >= 7 && digits <= 15;
  }, 'El teléfono debe tener entre 7 y 15 dígitos');

const publicSampleSchema = z.object({
  sampleName: z.string().trim().min(1).max(300),
  lote: optionalText(300),
  fechaElaboracion: optionalDate,
  serviceCodes: z.array(z.string().trim().min(1).max(40)).min(1).max(30)
    .refine((codes) => new Set(codes).size === codes.length, 'No repitas un análisis en la misma muestra'),
}).strip();

const createExternalRequestSchema = z.object({
  requesterName: z.string().trim().min(2).max(200),
  cedulaRuc: z.string({ error: 'Escribe tu cédula, RUC o pasaporte' }).trim()
    .min(1, 'Escribe tu cédula, RUC o pasaporte').max(30),
  address: z.string().trim().min(3).max(500),
  city: optionalText(120),
  tipoIdentificacion: z.enum(['CEDULA_RUC', 'PASAPORTE']).default('CEDULA_RUC'),
  province: z.string().trim().min(2).max(120),
  canton: z.string().trim().min(2).max(120),
  phone,
  email: z.email().max(254),
  researchTopic: optionalText(2000),
  tutor: optionalText(300),
  conservation: z.enum(['AMBIENTE', 'REFRIGERADA', 'CONGELADA']),
  sampleProvince: z.string().trim().min(2).max(120),
  sampleCanton: z.string().trim().min(2).max(120),
  sampleParish: optionalText(120),
  sampleCollectedBy: optionalText(200),
  sampleCollectedAt: optionalDate,
  sampleType: z.string().trim().min(2).max(300),
  container: optionalText(300),
  quantityPerContainer: optionalText(200),
  observations: optionalText(5000),
  deliveredByName: optionalText(200),
  deliveredByCedula: optionalText(30).superRefine((value, context) => {
    const message = deliveryIdError(value);
    if (message) context.addIssue({ code: 'custom', message });
  }),
  personalDataConsent: z.literal(true, { error: 'Debes aceptar el tratamiento de datos personales' }),
  // Campo trampa para bots. Nunca se guarda ni se devuelve.
  website: z.string().max(500).optional().default(''),
  samples: z.array(publicSampleSchema).min(1).max(100),
}).strip()
  .superRefine((data, context) => {
    const message = identificationError(data.cedulaRuc, data.tipoIdentificacion);
    if (message) context.addIssue({ code: 'custom', path: ['cedulaRuc'], message });
  })
  .superRefine(checkLocations([['province', 'canton'], ['sampleProvince', 'sampleCanton']], { strict: true }));

const reviewExternalRequestSchema = z.object({
  reviewStatus: z.enum(['APPROVED', 'OBSERVED', 'REJECTED']),
  observation: optionalText(3000),
}).strip().superRefine((data, context) => {
  if (data.reviewStatus === 'OBSERVED' && !data.observation?.trim()) {
    context.addIssue({ code: 'custom', path: ['observation'], message: 'Escribe la observación que ADMIN comunicará al cliente' });
  }
});

// Mensajes para quien llena el formulario público: en español y con el nombre del campo.
const FIELD_LABELS = {
  requesterName: 'Persona o empresa', cedulaRuc: 'Cédula, RUC o pasaporte', address: 'Dirección',
  city: 'Ciudad', province: 'Provincia', canton: 'Cantón', phone: 'Teléfono', email: 'Correo electrónico',
  researchTopic: 'Tema de investigación', tutor: 'Tutor', conservation: 'Conservación',
  sampleProvince: 'Provincia de procedencia', sampleCanton: 'Cantón de procedencia', sampleParish: 'Parroquia',
  sampleCollectedBy: 'Responsable de la toma', sampleCollectedAt: 'Fecha de toma', sampleType: 'Tipo de muestra',
  container: 'Envase', quantityPerContainer: 'Cantidad por envase', observations: 'Observaciones',
  deliveredByName: 'Nombre de quien entrega', deliveredByCedula: 'Cédula de quien entrega',
  personalDataConsent: 'Datos personales', samples: 'Muestras', sampleName: 'Identificación',
  lote: 'Lote', fechaElaboracion: 'Fecha de elaboración', serviceCodes: 'Análisis',
};

// Solo se usa cuando el esquema no trae un mensaje propio.
function spanishError(issue) {
  if (issue.code === 'too_small' && issue.origin === 'string') {
    return issue.minimum <= 1 ? 'es obligatorio' : `debe tener al menos ${issue.minimum} caracteres`;
  }
  if (issue.code === 'too_big' && issue.origin === 'string') return `admite hasta ${issue.maximum} caracteres`;
  if (issue.code === 'too_small') return `elige al menos ${issue.minimum}`;
  if (issue.code === 'too_big') return `admite hasta ${issue.maximum}`;
  if (issue.format === 'email') return 'escribe un correo válido, por ejemplo nombre@dominio.com';
  return 'revisa este dato';
}

// Un mensaje por campo, precedido de su nombre.
function describeIssues(issues) {
  const byField = new Map();
  for (const { path, message } of issues) {
    const field = path.join('.');
    if (byField.has(field)) continue;
    const label = FIELD_LABELS[path.at(-1)] ?? FIELD_LABELS[path[0]] ?? field;
    const sample = path[0] === 'samples' && typeof path[1] === 'number' ? `Muestra ${path[1] + 1}, ` : '';
    byField.set(field, { field, message: `${sample}${label}: ${message}` });
  }
  return [...byField.values()];
}

module.exports = { createExternalRequestSchema, reviewExternalRequestSchema, spanishError, describeIssues };
