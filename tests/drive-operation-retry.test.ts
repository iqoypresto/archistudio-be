import { describe, expect, it, vi } from "vitest";
import { retryDriveOperation } from "../src/core/storage/drive-operation-retry.js";
import { DriveError, DriveFolderBlockedError } from "../src/core/storage/drive-error.js";

describe("Whole-operation retries preserve reconciliation semantics", () => {
  it("replays reconciliation after a transient failure", async () => {
    const operation = vi.fn().mockRejectedValueOnce(new DriveError(503, "backendError")).mockResolvedValue("dbSyncedOnly");
    expect(await retryDriveOperation(operation, AbortSignal.timeout(3000))).toBe("dbSyncedOnly");
    expect(operation).toHaveBeenCalledTimes(2);
  });
  it("does not replay permanent permission or registry conflicts", async () => {
    for (const error of [new DriveError(403, "insufficientFilePermissions"), new DriveFolderBlockedError("folderMetadataMismatch")]) {
      const operation = vi.fn().mockRejectedValue(error);
      await expect(retryDriveOperation(operation, AbortSignal.timeout(1000))).rejects.toBe(error);
      expect(operation).toHaveBeenCalledOnce();
    }
  });
  it("does not start work after cancellation", async () => {
    const stop = new AbortController(); stop.abort(); const operation = vi.fn();
    await expect(retryDriveOperation(operation, stop.signal)).rejects.toBeDefined(); expect(operation).not.toHaveBeenCalled();
  });
});
