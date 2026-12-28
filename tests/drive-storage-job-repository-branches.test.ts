import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../src/core/config/env.config.js";
import { DriveStorageJobRepository as Jobs, type StorageJob } from "../src/shared/storage/drive-storage-job.repository.js";

const database = vi.hoisted(() => ({
  execute: vi.fn(),
  query: vi.fn(),
  projectRead: vi.fn(),
  jobRead: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $executeRaw: database.execute,
    $queryRaw: database.query,
    project: { findUnique: database.projectRead },
    driveStorageJob: { findFirst: database.jobRead },
  },
}));

const originalRoot = env.GOOGLE_DRIVE_FOLDER_ID;
const job: StorageJob = {
  id: "job-id",
  projectId: "project-id",
  root: "root-id",
  scope: "PROJECT:project-id",
  kind: "PROJECT_SYNC",
  version: 3,
  attempt: 2,
  token: "lock-token",
};

beforeEach(() => {
  env.GOOGLE_DRIVE_FOLDER_ID = "root-id";
  database.execute.mockReset().mockResolvedValue(1);
  database.query.mockReset().mockResolvedValue([]);
  database.projectRead.mockReset().mockResolvedValue(null);
  database.jobRead.mockReset().mockResolvedValue(null);
});
afterEach(() => {
  env.GOOGLE_DRIVE_FOLDER_ID = originalRoot;
  vi.restoreAllMocks();
});

