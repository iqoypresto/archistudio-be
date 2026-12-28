import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResponseError } from "../src/core/errors/response-error.util.js";
import { DriveFolderRepository, type FolderRow } from "../src/core/storage/drive-folder.repository.js";
import { DriveMigrationRepository } from "../src/shared/storage/drive-migration.repository.js";
import { cancelAndDeleteDriveUpload } from "../src/core/storage/drive-cleanup.adapter.js";

const drive = vi.hoisted(() => ({
  offset: vi.fn(),
  cancel: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("../src/core/storage/drive-upload.adapter.js", () => ({
  getDriveUploadOffset: drive.offset,
  cancelDriveUploadSession: drive.cancel,
}));
vi.mock("../src/core/storage/drive-file.adapter.js", () => ({ deleteDriveFile: drive.remove }));

const database = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  transaction: vi.fn(),
  storedFileFindMany: vi.fn(),
  storedFileFindUnique: vi.fn(),
  storedFileUpdateMany: vi.fn(),
  projectFindUnique: vi.fn(),
  projectFindMany: vi.fn(),
  areaFindUnique: vi.fn(),
  reportFindUnique: vi.fn(),
  reportSessionFindUnique: vi.fn(),
  managerSessionFindUnique: vi.fn(),
  payeeFindUnique: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $queryRaw: database.query,
    $executeRaw: database.execute,
    $transaction: database.transaction,
    storedFile: { findMany: database.storedFileFindMany, findUnique: database.storedFileFindUnique, updateMany: database.storedFileUpdateMany },
    project: { findUnique: database.projectFindUnique, findMany: database.projectFindMany },
    area: { findUnique: database.areaFindUnique },
    dailyReport: { findUnique: database.reportFindUnique },
    reportUploadSession: { findUnique: database.reportSessionFindUnique },
    siteManagerReportSubmission: { findUnique: database.managerSessionFindUnique },
    externalPayee: { findUnique: database.payeeFindUnique },
  },
}));

const folder: FolderRow = {
  id: "registry-1", rootDriveFolderId: "root-id", scopeKey: "PROJECT:project-1:DRAWING", projectId: "project-1",
  purpose: "DRAWING", driveFolderId: "drive-folder-1", parentDriveFolderId: "parent-1", folderName: "Drawings", status: "PLANNED", lastErrorCode: null,
};

type MigrationTx = {
  storedFile: { updateMany: ReturnType<typeof vi.fn> };
  uploadImageResult: { updateMany: ReturnType<typeof vi.fn> };
};
function useMigrationTransaction(tx: MigrationTx): void {
  database.transaction.mockImplementation(async callback => await (callback as (client: MigrationTx) => Promise<unknown>)(tx));
}
function sqlText(query: unknown): string { return (query as { sql: string }).sql; }

