-- Additive only. Applying this migration requires operator approval.
CREATE TYPE "DriveFolderStatus" AS ENUM ('PLANNED', 'READY', 'BLOCKED');
CREATE TYPE "DriveStorageJobKind" AS ENUM ('GLOBAL_SYNC', 'PROJECT_SYNC');
CREATE TYPE "DriveStorageJobStatus" AS ENUM ('PENDING', 'RUNNING', 'RETRY_WAIT', 'DONE', 'BLOCKED');
CREATE TABLE "drive_folders" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "root_drive_folder_id" TEXT NOT NULL,
  "scope_key" TEXT NOT NULL,
  "project_id" TEXT REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "purpose" "StoragePurpose",
  "drive_folder_id" TEXT NOT NULL,
  "parent_drive_folder_id" TEXT NOT NULL,
  "folder_name" TEXT NOT NULL,
  "status" "DriveFolderStatus" NOT NULL DEFAULT 'PLANNED',
  "last_verified_at" TIMESTAMPTZ(3),
  "last_error_code" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "drive_folders_drive_folder_id_key" ON "drive_folders"("drive_folder_id");
CREATE UNIQUE INDEX "drive_folders_root_drive_folder_id_scope_key_key" ON "drive_folders"("root_drive_folder_id", "scope_key");
CREATE INDEX "drive_folders_project_id_idx" ON "drive_folders"("project_id");
CREATE TABLE "drive_storage_jobs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "root_drive_folder_id" TEXT NOT NULL,
  "scope_key" TEXT NOT NULL,
  "kind" "DriveStorageJobKind" NOT NULL,
  "project_id" TEXT REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "status" "DriveStorageJobStatus" NOT NULL DEFAULT 'PENDING',
  "requested_version" INTEGER NOT NULL DEFAULT 1,
  "completed_version" INTEGER NOT NULL DEFAULT 0,
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "next_run_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_error_code" TEXT,
  "lock_token" TEXT,
  "locked_until" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "drive_storage_jobs_version_check" CHECK ("requested_version" >= "completed_version" AND "completed_version" >= 0),
  CONSTRAINT "drive_storage_jobs_attempt_check" CHECK ("attempt_count" >= 0)
);
CREATE UNIQUE INDEX "drive_storage_jobs_root_drive_folder_id_scope_key_kind_key" ON "drive_storage_jobs"("root_drive_folder_id", "scope_key", "kind");
CREATE INDEX "drive_storage_jobs_status_next_run_at_idx" ON "drive_storage_jobs"("status", "next_run_at");
CREATE INDEX "drive_storage_jobs_status_locked_until_idx" ON "drive_storage_jobs"("status", "locked_until");
