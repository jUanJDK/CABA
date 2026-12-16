-- AlterTable
ALTER TABLE "ExternalRequestSubmission" ADD COLUMN     "requestId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "ExternalRequestSubmission_requestId_key" ON "ExternalRequestSubmission"("requestId");

-- AddForeignKey
ALTER TABLE "ExternalRequestSubmission" ADD CONSTRAINT "ExternalRequestSubmission_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE SET NULL ON UPDATE CASCADE;

