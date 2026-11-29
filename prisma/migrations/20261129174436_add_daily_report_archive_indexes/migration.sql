-- DropForeignKey
ALTER TABLE "comms_entries" DROP CONSTRAINT "comms_entries_attachment_stored_file_id_fkey";

-- DropForeignKey
ALTER TABLE "payment_records" DROP CONSTRAINT "payment_records_proof_stored_file_id_fkey";

-- CreateIndex
CREATE INDEX "daily_reports_status_archived_at_report_date_idx" ON "daily_reports"("status", "archived_at", "report_date");

-- CreateIndex
CREATE INDEX "daily_reports_archived_at_report_date_idx" ON "daily_reports"("archived_at", "report_date");

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_proof_stored_file_id_fkey" FOREIGN KEY ("proof_stored_file_id") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comms_entries" ADD CONSTRAINT "comms_entries_attachment_stored_file_id_fkey" FOREIGN KEY ("attachment_stored_file_id") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
