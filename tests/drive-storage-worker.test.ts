import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../src/core/config/env.config.js";
import { preflightStorageWorker, runStorageJob } from "../src/shared/storage/drive-storage-job.service.js";
import { logger } from "../src/core/config/logger.config.js";
import { DriveStorageJobRepository as Jobs, type StorageJob } from "../src/shared/storage/drive-storage-job.repository.js";
import { DriveFolderRepository } from "../src/core/storage/drive-folder.repository.js";
import { DriveError, DriveFolderBlockedError } from "../src/core/storage/drive-error.js";
import * as driveParent from "../src/core/storage/drive-parent.adapter.js";
import * as ensure from "../src/shared/storage/drive-folder-ensure.service.js";
import * as drive from "../src/core/storage/drive-folder.adapter.js";
import { PROJECT_PURPOSES } from "../src/core/storage/drive-folder.constants.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const job: StorageJob = { id: "job", projectId: "project", root: "root-app", scope: "PROJECT:project", kind: "PROJECT_SYNC", version: 1, attempt: 1, token: "claim" };
const originalRoot = env.GOOGLE_DRIVE_FOLDER_ID;
beforeEach(() => {
  env.GOOGLE_DRIVE_FOLDER_ID = "root-app";
  vi.spyOn(Jobs, "claim").mockResolvedValue(job);
  vi.spyOn(Jobs, "namespaceMatches").mockResolvedValue(true);
  vi.spyOn(DriveFolderRepository, "assertNamespace").mockResolvedValue(true);
  vi.spyOn(DriveFolderRepository, "projectRows").mockResolvedValue([]);
  vi.spyOn(drive, "getDriveFolder").mockResolvedValue({ id: "root-app", name: "Root", mimeType: drive.DRIVE_FOLDER_MIME });
  vi.spyOn(Jobs, "project").mockResolvedValue({ id: "project", code: "AS-001", name: "Bandung", deletedAt: null });
  vi.spyOn(Jobs, "complete").mockResolvedValue(1);
  vi.spyOn(Jobs, "fail").mockResolvedValue(1);
  vi.spyOn(ensure, "ensureDriveFolder").mockImplementation(async plan => ({ ...plan, id: plan.scopeKey, driveFolderId: plan.scopeKey,
    projectId: plan.projectId ?? null, purpose: plan.purpose ?? null, status: "READY", lastErrorCode: null }));
});
afterEach(() => { env.GOOGLE_DRIVE_FOLDER_ID = originalRoot; vi.restoreAllMocks(); });

