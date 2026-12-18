-- Aditiva: crea las tablas de versiones de resultado, parámetros, repeticiones, revisión e informes,
-- y agrega una columna con valor por defecto a SampleService. No borra ni modifica datos.
-- CreateEnum
CREATE TYPE "AnalysisReviewStatus" AS ENUM ('PENDIENTE', 'POR_REVISAR', 'DEVUELTO', 'APROBADO');

-- CreateEnum
CREATE TYPE "ResultVersionState" AS ENUM ('BORRADOR', 'POR_REVISAR', 'DEVUELTO', 'APROBADO', 'REEMPLAZADO');

-- CreateEnum
CREATE TYPE "ParameterKind" AS ENUM ('NUMERICO', 'CUALITATIVO');

-- CreateEnum
CREATE TYPE "ParameterBasis" AS ENUM ('SECA', 'HUMEDA');

-- CreateEnum
CREATE TYPE "FinalMode" AS ENUM ('PROMEDIO', 'MANUAL');

-- CreateEnum
CREATE TYPE "ReviewAction" AS ENUM ('ENVIADO', 'APROBADO', 'DEVUELTO');

-- AlterTable
ALTER TABLE "SampleService" ADD COLUMN     "reviewStatus" "AnalysisReviewStatus" NOT NULL DEFAULT 'PENDIENTE';

-- CreateTable
CREATE TABLE "ResultVersion" (
    "id" TEXT NOT NULL,
    "sampleServiceId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "state" "ResultVersionState" NOT NULL DEFAULT 'BORRADOR',
    "method" TEXT,
    "analysisDate" DATE,
    "observations" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),

    CONSTRAINT "ResultVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultParameter" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ParameterKind" NOT NULL,
    "unit" TEXT,
    "basis" "ParameterBasis",
    "finalMode" "FinalMode" NOT NULL DEFAULT 'PROMEDIO',
    "finalNumber" DECIMAL(65,30),
    "finalText" TEXT,

    CONSTRAINT "ResultParameter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultMeasurement" (
    "id" TEXT NOT NULL,
    "parameterId" TEXT NOT NULL,
    "repetition" INTEGER NOT NULL,
    "valueNumber" DECIMAL(65,30),
    "valueText" TEXT,
    "lessThan" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ResultMeasurement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultReviewEvent" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "action" "ReviewAction" NOT NULL,
    "comment" TEXT,
    "byUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResultReviewEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResultVersionFile" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResultVersionFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceParameterTemplate" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ParameterKind" NOT NULL,
    "unit" TEXT,
    "basis" "ParameterBasis",

    CONSTRAINT "ServiceParameterTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportVersion" (
    "id" TEXT NOT NULL,
    "requestId" INTEGER NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "generatedById" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "format" TEXT NOT NULL,
    "resultVersionIds" JSONB NOT NULL,

    CONSTRAINT "ReportVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResultVersion_sampleServiceId_idx" ON "ResultVersion"("sampleServiceId");

-- CreateIndex
CREATE UNIQUE INDEX "ResultVersion_sampleServiceId_versionNumber_key" ON "ResultVersion"("sampleServiceId", "versionNumber");

-- CreateIndex
CREATE INDEX "ResultParameter_versionId_idx" ON "ResultParameter"("versionId");

-- CreateIndex
CREATE UNIQUE INDEX "ResultMeasurement_parameterId_repetition_key" ON "ResultMeasurement"("parameterId", "repetition");

-- CreateIndex
CREATE INDEX "ResultReviewEvent_versionId_idx" ON "ResultReviewEvent"("versionId");

-- CreateIndex
CREATE INDEX "ResultVersionFile_versionId_idx" ON "ResultVersionFile"("versionId");

-- CreateIndex
CREATE INDEX "ServiceParameterTemplate_serviceId_idx" ON "ServiceParameterTemplate"("serviceId");

-- CreateIndex
CREATE INDEX "ReportVersion_requestId_idx" ON "ReportVersion"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportVersion_requestId_versionNumber_key" ON "ReportVersion"("requestId", "versionNumber");

-- AddForeignKey
ALTER TABLE "ResultVersion" ADD CONSTRAINT "ResultVersion_sampleServiceId_fkey" FOREIGN KEY ("sampleServiceId") REFERENCES "SampleService"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultParameter" ADD CONSTRAINT "ResultParameter_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ResultVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultMeasurement" ADD CONSTRAINT "ResultMeasurement_parameterId_fkey" FOREIGN KEY ("parameterId") REFERENCES "ResultParameter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultReviewEvent" ADD CONSTRAINT "ResultReviewEvent_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ResultVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultVersionFile" ADD CONSTRAINT "ResultVersionFile_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ResultVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceParameterTemplate" ADD CONSTRAINT "ServiceParameterTemplate_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportVersion" ADD CONSTRAINT "ReportVersion_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

