import { afterEach, describe, expect, it, vi } from "vitest";
import { DriveUploadSessionStatus, PayeeType, Role, StoredFileStatus, UploadSessionStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import type { UploadInitBody } from "../src/shared/uploads/upload.type.js";
import { UploadService } from "../src/shared/uploads/upload.service.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import { UploadReservationRepository } from "../src/shared/uploads/upload-reservation.repository.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import { UploadCompleteService } from "../src/shared/uploads/upload-complete.service.js";
import { ReportUploadSessionService } from "../src/shared/reporting/report-upload-session.service.js";
import { DriveFolderReadService } from "../src/core/storage/drive-folder-read.service.js";
import * as driveUpload from "../src/core/storage/drive-upload.adapter.js";
import * as driveFile from "../src/core/storage/drive-file.adapter.js";
import * as driveCleanup from "../src/core/storage/drive-cleanup.adapter.js";
import * as sessionCrypto from "../src/core/storage/drive-session.crypto.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const owner = { id: "owner-1", role: Role.OWNER } as AuthenticatedUser;
const supervisor = { id: "supervisor-1", role: Role.SUPERVISOR } as AuthenticatedUser;
const paymentBody = {
  purpose: "payment-proof" as const,
  payeeId: "payee-1",
  file: { fileName: "receipt.png", contentType: "image/png", fileSizeBytes: 10, requestId: "request-1" },
} satisfies UploadInitBody;

type SessionOverrides = {
  id?: string;
  storedFileId?: string;
  status?: DriveUploadSessionStatus;
  nextOffsetBytes?: number;
  expiresAt?: Date;
  sessionUriCiphertext?: string | null;
  storedFile?: Partial<{
    id: string; status: StoredFileStatus; sizeBytes: number; mimeType: string; fileName: string; driveFileId: string | null;
    driveFolderId: string; uploadedAt: Date | null;
    reportUploadSessionPhoto: { session: { status: UploadSessionStatus } } | null;
  }>;
};
function makeSession(overrides: SessionOverrides = {}) {
  return {
    id: "session-1",
    storedFileId: "file-1",
    status: DriveUploadSessionStatus.ACTIVE,
    nextOffsetBytes: 0,
    expiresAt: new Date(Date.now() + 60_000),
    sessionUriCiphertext: "encrypted-uri",
    ...overrides,
    storedFile: {
      id: "file-1", status: StoredFileStatus.UPLOADING, sizeBytes: 8, mimeType: "application/pdf", fileName: "report.pdf",
      driveFileId: "drive-1", driveFolderId: "folder-1", uploadedAt: null, reportUploadSessionPhoto: null,
      ...overrides.storedFile,
    },
  };
}

afterEach(() => vi.restoreAllMocks());

describe("UploadService create and reuse behavior", () => {
  it("creates a new payment-proof session, starts Drive initialization, and returns a receipt", async () => {
    vi.spyOn(UploadRepository, "findPayeeForUpload").mockResolvedValue({ id: "payee-1", type: PayeeType.AGENT, name: "Ayu" });
    vi.spyOn(UploadReservationRepository, "findReusable").mockResolvedValue(null);
    vi.spyOn(DriveFolderReadService, "upload").mockResolvedValue("agent-folder");
    const create = vi.spyOn(UploadSessionRepository, "create").mockImplementation(async input => ({
      storedFile: { id: "file-1", fileName: input.fileName },
      uploadSession: { id: "session-1", expiresAt: input.expiresAt, sessionUriCiphertext: null },
    }) as never);
    const initialize = vi.spyOn(await import("../src/shared/uploads/upload-init.service.js"), "initializeDriveSession").mockResolvedValue(undefined);
    const result = await UploadService.createSession(paymentBody, owner);
    expect(result).toMatchObject({ storedFileId: "file-1", uploadSessionId: "session-1", contentType: "image/png", fileSizeBytes: 10, chunkSizeBytes: 4 * 1024 * 1024 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ driveFolderId: "agent-folder", targetType: "PAYEE", targetId: "payee-1", uploadedById: owner.id, sessionUriCiphertext: null }));
    expect(initialize).toHaveBeenCalledWith("session-1", owner.id);
  });

  it("rejects an exhausted report photo slot and a missing reserved session", async () => {
    const area = { id: "area-1", code: "A1", projectId: "project-1", project: { id: "project-1", code: "P1" }, assignments: [
      { supervisorId: supervisor.id, startDate: new Date("2026-01-01T00:00:00Z"), endDate: null },
    ] };
    vi.spyOn(UploadRepository, "findAreaWithAssignments").mockResolvedValue(area as never);
    vi.spyOn(ReportUploadSessionService, "assertCanSign").mockResolvedValue(undefined as never);
    vi.spyOn(UploadReservationRepository, "findReusable").mockResolvedValue(null);
    vi.spyOn(UploadRepository, "countReportSessionPhotos").mockResolvedValue(15);
    const create = vi.spyOn(UploadSessionRepository, "create");
    const reportBody = { areaId: "area-1", reportSessionId: "session-parent", reportDate: new Date().toISOString().slice(0, 10), photoOrder: 1, file: paymentBody.file } as UploadInitBody;
    await expect(UploadService.createSession(reportBody, supervisor)).rejects.toMatchObject({ code: "INVALID_PHOTO_COUNT" });
    expect(create).not.toHaveBeenCalled();

    vi.spyOn(UploadRepository, "findPayeeForUpload").mockResolvedValue({ id: "payee-1", type: PayeeType.AGENT, name: "Ayu" });
    vi.spyOn(UploadReservationRepository, "findReusable").mockResolvedValue(null);
    vi.spyOn(DriveFolderReadService, "upload").mockResolvedValue("folder");
    vi.spyOn(UploadSessionRepository, "create").mockResolvedValue(null as never);
    await expect(UploadService.createSession(paymentBody, owner)).rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });
  });
});

