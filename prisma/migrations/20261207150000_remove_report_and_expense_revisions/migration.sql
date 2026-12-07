DROP TABLE IF EXISTS "daily_report_revision_requests";
DROP TABLE IF EXISTS "report_revisions";
DROP TABLE IF EXISTS "expense_revision_requests";
DROP TABLE IF EXISTS "expense_revisions";

ALTER TABLE "daily_reports"
  DROP CONSTRAINT IF EXISTS "daily_reports_revised_by_id_fkey";

ALTER TABLE "daily_reports"
  DROP COLUMN IF EXISTS "is_revised",
  DROP COLUMN IF EXISTS "revision_no",
  DROP COLUMN IF EXISTS "revised_at",
  DROP COLUMN IF EXISTS "revised_by_id";

ALTER TABLE "expenses"
  DROP COLUMN IF EXISTS "revision_no";

DROP TYPE IF EXISTS "RevisionRequestStatus";
