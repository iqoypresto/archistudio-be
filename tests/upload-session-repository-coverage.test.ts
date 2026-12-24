import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DriveUploadSessionStatus, StoredFileStatus, UploadSessionPhotoStatus, UploadSessionStatus } from "@prisma/client";
import { UploadReservationRepository } from "../src/shared/uploads/upload-reservation.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import * as uploadLock from "../src/shared/uploads/upload-lock.repository.js";

const database = vi.hoisted(() => ({
  transaction: vi.fn(),
  storedFileUpdate: vi.fn(),
  storedFileUpdateMany: vi.fn(),
  driveSessionUpdate: vi.fn(),
  driveSessionUpdateMany: vi.fn(),
  driveSessionFindFirst: vi.fn(),
  reserve: vi.fn(),
  lockFiles: vi.fn(),
  assertUnlinked: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $transaction: database.transaction,
    storedFile: { update: database.storedFileUpdate, updateMany: database.storedFileUpdateMany },
    driveUploadSession: { update: database.driveSessionUpdate, updateMany: database.driveSessionUpdateMany, findFirst: database.driveSessionFindFirst },
  },
}));
vi.mock("../src/shared/uploads/upload-lock.repository.js", () => ({
  lockUploadFiles: database.lockFiles,
  assertUnlinkedFile: database.assertUnlinked,
}));

