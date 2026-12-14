import { cleanupPdfArtifacts } from "../../core/pdf/pdf-artifact.service.js";
import { logger } from "../../core/config/logger.config.js";
import { decryptDriveSessionUri } from "../../core/storage/drive-session.crypto.js";
import { cancelAndDeleteDriveUpload } from "../../core/storage/drive-cleanup.adapter.js";
import { RuntimeLeaseRepository } from "../../core/database/runtime-lease.repository.js";
import { UploadSessionRepository } from "./upload-session.repository.js";
import { UploadCleanerRepository } from "./upload-cleaner.repository.js";

export class DriveStorageCleanupService {
  static async cleanupExpiredAndPending(sessionId?: string, managerReportId?: string) {
    const signal = AbortSignal.timeout(20_000);
    const candidates = managerReportId ? await UploadCleanerRepository.candidates(new Date(), 5, undefined, managerReportId)
      : await UploadCleanerRepository.candidates(new Date(), 5, sessionId);
    let filesDeleted = 0; let failures = 0;
    for (const item of candidates) {
      if (signal.aborted) break;
      const key = `file:${item.id}`;
      const token = await RuntimeLeaseRepository.claim(key, 120_000);
      if (!token) continue;
      try {
        const file = await UploadCleanerRepository.claim(item.id, new Date());
        if (!file) continue;
        await cancelAndDeleteDriveUpload({
          sessionUri: file.uploadSession?.sessionUriCiphertext ? decryptDriveSessionUri(file.uploadSession.sessionUriCiphertext) : null,
          driveFileId: file.driveFileId, sizeBytes: file.sizeBytes, signal,
        });
        await UploadSessionRepository.markStoredFileDeleted(file.id);
        filesDeleted += 1;
      } catch {
        failures += 1;
        logger.warn("Upload cleanup deferred", { storedFileId: item.id });
      } finally { await RuntimeLeaseRepository.release(key, token).catch(() => { failures += 1; }); }
    }
    if (!signal.aborted && !sessionId && !managerReportId) await cleanupPdfArtifacts(signal).catch(() => { failures += 1; });
    if (!signal.aborted) await UploadCleanerRepository.retireSessions();
    return { filesDeleted, failures };
  }
}
