import { cleanupPdfArtifacts } from "../../core/pdf/pdf-artifact.service.js";
import { logger } from "../../core/config/logger.config.js";
import { decryptDriveSessionUri } from "../../core/storage/drive-session.crypto.js";
import { cancelAndDeleteDriveUpload } from "../../core/storage/drive-cleanup.adapter.js";
import { RuntimeLeaseRepository } from "../../core/database/runtime-lease.repository.js";
import { UploadSessionRepository } from "./upload-session.repository.js";
import { UploadCleanerRepository } from "./upload-cleaner.repository.js";

export const STORAGE_CLEANUP_DEFAULTS = {
  batchSize: 2,
  maxFiles: 6,
  maxPdfArtifacts: 2,
  timeoutMs: 6_000,
  pdfTimeoutMs: 2_500,
  fileLeaseMs: 30_000,
} as const;

export interface StorageCleanupOptions {
  maxFiles?: number;
  batchSize?: number;
  maxPdfArtifacts?: number;
  timeoutMs?: number;
}

export class DriveStorageCleanupService {
  static async cleanupExpiredAndPending(
    sessionId?: string,
    managerReportId?: string,
    options?: StorageCleanupOptions,
  ) {
    const maxFiles = Math.max(1, options?.maxFiles ?? STORAGE_CLEANUP_DEFAULTS.maxFiles);
    const batchSize = Math.min(3, Math.max(1, options?.batchSize ?? STORAGE_CLEANUP_DEFAULTS.batchSize));
    const maxPdfArtifacts = Math.max(0, options?.maxPdfArtifacts ?? STORAGE_CLEANUP_DEFAULTS.maxPdfArtifacts);
    const totalTimeoutMs = Math.max(1_000, options?.timeoutMs ?? STORAGE_CLEANUP_DEFAULTS.timeoutMs);
    const shouldCleanPdf = !sessionId && !managerReportId && maxPdfArtifacts > 0;
    const pdfTimeoutMs = shouldCleanPdf ? Math.min(STORAGE_CLEANUP_DEFAULTS.pdfTimeoutMs, Math.floor(totalTimeoutMs / 2)) : 0;
    const signal = AbortSignal.timeout(Math.max(1_000, totalTimeoutMs - pdfTimeoutMs));
    const attemptedIds = new Set<string>();
    let filesDeleted = 0;
    let failures = 0;

    while (!signal.aborted && attemptedIds.size < maxFiles) {
      const take = Math.min(batchSize, maxFiles - attemptedIds.size);
      const exclude = attemptedIds.size ? [...attemptedIds] : undefined;
      const candidates = await DriveStorageCleanupService.findCandidates(take, sessionId, managerReportId, exclude);
      if (!candidates.length) break;
      for (const item of candidates) attemptedIds.add(item.id);
      const outcomes = await Promise.all(candidates.map((item) => DriveStorageCleanupService.cleanupOne(item.id, signal)));
      for (const outcome of outcomes) {
        filesDeleted += outcome.deleted;
        failures += outcome.failed;
      }
    }

    if (shouldCleanPdf) {
      await cleanupPdfArtifacts(AbortSignal.timeout(pdfTimeoutMs), maxPdfArtifacts).catch(() => { failures += 1; });
    }
    await UploadCleanerRepository.retireSessions();
    return { filesDeleted, failures };
  }

  /**
   * Membersihkan satu file yang sudah berstatus DELETE_PENDING secara langsung.
   * Mengembalikan `true` baik saat file terhapus maupun saat dilewati (mis. `claim()` null
   * atau lease sedang dipegang proses lain), dan `false` hanya jika penghapusan gagal.
   */
  static async cleanupStoredFile(
    storedFileId: string,
    options?: Pick<StorageCleanupOptions, "timeoutMs">,
  ): Promise<boolean> {
    const timeoutMs = Math.max(1_000, options?.timeoutMs ?? STORAGE_CLEANUP_DEFAULTS.timeoutMs);
    const signal = AbortSignal.timeout(timeoutMs);
    const outcome = await DriveStorageCleanupService.cleanupOne(storedFileId, signal);
    return outcome.failed === 0;
  }

  private static findCandidates(
    limit: number,
    sessionId?: string,
    managerReportId?: string,
    excludeIds?: string[],
  ) {
    return managerReportId
      ? UploadCleanerRepository.candidates(new Date(), limit, undefined, managerReportId, excludeIds)
      : UploadCleanerRepository.candidates(new Date(), limit, sessionId, undefined, excludeIds);
  }

  private static async cleanupOne(
    storedFileId: string,
    signal: AbortSignal,
  ): Promise<{ deleted: number; failed: number }> {
    if (signal.aborted) return { deleted: 0, failed: 0 };
    const key = `file:${storedFileId}`;
    let token: string | null;
    try {
      token = await RuntimeLeaseRepository.claim(key, STORAGE_CLEANUP_DEFAULTS.fileLeaseMs);
    } catch {
      logger.warn("Upload cleanup deferred", { storedFileId });
      return { deleted: 0, failed: 1 };
    }
    if (!token) return { deleted: 0, failed: 0 };
    let deleted = 0;
    let failed = 0;
    try {
      const file = await UploadCleanerRepository.claim(storedFileId, new Date());
      if (!file) return { deleted: 0, failed: 0 };
      await cancelAndDeleteDriveUpload({
        sessionUri: file.uploadSession?.sessionUriCiphertext
          ? decryptDriveSessionUri(file.uploadSession.sessionUriCiphertext)
          : null,
        driveFileId: file.driveFileId,
        sizeBytes: file.sizeBytes,
        signal,
      });
      await UploadSessionRepository.markStoredFileDeleted(file.id);
      deleted = 1;
    } catch {
      failed = 1;
      logger.warn("Upload cleanup deferred", { storedFileId });
    } finally {
      await RuntimeLeaseRepository.release(key, token).catch(() => { failed = 1; });
    }
    return { deleted, failed };
  }
}
