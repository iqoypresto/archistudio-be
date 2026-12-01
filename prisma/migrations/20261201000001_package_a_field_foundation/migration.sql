CREATE TYPE "SiteManagerReportType" AS ENUM ('WEEKLY', 'URGENT');
CREATE TYPE "RevisionRequestStatus" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');
CREATE TYPE "ExpenseCategory" AS ENUM ('MEAL', 'TRANSPORT_FUEL', 'LODGING', 'MATERIAL_SUPPLIES', 'OTHER');

CREATE TABLE "site_manager_assignments" (
  "id" TEXT NOT NULL,
  "area_id" TEXT NOT NULL,
  "site_manager_id" TEXT NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE,
  "assigned_by_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "site_manager_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "site_manager_assignments_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "site_manager_assignments_site_manager_id_fkey" FOREIGN KEY ("site_manager_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "site_manager_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "site_manager_assignments_area_id_start_date_end_date_idx" ON "site_manager_assignments"("area_id", "start_date", "end_date");
CREATE INDEX "site_manager_assignments_site_manager_id_start_date_end_date_idx" ON "site_manager_assignments"("site_manager_id", "start_date", "end_date");
CREATE UNIQUE INDEX "uq_active_area_site_manager_assignment" ON "site_manager_assignments"("area_id") WHERE "end_date" IS NULL;

CREATE UNIQUE INDEX "uq_active_supervisor_assignment" ON "area_assignments"("supervisor_id") WHERE "end_date" IS NULL;

CREATE TABLE "site_manager_reports" (
  "id" TEXT NOT NULL,
  "area_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "type" "SiteManagerReportType" NOT NULL,
  "routine_week_start" DATE,
  "body_blocks" JSONB NOT NULL,
  "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "site_manager_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "site_manager_reports_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "site_manager_reports_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "site_manager_reports_week_key_check" CHECK (("type" = 'WEEKLY' AND "routine_week_start" IS NOT NULL) OR ("type" = 'URGENT' AND "routine_week_start" IS NULL))
);
CREATE INDEX "site_manager_reports_area_id_submitted_at_id_idx" ON "site_manager_reports"("area_id", "submitted_at" DESC, "id" DESC);
CREATE UNIQUE INDEX "uq_site_manager_weekly_report_area_week" ON "site_manager_reports"("area_id", "routine_week_start") WHERE "type" = 'WEEKLY';

CREATE TABLE "site_manager_report_photos" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "stored_file_id" TEXT NOT NULL,
  "caption" VARCHAR(500) NOT NULL,
  "position" INTEGER NOT NULL,
  CONSTRAINT "site_manager_report_photos_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "site_manager_report_photos_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "site_manager_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "site_manager_report_photos_stored_file_id_fkey" FOREIGN KEY ("stored_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "site_manager_report_photos_stored_file_id_key" ON "site_manager_report_photos"("stored_file_id");
CREATE UNIQUE INDEX "site_manager_report_photos_report_id_position_key" ON "site_manager_report_photos"("report_id", "position");

CREATE TABLE "expenses" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "area_id" TEXT NOT NULL,
  "supervisor_id" TEXT NOT NULL,
  "category" "ExpenseCategory" NOT NULL,
  "expense_date" DATE NOT NULL,
  "amount" BIGINT NOT NULL,
  "description" VARCHAR(2000) NOT NULL,
  "proof_stored_file_id" TEXT NOT NULL,
  "revision_no" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expenses_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expenses_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expenses_proof_stored_file_id_fkey" FOREIGN KEY ("proof_stored_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expenses_amount_positive_check" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "expenses_proof_stored_file_id_key" ON "expenses"("proof_stored_file_id");
CREATE INDEX "expenses_supervisor_id_expense_date_id_idx" ON "expenses"("supervisor_id", "expense_date" DESC, "id" DESC);
CREATE INDEX "expenses_area_id_expense_date_category_idx" ON "expenses"("area_id", "expense_date", "category");
CREATE INDEX "expenses_project_id_expense_date_idx" ON "expenses"("project_id", "expense_date");

CREATE TABLE "expense_revision_requests" (
  "id" TEXT NOT NULL,
  "expense_id" TEXT NOT NULL,
  "requested_by_id" TEXT NOT NULL,
  "reason" VARCHAR(1000) NOT NULL,
  "status" "RevisionRequestStatus" NOT NULL DEFAULT 'OPEN',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMPTZ(3),
  CONSTRAINT "expense_revision_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expense_revision_requests_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expense_revision_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "expense_revision_requests_expense_id_status_created_at_idx" ON "expense_revision_requests"("expense_id", "status", "created_at" DESC);
CREATE UNIQUE INDEX "uq_open_expense_revision_request" ON "expense_revision_requests"("expense_id") WHERE "status" = 'OPEN';

CREATE TABLE "expense_revisions" (
  "id" TEXT NOT NULL,
  "expense_id" TEXT NOT NULL,
  "revision_no" INTEGER NOT NULL,
  "edited_by_id" TEXT NOT NULL,
  "snapshot_json" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expense_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expense_revisions_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expense_revisions_edited_by_id_fkey" FOREIGN KEY ("edited_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "expense_revisions_expense_id_revision_no_key" ON "expense_revisions"("expense_id", "revision_no");
