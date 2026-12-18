import { initializeDriveSession } from "./upload-init.service.js";
import { UploadCompleteService } from "./upload-complete.service.js";
import { MAX_CHUNK_BYTES, APP_SESSION_HOURS, assertFileAllowed } from "./upload-file.policy.js";
import { UploadTargetService } from "./upload-target.service.js";
import { DriveUploadSessionStatus, StoredFileStatus, UploadSessionStatus } from "@prisma/client";
import { DriveFolderReadService } from "../../core/storage/drive-folder-read.service.js";
import { logger } from "../../core/config/logger.config.js";

import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { getDriveUploadOffset, sendDriveChunk } from "../../core/storage/drive-upload.adapter.js";
import { assertDriveFileMatchesStoredFile, deleteDriveFile, downloadDriveFileBuffer, getDriveFileMetadata } from "../../core/storage/drive-file.adapter.js";
import { cancelAndDeleteDriveUpload } from "../../core/storage/drive-cleanup.adapter.js";
import { decryptDriveSessionUri } from "../../core/storage/drive-session.crypto.js";
import { hasExpectedFileSignature, requiresFullContentSignatureCheck } from "../../core/storage/file-signature.helper.js";
import { UploadSessionRepository } from "./upload-session.repository.js";
import { buildContextFileName } from "./upload-file-name.helper.js";
import { UploadReservationRepository } from "./upload-reservation.repository.js";
import { UploadRepository } from "./upload.repository.js";
import type { UploadChunkRange, UploadInitBody, UploadSessionReceipt } from "./upload.type.js";

export class UploadService extends UploadTargetService {
  static async createSession(body: UploadInitBody, user: AuthenticatedUser): Promise<UploadSessionReceipt> {
    const target = await UploadService.resolveTarget(body, user);
    assertFileAllowed(body.file, target.purpose);
    const identity = { purpose: target.purpose, targetType: target.targetType, targetId: target.targetId,
      targetQualifier: target.targetQualifier, uploadedById: user.id, requestId: body.file.requestId,
      mimeType: body.file.contentType, sizeBytes: body.file.fileSizeBytes };
    const prior = await UploadReservationRepository.findReusable(identity);
    if (!prior && "reportSessionId" in target && await UploadRepository.countReportSessionPhotos(target.reportSessionId) >= 15) {
      throw new ResponseError("INVALID_PHOTO_COUNT");
    }
    const expiresAt = new Date(Date.now() + APP_SESSION_HOURS * 60 * 60 * 1000);
    const stored = prior ?? await UploadSessionRepository.create({
      ...identity, driveFolderId: await DriveFolderReadService.upload({ purpose: target.purpose, ...target.storage }),
      fileName: buildContextFileName(target.purpose, target.storage, body.file), sessionUriCiphertext: null, expiresAt,
      ...("reportSessionId" in target && { reportSessionId: target.reportSessionId }),
    });
    if (!stored) throw new ResponseError("UPLOAD_SESSION_EXPIRED");
    if (!stored.uploadSession.sessionUriCiphertext) await initializeDriveSession(stored.uploadSession.id, user.id);
    return {
      storedFileId: stored.storedFile.id, uploadSessionId: stored.uploadSession.id,
      chunkSizeBytes: MAX_CHUNK_BYTES, expiresAt: stored.uploadSession.expiresAt.toISOString(), fileName: stored.storedFile.fileName,
      contentType: body.file.contentType, fileSizeBytes: body.file.fileSizeBytes,
    };
  }

