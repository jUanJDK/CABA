-- Estado de espera (paso A)
ALTER TYPE "RequestStatus" ADD VALUE 'EN_ESPERA' BEFORE 'OPEN';
ALTER TYPE "SampleStatus" ADD VALUE 'EN_ESPERA' BEFORE 'EN_COLA';

-- Cliente activo o desactivado
ALTER TABLE "Client" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

-- Enlaces del envío público con su cliente y su cotización
ALTER TABLE "ExternalRequestSubmission" ADD COLUMN "clientId" TEXT;
ALTER TABLE "ExternalRequestSubmission" ADD COLUMN "quoteId" INTEGER;
CREATE INDEX "ExternalRequestSubmission_clientId_idx" ON "ExternalRequestSubmission"("clientId");
CREATE UNIQUE INDEX "ExternalRequestSubmission_quoteId_key" ON "ExternalRequestSubmission"("quoteId");
ALTER TABLE "ExternalRequestSubmission" ADD CONSTRAINT "ExternalRequestSubmission_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExternalRequestSubmission" ADD CONSTRAINT "ExternalRequestSubmission_quoteId_fkey"
  FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;
