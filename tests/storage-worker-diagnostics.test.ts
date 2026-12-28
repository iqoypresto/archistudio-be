import { describe, expect, it } from "vitest";
import { storageWorkerFailureCode } from "../src/shared/storage/storage-job-diagnostics.js";
import { DriveError, DriveFolderBlockedError } from "../src/core/storage/drive-error.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";

describe("safe storage worker diagnostics", () => {
  it("reports known categories without copying messages or arbitrary properties", () => {
    expect(storageWorkerFailureCode(new DriveError(403, "insufficientFilePermissions"))).toBe("DRIVE_HTTP_403");
    expect(storageWorkerFailureCode(new DriveError(400, "oauthInvalidGrant"))).toBe("OAUTH_INVALID_GRANT");
    expect(storageWorkerFailureCode(new DriveFolderBlockedError("folderTrashed"))).toBe("FOLDER_BLOCKED");
    expect(storageWorkerFailureCode(new ResponseError("STORAGE_UNAVAILABLE", "secret"))).toBe("STORAGE_UNAVAILABLE");
    expect(storageWorkerFailureCode({ code: "42P01", message: "secret" })).toBe("DATABASE_OR_NETWORK_42P01");
    expect(storageWorkerFailureCode({ code: "ENOTFOUND", message: "secret" })).toBe("DATABASE_OR_NETWORK_ENOTFOUND");
    expect(storageWorkerFailureCode({ code: "postgresql://secret", message: "secret" })).toBe("OPERATION_FAILED");
    expect(storageWorkerFailureCode(new Error("secret"))).toBe("OPERATION_FAILED");
    expect(storageWorkerFailureCode(new DOMException("secret", "TimeoutError"))).toBe("OPERATION_ABORTED");
  });
});
