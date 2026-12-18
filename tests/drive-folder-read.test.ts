import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../src/core/config/env.config.js";
import { DriveFolderReadService } from "../src/core/storage/drive-folder-read.service.js";
import { DriveFolderRepository, type FolderRow } from "../src/core/storage/drive-folder.repository.js";
import { PROJECT_PURPOSES, projectFolderScope } from "../src/core/storage/drive-folder.constants.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const original = env.GOOGLE_DRIVE_FOLDER_ID;
function rows(): FolderRow[] {
  return (["ROOT", ...PROJECT_PURPOSES] as const).map(purpose => ({ id: purpose, rootDriveFolderId: "root-app", projectId: "project",
    scopeKey: projectFolderScope("project", purpose), purpose: purpose === "ROOT" ? null : purpose,
    driveFolderId: `folder-${purpose}`, parentDriveFolderId: "parent", folderName: purpose, status: "READY", lastErrorCode: null }));
}
beforeEach(() => { env.GOOGLE_DRIVE_FOLDER_ID = "root-app"; });
afterEach(() => { env.GOOGLE_DRIVE_FOLDER_ID = original; vi.restoreAllMocks(); });
describe("Upload folder resolution is DB-only", () => {
  it.each(PROJECT_PURPOSES)("resolves %s from one project registry read", async purpose => {
    const read = vi.spyOn(DriveFolderRepository, "projectRows").mockResolvedValue(rows());
    expect(await DriveFolderReadService.upload({ purpose, projectId: "project" })).toBe(`folder-${purpose}`);
    expect(read).toHaveBeenCalledOnce();
  });
  it("rejects a partially prepared project", async () => {
    vi.spyOn(DriveFolderRepository, "projectRows").mockResolvedValue(rows().slice(0, 4));
    await expect(DriveFolderReadService.upload({ purpose: "REPORT_PHOTO", projectId: "project" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("selects the exact purpose scope instead of an unrelated legacy row with the same purpose", async () => {
    const legacy: FolderRow = { ...rows()[0]!, scopeKey: "PROJECT:project:LEGACY_DRAWING", purpose: "DRAWING", driveFolderId: "legacy-drawing" };
    vi.spyOn(DriveFolderRepository, "projectRows").mockResolvedValue([legacy, ...rows()]);
    expect(await DriveFolderReadService.upload({ purpose: "DRAWING", projectId: "project" })).toBe("folder-DRAWING");
  });
  it.each(["AGENT", "FREELANCE"] as const)("uses payee type %s for HR", async payeeType => {
    const read = vi.spyOn(DriveFolderRepository, "find").mockResolvedValue({ ...rows()[0]!, driveFolderId: "hr" });
    expect(await DriveFolderReadService.upload({ purpose: "PAYMENT_PROOF", payeeType })).toBe("hr");
    expect(read).toHaveBeenCalledWith("root-app", payeeType === "AGENT" ? "HR_AGENT" : "HR_FREELANCE");
  });
  it("requires operator inspection for BLOCKED", async () => {
    vi.spyOn(DriveFolderRepository, "projectRows").mockResolvedValue(rows().map(row => ({ ...row, status: "BLOCKED" })));
    await expect(DriveFolderReadService.upload({ purpose: "DRAWING", projectId: "project" })).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });
});
