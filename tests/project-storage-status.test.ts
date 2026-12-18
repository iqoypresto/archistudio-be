import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectStorageService } from "../src/shared/projects/project-storage.service.js";
import { ProjectReadService } from "../src/shared/projects/project-read.service.js";
import { DriveFolderRepository, type FolderRow } from "../src/core/storage/drive-folder.repository.js";
import { DriveStorageJobRepository } from "../src/shared/storage/drive-storage-job.repository.js";
import { PROJECT_PURPOSES, projectFolderScope } from "../src/core/storage/drive-folder.constants.js";
import { env } from "../src/core/config/env.config.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const originalRoot = env.GOOGLE_DRIVE_FOLDER_ID;
const actor: AuthenticatedUser = { id: "owner", role: "OWNER", name: "Owner", username: "owner", jobTitle: "Owner" };
function folders(): FolderRow[] {
  return (["ROOT", ...PROJECT_PURPOSES] as const).map(purpose => ({ id: purpose, rootDriveFolderId: "app-root", projectId: "project",
    scopeKey: projectFolderScope("project", purpose), purpose: purpose === "ROOT" ? null : purpose,
    driveFolderId: `drive-${purpose}`, parentDriveFolderId: "parent", folderName: purpose, status: "READY", lastErrorCode: null }));
}
beforeEach(() => {
  env.GOOGLE_DRIVE_FOLDER_ID = "app-root";
  vi.spyOn(ProjectReadService, "assertCanAccessProject").mockResolvedValue({ id: "project", name: "Villa" } as never);
  vi.spyOn(DriveFolderRepository, "projectRows").mockResolvedValue(folders());
  vi.spyOn(DriveStorageJobRepository, "projectStatus").mockResolvedValue({ status: "RUNNING", createdAt: new Date() });
});
afterEach(() => { env.GOOGLE_DRIVE_FOLDER_ID = originalRoot; vi.restoreAllMocks(); });
describe("Owner readiness gate", () => {
  it("opens only when all seven exact scopes are READY, without exposing Drive IDs", async () => {
    const result = await ProjectStorageService.status(actor, "project");
    expect(result).toMatchObject({ state: "READY", readyCount: 7, totalCount: 7, projectName: "Villa" });
    expect(JSON.stringify(result)).not.toContain("drive-");
  });
  it("does not count an unrelated READY scope in place of a missing child", async () => {
    vi.mocked(DriveFolderRepository.projectRows).mockResolvedValue([...folders().slice(0, 6), { ...folders()[6]!, scopeKey: "OTHER" }]);
    expect(await ProjectStorageService.status(actor, "project")).toMatchObject({ state: "PREPARING", readyCount: 6 });
  });
  it("shows retry and prolonged preparation without changing the project business status", async () => {
    vi.mocked(DriveFolderRepository.projectRows).mockResolvedValue(folders().slice(0, 2));
    vi.mocked(DriveStorageJobRepository.projectStatus).mockResolvedValue({ status: "RETRY_WAIT", createdAt: new Date(Date.now() - 120_000) });
    expect(await ProjectStorageService.status(actor, "project")).toMatchObject({ state: "PREPARING", readyCount: 2, retrying: true, takingLonger: true });
  });
  it.each(["missing-job", "blocked-job", "completed-but-incomplete", "blocked-folder"])("requires attention: %s", async scenario => {
    const partial = folders().slice(0, 6);
    if (scenario === "blocked-folder") partial[0]!.status = "BLOCKED";
    vi.mocked(DriveFolderRepository.projectRows).mockResolvedValue(partial);
    vi.mocked(DriveStorageJobRepository.projectStatus).mockResolvedValue(scenario === "missing-job" ? null : {
      status: scenario === "blocked-job" ? "BLOCKED" : scenario === "completed-but-incomplete" ? "DONE" : "RUNNING", createdAt: new Date(),
    });
    expect(await ProjectStorageService.status(actor, "project")).toMatchObject({ state: "ATTENTION" });
  });
  it("authorizes Owner and Admin; refuses field roles before reading registry", async () => {
    expect(await ProjectStorageService.status({ ...actor, role: "ADMIN" }, "project")).toMatchObject({ state: "READY" });
    vi.mocked(DriveFolderRepository.projectRows).mockClear();
    for (const role of ["SUPERVISOR", "SITE_MANAGER"] as const) {
      await expect(ProjectStorageService.status({ ...actor, role }, "project")).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(DriveFolderRepository.projectRows).not.toHaveBeenCalled();
  });
  it("rejects a missing/inaccessible project before reading operational state", async () => {
    vi.mocked(ProjectReadService.assertCanAccessProject).mockRejectedValue(new Error("missing project"));
    await expect(ProjectStorageService.status(actor, "missing")).rejects.toThrow("missing project");
    expect(DriveFolderRepository.projectRows).not.toHaveBeenCalled();
  });
});
