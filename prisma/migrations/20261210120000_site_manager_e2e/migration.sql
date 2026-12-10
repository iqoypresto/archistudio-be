-- Additive; legacy urgent dates remain NULL. No invented historical backfill.
ALTER TABLE site_manager_reports ADD COLUMN event_date date;
CREATE TABLE site_manager_report_submissions (
 id text PRIMARY KEY, report_id text NOT NULL UNIQUE,
 author_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT, area_id text NOT NULL REFERENCES areas(id) ON DELETE RESTRICT,
 type "SiteManagerReportType" NOT NULL, week_start date, event_date date,
 status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','FINALIZING','SUBMITTED','CANCELLED','EXPIRED')),
 expires_at timestamptz(3) NOT NULL, submitted_report_id text UNIQUE REFERENCES site_manager_reports(id) ON DELETE RESTRICT,
 payload_hash char(64), created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at timestamptz(3) NOT NULL,
 CHECK ((type='WEEKLY' AND week_start IS NOT NULL AND event_date IS NULL) OR
        (type='URGENT' AND week_start IS NULL AND event_date IS NOT NULL))
);
CREATE INDEX site_manager_report_submissions_author_id_status_expires_at_idx
 ON site_manager_report_submissions(author_id,status,expires_at);

-- Match the assignment guard used by SPV; every SM writer participates.
CREATE TRIGGER serialize_sm_assignment_change BEFORE INSERT OR UPDATE OR DELETE ON site_manager_assignments
 FOR EACH ROW EXECUTE FUNCTION app_lock_assignment_area();
