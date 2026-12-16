const { z } = require("zod");

const createQuoteSchema = z.object({
  clientId: z.string().uuid(),
  priceList: z.enum(["EXTERNO", "ESTUDIANTE"]),
  ivaPercent: z
    .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
    .optional(),
  validUntil: z.string().datetime().nullable().optional(),
  items: z
    .array(
      z.object({
        serviceId: z.string().uuid(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
  // Origen opcional de la cotización: un envío externo o una solicitud en espera.
  externalSubmissionId: z.string().uuid().optional(),
  requestId: z.number().int().positive().optional(),
}).refine((data) => !(data.externalSubmissionId && data.requestId), "Indica un solo origen para la cotización");

module.exports = { createQuoteSchema };
