import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { AreaRepository } from "../src/shared/projects/area.repository.js";
import { AreaSiteManagerRepository } from "../src/shared/projects/area-site-manager.repository.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { DriveStorageJobRepository } from "../src/shared/storage/drive-storage-job.repository.js";

const date = new Date("2030-01-03T00:00:00.000Z");
const areaRow = {
  id: "area-1", projectId: "project-1", code: "A-1", name: "Struktur", createdAt: date, updatedAt: date,
  assignments: [], siteManagerAssignments: [],
};

function setTransaction(tx: object) {
  vi.spyOn(prisma, "$transaction").mockImplementation((async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) as never);
}

afterEach(() => vi.restoreAllMocks());

describe("Area, Site Manager, and Project write repositories", () => {
  it("creates an area and initial assignment in one transaction and formats updates", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      areaAssignment: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: "assignment-1" }) },
      siteManagerAssignment: { create: vi.fn().mockResolvedValue({ id: "sm-assignment-1", siteManagerId: "sm-1" }) },
      area: { create: vi.fn().mockResolvedValue({ ...areaRow, assignments: undefined }) },
    };
    setTransaction(tx);
    await expect(AreaRepository.createWithInitialAssignment({
      projectId: "project-1", code: "A-1", name: "Struktur", siteManagerId: "sm-1", supervisorId: "spv-1", startDate: date, assignedById: "owner-1",
    })).resolves.toMatchObject({
      id: "area-1", activeAssignment: { id: "assignment-1" }, activeSiteManagerAssignment: { id: "sm-assignment-1" },
    });
    expect(tx.areaAssignment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ areaId: "area-1", endDate: null }) }));
    expect(tx.siteManagerAssignment.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ areaId: "area-1", siteManagerId: "sm-1", endDate: null }) }));

    const update = vi.spyOn(prisma.area, "update").mockResolvedValue(areaRow as never);
    await expect(AreaRepository.update("area-1", { name: "Area baru" })).resolves.toMatchObject({
      id: "area-1", activeAssignment: null, activeSiteManagerAssignment: null,
    });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "area-1" }, data: { name: "Area baru" } }));
  });

  it("replaces an active supervisor assignment and skips old-assignment update when absent", async () => {
    const oldAssignmentTx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      areaAssignment: {
        findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "assignment-old" }),
        update: vi.fn().mockResolvedValue({}), create: vi.fn().mockResolvedValue({ id: "assignment-new" }),
      },
    };
    setTransaction(oldAssignmentTx);
    await AreaRepository.replaceSupervisorAssignment({
      areaId: "area-1", activeAssignmentId: "assignment-old", previousEndDate: new Date("2030-01-02T00:00:00Z"),
      newSupervisorId: "spv-2", effectiveStartDate: date, assignedById: "owner-1",
    });
    expect(oldAssignmentTx.areaAssignment.update).toHaveBeenCalledWith({
      where: { id: "assignment-old" }, data: { endDate: new Date("2030-01-02T00:00:00Z") },
    });
    expect(oldAssignmentTx.areaAssignment.create).toHaveBeenCalledOnce();

    const initialTx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      areaAssignment: {
        findFirst: vi.fn().mockResolvedValue(null), update: vi.fn(), create: vi.fn().mockResolvedValue({ id: "first" }),
      },
    };
    setTransaction(initialTx);
    await AreaRepository.replaceSupervisorAssignment({ areaId: "area-1", newSupervisorId: "spv-2", effectiveStartDate: date, assignedById: "owner-1" });
    expect(initialTx.areaAssignment.update).not.toHaveBeenCalled();
  });

  it("replaces an active Site Manager transactionally and rejects stale assignment state", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      siteManagerAssignment: {
        findFirst: vi.fn().mockResolvedValue({ id: "sm-assignment-1" }),
        update: vi.fn().mockResolvedValue({}), create: vi.fn().mockResolvedValue({ id: "sm-assignment-2" }),
      },
    };
    setTransaction(tx);
    await AreaSiteManagerRepository.replaceAssignment({
      areaId: "area-1", currentId: "sm-assignment-1", endDate: new Date("2030-01-02T00:00:00Z"),
      siteManagerId: "sm-2", startDate: date, assignedById: "owner-1",
    });
    expect(tx.siteManagerAssignment.update).toHaveBeenCalledOnce();
    expect(tx.siteManagerAssignment.create).toHaveBeenCalledOnce();

    tx.siteManagerAssignment.findFirst.mockResolvedValueOnce({ id: "different" });
    await expect(AreaSiteManagerRepository.replaceAssignment({
      areaId: "area-1", currentId: "sm-assignment-1", siteManagerId: "sm-3", startDate: date, assignedById: "owner-1",
    })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("finds project codes with or without an excluded id", async () => {
    const count = vi.spyOn(prisma.project, "count").mockResolvedValueOnce(0 as never).mockResolvedValueOnce(2 as never);
    await expect(ProjectRepository.findByCode("VLA01")).resolves.toBe(false);
    await expect(ProjectRepository.findByCode("VLA01", "project-1")).resolves.toBe(true);
    expect(count).toHaveBeenNthCalledWith(1, { where: { code: "VLA01", deletedAt: null } });
    expect(count).toHaveBeenNthCalledWith(2, { where: { code: "VLA01", deletedAt: null, id: { not: "project-1" } } });
  });

  it("enqueues storage setup for project code changes but not location changes", async () => {
    const tx = { project: { update: vi.fn().mockResolvedValue({ id: "project-1" }) } };
    setTransaction(tx);
    const enqueue = vi.spyOn(DriveStorageJobRepository, "enqueue").mockResolvedValue(1);
    await ProjectRepository.update("project-1", { code: "NEW-CODE" });
    await ProjectRepository.update("project-1", { location: "Seminyak" });
    expect(enqueue).toHaveBeenCalledOnce();
    expect(enqueue).toHaveBeenCalledWith(tx, "project-1");
  });
});
