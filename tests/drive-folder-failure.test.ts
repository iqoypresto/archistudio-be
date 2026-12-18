import { afterEach, describe, expect, it, vi } from "vitest";
import { inspectUploadFolderFailure } from "../src/core/storage/drive-folder-failure.service.js";
import { DriveFolderRepository } from "../src/core/storage/drive-folder.repository.js";
import * as drive from "../src/core/storage/drive-folder.adapter.js";
import { DriveError } from "../src/core/storage/drive-error.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
afterEach(() => vi.restoreAllMocks());
describe("Folder failures are investigated before blocking", () => {
  it("blocks only the known folder confirmed inaccessible by a second request", async () => {
    vi.spyOn(DriveFolderRepository, "byDriveId").mockResolvedValue({ id: "row", status: "READY" } as never);
    vi.spyOn(drive, "getDriveFolder").mockRejectedValue(new DriveError(404, "notFound"));
    const block = vi.spyOn(DriveFolderRepository, "block").mockResolvedValue(1);
    await expect(inspectUploadFolderFailure("folder", new DriveError(404, "notFound"))).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(block).toHaveBeenCalledWith(expect.objectContaining({ id: "row" }), "folderMissingOrInaccessible");
  });
  it("does not block anything based on a transient response", async () => {
    const read = vi.spyOn(DriveFolderRepository, "byDriveId");
    await inspectUploadFolderFailure("folder", new DriveError(403, "userRateLimitExceeded"));
    expect(read).not.toHaveBeenCalled();
  });
});
