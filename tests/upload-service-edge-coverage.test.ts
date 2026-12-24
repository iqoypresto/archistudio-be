import { afterEach, describe, expect, it, vi } from "vitest";
import { DriveUploadSessionStatus, Role, StoredFileStatus } from "@prisma/client";
import { logger } from "../src/core/config/logger.config.js";
import * as driveFile from "../src/core/storage/drive-file.adapter.js";
import * as driveUpload from "../src/core/storage/drive-upload.adapter.js";
import * as sessionCrypto from "../src/core/storage/drive-session.crypto.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { UploadService } from "../src/shared/uploads/upload.service.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const user = { id: "user-1", role: Role.SUPERVISOR } as AuthenticatedUser;

function makeSession(overrides: {
  status?: DriveUploadSessionStatus;
  nextOffsetBytes?: number;
  sessionUriCiphertext?: string | null;
  storedFile?: Partial<{
    id: string;
    status: StoredFileStatus;
    sizeBytes: number;
    mimeType: string;
    fileName: string;
    driveFileId: string | null;
    driveFolderId: string;
    uploadedAt: Date | null;
  }>;
} = {}) {
  return {
    id: "session-1",
    storedFileId: "file-1",
    status: DriveUploadSessionStatus.ACTIVE,
    nextOffsetBytes: 0,
    expiresAt: new Date(Date.now() + 60_000),
    sessionUriCiphertext: "encrypted-uri",
    ...overrides,
    storedFile: {
      id: "file-1",
      status: StoredFileStatus.UPLOADING,
      sizeBytes: 8,
      mimeType: "application/pdf",
      fileName: "report.pdf",
      driveFileId: "drive-1",
      driveFolderId: "folder-1",
      uploadedAt: null,
      ...overrides.storedFile,
    },
  };
}

afterEach(() => vi.restoreAllMocks());

