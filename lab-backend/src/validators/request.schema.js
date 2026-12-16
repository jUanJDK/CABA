const { z } = require("zod");
const { pastDate, checkLocations } = require("./fields");
const { deliveryIdError } = require("../services/identificationCheck");

const LOCATIONS = [["solicitanteProvincia", "solicitanteCanton"], ["procedenciaProvincia", "procedenciaCanton"]];

const optionalText = (max = 500) => z.string().trim().max(max).optional().nullable();
const optionalDate = pastDate.optional().nullable();

const createDirectRequestSchema = z.object({
  // PENDIENTE: queda en espera hasta tener precio aceptado. SIN_COTIZACION: caso especial.
  modo: z.enum(["PENDIENTE", "SIN_COTIZACION"]).default("PENDIENTE"),
  externalSubmissionId: z.string().uuid().optional(),
  clientId: z.string().uuid(),
  solicitanteProvincia: z.string().trim().min(1).max(200),
  solicitanteCanton: z.string().trim().min(1).max(200),
  temaInvestigacion: optionalText(2000),
  tutor: optionalText(),
  conservacion: z.enum(["AMBIENTE", "REFRIGERADA", "CONGELADA"]),
  procedenciaProvincia: z.string().trim().min(1).max(200),
  procedenciaCanton: z.string().trim().min(1).max(200),
  procedenciaParroquia: optionalText(200),
  responsableToma: optionalText(300),
  fechaToma: optionalDate,
  tipoMuestra: z.string().trim().min(1).max(300),
  envase: optionalText(300),
  cantidadPorEnvase: optionalText(200),
  observaciones: optionalText(5000),
  recibidoPorNombre: optionalText(300),
  entregadoPorNombre: optionalText(300),
  entregadoPorCedula: optionalText(30).superRefine((value, context) => {
    const message = deliveryIdError(value);
    if (message) context.addIssue({ code: "custom", message });
  }),
  receptadoPorId: z.string().uuid(),
  aceptada: z.boolean(),
  fechaRecepcion: pastDate,
  samples: z.array(z.object({
    sampleName: z.string().trim().min(1).max(300),
    lote: optionalText(300),
    fechaElaboracion: optionalDate,
    serviceIds: z.array(z.string().uuid()).min(1)
      .refine((ids) => new Set(ids).size === ids.length, "No repitas un análisis en la misma muestra"),
  })).min(1),
}).refine((data) => !(data.externalSubmissionId && data.modo === "SIN_COTIZACION"), {
  path: ["modo"],
  message: "La muestra de un envío externo queda pendiente de cotización",
}).superRefine(checkLocations(LOCATIONS));

const createRequestSchema = z.object({
  clientId: z.string().uuid(),
  quoteId: z.string().uuid().optional().nullable(),
  samples: z.array(
    z.object({
      sampleName: z.string().min(1).optional().nullable(),
      description: z.string().min(1).optional().nullable(),
    })
  ).min(1),
});

// Recepción de la muestra al convertir una cotización hecha sin formulario público.
const shared = createDirectRequestSchema.shape;
const quoteReceptionSchema = z.object({
  solicitanteDireccion: optionalText(),
  solicitanteCiudad: optionalText(),
  solicitanteTelefono: optionalText(),
  solicitanteCorreo: optionalText(),
  ...Object.fromEntries([
    "solicitanteProvincia", "solicitanteCanton", "temaInvestigacion", "tutor", "conservacion",
    "procedenciaProvincia", "procedenciaCanton", "procedenciaParroquia", "responsableToma", "fechaToma",
    "tipoMuestra", "envase", "cantidadPorEnvase", "observaciones", "recibidoPorNombre",
    "entregadoPorNombre", "entregadoPorCedula", "receptadoPorId", "aceptada", "fechaRecepcion",
  ].map((key) => [key, shared[key]])),
}).superRefine(checkLocations(LOCATIONS));

module.exports = { createRequestSchema, createDirectRequestSchema, quoteReceptionSchema };
