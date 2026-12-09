import { randomUUID } from "node:crypto";
import { driveRequest } from "./drive-api.client.js";
import { ResponseError } from "../errors/response-error.util.js";

/** Updating the same Drive ID avoids unregistered intermediate image objects. */
export async function replaceDriveContent(id: string, bytes: Buffer, mimeType: string, fileName: string, signal?: AbortSignal) {
  const boundary = `archistudio-${randomUUID()}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: fileName, mimeType })}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--`),
  ]);
  const response = await driveRequest(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=multipart&supportsAllDrives=true`, {
    method: "PATCH", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body: new Uint8Array(body), signal,
  });
  if (!response.ok) throw new ResponseError("STORAGE_UNAVAILABLE");
  await response.body?.cancel();
}
