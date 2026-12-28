import { ResponseError } from "../../core/errors/response-error.util.js";
import { DriveError, DriveFolderBlockedError } from "../../core/storage/drive-error.js";

const OAUTH_CATEGORIES: Readonly<Record<string, string>> = {
  oauthConfigMissing: "OAUTH_CONFIG_MISSING", oauthInvalidGrant: "OAUTH_INVALID_GRANT",
  oauthInvalidClient: "OAUTH_INVALID_CLIENT", oauthRejected: "OAUTH_REJECTED",
  oauthTimeout: "OAUTH_TIMEOUT", oauthUnavailable: "OAUTH_UNAVAILABLE",
};

/** Never include error messages, connection URLs, OAuth bodies, or credentials in logs. */
export function storageWorkerFailureCode(error: unknown): string {
  if (error instanceof DriveFolderBlockedError) return "FOLDER_BLOCKED";
  if (error instanceof DriveError) return OAUTH_CATEGORIES[error.reason] ?? `DRIVE_HTTP_${error.httpStatus}`;
  if (error instanceof ResponseError) return error.code;
  if (error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name)) return "OPERATION_ABORTED";
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  if (typeof code === "string" && /^(?:[0-9A-Z]{5}|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT)$/.test(code)) return `DATABASE_OR_NETWORK_${code}`;
  return "OPERATION_FAILED";
}
