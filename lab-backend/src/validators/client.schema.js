const { z } = require("zod");
const { checkLocations } = require("./fields");

const createClientSchema = z.object({
  name: z.string().min(2, "El nombre debe tener al menos 2 caracteres"),
  // Obligatoria al crear. Al editar puede omitirse, pero no dejarse vacía.
  cedula: z.string({ error: "La cédula, RUC o pasaporte es obligatorio" }).trim()
    .min(1, "La cédula, RUC o pasaporte es obligatorio").max(30, "La identificación admite hasta 30 caracteres"),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  province: z.string().max(200).optional().nullable(),
  canton: z.string().max(200).optional().nullable(),
  tipoIdentificacion: z.enum(["CEDULA_RUC", "PASAPORTE"]).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email("Email inválido").optional().nullable(),
});

const LOCATION = [["province", "canton"]];
const updateClientSchema = createClientSchema.partial().superRefine(checkLocations(LOCATION));

module.exports = { createClientSchema: createClientSchema.superRefine(checkLocations(LOCATION)), updateClientSchema };
