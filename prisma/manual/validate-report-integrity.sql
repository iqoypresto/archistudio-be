-- Separate approval required. Run only AFTER reset seed and integrity checks succeed.
BEGIN;
ALTER TABLE "stored_files" VALIDATE CONSTRAINT "ready_needs_drive_id";
ALTER TABLE "site_manager_reports" VALIDATE CONSTRAINT "weekly_starts_monday";
COMMIT;
