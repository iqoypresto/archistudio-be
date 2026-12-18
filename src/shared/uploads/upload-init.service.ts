import { RuntimeLeaseRepository } from "../../core/database/runtime-lease.repository.js";
import { createDriveUploadSession, cancelDriveUploadSession } from "../../core/storage/drive-upload.adapter.js";
import { encryptDriveSessionUri } from "../../core/storage/drive-session.crypto.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { UploadSessionRepository } from "./upload-session.repository.js";
import { UploadReservationRepository } from "./upload-reservation.repository.js";
import { inspectUploadFolderFailure } from "../../core/storage/drive-folder-failure.service.js";

export async function initializeDriveSession(sessionId: string, userId: string) {
  const key = `init:${sessionId}`;
  const token = await RuntimeLeaseRepository.claim(key, 120_000);
  if (!token) throw new ResponseError("CONFLICT", "Sesi unggah sedang disiapkan. Coba lagi.");
  try {
    const current = await UploadSessionRepository.findOwned(sessionId, userId);
    if (!current || current.status !== "ACTIVE" || current.storedFile.status !== "UPLOADING") throw new ResponseError("INVALID_FILE_REFERENCE");
    if (current.sessionUriCiphertext) return;
    const file = current.storedFile;
    let uri: string | undefined;
    try {
      uri = await createDriveUploadSession({ fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, folderId: file.driveFolderId }, AbortSignal.timeout(30_000));
      if (!await UploadReservationRepository.bindUri(sessionId, encryptDriveSessionUri(uri))) throw new ResponseError("INVALID_FILE_REFERENCE");
    } catch (error) {
      if (uri) await cancelDriveUploadSession(uri).catch(() => undefined);
      await UploadSessionRepository.markCancelled(sessionId);
      await inspectUploadFolderFailure(file.driveFolderId, error);
      throw error;
    }
  } finally { await RuntimeLeaseRepository.release(key, token).catch(() => undefined); }
}
