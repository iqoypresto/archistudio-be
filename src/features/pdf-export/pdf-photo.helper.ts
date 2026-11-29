import type { StoredFile } from "@prisma/client";
import { downloadDriveFileBuffer } from "../../utils/storage/drive-file.adapter.js";

export async function toPdfPhotoDataUrl(file: Pick<StoredFile, "driveFileId" | "mimeType" | "sizeBytes">): Promise<string | null> {
  if (!file.driveFileId) return null;
  try {
    const bytes = await downloadDriveFileBuffer(file.driveFileId, file.sizeBytes);
    if (bytes.byteLength !== file.sizeBytes) return null;
    return `data:${file.mimeType};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Menjalankan mapper async dengan batas konkurensi agar unduhan foto cepat namun hemat RAM serverless. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await mapper(items[index]!);
      }
    }),
  );
  return results;
}