describe("Durable storage worker", () => {
  it("ensures parent then project before the six bounded-concurrency children and completes", async () => {
    await runStorageJob();
    const scopes = vi.mocked(ensure.ensureDriveFolder).mock.calls.map(([plan]) => plan.scopeKey);
    expect(scopes).toEqual(["ROOT_PROJECTS", "PROJECT:project:ROOT", ...PROJECT_PURPOSES.map(purpose => `PROJECT:project:${purpose}`)]);
    expect(DriveFolderRepository.projectRows).toHaveBeenCalledTimes(1);
    expect(DriveFolderRepository.projectRows).toHaveBeenCalledWith("root-app", "project");
    expect(Jobs.complete).toHaveBeenCalledWith(job); expect(Jobs.fail).not.toHaveBeenCalled();
  });

  it("does not log completion or overwrite a job when its completion lease was lost", async () => {
    vi.mocked(Jobs.complete).mockResolvedValueOnce(0);
    const info = vi.spyOn(logger, "info");
    const warn = vi.spyOn(logger, "warn");
    await runStorageJob();
    expect(info).not.toHaveBeenCalledWith("Storage provisioning completed", expect.anything());
    expect(warn).toHaveBeenCalledWith("Storage job lease lost before completion", expect.objectContaining({ jobId: "job" }));
    expect(Jobs.fail).not.toHaveBeenCalled();
  });

  it("reports a lost failure lease instead of claiming the retry was persisted", async () => {
    vi.mocked(ensure.ensureDriveFolder).mockRejectedValueOnce(new Error("timeout"));
    vi.mocked(Jobs.fail).mockResolvedValueOnce(0);
    const warn = vi.spyOn(logger, "warn");
    await runStorageJob();
    expect(warn).toHaveBeenCalledWith("Storage job lease lost before failure update", expect.objectContaining({ code: "operationInterrupted" }));
    expect(Jobs.complete).not.toHaveBeenCalled();
  });

  it("checks namespace before an idle runner starts and rejects missing OAuth config", async () => {
    const saved = [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REFRESH_TOKEN];
    try {
      env.GOOGLE_CLIENT_ID = "test-client";
      env.GOOGLE_CLIENT_SECRET = "test-secret";
      env.GOOGLE_REFRESH_TOKEN = "test-refresh";
      vi.mocked(DriveFolderRepository.assertNamespace).mockResolvedValueOnce(false);
      await expect(preflightStorageWorker(new AbortController().signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
      expect(Jobs.claim).not.toHaveBeenCalled();
      env.GOOGLE_REFRESH_TOKEN = "";
      await expect(preflightStorageWorker(new AbortController().signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE", reason: "oauthConfigMissing" });
      expect(DriveFolderRepository.assertNamespace).toHaveBeenCalledTimes(1);
    } finally {
      [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REFRESH_TOKEN] = saved;
    }
  });
  it("stops on partial failure and records a retry instead of completing", async () => {
    vi.mocked(ensure.ensureDriveFolder).mockImplementation(async plan => {
      if (plan.purpose === "EXPENSE_PROOF") throw new Error("timeout");
      return { ...plan, id: plan.scopeKey, driveFolderId: plan.scopeKey, projectId: plan.projectId ?? null, purpose: plan.purpose ?? null, status: "READY", lastErrorCode: null };
    });
    await runStorageJob();
    expect(Jobs.complete).not.toHaveBeenCalled(); expect(Jobs.fail).toHaveBeenCalledWith(job, "operationInterrupted", false);
    expect(vi.mocked(ensure.ensureDriveFolder).mock.calls.some(([plan]) => plan.purpose === "COMMS_ATTACHMENT")).toBe(false);
  });
  it("does no Drive I/O when no job is due", async () => {
    vi.mocked(Jobs.claim).mockResolvedValue(null);
    expect(await runStorageJob()).toBe(false); expect(drive.getDriveFolder).not.toHaveBeenCalled();
  });
  it("refuses namespace mismatch without creating folders", async () => {
    vi.mocked(DriveFolderRepository.assertNamespace).mockResolvedValue(false);
    await runStorageJob(); expect(ensure.ensureDriveFolder).not.toHaveBeenCalled(); expect(Jobs.fail).toHaveBeenCalled();
  });

  it("bootstraps all global folders and accepts a caller-owned abort signal", async () => {
    vi.mocked(Jobs.claim).mockResolvedValueOnce({ ...job, projectId: null, kind: "GLOBAL_SYNC" });
    const signal = new AbortController().signal;
    await expect(runStorageJob(signal)).resolves.toBe(true);
    expect(vi.mocked(ensure.ensureDriveFolder).mock.calls.map(([plan]) => plan.scopeKey)).toEqual([
      "ROOT_PROJECTS", "ROOT_HR", "HR_AGENT", "HR_FREELANCE", "PDF_CACHE",
    ]);
    expect(Jobs.complete).toHaveBeenCalledWith(expect.objectContaining({ kind: "GLOBAL_SYNC" }));
  });

  it("rejects missing project identifiers, missing projects, and invalid root metadata", async () => {
    vi.mocked(Jobs.claim).mockResolvedValueOnce({ ...job, projectId: null });
    await runStorageJob();
    expect(Jobs.fail).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: null }), "STORAGE_UNAVAILABLE", false);

    vi.mocked(Jobs.project).mockResolvedValueOnce(null);
    await runStorageJob();
    expect(Jobs.fail).toHaveBeenLastCalledWith(job, "RESOURCE_NOT_FOUND", true);

    vi.mocked(drive.getDriveFolder).mockResolvedValueOnce({ id: "other-root", name: "Other", mimeType: drive.DRIVE_FOLDER_MIME });
    await runStorageJob();
    expect(Jobs.fail).toHaveBeenLastCalledWith(job, "STORAGE_UNAVAILABLE", false);
  });

  it("renames a project folder whose stored name is stale before creating purpose folders", async () => {
    vi.mocked(ensure.ensureDriveFolder).mockImplementation(async plan => ({
      ...plan, id: plan.scopeKey, driveFolderId: plan.scopeKey, projectId: plan.projectId ?? null,
      purpose: plan.purpose ?? null, status: "READY", lastErrorCode: null,
      folderName: plan.scopeKey === "PROJECT:project:ROOT" ? "Old name" : plan.folderName,
    }));
    const rename = vi.spyOn(driveParent, "renameDriveFile").mockResolvedValue(undefined);
    const confirm = vi.spyOn(DriveFolderRepository, "confirmName").mockResolvedValue(1);

    await runStorageJob();
    expect(rename).toHaveBeenCalledWith("PROJECT:project:ROOT", "[AS-001] Bandung", expect.any(AbortSignal));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ folderName: "Old name" }), "[AS-001] Bandung");
    expect(Jobs.complete).toHaveBeenCalledWith(job);
  });

  it("records blocked and Drive API failures with their retry classifications", async () => {
    vi.mocked(ensure.ensureDriveFolder).mockRejectedValueOnce(new DriveFolderBlockedError("invalidParent"));
    await runStorageJob();
    expect(Jobs.fail).toHaveBeenLastCalledWith(job, "invalidParent", true);

    vi.mocked(ensure.ensureDriveFolder).mockRejectedValueOnce(new DriveError(403, "forbidden"));
    await runStorageJob();
    expect(Jobs.fail).toHaveBeenLastCalledWith(job, "403:forbidden", true);

    vi.mocked(ensure.ensureDriveFolder).mockRejectedValueOnce(new DriveError(404, "notFound"));
    await runStorageJob();
    expect(Jobs.fail).toHaveBeenLastCalledWith(job, "404:notFound", false);

    vi.mocked(ensure.ensureDriveFolder).mockRejectedValueOnce(new DriveError(429, "rateLimitExceeded"));
    await runStorageJob();
    expect(Jobs.fail).toHaveBeenLastCalledWith(job, "429:rateLimitExceeded", false);
  });
});