  static async uploadChunk(id: string, user: AuthenticatedUser, rangeHeader: string | undefined, bytes: Buffer) {
    const session = await UploadService.loadOwnedSession(id, user);
    const range = UploadService.parseRange(rangeHeader, bytes, session.storedFile.sizeBytes);
    if (range.start !== session.nextOffsetBytes) throw new ResponseError("UPLOAD_OFFSET_CONFLICT");
    if (range.start === 0 && !requiresFullContentSignatureCheck(session.storedFile.mimeType) &&
      !hasExpectedFileSignature(session.storedFile.mimeType, bytes)) {
      throw new ResponseError("UNSUPPORTED_FILE_TYPE");
    }
    const uri = UploadService.sessionUri(session.sessionUriCiphertext);
    const result = await sendDriveChunk({ sessionUri: uri, bytes, ...range });
    const nextOffsetBytes = result.complete ? range.total : result.nextOffsetBytes;
    const updated = await UploadSessionRepository.updateProgress({
      id, expectedOffset: range.start, nextOffset: nextOffsetBytes,
      ...(result.complete && result.file.id && { driveFileId: result.file.id }),
    });
    if (!updated) {
      if (result.complete && result.file.id) {
        try {
          if (await UploadSessionRepository.markLateCompletedFileCancelled(id, result.file.id)) {
            await deleteDriveFile(result.file.id);
            await UploadSessionRepository.markDeleted(session.storedFileId);
          }
        } catch (error) {
          logger.warn("Late completed upload cleanup is pending", { storedFileId: session.storedFileId, error });
        }
      }
      throw new ResponseError("UPLOAD_OFFSET_CONFLICT");
    }
    return { nextOffsetBytes, status: result.complete ? DriveUploadSessionStatus.COMPLETED : DriveUploadSessionStatus.ACTIVE };
  }

  static async getStatus(id: string, user: AuthenticatedUser) {
    const session = await UploadService.loadOwnedSession(id, user);
    if (session.status === DriveUploadSessionStatus.COMPLETED) return UploadService.statusResponse(session, session.storedFile.sizeBytes);
    const uri = UploadService.sessionUri(session.sessionUriCiphertext);
    const result = await getDriveUploadOffset(uri, session.storedFile.sizeBytes);
    const nextOffsetBytes = result.complete ? session.storedFile.sizeBytes : result.nextOffsetBytes;
    const updated = await UploadSessionRepository.updateProgress({
      id, expectedOffset: session.nextOffsetBytes, nextOffset: nextOffsetBytes,
      ...(result.complete && result.file.id && { driveFileId: result.file.id }),
    });
    if (!updated && nextOffsetBytes !== session.nextOffsetBytes) throw new ResponseError("UPLOAD_OFFSET_CONFLICT");
    return { status: result.complete ? DriveUploadSessionStatus.COMPLETED : DriveUploadSessionStatus.ACTIVE, nextOffsetBytes, totalBytes: session.storedFile.sizeBytes, expiresAt: session.expiresAt.toISOString() };
  }

  private static statusResponse(session: NonNullable<Awaited<ReturnType<typeof UploadSessionRepository.findOwned>>>, nextOffsetBytes: number) {
    return { status: session.status, nextOffsetBytes, totalBytes: session.storedFile.sizeBytes, expiresAt: session.expiresAt.toISOString() };
  }

  static async complete(id: string, user: AuthenticatedUser) {
    let session = await UploadService.loadOwnedSession(id, user);
    if (session.storedFile.status === StoredFileStatus.READY && session.storedFile.uploadedAt) {
      if (session.status !== DriveUploadSessionStatus.COMPLETED) throw new ResponseError("INVALID_FILE_REFERENCE");
      return { storedFileId: session.storedFileId, uploadSessionId: id, fileName: session.storedFile.fileName,
        contentType: session.storedFile.mimeType, fileSizeBytes: session.storedFile.sizeBytes,
        uploadedAt: session.storedFile.uploadedAt.toISOString() };
    }
    if (session.status !== DriveUploadSessionStatus.COMPLETED) {
      const current = await UploadService.getStatus(id, user);
      if (current.nextOffsetBytes !== session.storedFile.sizeBytes) throw new ResponseError("UPLOAD_OFFSET_CONFLICT");
      session = await UploadService.loadOwnedSession(id, user);
    }
    if (session.storedFile.mimeType.startsWith("image/")) {
      const file = await UploadCompleteService.image(session.storedFile);
      return { storedFileId: file.id, uploadSessionId: id, fileName: file.fileName,
        contentType: file.mimeType, fileSizeBytes: file.sizeBytes, uploadedAt: file.uploadedAt!.toISOString() };
    }
    const fileId = session.storedFile.driveFileId;
    if (!fileId) throw new ResponseError("INVALID_FILE_REFERENCE");
    const metadata = await getDriveFileMetadata(fileId);
    try {
      assertDriveFileMatchesStoredFile(metadata, session.storedFile);
    } catch (error) {
      await UploadSessionRepository.markCancelled(id);
      try {
        await deleteDriveFile(fileId);
        await UploadSessionRepository.markDeleted(session.storedFileId);
      } catch (cleanupError) {
        logger.warn("Rejected Drive upload cleanup is pending", { storedFileId: session.storedFileId, cleanupError });
      }
      throw error;
    }
    if (requiresFullContentSignatureCheck(session.storedFile.mimeType)) {
      const bytes = await downloadDriveFileBuffer(fileId, session.storedFile.sizeBytes);
      if (bytes.byteLength !== session.storedFile.sizeBytes || !hasExpectedFileSignature(session.storedFile.mimeType, bytes)) {
        throw new ResponseError("UNSUPPORTED_FILE_TYPE");
      }
    }
    const uploadedAt = new Date();
    const ready = await UploadSessionRepository.markReady(id, uploadedAt);
    if (!ready) throw new ResponseError("INVALID_FILE_REFERENCE", "Sesi laporan sudah dibatalkan atau selesai.");
    return {
      storedFileId: session.storedFileId, uploadSessionId: id, fileName: session.storedFile.fileName,
      contentType: session.storedFile.mimeType, fileSizeBytes: session.storedFile.sizeBytes,
      uploadedAt: uploadedAt.toISOString(),
    };
  }

