import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { storageRootId } from "../../core/storage/drive-folder.constants.js";

export interface StorageJob {
  id: string; projectId: string | null; root: string; scope: string;
  kind: "GLOBAL_SYNC" | "PROJECT_SYNC"; version: number; attempt: number; token: string;
}
export interface StorageJobSnapshot {
  status: "PENDING" | "RUNNING" | "RETRY_WAIT" | "DONE" | "BLOCKED";
  createdAt: Date; attemptCount?: number; nextRunAt?: Date; lockedUntil?: Date | null; lastErrorCode?: string | null;
}
const GLOBAL_SCOPES = ["ROOT_PROJECTS", "ROOT_HR", "HR_AGENT", "HR_FREELANCE", "PDF_CACHE"];
const STATUS_SELECT = { status: true, createdAt: true, attemptCount: true, nextRunAt: true, lockedUntil: true, lastErrorCode: true } as const;
export class DriveStorageJobRepository {
  /** Share bootstrap across concurrent project creates; never reset an active or blocked job. */
  static enqueueGlobalIfNeeded(tx: Prisma.TransactionClient) {
    const root = storageRootId();
    return tx.$executeRaw(Prisma.sql`INSERT INTO drive_storage_jobs
      (id, root_drive_folder_id, scope_key, kind, project_id, updated_at)
      SELECT ${randomUUID()}, ${root}, 'GLOBAL', 'GLOBAL_SYNC'::"DriveStorageJobKind", NULL, now()
      WHERE (SELECT count(*) FROM drive_folders WHERE root_drive_folder_id=${root}
        AND project_id IS NULL AND purpose IS NULL AND status='READY'
        AND scope_key IN (${Prisma.join(GLOBAL_SCOPES)})) < ${GLOBAL_SCOPES.length}
      ON CONFLICT (root_drive_folder_id, scope_key, kind) DO UPDATE SET
        requested_version=drive_storage_jobs.requested_version+1, status='PENDING'::"DriveStorageJobStatus",
        updated_at=now(), next_run_at=now(), attempt_count=0, last_error_code=NULL
      WHERE drive_storage_jobs.status='DONE'`);
  }
  static enqueue(tx: Prisma.TransactionClient, projectId?: string) {
    const root = storageRootId(), scope = projectId ? `PROJECT:${projectId}` : "GLOBAL";
    const kind = projectId ? "PROJECT_SYNC" : "GLOBAL_SYNC";
    return tx.$executeRaw(Prisma.sql`INSERT INTO drive_storage_jobs
      (id, root_drive_folder_id, scope_key, kind, project_id, updated_at)
      VALUES (${randomUUID()}, ${root}, ${scope}, ${kind}::"DriveStorageJobKind", ${projectId ?? null}, now())
      ON CONFLICT (root_drive_folder_id, scope_key, kind) DO UPDATE SET
      requested_version=drive_storage_jobs.requested_version+1, updated_at=now(), next_run_at=now(),
      attempt_count=0, last_error_code=NULL,
      status=CASE WHEN drive_storage_jobs.status='RUNNING' THEN 'RUNNING'::"DriveStorageJobStatus" ELSE 'PENDING'::"DriveStorageJobStatus" END`);
  }
  static async claim(root: string): Promise<StorageJob | null> {
    const token = randomUUID();
    const rows = await prisma.$queryRaw<StorageJob[]>(Prisma.sql`WITH candidate AS (
      SELECT id FROM drive_storage_jobs WHERE root_drive_folder_id=${root} AND
      ((status IN ('PENDING','RETRY_WAIT') AND next_run_at<=now()) OR (status='RUNNING' AND locked_until<=now()))
      AND (kind='GLOBAL_SYNC' OR NOT EXISTS (SELECT 1 FROM drive_storage_jobs global_job
        WHERE global_job.root_drive_folder_id=${root} AND global_job.kind='GLOBAL_SYNC' AND global_job.status<>'DONE'))
      ORDER BY CASE WHEN kind='GLOBAL_SYNC' THEN 0 ELSE 1 END, next_run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
      UPDATE drive_storage_jobs j SET status='RUNNING', lock_token=${token},
      locked_until=now()+interval '120 seconds', attempt_count=attempt_count+1, updated_at=now()
      FROM candidate c WHERE j.id=c.id RETURNING j.id, j.project_id AS "projectId", j.root_drive_folder_id AS root,
      j.scope_key AS scope, j.kind, j.requested_version AS version, j.attempt_count AS attempt, j.lock_token AS token`);
    return rows[0] ?? null;
  }
  /** Scoped claim for serverless step provisioning; shorter lease speeds crash recovery. */
  static async claimForProject(root: string, projectId: string, leaseSeconds = 30): Promise<StorageJob | null> {
    const token = randomUUID();
    const rows = await prisma.$queryRaw<StorageJob[]>(Prisma.sql`WITH candidate AS (
      SELECT id FROM drive_storage_jobs WHERE root_drive_folder_id=${root}
      AND ((kind='GLOBAL_SYNC' AND status<>'DONE') OR (kind='PROJECT_SYNC' AND project_id=${projectId}
        AND NOT EXISTS (SELECT 1 FROM drive_storage_jobs global_job
          WHERE global_job.root_drive_folder_id=${root} AND global_job.kind='GLOBAL_SYNC' AND global_job.status<>'DONE')))
      AND ((status IN ('PENDING','RETRY_WAIT') AND next_run_at<=now()) OR (status='RUNNING' AND locked_until<=now()))
      ORDER BY CASE WHEN kind='GLOBAL_SYNC' THEN 0 ELSE 1 END, next_run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
      UPDATE drive_storage_jobs j SET status='RUNNING', lock_token=${token},
      locked_until=now()+${leaseSeconds}*interval '1 second', attempt_count=attempt_count+1, updated_at=now()
      FROM candidate c WHERE j.id=c.id RETURNING j.id, j.project_id AS "projectId", j.root_drive_folder_id AS root,
      j.scope_key AS scope, j.kind, j.requested_version AS version, j.attempt_count AS attempt, j.lock_token AS token`);
    return rows[0] ?? null;
  }
  /** Release a healthy partial step back to PENDING without consuming a retry attempt. */
  static yield(job: StorageJob) {
    return prisma.$executeRaw(Prisma.sql`UPDATE drive_storage_jobs
      SET status='PENDING'::"DriveStorageJobStatus", attempt_count=GREATEST(attempt_count-1,0),
        lock_token=NULL, locked_until=NULL, next_run_at=now(), updated_at=now()
      WHERE id=${job.id} AND status='RUNNING' AND lock_token=${job.token} AND locked_until>now()`);
  }
  static complete(job: StorageJob) {
    return prisma.$executeRaw(Prisma.sql`UPDATE drive_storage_jobs SET completed_version=GREATEST(completed_version,${job.version}),
      status=CASE WHEN requested_version=${job.version} THEN 'DONE'::"DriveStorageJobStatus" ELSE 'PENDING'::"DriveStorageJobStatus" END,
      lock_token=NULL, locked_until=NULL, attempt_count=0, next_run_at=now(), last_error_code=NULL, updated_at=now()
      WHERE id=${job.id} AND status='RUNNING' AND lock_token=${job.token} AND locked_until>now()`);
  }
  static fail(job: StorageJob, code: string, blocked: boolean) {
    const delays = [5, 30, 120, 600, 1800];
    const seconds = (delays[Math.min(job.attempt - 1, 4)] ?? 1800) + Math.floor(Math.random() * 5);
    return prisma.$executeRaw(Prisma.sql`UPDATE drive_storage_jobs SET
      status=CASE WHEN requested_version<>${job.version} THEN 'PENDING'::"DriveStorageJobStatus"
        WHEN ${blocked || job.attempt >= 8} THEN 'BLOCKED'::"DriveStorageJobStatus" ELSE 'RETRY_WAIT'::"DriveStorageJobStatus" END,
      next_run_at=now()+${seconds}*interval '1 second', last_error_code=${code}, lock_token=NULL, locked_until=NULL, updated_at=now()
      WHERE id=${job.id} AND status='RUNNING' AND lock_token=${job.token} AND locked_until>now()`);
  }
  static project(id: string) {
    return prisma.project.findUnique({ where: { id }, select: { id: true, name: true, code: true, deletedAt: true } });
  }
  static projectStatus(root: string, projectId: string): Promise<StorageJobSnapshot | null> {
    return prisma.driveStorageJob.findFirst({ where: { rootDriveFolderId: root, projectId, kind: "PROJECT_SYNC" },
      select: STATUS_SELECT });
  }
  static globalStatus(root: string): Promise<StorageJobSnapshot | null> {
    return prisma.driveStorageJob.findFirst({ where: { rootDriveFolderId: root, kind: "GLOBAL_SYNC" }, select: STATUS_SELECT });
  }
  static async namespaceMatches(root: string) {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM drive_storage_jobs
      WHERE root_drive_folder_id<>${root} LIMIT 1`);
    return rows.length === 0;
  }
  static list(root: string) {
    return prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`SELECT id, scope_key, status, attempt_count,
      requested_version, completed_version, next_run_at, last_error_code FROM drive_storage_jobs WHERE root_drive_folder_id=${root} ORDER BY next_run_at`);
  }
  static enqueueProject(projectId: string) { return DriveStorageJobRepository.enqueue(prisma, projectId); }
  static enqueueGlobal() { return DriveStorageJobRepository.enqueue(prisma); }
}
