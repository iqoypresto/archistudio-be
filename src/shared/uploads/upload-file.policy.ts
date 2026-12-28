import { StoragePurpose } from "@prisma/client";
import { ResponseError } from "../../core/errors/response-error.util.js";
export const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
export const APP_SESSION_HOURS = 24;
const ALLOWED_MIME: Record<StoragePurpose, string[]> = {
  REPORT_PHOTO: ["image/jpeg", "image/png", "image/heic", "image/heif"],
  PAYMENT_PROOF: ["image/jpeg", "image/png"],
  DRAWING: ["image/jpeg", "image/png", "image/webp"],
  PROJECT_DOCUMENT: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  COMMS_ATTACHMENT: ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  SITE_MANAGER_REPORT_PHOTO: ["image/jpeg", "image/png", "image/webp"],
  EXPENSE_PROOF: ["image/jpeg", "image/png", "image/heic", "image/heif"],
};
function maximumFileSize(purpose: StoragePurpose): number {
  if (purpose === StoragePurpose.PAYMENT_PROOF) return 2 * 1024 * 1024;
  if (purpose === StoragePurpose.DRAWING) return 4 * 1024 * 1024;
  return 5 * 1024 * 1024;
}
export function assertFileAllowed(file: { contentType: string; fileSizeBytes: number }, purpose: StoragePurpose): void {
  if (!ALLOWED_MIME[purpose].includes(file.contentType)) throw new ResponseError("UNSUPPORTED_FILE_TYPE");
  if (file.fileSizeBytes > maximumFileSize(purpose)) throw new ResponseError("FILE_TOO_LARGE");
}
export function sanitizeFileName(value: string): string {
  return value.replace(/[\\/\p{Cc}]/gu, "_").trim().slice(0, 255) || "upload";
}