beforeEach(() => {
  database.query.mockReset().mockResolvedValue([]);
  database.execute.mockReset().mockResolvedValue(1);
  database.transaction.mockReset();
  database.storedFileFindMany.mockReset().mockResolvedValue([]);
  database.storedFileFindUnique.mockReset().mockResolvedValue(null);
  database.storedFileUpdateMany.mockReset().mockResolvedValue({ count: 1 });
  database.projectFindUnique.mockReset().mockResolvedValue(null);
  database.projectFindMany.mockReset().mockResolvedValue([]);
  database.areaFindUnique.mockReset().mockResolvedValue(null);
  database.reportFindUnique.mockReset().mockResolvedValue(null);
  database.reportSessionFindUnique.mockReset().mockResolvedValue(null);
  database.managerSessionFindUnique.mockReset().mockResolvedValue(null);
  database.payeeFindUnique.mockReset().mockResolvedValue(null);
  drive.offset.mockReset().mockResolvedValue({ complete: false, nextOffsetBytes: 0 });
  drive.cancel.mockReset().mockResolvedValue(undefined);
  drive.remove.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("drive folder repository SQL paths", () => {
  it("reads by scope/Drive ID and returns null for empty lookups", async () => {
    database.query.mockResolvedValueOnce([folder, { ...folder, id: "duplicate-scope-row" }]);
    await expect(DriveFolderRepository.find("root-id", folder.scopeKey)).resolves.toEqual(folder);
    expect(database.query.mock.calls[0]?.[0].values).toEqual(["root-id", folder.scopeKey]);
    database.query.mockResolvedValueOnce([]);
    await expect(DriveFolderRepository.find("root-id", "missing")).resolves.toBeNull();
    database.query.mockResolvedValueOnce([folder]);
    await expect(DriveFolderRepository.byDriveId("drive-folder-1")).resolves.toEqual(folder);
    database.query.mockResolvedValueOnce([]);
    await expect(DriveFolderRepository.byDriveId("missing")).resolves.toBeNull();
  });

  it("fills optional folder plan fields with null when omitted", async () => {
    database.query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await expect(DriveFolderRepository.plan({
      rootDriveFolderId: "root-id", scopeKey: "ROOT", parentDriveFolderId: "parent-1", folderName: "Root",
    }, "drive-root")).resolves.toBeNull();
    expect(sqlText(database.query.mock.calls[0]?.[0])).toContain("RETURNING");
    expect(database.query.mock.calls[0]?.[0].values).toEqual([
      expect.any(String), "root-id", "ROOT", null, null, "drive-root", "parent-1", "Root",
    ]);
    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.execute).not.toHaveBeenCalled();
  });

  it("plans folders, marks ready/blocked, verifies READY, confirms names, and rechecks blocked state", async () => {
    database.query.mockResolvedValueOnce([folder]);
    const plan = { rootDriveFolderId: "root-id", scopeKey: folder.scopeKey, parentDriveFolderId: "parent-1", folderName: "Drawings", projectId: "project-1", purpose: "DRAWING" as const };
    await expect(DriveFolderRepository.plan(plan, "drive-folder-1")).resolves.toEqual(folder);
    expect(database.query).toHaveBeenCalledTimes(1);
    expect(sqlText(database.query.mock.calls[0]?.[0])).toContain("ON CONFLICT (root_drive_folder_id, scope_key) DO NOTHING");
    expect(sqlText(database.query.mock.calls[0]?.[0])).toContain("RETURNING");
    expect(database.query.mock.calls[0]?.[0].values).toContain("project-1");
    expect(database.query.mock.calls[0]?.[0].values).toContain("drive-folder-1");

    database.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...folder, driveFolderId: "winner-id" }]);
    await expect(DriveFolderRepository.plan(plan, "loser-id")).resolves.toMatchObject({ driveFolderId: "winner-id" });
    expect(database.query).toHaveBeenCalledTimes(3);

    database.query.mockResolvedValueOnce([{ ...folder, folderName: "Drawings fixed", status: "READY" }]);
    await expect(DriveFolderRepository.ready(folder, "Drawings fixed")).resolves.toMatchObject({ status: "READY", folderName: "Drawings fixed" });
    expect(database.query).toHaveBeenCalledTimes(4);
    expect(sqlText(database.query.mock.calls[3]?.[0])).toContain("status='READY'");
    expect(sqlText(database.query.mock.calls[3]?.[0])).toContain("RETURNING");
    expect(database.query.mock.calls[3]?.[0].values).toContain(folder.id);
    expect(database.query.mock.calls[3]?.[0].values).toContain("Drawings fixed");

    database.query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...folder, status: "BLOCKED" }]);
    await expect(DriveFolderRepository.ready(folder, "Drawings fixed")).resolves.toMatchObject({ status: "BLOCKED" });
    expect(database.query).toHaveBeenCalledTimes(6);

    database.query.mockResolvedValueOnce([{ ...folder, status: "READY", folderName: "Drawings verified" }]);
    await expect(DriveFolderRepository.verified({ ...folder, status: "READY" }, "Drawings verified"))
      .resolves.toMatchObject({ status: "READY", folderName: "Drawings verified" });
    expect(sqlText(database.query.mock.calls[6]?.[0])).toContain("RETURNING");
    database.query.mockResolvedValueOnce([]);
    await expect(DriveFolderRepository.verified({ ...folder, status: "READY" }, "Drawings verified")).resolves.toBeNull();
    expect(database.query).toHaveBeenCalledTimes(8);

    await expect(DriveFolderRepository.block(folder, "missingFolder")).resolves.toBe(1);
    expect(database.execute.mock.calls[0]?.[0].values).toContain("missingFolder");
    expect(database.execute.mock.calls[0]?.[0].values).toContain(folder.status);
    await expect(DriveFolderRepository.confirmName({ ...folder, status: "READY" }, "Renamed" )).resolves.toBe(1);
    expect(database.execute.mock.calls[1]?.[0].values).toContain("Renamed");
    await expect(DriveFolderRepository.recheck("root-id")).resolves.toBe(1);
    expect(database.execute.mock.calls[2]?.[0].values).toContain("root-id");
  });

  it("lists project/root rows and detects cross-root namespace collisions", async () => {
    database.query.mockResolvedValueOnce([folder]);
    await expect(DriveFolderRepository.projectRows("root-id", "project-1")).resolves.toEqual([folder]);
    expect(database.query.mock.calls[0]?.[0].values).toEqual(["root-id", "project-1"]);
    database.query.mockResolvedValueOnce([folder]);
    await expect(DriveFolderRepository.all("root-id")).resolves.toEqual([folder]);
    expect(sqlText(database.query.mock.calls[1]?.[0])).toContain("ORDER BY scope_key");
    database.query.mockResolvedValueOnce([]);
    await expect(DriveFolderRepository.assertNamespace("root-id")).resolves.toBe(true);
    database.query.mockResolvedValueOnce([{ root: "other-root" }]);
    await expect(DriveFolderRepository.assertNamespace("root-id")).resolves.toBe(false);
    expect(sqlText(database.query.mock.calls[3]?.[0])).toContain("root_drive_folder_id<>");
  });
});