type TxFixture = {
  driveUploadSession: {
    updateMany: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  storedFile: { update: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn> };
  reportUploadSessionPhoto: { findUnique: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn> };
};

function makeTx(): TxFixture {
  return {
    driveUploadSession: { updateMany: vi.fn(), findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    storedFile: { update: vi.fn(), updateMany: vi.fn() },
    reportUploadSessionPhoto: { findUnique: vi.fn(), updateMany: vi.fn() },
  };
}

function useTransaction(tx: TxFixture): void {
  database.transaction.mockImplementation(async (operation) => {
    if (typeof operation === "function") return await (operation as (client: TxFixture) => Promise<unknown>)(tx);
    return await Promise.all(operation);
  });
}

function completedSession(overrides: Record<string, unknown> = {}) {
  return {
    id: "session-1",
    storedFileId: "file-1",
    status: DriveUploadSessionStatus.COMPLETED,
    storedFile: { id: "file-1", driveFileId: "drive-1", status: StoredFileStatus.UPLOADING, reportUploadSessionPhoto: null },
    ...overrides,
  };
}

beforeEach(() => {
  database.transaction.mockReset();
  database.storedFileUpdate.mockReset().mockResolvedValue({ count: 1 });
  database.storedFileUpdateMany.mockReset().mockResolvedValue({ count: 1 });
  database.driveSessionUpdate.mockReset().mockResolvedValue({ count: 1 });
  database.driveSessionUpdateMany.mockReset().mockResolvedValue({ count: 1 });
  database.driveSessionFindFirst.mockReset().mockResolvedValue(null);
  database.reserve.mockReset().mockResolvedValue({ storedFile: { id: "file-1" }, uploadSession: { id: "session-1" } });
  database.lockFiles.mockReset().mockResolvedValue(undefined);
  database.assertUnlinked.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("upload session repository direct paths", () => {
  it("delegates reservation, finds only sessions owned by the requesting user, and marks deleted records", async () => {
    const input = { driveFolderId: "folder-1", purpose: "REPORT_PHOTO" as const, targetType: "REPORT" as const, targetId: "report-1", targetQualifier: null,
      fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 10, uploadedById: "user-1", sessionUriCiphertext: null,
      expiresAt: new Date("2026-12-23T00:00:00Z") };
    vi.spyOn(UploadReservationRepository, "reserve").mockResolvedValue({ storedFile: { id: "file-1" }, uploadSession: { id: "session-1" } } as never);
    await expect(UploadSessionRepository.create(input)).resolves.toMatchObject({ uploadSession: { id: "session-1" } });
    expect(UploadReservationRepository.reserve).toHaveBeenCalledWith(input);
    const session = { id: "session-1", status: "ACTIVE" };
    vi.spyOn((await import("../src/core/config/prisma.client.js")).prisma.driveUploadSession, "findFirst").mockResolvedValue(session as never);
    await expect(UploadSessionRepository.findOwned("session-1", "user-1")).resolves.toBe(session);

    database.storedFileUpdateMany.mockResolvedValueOnce({ count: 1 });
    database.driveSessionUpdateMany.mockResolvedValueOnce({ count: 1 });
    database.transaction.mockResolvedValueOnce([1, 1]);
    await expect(UploadSessionRepository.markStoredFileDeleted("file-1")).resolves.toEqual([1, 1]);
    expect(database.storedFileUpdateMany).toHaveBeenCalledWith({ where: { id: "file-1", status: StoredFileStatus.DELETE_PENDING }, data: { status: StoredFileStatus.DELETED } });
    expect(database.driveSessionUpdateMany).toHaveBeenCalledWith({
      where: { storedFileId: "file-1", status: { in: [DriveUploadSessionStatus.CANCELLED, DriveUploadSessionStatus.EXPIRED, DriveUploadSessionStatus.FAILED] } },
      data: { sessionUriCiphertext: null },
    });
  });

  it("updates offsets with compare-and-swap and persists completed Drive IDs only after a successful update", async () => {
    const tx = makeTx();
    tx.driveUploadSession.updateMany.mockResolvedValueOnce({ count: 0 });
    useTransaction(tx);
    await expect(UploadSessionRepository.updateProgress({ id: "session-1", expectedOffset: 0, nextOffset: 4 })).resolves.toBe(false);
    expect(tx.driveUploadSession.findUniqueOrThrow).not.toHaveBeenCalled();

    tx.driveUploadSession.updateMany.mockResolvedValueOnce({ count: 1 });
    await expect(UploadSessionRepository.updateProgress({ id: "session-1", expectedOffset: 0, nextOffset: 10 })).resolves.toBe(true);
    expect(tx.storedFile.update).not.toHaveBeenCalled();

    tx.driveUploadSession.updateMany.mockResolvedValueOnce({ count: 1 });
    tx.driveUploadSession.findUniqueOrThrow.mockResolvedValueOnce({ storedFileId: "file-1" });
    await expect(UploadSessionRepository.updateProgress({ id: "session-1", expectedOffset: 0, nextOffset: 10, driveFileId: "drive-1" })).resolves.toBe(true);
    expect(tx.driveUploadSession.findUniqueOrThrow).toHaveBeenCalledWith({ where: { id: "session-1" } });
    expect(tx.storedFile.update).toHaveBeenCalledWith({ where: { id: "file-1" }, data: { driveFileId: "drive-1" } });
  });

  it("marks records deleted and records late completed files only when cancellation still owns the session", async () => {
    database.storedFileUpdate.mockResolvedValueOnce({ count: 1 });
    database.driveSessionUpdateMany.mockResolvedValueOnce({ count: 1 });
    database.transaction.mockResolvedValueOnce([1, 1]);
    await expect(UploadSessionRepository.markDeleted("file-1")).resolves.toEqual([1, 1]);
    expect(database.storedFileUpdate).toHaveBeenCalledWith({ where: { id: "file-1" }, data: { status: StoredFileStatus.DELETED } });

    const tx = makeTx();
    tx.driveUploadSession.findFirst.mockResolvedValue(null);
    useTransaction(tx);
    await expect(UploadSessionRepository.markLateCompletedFileCancelled("session-1", "drive-1")).resolves.toBe(false);
    tx.driveUploadSession.findFirst.mockResolvedValue({ storedFileId: "file-1" });
    await expect(UploadSessionRepository.markLateCompletedFileCancelled("session-1", "drive-2")).resolves.toBe(true);
    expect(tx.driveUploadSession.findFirst).toHaveBeenCalledWith({ where: { id: "session-1", status: DriveUploadSessionStatus.CANCELLED } });
    expect(tx.storedFile.update).toHaveBeenCalledWith({ where: { id: "file-1" }, data: { driveFileId: "drive-2", status: StoredFileStatus.DELETE_PENDING } });
  });
});

describe("upload session readiness checks", () => {
  it("rejects missing IDs, non-uploading parent reports, incomplete sessions, and failed READY transitions", async () => {
    const tx = makeTx();
    useTransaction(tx);
    tx.driveUploadSession.findUnique.mockResolvedValueOnce(null);
    await expect(UploadSessionRepository.markReady("session-1", new Date())).resolves.toBeNull();
    tx.driveUploadSession.findUnique.mockResolvedValueOnce(completedSession({ storedFile: { driveFileId: "  " } }));
    await expect(UploadSessionRepository.markReady("session-1", new Date())).resolves.toBeNull();
    tx.driveUploadSession.findUnique.mockResolvedValueOnce(completedSession({ storedFile: { driveFileId: "drive-1", reportUploadSessionPhoto: { session: { status: UploadSessionStatus.COMMITTED } } } }));
    await expect(UploadSessionRepository.markReady("session-1", new Date())).resolves.toBeNull();
    tx.driveUploadSession.findUnique.mockResolvedValueOnce(completedSession({ status: DriveUploadSessionStatus.ACTIVE }));
    await expect(UploadSessionRepository.markReady("session-1", new Date())).resolves.toBeNull();

    tx.driveUploadSession.findUnique.mockResolvedValueOnce(completedSession());
    tx.storedFile.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(UploadSessionRepository.markReady("session-1", new Date())).resolves.toBeNull();

    tx.driveUploadSession.findUnique.mockResolvedValueOnce(completedSession({ storedFile: { driveFileId: "drive-1", status: StoredFileStatus.READY } }));
    tx.driveUploadSession.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(UploadSessionRepository.markReady("session-1", new Date())).resolves.toBeNull();
  });

  it("marks a completed upload READY, clears its URI, and skips repeated READY writes", async () => {
    const tx = makeTx();
    useTransaction(tx);
    const readySession = completedSession({ storedFile: { driveFileId: "drive-1", status: StoredFileStatus.UPLOADING } });
    tx.driveUploadSession.findUnique.mockResolvedValueOnce(readySession);
    tx.storedFile.updateMany.mockResolvedValueOnce({ count: 1 });
    tx.driveUploadSession.updateMany.mockResolvedValueOnce({ count: 1 });
    tx.driveUploadSession.findUniqueOrThrow.mockResolvedValueOnce({ id: "session-1", status: DriveUploadSessionStatus.COMPLETED });
    const uploadedAt = new Date("2026-12-22T00:00:00Z");
    await expect(UploadSessionRepository.markReady("session-1", uploadedAt)).resolves.toMatchObject({ id: "session-1" });
    expect(tx.storedFile.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: StoredFileStatus.UPLOADING }), data: { status: StoredFileStatus.READY, uploadedAt } }));
    expect(uploadLock.lockUploadFiles).toHaveBeenCalledWith(tx, ["file-1"]);
    expect(tx.driveUploadSession.updateMany).toHaveBeenCalledWith({ where: { id: "session-1", status: DriveUploadSessionStatus.COMPLETED }, data: { sessionUriCiphertext: null } });

    tx.driveUploadSession.findUnique.mockResolvedValueOnce(completedSession({ storedFile: { driveFileId: "drive-1", status: StoredFileStatus.READY } }));
    tx.driveUploadSession.updateMany.mockResolvedValueOnce({ count: 1 });
    tx.driveUploadSession.findUniqueOrThrow.mockResolvedValueOnce({ id: "session-1", status: DriveUploadSessionStatus.COMPLETED });
    await expect(UploadSessionRepository.markReady("session-1", uploadedAt)).resolves.toMatchObject({ id: "session-1" });
    expect(tx.storedFile.updateMany).toHaveBeenCalledTimes(1);
  });
});

