import { createHash } from "node:crypto";
import type { StoredFile } from "@prisma/client";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { RuntimeLeaseRepository } from "../../core/database/runtime-lease.repository.js";
import { assertDriveFileMatchesStoredFile, downloadDriveFileBuffer, getDriveFileMetadata } from "../../core/storage/drive-file.adapter.js";
import { replaceDriveContent } from "../../core/storage/drive-write.adapter.js";
import { normalizeImage } from "../../core/storage/image-normalizer.js";
import { UploadImageRepository } from "./upload-image.repository.js";

export class UploadCompleteService {
  static async image(file: StoredFile): Promise<StoredFile> {
    if (file.status === "READY") return file;
    if (!file.driveFileId) throw new ResponseError("INVALID_FILE_REFERENCE");
    // Lifetime exceeds the entire operation budget; concurrent completion cannot rewrite the same file.
    const key = `file:${file.id}`;
    const token = await RuntimeLeaseRepository.claim(key, 120_000);
    if (!token) throw new ResponseError("CONFLICT", "Foto sedang diproses. Coba lagi sebentar.");
    try { return await UploadCompleteService.process(file); }
    finally { await RuntimeLeaseRepository.release(key, token).catch(() => undefined); }
  }

  private static async process(file: StoredFile): Promise<StoredFile> {
    const signal = AbortSignal.timeout(45_000);
    const id = file.driveFileId!;
    const meta = await getDriveFileMetadata(id, signal);
    const previous = await UploadImageRepository.find(file.id);
    // Recover a media update whose DB acknowledgement failed. Intent is recorded before Drive I/O.
    if (previous && meta.md5Checksum === previous.contentMd5 && meta.mimeType === previous.mimeType && meta.name === previous.fileName && Number(meta.size) === previous.sizeBytes) {
      assertDriveFileMatchesStoredFile(meta, { ...previous, driveFolderId: file.driveFolderId });
      return UploadImageRepository.ready(file.id, previous);
    }
    assertDriveFileMatchesStoredFile(meta, file);
    const source = await downloadDriveFileBuffer(id, file.sizeBytes, signal);
    if (source.length !== file.sizeBytes) throw new ResponseError("INVALID_FILE_REFERENCE");
    const bytes = await normalizeImage(source, file.mimeType, false, signal);
    const result = { contentMd5: createHash("md5").update(bytes).digest("hex"), mimeType: "image/jpeg", sizeBytes: bytes.length, fileName: file.fileName.replace(/\.[^.]+$/, "") + ".jpg" };
    await UploadImageRepository.record(file.id, result);
    await replaceDriveContent(id, bytes, result.mimeType, result.fileName, signal);
    return UploadImageRepository.ready(file.id, result);
  }
}
