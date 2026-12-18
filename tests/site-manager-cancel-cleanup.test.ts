import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";
vi.mock("../src/shared/site-manager-reports/site-manager-session.repository.js", () => ({ SiteManagerSessionRepository: { cancel: vi.fn() } }));
vi.mock("../src/shared/uploads/drive-storage-cleanup.service.js", () => ({ DriveStorageCleanupService: { cleanupExpiredAndPending: vi.fn() } }));
vi.mock("../src/shared/uploads/upload-cleaner.repository.js", () => ({ UploadCleanerRepository: { hasPendingForManagerReport: vi.fn() } }));
import { ManagerContextService } from "../src/workspaces/fields/site-manager/reports/site-manager-context.service.js";
import { SiteManagerSessionRepository as sessions } from "../src/shared/site-manager-reports/site-manager-session.repository.js";
import { DriveStorageCleanupService as cleanup } from "../src/shared/uploads/drive-storage-cleanup.service.js";
import { UploadCleanerRepository as files } from "../src/shared/uploads/upload-cleaner.repository.js";
const user: AuthenticatedUser = { id: "sm", role: "SITE_MANAGER", username: "sm", name: "SM", jobTitle: "SM" };
beforeEach(() => { vi.resetAllMocks(); vi.mocked(sessions.cancel).mockResolvedValue({ status: "CANCELLED" }); vi.mocked(cleanup.cleanupExpiredAndPending).mockResolvedValue({ filesDeleted: 1, failures: 0 }); vi.mocked(files.hasPendingForManagerReport).mockResolvedValue(false); });
describe("SM cancellation uses the same scoped storage cleanup protocol", () => {
  it("commits cancellation before attempting cleanup, with only this report as scope", async () => {
    const result = await ManagerContextService.cancel(user, "report");
    expect(sessions.cancel).toHaveBeenCalledWith("report", "sm");
    expect(cleanup.cleanupExpiredAndPending).toHaveBeenCalledWith(undefined, "report", { maxFiles: 20, timeoutMs: 8_000 });
    expect(vi.mocked(sessions.cancel).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(cleanup.cleanupExpiredAndPending).mock.invocationCallOrder[0]!);
    expect(result).toMatchObject({ cancelled: true, photosDeleted: 1, cleanupPending: false });
  });
  it("never cleans a submitted report or a session denied by the ownership guard", async () => {
    vi.mocked(sessions.cancel).mockRejectedValue(new ResponseError("SM_SESSION_INVALID"));
    await expect(ManagerContextService.cancel(user, "other")).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    expect(cleanup.cleanupExpiredAndPending).not.toHaveBeenCalled();
  });
  it("keeps pending cleanup explicit when storage deletion cannot finish", async () => {
    vi.mocked(files.hasPendingForManagerReport).mockResolvedValue(true);
    expect((await ManagerContextService.cancel(user, "report")).cleanupPending).toBe(true);
  });
});