describe("UploadService edge branches", () => {
  it("logs failed cleanup after a late Drive completion and skips cleanup when the late file was not claimed", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("session-uri");
    vi.spyOn(driveUpload, "sendDriveChunk").mockResolvedValue({ complete: true, file: { id: "drive-late" } });
    vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(false);
    vi.spyOn(UploadSessionRepository, "markLateCompletedFileCancelled").mockResolvedValue(true);
    const markDeleted = vi.spyOn(UploadSessionRepository, "markDeleted").mockResolvedValue([] as never);
    vi.spyOn(driveFile, "deleteDriveFile").mockRejectedValue(new Error("delete failed"));
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => logger);

    await expect(UploadService.uploadChunk("session-1", user, "bytes 0-7/8", Buffer.from("%PDF-123")))
      .rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
    expect(warn).toHaveBeenCalledWith("Late completed upload cleanup is pending", expect.objectContaining({ storedFileId: "file-1" }));
    expect(markDeleted).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("session-uri");
    vi.spyOn(driveUpload, "sendDriveChunk").mockResolvedValue({ complete: true, file: { id: "drive-late" } });
    vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(false);
    vi.spyOn(UploadSessionRepository, "markLateCompletedFileCancelled").mockResolvedValue(false);
    const deleteFile = vi.spyOn(driveFile, "deleteDriveFile");
    await expect(UploadService.uploadChunk("session-1", user, "bytes 0-7/8", Buffer.from("%PDF-123")))
      .rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it("rejects a ready file whose session is not complete and reloads after Drive status catches up", async () => {
    const uploadedAt = new Date("2026-12-23T01:00:00.000Z");
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValueOnce(makeSession({
      storedFile: { status: StoredFileStatus.READY, uploadedAt },
    }) as never);
    await expect(UploadService.complete("session-1", user)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });

    vi.restoreAllMocks();
    const active = makeSession();
    const completed = makeSession({ status: DriveUploadSessionStatus.COMPLETED, nextOffsetBytes: 8 });
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValueOnce(active as never).mockResolvedValueOnce(completed as never);
    const status = vi.spyOn(UploadService, "getStatus").mockResolvedValue({
      status: DriveUploadSessionStatus.COMPLETED,
      nextOffsetBytes: 8,
      totalBytes: 8,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({
      id: "drive-1", name: "report.pdf", mimeType: "application/pdf", size: "8", parents: ["folder-1"], trashed: false,
    });
    vi.spyOn(UploadSessionRepository, "markReady").mockResolvedValue({ id: "session-1" } as never);

    await expect(UploadService.complete("session-1", user)).resolves.toMatchObject({ storedFileId: "file-1", fileName: "report.pdf" });
    expect(status).toHaveBeenCalledWith("session-1", user);
    expect(UploadSessionRepository.findOwned).toHaveBeenCalledTimes(2);
  });

  it("returns the already completed receipt for a ready file", async () => {
    const uploadedAt = new Date("2026-12-23T01:05:00.000Z");
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({
      status: DriveUploadSessionStatus.COMPLETED,
      storedFile: { status: StoredFileStatus.READY, uploadedAt },
    }) as never);

    await expect(UploadService.complete("session-1", user)).resolves.toEqual({
      storedFileId: "file-1",
      uploadSessionId: "session-1",
      fileName: "report.pdf",
      contentType: "application/pdf",
      fileSizeBytes: 8,
      uploadedAt: uploadedAt.toISOString(),
    });
  });

  it("rejects a partial chunk whose optimistic progress update loses the race", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("session-uri");
    vi.spyOn(driveUpload, "sendDriveChunk").mockResolvedValue({ complete: false, nextOffsetBytes: 4 });
    vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(false);

    await expect(UploadService.uploadChunk("session-1", user, "bytes 0-7/8", Buffer.from("%PDF-123")))
      .rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
  });

  it("rejects completion when the Drive offset is short", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    vi.spyOn(UploadService, "getStatus").mockResolvedValue({
      status: DriveUploadSessionStatus.ACTIVE, nextOffsetBytes: 7, totalBytes: 8, expiresAt: new Date().toISOString(),
    });
    await expect(UploadService.complete("session-1", user)).rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
  });

  it("logs when cleanup of a metadata-mismatched Drive upload fails", async () => {
    const completed = makeSession({ status: DriveUploadSessionStatus.COMPLETED });
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(completed as never);
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({
      id: "drive-1", name: "wrong.pdf", mimeType: "application/pdf", size: "8", parents: ["folder-1"], trashed: false,
    });
    const markCancelled = vi.spyOn(UploadSessionRepository, "markCancelled").mockResolvedValue({} as never);
    vi.spyOn(driveFile, "deleteDriveFile").mockRejectedValue(new Error("Drive unavailable"));
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => logger);

    await expect(UploadService.complete("session-1", user)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(warn).toHaveBeenCalledWith("Rejected Drive upload cleanup is pending", expect.objectContaining({ storedFileId: "file-1" }));
    expect(markCancelled).toHaveBeenCalledWith("session-1");
  });

  it("requires an active session URI and rejects chunk ranges that disagree with the stored size", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ sessionUriCiphertext: null }) as never);
    await expect(UploadService.getStatus("session-1", user)).rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });

    vi.restoreAllMocks();
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    const send = vi.spyOn(driveUpload, "sendDriveChunk");
    await expect(UploadService.uploadChunk("session-1", user, "bytes 0-7/9", Buffer.from("%PDF-123")))
      .rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
    expect(send).not.toHaveBeenCalled();
  });

  it("returns the completed Drive offset when reconciliation succeeds", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("session-uri");
    vi.spyOn(driveUpload, "getDriveUploadOffset").mockResolvedValue({ complete: true, file: { id: "drive-finished" } });
    const update = vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(true);

    await expect(UploadService.getStatus("session-1", user)).resolves.toMatchObject({
      status: DriveUploadSessionStatus.COMPLETED,
      nextOffsetBytes: 8,
      totalBytes: 8,
    });
    expect(update).toHaveBeenCalledWith({ id: "session-1", expectedOffset: 0, nextOffset: 8, driveFileId: "drive-finished" });
  });

  it("checks full-content signatures after metadata validation", async () => {
    const completedDocx = makeSession({
      status: DriveUploadSessionStatus.COMPLETED,
      storedFile: {
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        fileName: "document.docx",
      },
    });
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(completedDocx as never);
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({
      id: "drive-1",
      name: "document.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: "8",
      parents: ["folder-1"],
      trashed: false,
    });
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("notzip!!"));

    await expect(UploadService.complete("session-1", user)).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });

    vi.restoreAllMocks();
    const validDocx = Buffer.from("PK\u0003\u0004[Content_Types].xmlword/");
    const validCompletedDocx = makeSession({
      status: DriveUploadSessionStatus.COMPLETED,
      storedFile: {
        sizeBytes: validDocx.byteLength,
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        fileName: "document.docx",
      },
    });
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(validCompletedDocx as never);
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({
      id: "drive-1",
      name: "document.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: String(validDocx.byteLength),
      parents: ["folder-1"],
      trashed: false,
    });
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(validDocx);
    vi.spyOn(UploadSessionRepository, "markReady").mockResolvedValue({ id: "session-1" } as never);

    await expect(UploadService.complete("session-1", user)).resolves.toMatchObject({
      storedFileId: "file-1", fileName: "document.docx", fileSizeBytes: validDocx.byteLength,
    });
  });
});