describe("drive migration repository reads and sync writes", () => {
  const file = { id: "file-1", status: "READY", driveFileId: "drive-1", driveFolderId: "folder-old", fileName: "old.pdf" };

  it("pages files and projects with optional cursors and returns direct context lookups", async () => {
    database.storedFileFindMany.mockResolvedValueOnce([file]);
    await expect(DriveMigrationRepository.page()).resolves.toEqual([file]);
    expect(database.storedFileFindMany.mock.calls[0]?.[0].where).toEqual({ status: "READY", driveFileId: { not: null } });
    expect(database.storedFileFindMany.mock.calls[0]?.[0]).toMatchObject({ take: 100, orderBy: { id: "asc" } });
    database.storedFileFindMany.mockResolvedValueOnce([]);
    await DriveMigrationRepository.page("file-1");
    expect(database.storedFileFindMany.mock.calls[1]?.[0].where).toEqual({ status: "READY", driveFileId: { not: null }, id: { gt: "file-1" } });
    database.projectFindMany.mockResolvedValueOnce([{ id: "project-1", name: "House", code: "H1" }]);
    await DriveMigrationRepository.projects();
    expect(database.projectFindMany.mock.calls[0]?.[0].where).toEqual({ deletedAt: null });
    await DriveMigrationRepository.projects("project-1");
    expect(database.projectFindMany.mock.calls[1]?.[0].where).toEqual({ id: { gt: "project-1" }, deletedAt: null });

    database.storedFileFindUnique.mockResolvedValueOnce(file);
    await expect(DriveMigrationRepository.file("file-1")).resolves.toEqual(file);
    database.projectFindUnique.mockResolvedValueOnce({ id: "project-1" });
    database.areaFindUnique.mockResolvedValueOnce({ id: "area-1", project: { id: "project-1" } });
    database.reportFindUnique.mockResolvedValueOnce({ id: "report-1", area: { id: "area-1" } });
    database.reportSessionFindUnique.mockResolvedValueOnce({ id: "session-1", area: { id: "area-1" } });
    database.managerSessionFindUnique.mockResolvedValueOnce({ id: "manager-session", area: { id: "area-1" } });
    database.payeeFindUnique.mockResolvedValueOnce({ id: "payee-1" });
    await expect(DriveMigrationRepository.project("project-1")).resolves.toEqual({ id: "project-1" });
    await expect(DriveMigrationRepository.area("area-1")).resolves.toMatchObject({ project: { id: "project-1" } });
    await expect(DriveMigrationRepository.report("report-1")).resolves.toMatchObject({ area: { id: "area-1" } });
    await expect(DriveMigrationRepository.reportSession("session-1")).resolves.toMatchObject({ area: { id: "area-1" } });
    await expect(DriveMigrationRepository.managerSession("report-1")).resolves.toMatchObject({ area: { id: "area-1" } });
    await expect(DriveMigrationRepository.payee("payee-1")).resolves.toEqual({ id: "payee-1" });
    expect(database.managerSessionFindUnique.mock.calls[0]?.[0].where).toEqual({ reportId: "report-1" });
  });

  it("syncs folder/name state only while original file state remains unchanged", async () => {
    await expect(DriveMigrationRepository.syncFolder(file as never, "folder-new")).resolves.toEqual({ count: 1 });
    expect(database.storedFileUpdateMany.mock.calls[0]?.[0]).toEqual({
      where: { id: "file-1", status: "READY", driveFileId: "drive-1", driveFolderId: "folder-old" },
      data: { driveFolderId: "folder-new" },
    });

    const tx: MigrationTx = { storedFile: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) }, uploadImageResult: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) } };
    useMigrationTransaction(tx);
    await expect(DriveMigrationRepository.syncName(file as never, "new.pdf")).resolves.toEqual({ count: 1 });
    expect(tx.storedFile.updateMany.mock.calls[0]?.[0]).toMatchObject({ where: { id: "file-1", status: "READY", driveFileId: "drive-1", fileName: "old.pdf" }, data: { fileName: "new.pdf" } });
    expect(tx.uploadImageResult.updateMany).toHaveBeenCalledWith({ where: { storedFileId: "file-1" }, data: { fileName: "new.pdf" } });

    const lostRace: MigrationTx = { storedFile: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) }, uploadImageResult: { updateMany: vi.fn() } };
    useMigrationTransaction(lostRace);
    await expect(DriveMigrationRepository.syncName(file as never, "new.pdf")).resolves.toEqual({ count: 0 });
    expect(lostRace.uploadImageResult.updateMany).not.toHaveBeenCalled();
  });
});

