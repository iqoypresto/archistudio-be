-- Prepared only. Back up daily_reports.location_text before applying this migration.
-- CHECK constraints are intentionally NOT VALID until the reviewed data repair completes.
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM report_unlocks) THEN
    RAISE EXCEPTION 'report_unlocks contains history; export and review it before removal';
  END IF;
END $$;

DROP TABLE "report_unlocks";
ALTER TABLE "daily_reports" DROP COLUMN "location_text";

CREATE UNIQUE INDEX "areas_id_project_id_key" ON "areas"("id", "project_id");
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_area_project_fkey"
  FOREIGN KEY ("area_id", "project_id") REFERENCES "areas"("id", "project_id")
  ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "expenses" VALIDATE CONSTRAINT "expenses_area_project_fkey";
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_area_id_fkey";

ALTER TABLE "stored_files" ADD CONSTRAINT "ready_needs_drive_id"
  CHECK (status <> 'READY' OR (drive_file_id IS NOT NULL AND length(btrim(drive_file_id)) > 0)) NOT VALID;
ALTER TABLE "site_manager_reports" ADD CONSTRAINT "weekly_starts_monday"
  CHECK (type <> 'WEEKLY' OR (routine_week_start IS NOT NULL
    AND EXTRACT(ISODOW FROM routine_week_start) = 1)) NOT VALID;

COMMIT;
