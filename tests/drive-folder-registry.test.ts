import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createDriveFolderEnsureContext, ensureDriveFolder } from "../src/shared/storage/drive-folder-ensure.service.js";
import { DriveFolderRepository, type FolderRow } from "../src/core/storage/drive-folder.repository.js";
import * as drive from "../src/core/storage/drive-folder.adapter.js";
import { folderProperties } from "../src/core/storage/drive-folder.constants.js";
import { DriveError } from "../src/core/storage/drive-error.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const plan = { rootDriveFolderId: "root-app", scopeKey: "ROOT_PROJECTS", parentDriveFolderId: "root-app", folderName: "Projects" };
let row: FolderRow | null;
function fixture(status: FolderRow["status"] = "PLANNED"): FolderRow {
  return { id: "row", ...plan, projectId: null, purpose: null, driveFolderId: "drive-id", status, lastErrorCode: null };
}
beforeEach(() => {
  row = null;
  vi.spyOn(DriveFolderRepository, "find").mockImplementation(async () => row);
  vi.spyOn(DriveFolderRepository, "plan").mockImplementation(async (_input, id) => {
    row ??= { ...fixture(), driveFolderId: id }; return row;
  });
  vi.spyOn(DriveFolderRepository, "ready").mockImplementation(async () => { if (row) row = { ...row, status: "READY" }; return row; });
  vi.spyOn(DriveFolderRepository, "block").mockImplementation(async () => { if (row) row = { ...row, status: "BLOCKED" }; return 1; });
  vi.spyOn(DriveFolderRepository, "verified").mockImplementation(async () => row);
  vi.spyOn(drive, "generateDriveId").mockResolvedValue("drive-id");
  vi.spyOn(drive, "findManagedDriveFolder").mockResolvedValue(null);
  vi.spyOn(drive, "createDriveFolder").mockResolvedValue();
  vi.spyOn(drive, "getDriveFolder").mockImplementation(async id => ({ id, name: "Projects", mimeType: drive.DRIVE_FOLDER_MIME,
    parents: ["root-app"], appProperties: folderProperties("root-app", "ROOT_PROJECTS") }));
});
afterEach(() => vi.restoreAllMocks());

