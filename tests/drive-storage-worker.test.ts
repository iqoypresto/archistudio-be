import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../src/core/config/env.config.js";
import { runStorageJob } from "../src/shared/storage/drive-storage-job.service.js";
import { DriveStorageJobRepository as Jobs, type StorageJob } from "../src/shared/storage/drive-storage-job.repository.js";
import { DriveFolderRepository } from "../src/core/storage/drive-folder.repository.js";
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
  vi.spyOn(drive, "getDriveFolder").mockResolvedValue({ id: "root-app", name: "Root", mimeType: drive.DRIVE_FOLDER_MIME });
  vi.spyOn(Jobs, "project").mockResolvedValue({ id: "project", code: "AS-001", name: "Bandung", deletedAt: null });
  vi.spyOn(Jobs, "complete").mockResolvedValue(1);
  vi.spyOn(Jobs, "fail").mockResolvedValue(1);
  vi.spyOn(ensure, "ensureDriveFolder").mockImplementation(async plan => ({ ...plan, id: plan.scopeKey, driveFolderId: plan.scopeKey,
    projectId: plan.projectId ?? null, purpose: plan.purpose ?? null, status: "READY", lastErrorCode: null }));
});
afterEach(() => { env.GOOGLE_DRIVE_FOLDER_ID = originalRoot; vi.restoreAllMocks(); });

describe("Durable sequential worker", () => {
  it("ensures parent then project then six ordered children before completing", async () => {
    await runStorageJob();
    const scopes = vi.mocked(ensure.ensureDriveFolder).mock.calls.map(([plan]) => plan.scopeKey);
    expect(scopes).toEqual(["ROOT_PROJECTS", "PROJECT:project:ROOT", ...PROJECT_PURPOSES.map(purpose => `PROJECT:project:${purpose}`)]);
    expect(Jobs.complete).toHaveBeenCalledWith(job); expect(Jobs.fail).not.toHaveBeenCalled();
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
});
