-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "itineraryItemId" TEXT;

-- CreateIndex
CREATE INDEX "Expense_itineraryItemId_idx" ON "Expense"("itineraryItemId");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_itineraryItemId_fkey" FOREIGN KEY ("itineraryItemId") REFERENCES "ItineraryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
