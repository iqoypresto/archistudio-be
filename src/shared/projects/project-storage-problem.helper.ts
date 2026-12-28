export type StorageProblem = "FOLDER_UNAVAILABLE" | "DRIVE_AUTH" | "DRIVE_ACCESS" |
  "DRIVE_TEMPORARY" | "STORAGE_CHECK_REQUIRED";

/** Client-facing categories only. Never return raw provider/internal error strings. */
export function projectStorageProblem(code: string | null | undefined): StorageProblem | null {
  if (!code) return null;
  if (["folderMetadataMismatch", "folderParentMismatch", "registryPlanMismatch", "duplicateManagedFolders", "folderTrashed", "folderMissing", "404:notFound"].includes(code)) return "FOLDER_UNAVAILABLE";
  if (/^(?:\d{3}:)?oauth(ConfigMissing|InvalidGrant|InvalidClient|Rejected)$/.test(code) ||
    ["OAUTH_CONFIG_MISSING", "OAUTH_TOKEN_REJECTED", "401:authError", "401:invalidCredentials"].includes(code)) return "DRIVE_AUTH";
  if (["403:insufficientFilePermissions", "403:forbidden"].includes(code)) return "DRIVE_ACCESS";
  if (/^(429|500|502|503|504):/.test(code) || /^(?:\d{3}:)?oauth(Timeout|Unavailable)$/.test(code) ||
    ["operationInterrupted", "403:rateLimitExceeded", "403:userRateLimitExceeded"].includes(code)) return "DRIVE_TEMPORARY";
  return "STORAGE_CHECK_REQUIRED";
}