  static async cancel(id: string, user: AuthenticatedUser): Promise<void> {
    const session = await UploadService.loadOwnedSession(id, user, true);
    await UploadSessionRepository.markCancelled(id);
    try {
      await cancelAndDeleteDriveUpload({
        sessionUri: session.sessionUriCiphertext ? decryptDriveSessionUri(session.sessionUriCiphertext) : null,
        driveFileId: session.storedFile.driveFileId,
        sizeBytes: session.storedFile.sizeBytes,
      });
      await UploadSessionRepository.markDeleted(session.storedFileId);
    } catch (error) {
      logger.warn("Drive cleanup is pending", { storedFileId: session.storedFileId, error });
    }
  }

  private static async loadOwnedSession(id: string, user: AuthenticatedUser, allowExpired = false) {
    const session = await UploadSessionRepository.findOwned(id, user.id);
    if (!session) throw new ResponseError("RESOURCE_NOT_FOUND");
    const reportSessionStatus = session.storedFile.reportUploadSessionPhoto?.session.status;
    if (reportSessionStatus && reportSessionStatus !== UploadSessionStatus.UPLOADING) {
      throw new ResponseError("INVALID_FILE_REFERENCE", "Sesi laporan sudah dibatalkan atau selesai.");
    }
    if (session.expiresAt <= new Date() && !allowExpired) throw new ResponseError("UPLOAD_SESSION_EXPIRED");
    if (session.status === DriveUploadSessionStatus.EXPIRED && !allowExpired) throw new ResponseError("UPLOAD_SESSION_EXPIRED");
    if (session.storedFile.status !== StoredFileStatus.UPLOADING && session.storedFile.status !== StoredFileStatus.READY && !allowExpired) {
      throw new ResponseError("INVALID_FILE_REFERENCE");
    }
    return session;
  }

  private static sessionUri(value: string | null): string {
    if (!value) throw new ResponseError("UPLOAD_SESSION_EXPIRED");
    return decryptDriveSessionUri(value);
  }

  private static parseRange(header: string | undefined, bytes: Buffer, total: number): UploadChunkRange {
    const match = header?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    if (!match) throw new ResponseError("VALIDATION_ERROR", "Header Content-Range tidak valid.");
    const range = { start: Number(match[1]), end: Number(match[2]), total: Number(match[3]) };
    const length = range.end - range.start + 1;
    if (range.total !== total || bytes.byteLength !== length || length < 1 || length > MAX_CHUNK_BYTES || range.end >= total) {
      throw new ResponseError("UPLOAD_OFFSET_CONFLICT");
    }
    if (range.end + 1 < total && (length !== MAX_CHUNK_BYTES || length % (256 * 1024) !== 0)) {
      throw new ResponseError("VALIDATION_ERROR", "Chunk non-final harus berukuran 4 MiB.");
    }
    return range;
  }
}