describe("Drive session cancellation and file deletion adapter", () => {
  it("deletes known files directly and does nothing when no URI or Drive file exists", async () => {
    await expect(cancelAndDeleteDriveUpload({ sessionUri: null, driveFileId: "drive-1", sizeBytes: 10 })).resolves.toBeUndefined();
    expect(drive.remove).toHaveBeenCalledWith("drive-1", undefined);
    await expect(cancelAndDeleteDriveUpload({ sessionUri: null, driveFileId: null, sizeBytes: 10 })).resolves.toBeUndefined();
    expect(drive.remove).toHaveBeenCalledOnce();
  });

  it("keeps a completed Drive ID or polls after cancel before deleting", async () => {
    drive.offset.mockResolvedValueOnce({ complete: true, file: { id: "finished-id" } });
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "session-uri", driveFileId: "stale-id", sizeBytes: 10 }))
      .resolves.toBeUndefined();
    expect(drive.offset).toHaveBeenCalledOnce();
    expect(drive.cancel).not.toHaveBeenCalled();
    expect(drive.remove).toHaveBeenCalledWith("finished-id", undefined);

    drive.offset.mockResolvedValueOnce({ complete: false, nextOffsetBytes: 4 }).mockResolvedValueOnce({ complete: true, file: { id: "after-cancel" } });
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "session-uri", driveFileId: "stale-id", sizeBytes: 10 }))
      .resolves.toBeUndefined();
    expect(drive.cancel).toHaveBeenCalledOnce();
    expect(drive.remove).toHaveBeenLastCalledWith("after-cancel", undefined);

    drive.offset.mockResolvedValueOnce({ complete: true, file: {} });
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "session-uri", driveFileId: "fallback-id", sizeBytes: 10 }))
      .resolves.toBeUndefined();
    expect(drive.remove).toHaveBeenLastCalledWith("fallback-id", undefined);

    drive.offset.mockResolvedValueOnce({ complete: false, nextOffsetBytes: 10 })
      .mockResolvedValueOnce({ complete: true, file: {} });
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "session-uri", driveFileId: "post-cancel-fallback", sizeBytes: 10 }))
      .resolves.toBeUndefined();
    expect(drive.remove).toHaveBeenLastCalledWith("post-cancel-fallback", undefined);
  });

  it("tolerates expired sessions but propagates active cleanup errors and still deletes the known file", async () => {
    drive.offset.mockRejectedValueOnce(new ResponseError("UPLOAD_SESSION_EXPIRED"))
      .mockRejectedValueOnce(new ResponseError("UPLOAD_SESSION_EXPIRED"));
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "expired-session", driveFileId: "known-file", sizeBytes: 10 }))
      .resolves.toBeUndefined();
    expect(drive.cancel).toHaveBeenCalledOnce();
    expect(drive.remove).toHaveBeenCalledWith("known-file", undefined);

    drive.offset.mockRejectedValueOnce(new Error("Drive lookup failed"));
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "broken-session", driveFileId: "known-file", sizeBytes: 10 })).rejects.toThrow("Drive lookup failed");
    drive.cancel.mockRejectedValueOnce(new Error("cancel failed"));
    drive.offset.mockResolvedValueOnce({ complete: false, nextOffsetBytes: 0 });
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "session-uri", driveFileId: "known-file", sizeBytes: 10 })).rejects.toThrow("cancel failed");
    drive.offset.mockResolvedValueOnce({ complete: false, nextOffsetBytes: 0 }).mockResolvedValueOnce({ complete: false, nextOffsetBytes: 0 });
    await expect(cancelAndDeleteDriveUpload({ sessionUri: "session-uri", driveFileId: "known-file", sizeBytes: 10 }))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });
});
