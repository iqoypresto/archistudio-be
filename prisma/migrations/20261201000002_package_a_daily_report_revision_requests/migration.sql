CREATE TABLE "daily_report_revision_requests" (
  "id" TEXT NOT NULL,
  "report_id" TEXT NOT NULL,
  "requested_by_id" TEXT NOT NULL,
  "reason" VARCHAR(1000) NOT NULL,
  "status" "RevisionRequestStatus" NOT NULL DEFAULT 'OPEN',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" TIMESTAMPTZ(3),
  CONSTRAINT "daily_report_revision_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "daily_report_revision_requests_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "daily_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "daily_report_revision_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "daily_report_revision_requests_report_id_status_created_at_idx" ON "daily_report_revision_requests"("report_id", "status", "created_at" DESC);
CREATE UNIQUE INDEX "uq_open_daily_report_revision_request" ON "daily_report_revision_requests"("report_id") WHERE "status" = 'OPEN';
