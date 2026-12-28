-- Add nullable operational_start_date to distinguish planned start_date from actual BERJALAN start date.
ALTER TABLE "projects"
ADD COLUMN "operational_start_date" DATE;

-- Backfill existing BERJALAN projects safely only if needed: NULL already falls back to start_date via COALESCE.
