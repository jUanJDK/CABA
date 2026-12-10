-- Additive fields for the laboratory analysis request form.
-- Existing requests and samples retain their current values and behavior.
ALTER TABLE "Request"
  ADD COLUMN "solicitanteNombre" TEXT,
  ADD COLUMN "solicitanteCedula" TEXT,
  ADD COLUMN "solicitanteDireccion" TEXT,
  ADD COLUMN "solicitanteCiudad" TEXT,
  ADD COLUMN "solicitanteProvincia" TEXT,
  ADD COLUMN "solicitanteCanton" TEXT,
  ADD COLUMN "solicitanteTelefono" TEXT,
  ADD COLUMN "solicitanteCorreo" TEXT,
  ADD COLUMN "temaInvestigacion" TEXT,
  ADD COLUMN "tutor" TEXT,
  ADD COLUMN "conservacion" TEXT,
  ADD COLUMN "procedenciaProvincia" TEXT,
  ADD COLUMN "procedenciaCanton" TEXT,
  ADD COLUMN "procedenciaParroquia" TEXT,
  ADD COLUMN "responsableToma" TEXT,
  ADD COLUMN "fechaToma" DATE,
  ADD COLUMN "tipoMuestra" TEXT,
  ADD COLUMN "envase" TEXT,
  ADD COLUMN "cantidadPorEnvase" TEXT,
  ADD COLUMN "observaciones" TEXT,
  ADD COLUMN "recibidoPorNombre" TEXT,
  ADD COLUMN "entregadoPorNombre" TEXT,
  ADD COLUMN "entregadoPorCedula" TEXT,
  ADD COLUMN "receptadoPorId" TEXT,
  ADD COLUMN "aceptada" BOOLEAN,
  ADD COLUMN "fechaRecepcion" DATE,
  ADD COLUMN "numeroMuestras" INTEGER;

ALTER TABLE "Sample"
  ADD COLUMN "lote" TEXT,
  ADD COLUMN "fechaElaboracion" DATE;

CREATE INDEX "Request_receptadoPorId_idx" ON "Request"("receptadoPorId");

ALTER TABLE "Request"
  ADD CONSTRAINT "Request_receptadoPorId_fkey"
  FOREIGN KEY ("receptadoPorId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