describe("upload cancellation", () => {
  it("marks sessions cancelled and queues unlinked files and upload sessions for cleanup", async () => {
    const tx = makeTx();
    useTransaction(tx);
    tx.driveUploadSession.findUniqueOrThrow.mockResolvedValueOnce({ storedFileId: "file-1" });
    tx.reportUploadSessionPhoto.findUnique.mockResolvedValueOnce(null);
    tx.driveUploadSession.update.mockResolvedValueOnce({ id: "session-1", status: DriveUploadSessionStatus.CANCELLED });
    await expect(UploadSessionRepository.markCancelled("session-1")).resolves.toMatchObject({ status: DriveUploadSessionStatus.CANCELLED });
    expect(uploadLock.assertUnlinkedFile).toHaveBeenCalledWith(tx, "file-1");
    expect(tx.storedFile.update).toHaveBeenCalledWith({ where: { id: "file-1" }, data: { status: StoredFileStatus.DELETE_PENDING } });
    expect(tx.reportUploadSessionPhoto.updateMany).toHaveBeenCalledWith({ where: { storedFileId: "file-1", status: UploadSessionPhotoStatus.PENDING }, data: { status: UploadSessionPhotoStatus.DELETED } });
    expect(tx.driveUploadSession.update).toHaveBeenCalledWith({ where: { id: "session-1" }, data: { status: DriveUploadSessionStatus.CANCELLED } });
  });

  it("allows safe parent cleanup states and rejects sessions attached to a closed report", async () => {
    const tx = makeTx();
    useTransaction(tx);
    tx.driveUploadSession.findUniqueOrThrow.mockResolvedValue({ storedFileId: "file-1" });
    tx.reportUploadSessionPhoto.findUnique.mockResolvedValueOnce({ session: { status: UploadSessionStatus.CLEANUP_PENDING } });
    tx.driveUploadSession.update.mockResolvedValue({ id: "session-1", status: DriveUploadSessionStatus.CANCELLED });
    await expect(UploadSessionRepository.markCancelled("session-1")).resolves.toMatchObject({ status: DriveUploadSessionStatus.CANCELLED });
    tx.reportUploadSessionPhoto.findUnique.mockResolvedValueOnce({ session: { status: UploadSessionStatus.CLEANED } });
    await expect(UploadSessionRepository.markCancelled("session-1")).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
  });
});
