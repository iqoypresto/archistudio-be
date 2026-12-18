import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveStoredFile } from "../src/shared/storage/drive-file-move.service.js";
import { DriveMigrationRepository as Repository } from "../src/shared/storage/drive-migration.repository.js";
import { DriveFolderRepository } from "../src/core/storage/drive-folder.repository.js";
import * as contexts from "../src/shared/storage/drive-migration-context.service.js";
import * as drive from "../src/core/storage/drive-file.adapter.js";
import * as parent from "../src/core/storage/drive-parent.adapter.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const file = { id: "file", driveFileId: "drive", status: "READY", purpose: "DRAWING", driveFolderId: "root-app" };
const input = { id: "file", driveId: "drive", root: "root-app", targetFolderId: "target", knownFolders: new Set(["target"]),
  expectedScope: "PROJECT:project:DRAWING", beforeMove: vi.fn(async () => undefined) };
beforeEach(() => {
  vi.spyOn(Repository, "file").mockResolvedValue(file as never);
  vi.spyOn(contexts, "resolveMigrationContext").mockResolvedValue({ status: "OK", context: { projectId: "project" } });
  vi.spyOn(DriveFolderRepository, "find").mockResolvedValue({ status: "READY", driveFolderId: "target" } as never);
  vi.spyOn(Repository, "syncFolder").mockResolvedValue({ count: 1 });
  vi.spyOn(parent, "moveDriveFile").mockResolvedValue();
  vi.spyOn(drive, "getDriveFileMetadata").mockResolvedValue({ id: "drive", parents: ["target"] });
});
afterEach(() => { input.beforeMove.mockClear(); vi.restoreAllMocks(); });
describe("Migration reruns and changing file state", () => {
  it("syncs DB only after a previous successful move", async () => {
    expect(await moveStoredFile(input, AbortSignal.timeout(1000))).toBe("dbSyncedOnly");
    expect(parent.moveDriveFile).not.toHaveBeenCalled(); expect(Repository.syncFolder).toHaveBeenCalledWith(file, "target");
  });
  it("persists intent before moving and confirms the new parent", async () => {
    vi.mocked(drive.getDriveFileMetadata).mockResolvedValueOnce({ parents: ["root-app"] }).mockResolvedValueOnce({ parents: ["target"] });
    vi.mocked(parent.moveDriveFile).mockImplementation(async () => { expect(input.beforeMove).toHaveBeenCalledWith(["root-app"]); });
    expect(await moveStoredFile(input, AbortSignal.timeout(1000))).toBe("moved");
  });
  it.each(["UPLOADING", "DELETE_PENDING", "DELETED"])("skips %s after a fresh DB read", async status => {
    vi.mocked(Repository.file).mockResolvedValue({ ...file, status } as never);
    expect(await moveStoredFile(input, AbortSignal.timeout(1000))).toBe("skippedChanged");
    expect(drive.getDriveFileMetadata).not.toHaveBeenCalled();
  });
  it("does not force DB updates if cleaner changed the status", async () => {
    vi.mocked(Repository.syncFolder).mockResolvedValue({ count: 0 });
    expect(await moveStoredFile(input, AbortSignal.timeout(1000))).toBe("skippedChanged");
  });
  it("does not pull files from an unrecognized external parent", async () => {
    vi.mocked(drive.getDriveFileMetadata).mockResolvedValue({ parents: ["outside-app"] });
    expect(await moveStoredFile(input, AbortSignal.timeout(1000))).toBe("unexpectedLocation"); expect(parent.moveDriveFile).not.toHaveBeenCalled();
  });
  it("rechecks conflicting business context before touching Drive", async () => {
    vi.mocked(contexts.resolveMigrationContext).mockResolvedValue({ status: "CONFLICT" });
    expect(await moveStoredFile(input, AbortSignal.timeout(1000))).toBe("CONFLICT"); expect(parent.moveDriveFile).not.toHaveBeenCalled();
  });
});
