import { logger } from "../config/logger.config.js";
import { createHash } from "node:crypto";
import { RuntimeLeaseRepository } from "../database/runtime-lease.repository.js";
import { ResponseError } from "../errors/response-error.util.js";
import { createDriveUploadSession, sendDriveChunk, cancelDriveUploadSession } from "../storage/drive-upload.adapter.js";
import { downloadDriveFileBuffer } from "../storage/drive-file.adapter.js";
import { cancelAndDeleteDriveUpload } from "../storage/drive-cleanup.adapter.js";
import { encryptDriveSessionUri, decryptDriveSessionUri } from "../storage/drive-session.crypto.js";
import { PdfArtifactRepository, type PdfArtifactRow } from "./pdf-artifact.repository.js";
import { DriveFolderReadService } from "../storage/drive-folder-read.service.js";

/** Call only after authorization and source queries; cache identity includes all printed source data. */
export async function cachedPdf<T>(source: T, filename: string, build: (signal: AbortSignal) => Promise<Buffer>) {
  const key = createHash("sha256").update(JSON.stringify({ template: "upload-v4-readable", source })).digest("hex");
  const token = await RuntimeLeaseRepository.claim(`pdf:${key}`, 120_000);
  if (!token) throw new ResponseError("CONFLICT", "PDF sedang disiapkan. Coba kembali sebentar.");
  const controller = new AbortController();
  const signal = AbortSignal.any([AbortSignal.timeout(60_000), controller.signal]);
  try {
    const prior = await PdfArtifactRepository.find(key);
    if (prior?.driveFileId && prior.expiresAt > new Date()) {
      const buffer = await downloadDriveFileBuffer(prior.driveFileId, prior.sizeBytes, signal);
      if (buffer.length !== prior.sizeBytes) throw new ResponseError("STORAGE_UNAVAILABLE");
      return { filename, buffer };
    }
    if (prior) await deletePdfArtifact(prior, signal);
    const buffer = await build(signal);
    signal.throwIfAborted();
    try { await persistArtifact(key, filename, buffer, signal); }
    catch { logger.warn("PDF cache write deferred", { artifactKey: key }); }
    return { filename, buffer };
  } finally { controller.abort(); await RuntimeLeaseRepository.release(`pdf:${key}`, token).catch(() => undefined); }
}

export async function deletePdfArtifact(row: PdfArtifactRow, signal: AbortSignal) {
  await cancelAndDeleteDriveUpload({ driveFileId: row.driveFileId, sizeBytes: row.sizeBytes,
    sessionUri: row.sessionUriCiphertext ? decryptDriveSessionUri(row.sessionUriCiphertext) : null, signal });
  await PdfArtifactRepository.remove(row.key);
}

export async function cleanupPdfArtifacts(signal: AbortSignal, limit = 2) {
  for (const row of await PdfArtifactRepository.expired(limit)) {
    if (signal.aborted) break;
    const token = await RuntimeLeaseRepository.claim(`pdf:${row.key}`, 120_000);
    if (!token) continue;
    try {
      const current = await PdfArtifactRepository.find(row.key);
      if (current && current.expiresAt <= new Date()) await deletePdfArtifact(current, signal);
    }
    finally { await RuntimeLeaseRepository.release(`pdf:${row.key}`, token); }
  }
}

async function persistArtifact(key: string, filename: string, buffer: Buffer, signal: AbortSignal) {
    const folderId = await DriveFolderReadService.pdfCache();
    const uri = await createDriveUploadSession({ fileName: filename, mimeType: "application/pdf", sizeBytes: buffer.length, folderId }, signal);
    try { await PdfArtifactRepository.reserve(key, buffer.length, encryptDriveSessionUri(uri)); }
    catch (error) { await cancelDriveUploadSession(uri, signal).catch(() => undefined); throw error; }
    let fileId: string | undefined;
    for (let start = 0; start < buffer.length; start += 4 * 1024 * 1024) {
      const end = Math.min(start + 4 * 1024 * 1024, buffer.length);
      const result = await sendDriveChunk({ sessionUri: uri, start, end: end - 1, total: buffer.length, bytes: buffer.subarray(start, end), signal });
      if (result.complete) fileId = result.file.id;
      else if (result.nextOffsetBytes !== end) throw new ResponseError("UPLOAD_OFFSET_CONFLICT");
    }
    if (!fileId) throw new ResponseError("STORAGE_UNAVAILABLE");
    await PdfArtifactRepository.complete(key, fileId);

}
