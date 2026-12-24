import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { ProjectReadService } from "../src/shared/projects/project-read.service.js";

const user = (role: Role): AuthenticatedUser => ({
  id: `user-${role}`, role, username: role.toLowerCase(), name: role, jobTitle: role,
});
const access = { id: "project-1", name: "Villa Canggu" };
const project = (extra: Record<string, unknown> = {}) => ({
  id: "project-1", code: "VLA01", name: "Villa Canggu", status: ProjectStatus.BERJALAN,
  _count: { areas: 2, ...(extra._count as object | undefined) }, ...extra,
});
const query = { page: 1, pageSize: 10, sortBy: "createdAt" as const, sortOrder: "desc" as const };

afterEach(() => vi.restoreAllMocks());

describe("ProjectReadService coverage", () => {
  it("authorizes Supervisor and Site Manager through their own assignment scope", async () => {
    const find = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(access as never);
    await expect(ProjectReadService.assertCanAccessProject(user(Role.SUPERVISOR), "project-1")).resolves.toEqual(access);
    expect(find).toHaveBeenLastCalledWith("project-1", `user-${Role.SUPERVISOR}`);
    await expect(ProjectReadService.assertCanAccessProject(user(Role.SITE_MANAGER), "project-1")).resolves.toEqual(access);
    expect(find).toHaveBeenLastCalledWith("project-1", undefined, `user-${Role.SITE_MANAGER}`);
  });

  it("distinguishes an inaccessible assignment scope from a missing project", async () => {
    const find = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValueOnce(null).mockResolvedValueOnce(access as never);
    await expect(ProjectReadService.assertCanAccessProject(user(Role.SUPERVISOR), "project-1", "custom scope"))
      .rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN", message: "custom scope" });
    expect(find).toHaveBeenNthCalledWith(2, "project-1");
    find.mockReset().mockResolvedValue(null);
    await expect(ProjectReadService.assertCanAccessProject(user(Role.SITE_MANAGER), "project-1"))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  });

  it("returns an unscoped Office project or reports it missing", async () => {
    const find = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValueOnce(access as never).mockResolvedValueOnce(null);
    await expect(ProjectReadService.assertCanAccessProject(user(Role.OWNER), "project-1")).resolves.toEqual(access);
    await expect(ProjectReadService.assertCanAccessProject(user(Role.ADMIN), "missing"))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    expect(find).toHaveBeenNthCalledWith(1, "project-1");
    expect(find).toHaveBeenNthCalledWith(2, "missing");
  });

  it("adds status counts for Office users and applies list scope for each role", async () => {
    const list = vi.spyOn(ProjectRepository, "findManyAndCount").mockResolvedValue([[], 0] as never);
    const counts = vi.spyOn(ProjectRepository, "countByStatus").mockResolvedValue({} as never);
    const ownerResult = await ProjectReadService.getProjects(user(Role.OWNER), query);
    expect(ownerResult).toHaveProperty("statusCounts");
    expect(counts).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ supervisorUserId: undefined, siteManagerUserId: undefined }));

    const supervisorResult = await ProjectReadService.getProjects(user(Role.SUPERVISOR), query);
    expect(supervisorResult).not.toHaveProperty("statusCounts");
    expect(counts).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ supervisorUserId: `user-${Role.SUPERVISOR}` }));

    await ProjectReadService.getProjects(user(Role.SITE_MANAGER), query);
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ siteManagerUserId: `user-${Role.SITE_MANAGER}` }));
  });

  it("sanitizes document counts for non-Owner project detail", async () => {
    const find = vi.spyOn(ProjectRepository, "findById").mockResolvedValue(project({ _count: { areas: 2, documents: 4 } }) as never);
    const result = await ProjectReadService.getProjectById(user(Role.ADMIN), "project-1");
    expect(result._count).toEqual({ areas: 2 });
    expect(find).toHaveBeenCalledWith("project-1");
  });

  it("keeps Owner document count and applies scoped lookup for field roles", async () => {
    const find = vi.spyOn(ProjectRepository, "findById").mockResolvedValue(project({ _count: { areas: 2, documents: 4 } }) as never);
    expect((await ProjectReadService.getProjectById(user(Role.OWNER), "project-1"))._count).toEqual({ areas: 2, documents: 4 });
    await ProjectReadService.getProjectById(user(Role.SUPERVISOR), "project-1");
    expect(find).toHaveBeenLastCalledWith("project-1", `user-${Role.SUPERVISOR}`);
    await ProjectReadService.getProjectById(user(Role.SITE_MANAGER), "project-1");
    expect(find).toHaveBeenLastCalledWith("project-1", undefined, `user-${Role.SITE_MANAGER}`);
  });

  it("returns 403 for an out-of-scope field project and 404 when the project is absent", async () => {
    const find = vi.spyOn(ProjectRepository, "findById").mockResolvedValue(null);
    vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(access as never);
    await expect(ProjectReadService.getProjectById(user(Role.SUPERVISOR), "project-1"))
      .rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    expect(find).toHaveBeenCalledWith("project-1", `user-${Role.SUPERVISOR}`);

    vi.mocked(ProjectRepository.findAccessMeta).mockResolvedValue(null);
    await expect(ProjectReadService.getProjectById(user(Role.SITE_MANAGER), "missing"))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(ProjectReadService.getProjectById(user(Role.ADMIN), "missing"))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  });
});
