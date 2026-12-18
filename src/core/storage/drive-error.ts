import { ResponseError } from "../errors/response-error.util.js";

/** Safe internal context, never includes URLs, tokens or Google's raw error message. */
export class DriveError extends ResponseError {
  constructor(readonly httpStatus: number, readonly reason: string) {
    super("STORAGE_UNAVAILABLE");
    // ResponseError fixes its own prototype; restore this subtype for internal classification.
    Object.setPrototypeOf(this, new.target.prototype);
  }
  get retryable(): boolean {
    return this.httpStatus === 429 || this.httpStatus >= 500 ||
      ["rateLimitExceeded", "userRateLimitExceeded"].includes(this.reason);
  }
}

export class DriveFolderBlockedError extends ResponseError {
  constructor(readonly reason: string) {
    super("STORAGE_UNAVAILABLE", "Folder penyimpanan perlu diperiksa pengelola.");
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export async function assertDriveResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const body: unknown = await response.json().catch(() => null);
  const error = body && typeof body === "object" && "error" in body ? body.error : null;
  const errors = error && typeof error === "object" && "errors" in error ? error.errors : null;
  const first: unknown = Array.isArray(errors) ? errors[0] : null;
  const reason = first && typeof first === "object" && "reason" in first && typeof first.reason === "string"
    ? first.reason.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 80) : "requestFailed";
  throw new DriveError(response.status, reason);
}
