import { Readable } from "node:stream";
import type { StoredFile } from "@prisma/client";
import { ResponseError } from "../errors/response-error.util.js";
import { driveRequest } from "./drive-api.client.js";
import type { DriveFileMetadata } from "./drive-upload.adapter.js";
import { assertDriveResponse } from "./drive-error.js";

const FILE_FIELDS = "id,name,mimeType,size,parents,md5Checksum,trashed";
const THUMBNAIL_TIMEOUT_MS = 10_000;

interface DriveThumbnailMetadata {
  thumbnailLink?: unknown;
}

function isTrustedThumbnailUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "googleusercontent.com" ||
        parsed.hostname.endsWith(".googleusercontent.com"))
    );
  } catch {
    return false;
  }
}

export function resizeDriveThumbnailLink(link: string, maxDimension = 800): string {
  return link.replace(/=s\d+$/, `=s${maxDimension}`);
}

function parseContentLength(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function getDriveFileMetadata(fileId: string, signal?: AbortSignal): Promise<DriveFileMetadata> {
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=${FILE_FIELDS}&supportsAllDrives=true`, { signal },
  );
  await assertDriveResponse(response);
  return (await response.json()) as DriveFileMetadata;
}

export function assertDriveFileMatchesStoredFile(
  metadata: DriveFileMetadata,
  file: Pick<StoredFile, "driveFolderId" | "fileName" | "mimeType" | "sizeBytes">,
): asserts metadata is DriveFileMetadata & { id: string } {
  // Drive's `root` alias can differ from the canonical parent ID returned in metadata.
  const expectedParent = file.driveFolderId === "root"
    ? metadata.parents?.length === 1
    : metadata.parents?.includes(file.driveFolderId);
  const valid =
    !metadata.trashed &&
    metadata.id &&
    metadata.name === file.fileName &&
    metadata.mimeType === file.mimeType &&
    Number(metadata.size) === file.sizeBytes &&
    expectedParent;
  if (!valid) throw new ResponseError("INVALID_FILE_REFERENCE");
}

export async function streamDriveFile(fileId: string): Promise<{ body: Readable; mimeType: string | null }> {
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
  );
  if (!response.ok || !response.body) throw new ResponseError("STORAGE_UNAVAILABLE");
  const stream = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>);
  return { body: stream, mimeType: response.headers.get("content-type") };
}

export async function streamDriveThumbnail(
  fileId: string,
  maxDimension = 800,
): Promise<{ body: Readable; mimeType: string; sizeBytes: number | null } | null> {
  const metaResponse = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=thumbnailLink&supportsAllDrives=true`,
  ).catch(() => null);
  if (!metaResponse?.ok) return null;
  const payload = (await metaResponse.json().catch(() => null)) as DriveThumbnailMetadata | null;
  if (typeof payload?.thumbnailLink !== "string" || !isTrustedThumbnailUrl(payload.thumbnailLink)) {
    return null;
  }
  const thumbUrl = resizeDriveThumbnailLink(payload.thumbnailLink, maxDimension);
  const thumbResponse = await fetch(thumbUrl, {
    redirect: "follow",
    signal: AbortSignal.timeout(THUMBNAIL_TIMEOUT_MS),
  }).catch(() => null);
  const mimeType = thumbResponse?.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
  if (!thumbResponse?.ok || !thumbResponse.body || !mimeType.startsWith("image/")) {
    await thumbResponse?.body?.cancel().catch(() => undefined);
    return null;
  }
  const stream = Readable.fromWeb(thumbResponse.body as import("node:stream/web").ReadableStream<Uint8Array>);
  return { body: stream, mimeType, sizeBytes: parseContentLength(thumbResponse.headers.get("content-length")) };
}

export async function downloadDriveFileBuffer(fileId: string, maxBytes: number, signal?: AbortSignal): Promise<Buffer> {
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { signal },
  );
  if (!response.ok) throw new ResponseError("STORAGE_UNAVAILABLE");
  const contentLength = parseContentLength(response.headers.get("content-length"));
  if (contentLength !== null && contentLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new ResponseError("FILE_TOO_LARGE");
  }
  if (!response.body) throw new ResponseError("STORAGE_UNAVAILABLE");
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new ResponseError("FILE_TOO_LARGE");
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, totalBytes);
}

export async function deleteDriveFile(fileId: string, signal?: AbortSignal): Promise<void> {
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    { method: "DELETE", signal },
  );
  if (!response.ok && response.status !== 404) throw new ResponseError("STORAGE_UNAVAILABLE");
}
