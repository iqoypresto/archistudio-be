import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectStatus } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { AreaReadRepository } from "../src/shared/projects/area-read.repository.js";
import { ProjectReadRepository } from "../src/shared/projects/project-read.repository.js";

const rawArea = {
  id: "area-1", projectId: "project-1", code: "A-1", name: "Struktur",
  createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z"),
  assignments: [], siteManagerAssignments: [],
};
const projectParams = { skip: 0, take: 10, sortBy: "code" as const, sortOrder: "asc" as const };

afterEach(() => vi.restoreAllMocks());

describe("Project and area read repository coverage", () => {
  it("builds office and Site Manager project list queries with search, status, ordering, and area count", async () => {
    const find = vi.spyOn(prisma.project, "findMany").mockResolvedValue([] as never);
    vi.spyOn(prisma.project, "count").mockResolvedValue(0 as never);
    await ProjectReadRepository.findManyAndCount({ ...projectParams, search: "Villa", status: ProjectStatus.BERJALAN });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({
      orderBy: { code: "asc" },
      where: expect.objectContaining({ deletedAt: null, AND: expect.arrayContaining([
        { status: ProjectStatus.BERJALAN },
        { OR: [{ name: { contains: "Villa", mode: "insensitive" } }, { code: { contains: "Villa", mode: "insensitive" } },
          { location: { contains: "Villa", mode: "insensitive" } }, { clientName: { contains: "Villa", mode: "insensitive" } }] },
      ]) }),
    }));
    await ProjectReadRepository.findManyAndCount({ ...projectParams, siteManagerUserId: "sm-1" });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({
      select: expect.objectContaining({ _count: { select: { areas: { where: expect.objectContaining({ siteManagerAssignments: expect.any(Object) }) } } } }),
    }));
  });

  it("counts all project statuses and returns zeroes when there are no rows", async () => {
    const groupBy = vi.spyOn(prisma.project, "groupBy").mockResolvedValue([
      { status: ProjectStatus.PERSIAPAN, _count: { _all: 2 } },
      { status: ProjectStatus.BERJALAN, _count: { _all: 3 } },
      { status: ProjectStatus.SELESAI, _count: { _all: 4 } },
    ] as never);
    await expect(ProjectReadRepository.countByStatus()).resolves.toEqual({ all: 9, PERSIAPAN: 2, BERJALAN: 3, SELESAI: 4 });
    groupBy.mockResolvedValue([] as never);
    await expect(ProjectReadRepository.countByStatus()).resolves.toEqual({ all: 0, PERSIAPAN: 0, BERJALAN: 0, SELESAI: 0 });
  });

  it("uses a complete project lookup for Office and active non-completed scope for field users", async () => {
    const find = vi.spyOn(prisma.project, "findFirst").mockResolvedValue(null as never);
    await ProjectReadRepository.findAccessMeta("project-1");
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: "project-1", deletedAt: null } }));
    await ProjectReadRepository.findById("project-1", "spv-1");
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({
      id: "project-1", status: { not: ProjectStatus.SELESAI }, areas: { some: expect.objectContaining({ assignments: expect.any(Object) }) },
    }) }));
    await ProjectReadRepository.findById("project-1", undefined, "sm-1");
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({
      areas: { some: expect.objectContaining({ siteManagerAssignments: expect.any(Object) }) },
    }) }));
  });

  it("applies active assignment predicates and formats managed/project area results", async () => {
    const find = vi.spyOn(prisma.area, "findMany").mockResolvedValue([rawArea] as never);
    const asOf = new Date("2026-12-21T00:00:00Z");
    await expect(AreaReadRepository.findManyManagedBySiteManager("project-1", "sm-1", asOf)).resolves.toMatchObject([
      { id: "area-1", activeAssignment: null, activeSiteManagerAssignment: null },
    ]);
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteManagerAssignments: { some: expect.objectContaining({ siteManagerId: "sm-1", startDate: { lte: asOf } }) } }),
    }));
    await AreaReadRepository.findManyByProjectId("project-1", "spv-1", asOf);
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ assignments: { some: expect.objectContaining({ supervisorId: "spv-1" }) } }),
    }));
    await AreaReadRepository.findManyByProjectId("project-1", undefined, asOf);
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { projectId: "project-1", deletedAt: null } }));
  });

  it("covers area lookup, supervisor assignment exclusion, code existence, and history", async () => {
    const findArea = vi.spyOn(prisma.area, "findFirst").mockResolvedValueOnce(null as never).mockResolvedValueOnce(rawArea as never);
    await expect(AreaReadRepository.findById("missing")).resolves.toBeNull();
    await expect(AreaReadRepository.findById("area-1")).resolves.toMatchObject({ id: "area-1" });
    expect(findArea).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { id: "missing", deletedAt: null } }));

    const assignment = vi.spyOn(prisma.areaAssignment, "findFirst").mockResolvedValue(null as never);
    const asOf = new Date("2026-12-21T00:00:00Z");
    await AreaReadRepository.findSupervisorAssignmentAt("spv-1", asOf);
    await AreaReadRepository.findSupervisorAssignmentAt("spv-1", asOf, "area-current");
    expect(assignment).toHaveBeenLastCalledWith(expect.objectContaining({
      where: {
        supervisorId: "spv-1",
        areaId: { not: "area-current" },
        area: { deletedAt: null, project: { deletedAt: null, status: { not: "SELESAI" } } },
        OR: [{ endDate: null }, { endDate: { gte: asOf } }],
      },
    }));

    const count = vi.spyOn(prisma.area, "count").mockResolvedValueOnce(0 as never).mockResolvedValueOnce(1 as never);
    await expect(AreaReadRepository.findByCodeInProject("project-1", "A-1")).resolves.toBe(false);
    await expect(AreaReadRepository.findByCodeInProject("project-1", "A-1", "area-1")).resolves.toBe(true);
    expect(count).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { not: "area-1" } }) }));

    const history = vi.spyOn(prisma.areaAssignment, "findMany").mockResolvedValue([] as never);
    await expect(AreaReadRepository.findAssignmentHistory("area-1")).resolves.toEqual([]);
    expect(history).toHaveBeenCalledWith(expect.objectContaining({ where: { areaId: "area-1" }, orderBy: { startDate: "desc" } }));
  });
});