describe("Drive storage job repository", () => {
  it("queues bootstrap only for incomplete global folders without resetting active or blocked jobs", async () => {
    await Jobs.enqueueGlobalIfNeeded({ $executeRaw: database.execute } as never);
    const query = database.execute.mock.calls[0]?.[0];
    expect(query.sql).toContain("SELECT count(*) FROM drive_folders");
    expect(query.sql).toContain("project_id IS NULL AND purpose IS NULL AND status='READY'");
    expect(query.values).toEqual(expect.arrayContaining(["ROOT_PROJECTS", "ROOT_HR", "HR_AGENT", "HR_FREELANCE", "PDF_CACHE", 5]));
    expect(query.sql).toContain("WHERE drive_storage_jobs.status='DONE'");
    expect(query.sql).not.toContain("WHERE drive_storage_jobs.status='BLOCKED'");
  });
  it("enqueues global and project sync jobs with the matching scope and kind", async () => {
    await Jobs.enqueueGlobal();
    await Jobs.enqueueProject("project-id");
    expect(database.execute).toHaveBeenCalledTimes(2);
    const globalSql = database.execute.mock.calls[0]?.[0];
    const projectSql = database.execute.mock.calls[1]?.[0];
    expect(globalSql.values).toContain("GLOBAL");
    expect(globalSql.values).toContain("GLOBAL_SYNC");
    expect(globalSql.values).toContain(null);
    expect(projectSql.values).toContain("PROJECT:project-id");
    expect(projectSql.values).toContain("PROJECT_SYNC");
    expect(projectSql.values).toContain("project-id");
    expect(globalSql.sql).toContain("ON CONFLICT");
    expect(globalSql.sql).toContain("requested_version=drive_storage_jobs.requested_version+1");
  });

  it("rejects enqueue when the configured root is missing or invalid", async () => {
    for (const root of [undefined, "root", "folder with spaces"]) {
      env.GOOGLE_DRIVE_FOLDER_ID = root;
      expect(() => Jobs.enqueueGlobal()).toThrow(expect.objectContaining({ code: "STORAGE_UNAVAILABLE" }));
    }
    expect(database.execute).not.toHaveBeenCalled();
  });

  it("claims the first due job or returns null when no row is claimed", async () => {
    database.query.mockResolvedValueOnce([job]);
    await expect(Jobs.claim("root-id")).resolves.toEqual(job);
    expect(database.query.mock.calls[0]?.[0].sql).toContain("FOR UPDATE SKIP LOCKED");
    expect(database.query.mock.calls[0]?.[0].sql).toContain("GLOBAL_SYNC");
    expect(database.query.mock.calls[0]?.[0].sql).toContain("global_job.status<>'DONE'");
    database.query.mockResolvedValueOnce([]);
    await expect(Jobs.claim("root-id")).resolves.toBeNull();
  });

  it("claims a project-scoped step with a shorter lease and yields without consuming attempts", async () => {
    database.query.mockResolvedValueOnce([job]);
    await expect(Jobs.claimForProject("root-id", "project-id", 30)).resolves.toEqual(job);
    const claimSql = database.query.mock.calls[0]?.[0];
    expect(claimSql.sql).toContain("FOR UPDATE SKIP LOCKED");
    expect(claimSql.sql).toContain("kind='GLOBAL_SYNC' AND status<>'DONE'");
    expect(claimSql.sql).toContain("kind='PROJECT_SYNC' AND project_id=");
    expect(claimSql.values).toContain("project-id");
    expect(claimSql.values).toContain(30);

    await expect(Jobs.yield(job)).resolves.toBe(1);
    const yieldSql = database.execute.mock.calls[0]?.[0];
    expect(yieldSql.sql).toContain("status='PENDING'");
    expect(yieldSql.sql).toContain("GREATEST(attempt_count-1,0)");
    expect(yieldSql.values).toContain(job.token);
  });

  it("completes the locked version only when the lock token still matches", async () => {
    await expect(Jobs.complete(job)).resolves.toBe(1);
    const query = database.execute.mock.calls[0]?.[0];
    expect(query.sql).toContain("GREATEST(completed_version");
    expect(query.sql).toContain("requested_version=");
    expect(query.values).toContain(job.version);
    expect(query.values).toContain(job.id);
    expect(query.values).toContain(job.token);
  });

  it("schedules retry, preserves newer requests, and blocks forced or exhausted jobs", async () => {
    await Jobs.fail(job, "temporary", false);
    const retryQuery = database.execute.mock.calls[0]?.[0];
    expect(retryQuery.sql).toContain("RETRY_WAIT");
    expect(retryQuery.sql).toContain("requested_version<>");
    expect(retryQuery.values).toContain("temporary");
    expect(retryQuery.values).toContain(false);

    await Jobs.fail({ ...job, attempt: 8 }, "too-many-attempts", false);
    expect(database.execute.mock.calls[1]?.[0].values).toContain(true);
    await Jobs.fail(job, "namespace-blocked", true);
    expect(database.execute.mock.calls[2]?.[0].values).toContain(true);

    // A worker reaching fail with an invalid zero attempt exercises the delay fallback.
    await Jobs.fail({ ...job, attempt: 0 }, "unknown-attempt", false);
    expect(database.execute).toHaveBeenCalledTimes(4);
  });

  it("reads project, project status, namespace state, and ordered jobs", async () => {
    const project = { id: "project-id", name: "House", code: "H01", deletedAt: null };
    database.projectRead.mockResolvedValueOnce(project);
    await expect(Jobs.project("project-id")).resolves.toEqual(project);
    expect(database.projectRead).toHaveBeenCalledWith({
      where: { id: "project-id" }, select: { id: true, name: true, code: true, deletedAt: true },
    });

    const projectStatus = { status: "RUNNING", createdAt: new Date("2026-01-01T00:00:00Z") };
    database.jobRead.mockResolvedValueOnce(projectStatus);
    await expect(Jobs.projectStatus("root-id", "project-id")).resolves.toEqual(projectStatus);
    expect(database.jobRead).toHaveBeenCalledWith({
      where: { rootDriveFolderId: "root-id", projectId: "project-id", kind: "PROJECT_SYNC" },
      select: { status: true, createdAt: true, attemptCount: true, nextRunAt: true, lockedUntil: true, lastErrorCode: true },
    });

    database.jobRead.mockResolvedValueOnce({ ...projectStatus, status: "BLOCKED" });
    await expect(Jobs.globalStatus("root-id")).resolves.toMatchObject({ status: "BLOCKED" });
    expect(database.jobRead).toHaveBeenLastCalledWith({
      where: { rootDriveFolderId: "root-id", kind: "GLOBAL_SYNC" },
      select: { status: true, createdAt: true, attemptCount: true, nextRunAt: true, lockedUntil: true, lastErrorCode: true },
    });

    database.query.mockResolvedValueOnce([]);
    await expect(Jobs.namespaceMatches("root-id")).resolves.toBe(true);
    database.query.mockResolvedValueOnce([{ id: "other-root-job" }]);
    await expect(Jobs.namespaceMatches("root-id")).resolves.toBe(false);
    database.query.mockResolvedValueOnce([{ id: "job-id", status: "PENDING" }]);
    await expect(Jobs.list("root-id")).resolves.toEqual([{ id: "job-id", status: "PENDING" }]);
    expect(database.query.mock.calls.at(-1)?.[0].sql).toContain("ORDER BY next_run_at");
  });
});
