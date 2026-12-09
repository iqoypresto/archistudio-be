import { normalizeImage } from "../../../core/storage/image-normalizer.js";
import type { StoredFile } from "@prisma/client";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { downloadDriveFileBuffer } from "../../../core/storage/drive-file.adapter.js";
import type { PdfPhotoItem } from "./pdf-export.type.js";

const MAX_PDF_SOURCE_BYTES = 128 * 5 * 1024 * 1024;
const MAX_PDF_PHOTOS = 128;
const MAX_PHOTO_PIXELS = 16_000_000;
const PHOTO_DOWNLOAD_CONCURRENCY = 3;

export interface PdfPhotoSource {
  storedFile: Pick<StoredFile, "id" | "driveFileId" | "mimeType" | "sizeBytes">;
  caption: string | null;
  sortOrder: number;
  takenAt: Date | null;
}

type ImageDimensions = { width: number; height: number };

export function assertPdfPhotoBudget(files: { sizeBytes: number }[]): void {
  const totalBytes = files.reduce((sum, file) => sum + file.sizeBytes, 0);
  if (files.length > MAX_PDF_PHOTOS || files.some((file) => file.sizeBytes <= 0 || file.sizeBytes > 5 * 1024 * 1024) || totalBytes > MAX_PDF_SOURCE_BYTES) {
    throw new ResponseError("PDF_EXPORT_TOO_LARGE");
  }
}

export async function mapPdfPhotos(
  photos: PdfPhotoSource[],
  concurrency = PHOTO_DOWNLOAD_CONCURRENCY,
  signal?: AbortSignal,
): Promise<PdfPhotoItem[]> {
  assertPdfPhotoBudget(photos.map((photo) => photo.storedFile));
  const result = new Array<PdfPhotoItem>(photos.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, concurrency), photos.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex++;
      const photo = photos[index];
      if (!photo) return;
      result[index] = {
        storedFileId: photo.storedFile.id,
        caption: photo.caption,
        sortOrder: photo.sortOrder,
        takenAt: photo.takenAt?.toISOString() ?? null,
        dataUrl: await schedulePhoto(() => toPdfPhotoDataUrl(photo.storedFile, signal), signal),
      };
    }
  }));
  return result;
}

async function toPdfPhotoDataUrl(
  file: Pick<StoredFile, "driveFileId" | "mimeType" | "sizeBytes">,
  signal?: AbortSignal,
): Promise<string> {
  if (!file.driveFileId) throw new ResponseError("PDF_PHOTO_UNAVAILABLE");
  try {
    const bytes = await downloadDriveFileBuffer(file.driveFileId, file.sizeBytes, signal);
    if (bytes.byteLength !== file.sizeBytes) throw new ResponseError("PDF_PHOTO_UNAVAILABLE");
    const normalized = await normalizeImage(bytes, file.mimeType, true, signal);
    assertPhotoPixelBudget(normalized, "image/jpeg");
    signal?.throwIfAborted();
    return `data:image/jpeg;base64,${normalized.toString("base64")}`;
  } catch (error) {
    if (error instanceof ResponseError) throw error;
    throw new ResponseError("PDF_PHOTO_UNAVAILABLE");
  }
}

function assertPhotoPixelBudget(bytes: Buffer, mimeType: string): void {
  const dimensions = imageDimensions(bytes, mimeType);
  if (!dimensions) throw new ResponseError("PDF_PHOTO_UNAVAILABLE");
  if (dimensions.width * dimensions.height > MAX_PHOTO_PIXELS) {
    throw new ResponseError("PDF_EXPORT_TOO_LARGE");
  }
}

function imageDimensions(bytes: Buffer, mimeType: string): ImageDimensions | null {
  if (mimeType === "image/png" && bytes.length >= 24 &&
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (mimeType === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8) return jpegDimensions(bytes);
  if (mimeType === "image/webp") return webpDimensions(bytes);
  return null;
}

function jpegDimensions(bytes: Buffer): ImageDimensions | null {
  const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const segmentLength = bytes.readUInt16BE(offset);
    if (frameMarkers.has(marker)) {
      return { height: bytes.readUInt16BE(offset + 3), width: bytes.readUInt16BE(offset + 5) };
    }
    if (segmentLength < 2) return null;
    offset += segmentLength;
  }
  return null;
}

function webpDimensions(bytes: Buffer): ImageDimensions | null {
  if (bytes.length < 30 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
  }
  if (chunk === "VP8L" && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  return null;
}

let activePhotos = 0;
const photoWaiters: Array<() => void> = [];
async function schedulePhoto<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (photoWaiters.length >= 256) throw new ResponseError("PDF_EXPORT_TOO_LARGE");
  if (activePhotos >= 2) await new Promise<void>((resolve) => photoWaiters.push(resolve));
  else activePhotos += 1;
  try { signal?.throwIfAborted(); return await operation(); }
  finally {
    const next = photoWaiters.shift();
    if (next) next(); else activePhotos -= 1;
  }
}