describe("UploadService chunk transfer and late completion", () => {
  it("validates ranges, ownership offsets, and content signatures before Drive writes", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    const send = vi.spyOn(driveUpload, "sendDriveChunk");
    await expect(UploadService.uploadChunk("session-1", owner, undefined, Buffer.from("%PDF-123")))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(UploadService.uploadChunk("session-1", owner, "bytes 0-2/8", Buffer.from("abc")))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ nextOffsetBytes: 3 }) as never);
    await expect(UploadService.uploadChunk("session-1", owner, "bytes 0-7/8", Buffer.from("%PDF-123")))
      .rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ storedFile: { mimeType: "image/jpeg", sizeBytes: 3 } }) as never);
    await expect(UploadService.uploadChunk("session-1", owner, "bytes 0-2/3", Buffer.from("bad")))
      .rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });
    expect(send).not.toHaveBeenCalled();
  });

  it("forwards a verified final chunk and returns the completion status", async () => {
    const bytes = Buffer.from("%PDF-123");
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=1");
    const send = vi.spyOn(driveUpload, "sendDriveChunk").mockResolvedValue({ complete: true, file: { id: "drive-complete" } });
    const progress = vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(true);
    await expect(UploadService.uploadChunk("session-1", owner, "bytes 0-7/8", bytes)).resolves.toEqual({ nextOffsetBytes: 8, status: DriveUploadSessionStatus.COMPLETED });
    expect(send).toHaveBeenCalledWith({ sessionUri: "https://www.googleapis.com/upload/drive/v3/files?upload_id=1", bytes, start: 0, end: 7, total: 8 });
    expect(progress).toHaveBeenCalledWith({ id: "session-1", expectedOffset: 0, nextOffset: 8, driveFileId: "drive-complete" });
  });

  it("reconciles successful partial chunks and rejects races, cleaning up late Drive completions", async () => {
    const chunk = Buffer.alloc(4 * 1024 * 1024, 7);
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ storedFile: { sizeBytes: chunk.length + 1, mimeType: "image/jpeg" } }) as never);
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("session-uri");
    vi.spyOn(driveUpload, "sendDriveChunk").mockResolvedValueOnce({ complete: false, nextOffsetBytes: chunk.length });
    vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValueOnce(true);
    chunk[0] = 0xff; chunk[1] = 0xd8; chunk[2] = 0xff;
    await expect(UploadService.uploadChunk("session-1", owner, `bytes 0-${chunk.length - 1}/${chunk.length + 1}`, chunk))
      .resolves.toEqual({ nextOffsetBytes: chunk.length, status: DriveUploadSessionStatus.ACTIVE });

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession() as never);
    vi.spyOn(driveUpload, "sendDriveChunk").mockResolvedValueOnce({ complete: true, file: { id: "late-drive-file" } });
    vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValueOnce(false);
    const markLate = vi.spyOn(UploadSessionRepository, "markLateCompletedFileCancelled").mockResolvedValue(true);
    const remove = vi.spyOn(driveFile, "deleteDriveFile").mockResolvedValue(undefined);
    const markDeleted = vi.spyOn(UploadSessionRepository, "markDeleted").mockResolvedValue([] as never);
    await expect(UploadService.uploadChunk("session-1", owner, "bytes 0-7/8", Buffer.from("%PDF-123")))
      .rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
    expect(markLate).toHaveBeenCalledWith("session-1", "late-drive-file");
    expect(remove).toHaveBeenCalledWith("late-drive-file");
    expect(markDeleted).toHaveBeenCalledWith("file-1");
  });
});

