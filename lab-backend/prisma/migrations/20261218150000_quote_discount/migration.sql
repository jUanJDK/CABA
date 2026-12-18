-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'AMOUNT');
-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "discountAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
ADD COLUMN     "discountAt" TIMESTAMP(3),
ADD COLUMN     "discountById" TEXT,
ADD COLUMN     "discountReason" TEXT,
ADD COLUMN     "discountType" "DiscountType",
ADD COLUMN     "discountValue" DECIMAL(65,30);
-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_discountById_fkey" FOREIGN KEY ("discountById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
