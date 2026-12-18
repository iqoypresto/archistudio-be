import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { ensureDriveFolder } from "../src/shared/storage/drive-folder-ensure.service.js";
import { DriveFolderRepository, type FolderRow } from "../src/core/storage/drive-folder.repository.js";
import * as drive from "../src/core/storage/drive-folder.adapter.js";
import { folderProperties } from "../src/core/storage/drive-folder.constants.js";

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
  vi.spyOn(drive, "generateDriveId").mockResolvedValue("drive-id");
  vi.spyOn(drive, "findManagedDriveFolder").mockResolvedValue(null);
  vi.spyOn(drive, "createDriveFolder").mockResolvedValue();
  vi.spyOn(drive, "getDriveFolder").mockImplementation(async id => ({ id, name: "Projects", mimeType: drive.DRIVE_FOLDER_MIME,
    parents: ["root-app"], appProperties: folderProperties("root-app", "ROOT_PROJECTS") }));
});
afterEach(() => vi.restoreAllMocks());

describe("Folder identity and crash recovery", () => {
  it("READY uses registry without any Drive request", async () => {
    row = fixture("READY");
    expect((await ensureDriveFolder(plan, AbortSignal.timeout(1000))).driveFolderId).toBe("drive-id");
    expect(drive.createDriveFolder).not.toHaveBeenCalled(); expect(drive.getDriveFolder).not.toHaveBeenCalled();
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
    vi.mocked(drive.findManagedDriveFolder).mockResolvedValue({ id: "old-drive-id", name: "Projects", mimeType: drive.DRIVE_FOLDER_MIME });
    expect((await ensureDriveFolder(plan, AbortSignal.timeout(1000))).driveFolderId).toBe("old-drive-id");
    expect(drive.generateDriveId).not.toHaveBeenCalled();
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
});
