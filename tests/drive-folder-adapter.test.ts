import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "../src/core/storage/drive-api.client.js";
import { createDriveFolder, generateDriveId } from "../src/core/storage/drive-folder.adapter.js";
import { moveDriveFile } from "../src/core/storage/drive-parent.adapter.js";
import { DriveError } from "../src/core/storage/drive-error.js";

afterEach(() => vi.restoreAllMocks());
describe("Drive adapter retry and identity boundaries", () => {
  it("accepts create 409 only as an existing-ID result, leaving verification to ensure", async () => {
    const call = vi.spyOn(api, "driveRequest").mockResolvedValue(new Response("{}", { status: 409 }));
    await createDriveFolder({ id: "fixed", name: "Project", parentId: "parent", appProperties: { scopeKey: "scope" } }, AbortSignal.timeout(1000));
    const init = call.mock.calls[0]?.[1];
    expect(JSON.parse(String(init?.body))).toMatchObject({ id: "fixed", parents: ["parent"], appProperties: { scopeKey: "scope" } });
  });
  it("keeps the HTTP status and safe reason on failed generation", async () => {
    vi.spyOn(api, "driveRequest").mockResolvedValue(new Response(JSON.stringify({ error: { errors: [{ reason: "insufficientFilePermissions" }] } }), { status: 403 }));
    await expect(generateDriveId(AbortSignal.timeout(1000))).rejects.toMatchObject({ httpStatus: 403, reason: "insufficientFilePermissions", code: "STORAGE_UNAVAILABLE" });
  });
  it("disables blind retries on a move using parent snapshots", async () => {
    const call = vi.spyOn(api, "driveRequest").mockResolvedValue(new Response("{}", { status: 200 }));
    await moveDriveFile({ fileId: "file", targetFolderId: "new", removeParents: ["old"] }, AbortSignal.timeout(1000));
    expect(call).toHaveBeenCalledWith(expect.stringContaining("addParents=new"), expect.objectContaining({ method: "PATCH" }), false);
  });
  it("does not confuse rate limit 403 with a permanent access failure", () => {
    expect(new DriveError(403, "userRateLimitExceeded").retryable).toBe(true);
    expect(new DriveError(403, "insufficientFilePermissions").retryable).toBe(false);
  });
});
