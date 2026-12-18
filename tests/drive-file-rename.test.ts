import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renameStoredFile } from "../src/shared/storage/drive-file-rename.service.js";
import { DriveMigrationRepository as Repository } from "../src/shared/storage/drive-migration.repository.js";
import * as drive from "../src/core/storage/drive-file.adapter.js";
import * as parent from "../src/core/storage/drive-parent.adapter.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const input = { id: "file", driveId: "drive", sourceName: "old.pdf", targetName: "new.pdf", beforeRename: vi.fn(async () => undefined) };
beforeEach(() => {
  vi.spyOn(Repository, "file").mockResolvedValue({ status: "READY", driveFileId: "drive", fileName: "old.pdf" } as never);
  vi.spyOn(Repository, "syncName").mockResolvedValue({ count: 1 });
  vi.spyOn(drive, "getDriveFileMetadata").mockResolvedValue({ name: "new.pdf" });
  vi.spyOn(parent, "renameDriveFile").mockResolvedValue();
});
afterEach(() => { vi.restoreAllMocks(); input.beforeRename.mockClear(); });
describe("Historical rename recovery", () => {
  it("syncs the DB after a previous successful Drive rename", async () => {
    expect(await renameStoredFile(input, AbortSignal.timeout(1000))).toBe("renamed");
    expect(parent.renameDriveFile).not.toHaveBeenCalled(); expect(Repository.syncName).toHaveBeenCalled();
  });
  it("records intent durably before PATCH", async () => {
    vi.mocked(drive.getDriveFileMetadata).mockResolvedValueOnce({ name: "old.pdf" }).mockResolvedValueOnce({ name: "new.pdf" });
    vi.mocked(parent.renameDriveFile).mockImplementation(async () => { expect(input.beforeRename).toHaveBeenCalledOnce(); });
    expect(await renameStoredFile(input, AbortSignal.timeout(1000))).toBe("renamed");
  });
  it("refuses an unrelated manual rename", async () => {
    vi.mocked(drive.getDriveFileMetadata).mockResolvedValue({ name: "manual.pdf" });
    expect(await renameStoredFile(input, AbortSignal.timeout(1000))).toBe("nameConflict"); expect(parent.renameDriveFile).not.toHaveBeenCalled();
  });
});
