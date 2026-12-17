-- CR-06.1: Rename nilai enum AgentPaymentEntryStatus VOIDED -> CANCELLED
ALTER TYPE "AgentPaymentEntryStatus" RENAME VALUE 'VOIDED' TO 'CANCELLED';

-- CR-06.9: Konversi aman proyek arsip manual lama (bila ada) ke SELESAI sebelum drop kolom archived_at
UPDATE "projects"
SET "status" = 'SELESAI',
    "completed_at" = COALESCE("completed_at", "archived_at")
WHERE "archived_at" IS NOT NULL
  AND "status" <> 'SELESAI';

-- CR-06.9: Hapus kolom projects.archived_at (drawings.archived_at tetap dipertahankan)
ALTER TABLE "projects" DROP COLUMN "archived_at";
