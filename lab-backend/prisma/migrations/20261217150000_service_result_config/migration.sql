-- Configuración opcional del resultado por servicio. Solo agrega columnas nulas.
ALTER TABLE "Service" ADD COLUMN "resultKind" TEXT;
ALTER TABLE "Service" ADD COLUMN "defaultUnit" TEXT;
ALTER TABLE "Service" ADD COLUMN "repetitions" INTEGER;
ALTER TABLE "Service" ADD COLUMN "columnLabels" JSONB;
