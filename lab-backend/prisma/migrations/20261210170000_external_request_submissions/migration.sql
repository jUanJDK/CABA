CREATE TYPE "ExternalRequestReviewStatus" AS ENUM (
  'PENDING_REVIEW',
  'APPROVED',
  'OBSERVED',
  'REJECTED'
);

CREATE TABLE "ExternalRequestSubmission" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "reviewStatus" "ExternalRequestReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "requesterName" TEXT NOT NULL,
  "cedulaRuc" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "province" TEXT NOT NULL,
  "canton" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "researchTopic" TEXT,
  "tutor" TEXT,
  "conservation" TEXT NOT NULL,
  "sampleProvince" TEXT NOT NULL,
  "sampleCanton" TEXT NOT NULL,
  "sampleParish" TEXT,
  "sampleCollectedBy" TEXT,
  "sampleCollectedAt" DATE,
  "sampleType" TEXT NOT NULL,
  "container" TEXT,
  "quantityPerContainer" TEXT,
  "observations" TEXT,
  "deliveredByName" TEXT,
  "deliveredByCedula" TEXT,
  "personalDataConsent" BOOLEAN NOT NULL,
  "consentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewObservation" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ExternalRequestSubmission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ExternalRequestSample" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "sampleName" TEXT NOT NULL,
  "lote" TEXT,
  "fechaElaboracion" DATE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExternalRequestSample_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ExternalRequestSampleService" (
  "sampleId" TEXT NOT NULL,
  "serviceId" TEXT NOT NULL,
  CONSTRAINT "ExternalRequestSampleService_pkey" PRIMARY KEY ("sampleId", "serviceId")
);

CREATE UNIQUE INDEX "ExternalRequestSubmission_reference_key"
  ON "ExternalRequestSubmission"("reference");
CREATE INDEX "ExternalRequestSubmission_reviewStatus_createdAt_idx"
  ON "ExternalRequestSubmission"("reviewStatus", "createdAt");
CREATE INDEX "ExternalRequestSubmission_reviewedById_idx"
  ON "ExternalRequestSubmission"("reviewedById");
CREATE INDEX "ExternalRequestSubmission_email_idx"
  ON "ExternalRequestSubmission"("email");
CREATE INDEX "ExternalRequestSample_submissionId_idx"
  ON "ExternalRequestSample"("submissionId");
CREATE INDEX "ExternalRequestSampleService_serviceId_idx"
  ON "ExternalRequestSampleService"("serviceId");

ALTER TABLE "ExternalRequestSubmission"
  ADD CONSTRAINT "ExternalRequestSubmission_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ExternalRequestSample"
  ADD CONSTRAINT "ExternalRequestSample_submissionId_fkey"
  FOREIGN KEY ("submissionId") REFERENCES "ExternalRequestSubmission"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExternalRequestSampleService"
  ADD CONSTRAINT "ExternalRequestSampleService_sampleId_fkey"
  FOREIGN KEY ("sampleId") REFERENCES "ExternalRequestSample"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExternalRequestSampleService"
  ADD CONSTRAINT "ExternalRequestSampleService_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "Service"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
