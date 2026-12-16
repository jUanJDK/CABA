const { z } = require("zod");

const SERVICE_AREAS = [
  "MICR", "BROM", "FQM", "ECOT", "LDV", "FQMA", "DIV",
  "AS", "BT", "LAB", "FQA", "CAROTE", "QUIM",
];

const decimalLike = z.union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)]);

const createServiceSchema = z.object({
  area: z.enum(SERVICE_AREAS),
  name: z.string().min(2),
  method: z.string().trim().max(200).optional().nullable(),
  priceExternal: decimalLike,
  priceStudent: decimalLike,
  isActive: z.boolean().optional(),
});

const updateServiceSchema = createServiceSchema.partial();

module.exports = { createServiceSchema, updateServiceSchema, SERVICE_AREAS };
