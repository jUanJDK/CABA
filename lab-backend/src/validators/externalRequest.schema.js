const { z } = require('zod');

const optionalText = (max) => z.string().trim().max(max).optional().nullable();
const optionalDate = z.iso.date().optional().nullable();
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
  city: z.string().trim().min(2).max(120),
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
  deliveredByCedula: optionalText(30),
  personalDataConsent: z.literal(true, { error: 'Debes aceptar el tratamiento de datos personales' }),
  // Campo trampa para bots. Nunca se guarda ni se devuelve.
  website: z.string().max(500).optional().default(''),
  samples: z.array(publicSampleSchema).min(1).max(100),
}).strip();

const reviewExternalRequestSchema = z.object({
  reviewStatus: z.enum(['APPROVED', 'OBSERVED', 'REJECTED']),
  observation: optionalText(3000),
}).strip().superRefine((data, context) => {
  if (data.reviewStatus === 'OBSERVED' && !data.observation?.trim()) {
    context.addIssue({ code: 'custom', path: ['observation'], message: 'Escribe la observación que ADMIN comunicará al cliente' });
  }
});

module.exports = { createExternalRequestSchema, reviewExternalRequestSchema };
