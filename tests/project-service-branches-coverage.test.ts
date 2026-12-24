import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ProjectReadService } from "../src/shared/projects/project-read.service.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import type { CreateProjectDTO } from "../src/shared/projects/project.type.js";
import { ProjectService } from "../src/workspaces/office/projects/project.service.js";

const owner: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const admin: AuthenticatedUser = { id: "admin-1", role: Role.ADMIN, username: "admin", name: "Admin", jobTitle: "Admin" };
const supervisor: AuthenticatedUser = { id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "Supervisor", jobTitle: "Supervisor" };
const project = {
  id: "project-1", code: "P1", name: "Project", location: "Ubud", clientName: "Client",
  startDate: new Date("2026-01-01T00:00:00Z"), endDate: new Date("2026-12-31T00:00:00Z"),
  status: ProjectStatus.BERJALAN, timezone: "Asia/Jakarta", routineHolidays: [0, 6],
};

afterEach(() => vi.restoreAllMocks());

describe("ProjectService branch coverage", () => {
  it("filters document counts by role and leaves counts without document data intact", async () => {
    const find = vi.spyOn(ProjectReadService, "getProjectById").mockResolvedValue({ ...project, areas: [], _count: { areas: 2, documents: 5 } } as never);
    await expect(ProjectService.getProjectById(admin, project.id)).resolves.toMatchObject({ _count: { areas: 2 } });
    find.mockResolvedValueOnce({ ...project, areas: [], _count: { areas: 2 } } as never);
    await expect(ProjectService.getProjectById(supervisor, project.id)).resolves.toMatchObject({ _count: { areas: 2 } });
    find.mockResolvedValueOnce({ ...project, areas: [], _count: { areas: 2, documents: 5 } } as never);
    await expect(ProjectService.getProjectById(owner, project.id)).resolves.toMatchObject({ _count: { areas: 2, documents: 5 } });
  });

  it("rejects non-manager creation and handles date, code, and end-date branches", async () => {
    const findCode = vi.spyOn(ProjectRepository, "findByCode").mockResolvedValue(false);
    const create = vi.spyOn(ProjectRepository, "create").mockResolvedValue(project as never);
    const dto: CreateProjectDTO = { code: "P2", name: "Project", location: "Ubud", clientName: "Client", startDate: "2026-01-01", status: ProjectStatus.BERJALAN, timezone: "Asia/Jakarta", routineHolidays: [0] };
    await expect(ProjectService.createProject(supervisor, dto)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(ProjectService.createProject(admin, { ...dto, endDate: "2025-12-31" })).rejects.toMatchObject({ code: "INVALID_PROJECT_DATES" });
    await ProjectService.createProject(owner, { ...dto, endDate: "2026-12-31" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ endDate: new Date("2026-12-31T00:00:00Z") }));
    findCode.mockResolvedValueOnce(true);
    await expect(ProjectService.createProject(owner, dto)).rejects.toMatchObject({ code: "CONFLICT" });
    await ProjectService.createProject(admin, { ...dto, code: "P4" });
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ endDate: null }));
  });

  it("validates active updates, code conflicts, completion permissions, and field patches", async () => {
    const access = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(project as never);
    const update = vi.spyOn(ProjectRepository, "update").mockResolvedValue(project as never);
    const findCode = vi.spyOn(ProjectRepository, "findByCode").mockResolvedValue(false);
    await expect(ProjectService.updateProject(supervisor, project.id, { name: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    access.mockResolvedValueOnce(null);
    await expect(ProjectService.updateProject(admin, "missing", { name: "x" })).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    findCode.mockResolvedValueOnce(true);
    await expect(ProjectService.updateProject(admin, project.id, { code: "OTHER" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(ProjectService.updateProject(admin, project.id, { endDate: "2025-12-31" })).rejects.toMatchObject({ code: "INVALID_PROJECT_DATES" });
    await expect(ProjectService.updateProject(admin, project.id, { status: ProjectStatus.SELESAI })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await ProjectService.updateProject(admin, project.id, { code: "P3", name: "Renamed", location: "Denpasar", clientName: "New client", startDate: "2026-02-01", endDate: null, timezone: "Asia/Makassar", routineHolidays: [1], status: ProjectStatus.PERSIAPAN }, new Date("2026-02-02T00:00:00Z"));
    expect(update).toHaveBeenLastCalledWith(project.id, expect.objectContaining({ code: "P3", name: "Renamed", endDate: null, status: ProjectStatus.PERSIAPAN }));
    await ProjectService.updateProject(admin, project.id, { name: "Updated" });
    await ProjectService.updateProject(admin, project.id, { endDate: "2026-12-30" });
    access.mockResolvedValueOnce({ ...project, endDate: null } as never);
    await ProjectService.updateProject(admin, project.id, { endDate: null });
    await ProjectService.updateProject(owner, project.id, { status: ProjectStatus.SELESAI }, new Date("2026-12-30T00:00:00Z"));
    expect(update).toHaveBeenLastCalledWith(project.id, expect.objectContaining({ status: ProjectStatus.SELESAI, completedAt: new Date("2026-12-30T00:00:00Z") }));
  });

  it("restricts completed projects and only lets Owner reopen them without changing other fields", async () => {
    const completed = { ...project, status: ProjectStatus.SELESAI };
    const access = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(completed as never);
    const update = vi.spyOn(ProjectRepository, "update").mockResolvedValue(completed as never);
    await expect(ProjectService.updateProject(admin, project.id, { status: ProjectStatus.PERSIAPAN })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(ProjectService.updateProject(admin, project.id, { name: "Edit" })).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    await expect(ProjectService.updateProject(owner, project.id, { status: ProjectStatus.SELESAI })).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    await expect(ProjectService.updateProject(owner, project.id, { status: ProjectStatus.PERSIAPAN, name: "Changed" })).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    for (const changes of [
      { code: "different" },
      { location: "different" },
      { clientName: "different" },
      { startDate: "2026-02-01" },
      { endDate: "2026-11-30" },
      { timezone: "different" },
      { routineHolidays: [1] },
    ]) {
      await expect(ProjectService.updateProject(owner, project.id, { status: ProjectStatus.PERSIAPAN, ...changes }))
        .rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    }
    await ProjectService.updateProject(owner, project.id, { status: ProjectStatus.PERSIAPAN });
    await ProjectService.updateProject(owner, project.id, {
      status: ProjectStatus.PERSIAPAN,
      code: completed.code,
      name: completed.name,
      location: completed.location,
      clientName: completed.clientName,
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      timezone: completed.timezone,
      routineHolidays: [6, 0],
    });
    access.mockResolvedValueOnce({ ...completed, endDate: null } as never);
    await ProjectService.updateProject(owner, project.id, { status: ProjectStatus.PERSIAPAN, endDate: null });
    expect(update).toHaveBeenLastCalledWith(project.id, { status: ProjectStatus.PERSIAPAN, completedAt: null });
    access.mockResolvedValueOnce({ ...completed, routineHolidays: undefined } as never);
    await expect(ProjectService.updateProject(owner, project.id, { status: ProjectStatus.PERSIAPAN, routineHolidays: [0] }))
      .rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
  });
});
