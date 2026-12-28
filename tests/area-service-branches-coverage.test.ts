import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { AreaRepository } from "../src/shared/projects/area.repository.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { UserRepository } from "../src/workspaces/office/members/user.repository.js";
import type { CreateAreaDTO } from "../src/shared/projects/area.type.js";
import { AreaService } from "../src/workspaces/office/projects/area.service.js";

const owner: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const admin: AuthenticatedUser = { id: "admin-1", role: Role.ADMIN, username: "admin", name: "Admin", jobTitle: "Admin" };
const supervisor: AuthenticatedUser = { id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "Supervisor", jobTitle: "Supervisor" };
const project = { id: "project-1", status: ProjectStatus.BERJALAN, startDate: new Date("2026-01-01T00:00:00Z") };
const area = {
  id: "area-1", projectId: project.id, code: "A", name: "Area A", project,
  activeAssignment: null, createdAt: new Date(), updatedAt: new Date(),
};
const activeSupervisor = { id: "spv-2", role: Role.SUPERVISOR, isActive: true };
const activeSiteManager = { id: "sm-1", role: Role.SITE_MANAGER, isActive: true };
const createDto: CreateAreaDTO = {
  code: "B", name: "Area B", initialSiteManagerId: activeSiteManager.id, initialSupervisorId: activeSupervisor.id, startDate: "2026-02-01",
};

afterEach(() => vi.restoreAllMocks());

describe("AreaService uncovered branches", () => {
  it("checks project, supervisor, and assignment availability before area creation", async () => {
    const findProject = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(project as never);
    const findCode = vi.spyOn(AreaRepository, "findByCodeInProject").mockResolvedValue(false);
    const findUser = vi.spyOn(UserRepository, "findById").mockImplementation(async (id) =>
      id === activeSiteManager.id ? activeSiteManager as never : activeSupervisor as never,
    );
    const assignment = vi.spyOn(AreaRepository, "findSupervisorAssignmentAt").mockResolvedValue(null);
    const create = vi.spyOn(AreaRepository, "createWithInitialAssignment").mockResolvedValue(area as never);

    findProject.mockResolvedValueOnce(null as never);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    findProject.mockResolvedValueOnce({ ...project, status: ProjectStatus.SELESAI } as never);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    findCode.mockResolvedValueOnce(true);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "CONFLICT" });

    findUser.mockResolvedValueOnce({ ...activeSiteManager, isActive: false } as never);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "FORBIDDEN" });
    findUser.mockResolvedValueOnce({ ...activeSiteManager, role: Role.ADMIN } as never);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "FORBIDDEN" });

    findUser.mockResolvedValueOnce(activeSiteManager as never).mockResolvedValueOnce({ ...activeSupervisor, isActive: false } as never);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "SUPERVISOR_NOT_ACTIVE" });
    findUser.mockResolvedValueOnce(activeSiteManager as never).mockResolvedValueOnce({ ...activeSupervisor, role: Role.ADMIN } as never);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "SUPERVISOR_NOT_ACTIVE" });

    assignment.mockResolvedValueOnce({ areaId: "other-area" } as never);
    await expect(AreaService.createArea(admin, project.id, createDto)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(AreaService.createArea(owner, project.id, createDto)).resolves.toBe(area);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      projectId: project.id, siteManagerId: activeSiteManager.id, supervisorId: activeSupervisor.id, assignedById: owner.id,
    }));
    expect(findCode).toHaveBeenCalled();
  });

  it("updates area names and codes while enforcing existence, mutability, and uniqueness", async () => {
    const find = vi.spyOn(AreaRepository, "findById").mockResolvedValue(area as never);
    const findCode = vi.spyOn(AreaRepository, "findByCodeInProject").mockResolvedValue(false);
    const update = vi.spyOn(AreaRepository, "update").mockResolvedValue(area as never);

    await expect(AreaService.updateArea(supervisor, area.id, { name: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    find.mockResolvedValueOnce(null as never);
    await expect(AreaService.updateArea(admin, area.id, { name: "x" })).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce({ ...area, project: { status: ProjectStatus.SELESAI } } as never);
    await expect(AreaService.updateArea(admin, area.id, { name: "x" })).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });

    findCode.mockResolvedValueOnce(true);
    await expect(AreaService.updateArea(admin, area.id, { code: "B" })).rejects.toMatchObject({ code: "CONFLICT" });
    await AreaService.updateArea(admin, area.id, { code: "A", name: "Renamed" });
    expect(findCode).toHaveBeenCalledTimes(1);
    await AreaService.updateArea(owner, area.id, { code: "B" });
    expect(update).toHaveBeenLastCalledWith(area.id, { code: "B" });
  });

  it("handles missing, conflicting, and initial supervisor assignments and assignment history", async () => {
    const find = vi.spyOn(AreaRepository, "findById").mockResolvedValue(area as never);
    const findUser = vi.spyOn(UserRepository, "findById").mockResolvedValue(activeSupervisor as never);
    const assigned = vi.spyOn(AreaRepository, "findSupervisorAssignmentAt").mockResolvedValue(null);
    const replace = vi.spyOn(AreaRepository, "replaceSupervisorAssignment").mockResolvedValue({ id: "new-assignment" } as never);
    const history = vi.spyOn(AreaRepository, "findAssignmentHistory").mockResolvedValue([]);

    await expect(AreaService.assignSupervisor(supervisor, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    find.mockResolvedValueOnce(null as never);
    await expect(AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" }))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce({ ...area, project: { status: ProjectStatus.SELESAI } } as never);
    await expect(AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" }))
      .rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    findUser.mockResolvedValueOnce(null as never);
    await expect(AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" }))
      .rejects.toMatchObject({ code: "SUPERVISOR_NOT_ACTIVE" });
    assigned.mockResolvedValueOnce({ areaId: "other" } as never);
    await expect(AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" }))
      .rejects.toMatchObject({ code: "CONFLICT" });

    await AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" });
    expect(replace).toHaveBeenCalledWith(expect.objectContaining({ activeAssignmentId: undefined, previousEndDate: undefined }));

    find.mockResolvedValueOnce({ ...area, activeAssignment: { id: "old", supervisorId: "other-spv", startDate: new Date("2026-01-01T00:00:00Z") } } as never);
    await AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" });
    expect(replace).toHaveBeenLastCalledWith(expect.objectContaining({
      activeAssignmentId: "old", previousEndDate: new Date("2026-01-31T00:00:00Z"),
    }));

    find.mockResolvedValueOnce({ ...area, activeAssignment: { id: "old", supervisorId: "other-spv", startDate: new Date("2026-03-01T00:00:00Z") } } as never);
    await expect(AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" }))
      .rejects.toMatchObject({ code: "INVALID_ASSIGNMENT_DATE" });

    find.mockResolvedValueOnce({ ...area, activeAssignment: { id: "old", supervisorId: activeSupervisor.id, startDate: new Date("2026-01-01T00:00:00Z") } } as never);
    await expect(AreaService.assignSupervisor(admin, area.id, { supervisorId: activeSupervisor.id, effectiveStartDate: "2026-02-01" }))
      .rejects.toMatchObject({ code: "CONFLICT" });

    find.mockResolvedValueOnce(null as never);
    await expect(AreaService.getAssignmentHistory(admin, area.id)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce(area as never);
    await expect(AreaService.getAssignmentHistory(owner, area.id)).resolves.toEqual([]);
    expect(history).toHaveBeenCalledWith(area.id);
  });
});