describe("Folder identity and crash recovery", () => {
  it("READY verifies remote identity before reusing the registry ID", async () => {
    row = fixture("READY");
    expect((await ensureDriveFolder(plan, AbortSignal.timeout(1000))).driveFolderId).toBe("drive-id");
    expect(drive.createDriveFolder).not.toHaveBeenCalled();
    expect(drive.getDriveFolder).toHaveBeenCalledWith("drive-id", expect.any(AbortSignal));
    expect(DriveFolderRepository.verified).toHaveBeenCalledWith(fixture("READY"), "Projects");
  });
  it("parallel callers use the winning record ID even when generateIds differs", async () => {
    vi.mocked(drive.generateDriveId).mockResolvedValueOnce("winner").mockResolvedValueOnce("discarded");
    const results = await Promise.all([ensureDriveFolder(plan, AbortSignal.timeout(1000)), ensureDriveFolder(plan, AbortSignal.timeout(1000))]);
    expect(results.map(item => item.driveFolderId)).toEqual(["winner", "winner"]);
    expect(new Set(vi.mocked(drive.createDriveFolder).mock.calls.map(([input]) => input.id))).toEqual(new Set(["winner"]));
  });
  it("failed create leaves PLANNED and a retry reuses its ID", async () => {
    vi.mocked(drive.createDriveFolder).mockRejectedValueOnce(new Error("connection lost"));
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toThrow("connection lost");
    expect(row?.status).toBe("PLANNED");
    await ensureDriveFolder(plan, AbortSignal.timeout(1000));
    expect(drive.generateDriveId).toHaveBeenCalledTimes(1);
    expect(row?.status).toBe("READY");
  });
  it("persisted PLANNED after a crash verifies an existing folder using the same identity", async () => {
    row = fixture();
    await ensureDriveFolder(plan, AbortSignal.timeout(1000));
    expect(drive.generateDriveId).not.toHaveBeenCalled();
    expect(drive.createDriveFolder).toHaveBeenCalledWith(expect.objectContaining({ id: "drive-id" }), expect.any(AbortSignal));
  });
  it("recovers a uniquely marked folder after a missing registry row", async () => {
    vi.mocked(drive.findManagedDriveFolder).mockResolvedValue({ id: "old-drive-id", name: "Projects", mimeType: drive.DRIVE_FOLDER_MIME,
      parents: ["root-app"], trashed: false, appProperties: folderProperties("root-app", "ROOT_PROJECTS") });
    expect((await ensureDriveFolder(plan, AbortSignal.timeout(1000))).driveFolderId).toBe("old-drive-id");
    expect(drive.generateDriveId).not.toHaveBeenCalled();
    expect(drive.createDriveFolder).not.toHaveBeenCalled();
  });
  it.each(["parent", "trashed", "mime", "properties"])("blocks %s mismatch without allocating a replacement", async mismatch => {
    row = fixture();
    vi.mocked(drive.getDriveFolder).mockResolvedValue({ id: "drive-id", name: "Projects", mimeType: mismatch === "mime" ? "text/plain" : drive.DRIVE_FOLDER_MIME,
      parents: [mismatch === "parent" ? "elsewhere" : "root-app"], trashed: mismatch === "trashed",
      appProperties: mismatch === "properties" ? {} : folderProperties("root-app", "ROOT_PROJECTS") });
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(row?.status).toBe("BLOCKED"); expect(drive.generateDriveId).not.toHaveBeenCalled();
  });
  it("does not return success when CAS lost to a BLOCKED record", async () => {
    row = fixture(); vi.mocked(DriveFolderRepository.ready).mockResolvedValue(fixture("BLOCKED"));
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });
  it.each(["parent", "trashed", "mime", "properties"])("revalidates a READY registry and blocks %s mismatch", async mismatch => {
    row = fixture("READY");
    vi.mocked(drive.getDriveFolder).mockResolvedValue({ id: "drive-id", name: "Projects",
      mimeType: mismatch === "mime" ? "text/plain" : drive.DRIVE_FOLDER_MIME,
      parents: [mismatch === "parent" ? "elsewhere" : "root-app"], trashed: mismatch === "trashed",
      appProperties: mismatch === "properties" ? {} : folderProperties("root-app", "ROOT_PROJECTS") });
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(row?.status).toBe("BLOCKED");
    expect(drive.createDriveFolder).not.toHaveBeenCalled();
    expect(drive.generateDriveId).not.toHaveBeenCalled();
  });
  it("blocks a missing READY folder without allocating a replacement ID", async () => {
    row = fixture("READY");
    vi.mocked(drive.getDriveFolder).mockRejectedValue(new DriveError(404, "notFound"));
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toMatchObject({ reason: "folderMissing" });
    expect(DriveFolderRepository.block).toHaveBeenCalledWith(expect.objectContaining({ driveFolderId: "drive-id" }), "folderMissing");
    expect(drive.generateDriveId).not.toHaveBeenCalled();
  });
  it("leaves READY unchanged during transient Google failure", async () => {
    row = fixture("READY");
    vi.mocked(drive.getDriveFolder).mockRejectedValue(new DriveError(429, "rateLimitExceeded"));
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toMatchObject({ httpStatus: 429 });
    expect(DriveFolderRepository.block).not.toHaveBeenCalled();
    expect(row.status).toBe("READY");
  });
  it("rejects a malformed existing candidate before inserting any registry row", async () => {
    vi.mocked(drive.findManagedDriveFolder).mockResolvedValue({ id: "trash", name: "Projects", mimeType: drive.DRIVE_FOLDER_MIME, trashed: true });
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toMatchObject({ reason: "folderTrashed" });
    expect(DriveFolderRepository.plan).not.toHaveBeenCalled();
    expect(drive.createDriveFolder).not.toHaveBeenCalled();
  });
  it("does not report READY when verified compare-and-set loses the registry", async () => {
    row = fixture("READY");
    vi.mocked(DriveFolderRepository.verified).mockResolvedValue(null);
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000))).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });
  it("caches READY metadata within one job context and does not cache transient errors", async () => {
    row = fixture("READY");
    const context = createDriveFolderEnsureContext();
    await ensureDriveFolder(plan, AbortSignal.timeout(1000), context);
    await ensureDriveFolder(plan, AbortSignal.timeout(1000), context);
    expect(drive.getDriveFolder).toHaveBeenCalledTimes(1);
    expect(DriveFolderRepository.find).toHaveBeenCalledTimes(1);

    const retryContext = createDriveFolderEnsureContext();
    vi.mocked(drive.getDriveFolder).mockRejectedValueOnce(new DriveError(429, "rateLimitExceeded"));
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000), retryContext)).rejects.toMatchObject({ httpStatus: 429 });
    await expect(ensureDriveFolder(plan, AbortSignal.timeout(1000), retryContext)).resolves.toMatchObject({ status: "READY" });
    expect(drive.getDriveFolder).toHaveBeenCalledTimes(3);
  });
  it("uses preloaded project rows without per-folder find queries and bypasses metadata cache after create", async () => {
    const projectPlan = { rootDriveFolderId: "root-app", scopeKey: "PROJECT:p1:DRAWING", parentDriveFolderId: "parent-id", folderName: "04-Drawings", projectId: "p1", purpose: "DRAWING" as const };
    const preloaded: FolderRow = { id: "row-1", ...projectPlan, driveFolderId: "existing-id", status: "READY", lastErrorCode: null };
    vi.mocked(drive.getDriveFolder).mockImplementation(async id => ({ id, name: "04-Drawings", mimeType: drive.DRIVE_FOLDER_MIME,
      parents: ["parent-id"], appProperties: folderProperties("root-app", id === "existing-id" ? "PROJECT:p1:DRAWING" : "PROJECT:p1:REPORT_PHOTO") }));
    const context = createDriveFolderEnsureContext("p1", [preloaded]);
    vi.mocked(DriveFolderRepository.verified).mockResolvedValueOnce(preloaded);
    await expect(ensureDriveFolder(projectPlan, AbortSignal.timeout(1000), context)).resolves.toMatchObject({ driveFolderId: "existing-id" });
    expect(DriveFolderRepository.find).not.toHaveBeenCalled();

    const missingChild = { ...projectPlan, scopeKey: "PROJECT:p1:REPORT_PHOTO", purpose: "REPORT_PHOTO" as const, folderName: "01-Laporan-Harian-SPV" };
    vi.mocked(DriveFolderRepository.plan).mockImplementationOnce(async (input, id) => ({
      id: "row-2", ...input, projectId: input.projectId ?? null, purpose: input.purpose ?? null, driveFolderId: id, status: "PLANNED", lastErrorCode: null,
    }));
    vi.mocked(DriveFolderRepository.ready).mockImplementationOnce(async (target, name) => ({ ...target, folderName: name, status: "READY" }));
    context.metadata.set("drive-id", Promise.resolve({ id: "drive-id", name: "Stale", mimeType: drive.DRIVE_FOLDER_MIME, trashed: true }));
    await expect(ensureDriveFolder(missingChild, AbortSignal.timeout(1000), context)).resolves.toMatchObject({ status: "READY", driveFolderId: "drive-id" });
    expect(DriveFolderRepository.find).not.toHaveBeenCalled();
    expect(drive.getDriveFolder).toHaveBeenCalledWith("drive-id", expect.any(AbortSignal));
  });
});
