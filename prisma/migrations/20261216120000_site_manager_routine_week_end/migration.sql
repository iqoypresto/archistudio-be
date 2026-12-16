-- Tambah kolom routine_week_end agar periode pekan (Senin-Minggu) tersimpan nyata di DB.
BEGIN;

ALTER TABLE "site_manager_reports" ADD COLUMN "routine_week_end" DATE;

UPDATE "site_manager_reports"
SET "routine_week_end" = ("routine_week_start" + 6)
WHERE "type" = 'WEEKLY' AND "routine_week_start" IS NOT NULL;

UPDATE "site_manager_reports"
SET "routine_week_end" = NULL
WHERE "type" = 'URGENT';

ALTER TABLE "site_manager_reports" DROP CONSTRAINT IF EXISTS "site_manager_reports_week_key_check";
ALTER TABLE "site_manager_reports" ADD CONSTRAINT "site_manager_reports_week_key_check"
  CHECK (
    ("type" = 'WEEKLY' AND "routine_week_start" IS NOT NULL AND "routine_week_end" IS NOT NULL AND "routine_week_end" = ("routine_week_start" + 6))
    OR ("type" = 'URGENT' AND "routine_week_start" IS NULL AND "routine_week_end" IS NULL)
  );

COMMIT;