describe("UploadService completion and cancellation", () => {
  it("finishes images through the image processor and rejects files without a Drive ID", async () => {
    const imageSession = makeSession({ status: DriveUploadSessionStatus.COMPLETED, storedFile: { mimeType: "image/jpeg" } });
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(imageSession as never);
    const uploadedAt = new Date("2026-12-22T00:00:00Z");
    vi.spyOn(UploadCompleteService, "image").mockResolvedValue({ ...imageSession.storedFile, status: StoredFileStatus.READY, uploadedAt } as never);
    await expect(UploadService.complete("session-1", owner)).resolves.toMatchObject({ storedFileId: "file-1", fileName: "report.pdf", uploadedAt: uploadedAt.toISOString() });

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ status: DriveUploadSessionStatus.COMPLETED, storedFile: { driveFileId: null } }) as never);
    await expect(UploadService.complete("session-1", owner)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
  });

  it("validates metadata and marks verified non-image files READY or rejects signature mismatches", async () => {
    const file = { ...makeSession().storedFile, mimeType: "application/pdf", fileName: "report.pdf", sizeBytes: 8, driveFolderId: "folder-1", driveFileId: "drive-1" };
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ status: DriveUploadSessionStatus.COMPLETED, storedFile: file }) as never);
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({ id: "drive-1", name: "report.pdf", mimeType: "application/pdf", size: "8", parents: ["folder-1"], trashed: false });
    const ready = vi.spyOn(UploadSessionRepository, "markReady").mockResolvedValue({ id: "session-1" } as never);
    const pdf = await UploadService.complete("session-1", owner);
    expect(pdf).toMatchObject({ storedFileId: "file-1", uploadSessionId: "session-1", contentType: "application/pdf", fileSizeBytes: 8 });
    expect(ready).toHaveBeenCalledOnce();

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ status: DriveUploadSessionStatus.COMPLETED, storedFile: { ...file, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fileName: "doc.docx", sizeBytes: 8 } }) as never);
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({ id: "drive-1", name: "doc.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: "8", parents: ["folder-1"], trashed: false });
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("not-a-zip"));
    await expect(UploadService.complete("session-1", owner)).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });
  });

  it("cleans mismatched Drive metadata, rejects failed READY transitions, and supports cancellation cleanup", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ status: DriveUploadSessionStatus.COMPLETED }) as never);
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({ id: "wrong", name: "other.pdf", mimeType: "application/pdf", size: "8", parents: ["folder-1"], trashed: false });
    const cancelRecord = vi.spyOn(UploadSessionRepository, "markCancelled").mockResolvedValue({} as never);
    const remove = vi.spyOn(driveFile, "deleteDriveFile").mockResolvedValue(undefined);
    const deleted = vi.spyOn(UploadSessionRepository, "markDeleted").mockResolvedValue([] as never);
    await expect(UploadService.complete("session-1", owner)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(cancelRecord).toHaveBeenCalledWith("session-1");
    expect(remove).toHaveBeenCalledWith("drive-1");
    expect(deleted).toHaveBeenCalledWith("file-1");

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ status: DriveUploadSessionStatus.COMPLETED }) as never);
    vi.spyOn(driveFile, "getDriveFileMetadata").mockResolvedValue({ id: "drive-1", name: "report.pdf", mimeType: "application/pdf", size: "8", parents: ["folder-1"], trashed: false });
    vi.spyOn(UploadSessionRepository, "markReady").mockResolvedValue(null);
    await expect(UploadService.complete("session-1", owner)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ expiresAt: new Date(0), status: DriveUploadSessionStatus.EXPIRED, sessionUriCiphertext: null }) as never);
    vi.spyOn(UploadSessionRepository, "markCancelled").mockResolvedValue({} as never);
    const cleanup = vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockRejectedValue(new Error("Drive cleanup failed"));
    cleanup.mockResolvedValueOnce(undefined);
    const markDeletedCallsBeforeCancel = vi.mocked(UploadSessionRepository.markDeleted).mock.calls.length;
    await expect(UploadService.cancel("session-1", owner)).resolves.toBeUndefined();
    expect(cleanup).toHaveBeenCalledWith({ sessionUri: null, driveFileId: "drive-1", sizeBytes: 8 });
    expect(UploadSessionRepository.markDeleted).toHaveBeenCalledWith("file-1");

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(makeSession({ sessionUriCiphertext: "encrypted-uri" }) as never);
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("session-uri");
    await expect(UploadService.cancel("session-1", owner)).resolves.toBeUndefined();
    expect(cleanup).toHaveBeenLastCalledWith({ sessionUri: "session-uri", driveFileId: "drive-1", sizeBytes: 8 });
    expect(UploadSessionRepository.markDeleted).toHaveBeenCalledTimes(markDeletedCallsBeforeCancel + 1);
  });
});
