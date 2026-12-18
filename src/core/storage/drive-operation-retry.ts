import { setTimeout as delay } from "node:timers/promises";
import { ResponseError } from "../errors/response-error.util.js";
import { DriveError, DriveFolderBlockedError } from "./drive-error.js";

/** Replays a whole reconciliation, never a move with a stale parent snapshot. */
export async function retryDriveOperation<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    signal.throwIfAborted();
    try { return await operation(); }
    catch (error) {
      const retryable = error instanceof DriveError ? error.retryable : !(error instanceof DriveFolderBlockedError) &&
        error instanceof ResponseError && error.code === "STORAGE_UNAVAILABLE";
      if (!retryable || attempt >= 2 || signal.aborted) throw error;
      await delay(250 * 2 ** attempt + Math.floor(Math.random() * 100), undefined, { signal });
    }
  }
}
