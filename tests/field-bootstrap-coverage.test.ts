import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { prisma } from "../src/core/config/prisma.client.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { FieldBootstrapController } from "../src/shared/field-home/field-bootstrap.controller.js";
import { FieldBootstrapRepository } from "../src/shared/field-home/field-bootstrap.repository.js";
import { FieldBootstrapService } from "../src/shared/field-home/field-bootstrap.service.js";

const project = (id: string, status = "BERJALAN") => ({
  id, code: `P-${id}`, name: `Project ${id}`, status, timezone: "Asia/Jakarta",
});

function supervisorAssignment(id: string, projectId: string, status = "BERJALAN") {
  return {
    id: `assignment-${id}`, startDate: new Date("2026-12-01T00:00:00.000Z"), endDate: null,
    area: { id, code: `A-${id}`, name: `Area ${id}`, project: project(projectId, status) },
  };
}

afterEach(() => vi.restoreAllMocks());

describe("Field bootstrap coverage", () => {
  it("memetakan area supervisor, dan hanya memasukkan project berjalan secara unik ke finance", async () => {
    vi.spyOn(FieldBootstrapRepository, "findSupervisorAreas").mockResolvedValue([
      supervisorAssignment("1", "p1"), supervisorAssignment("2", "p1"),
      supervisorAssignment("3", "p2", "SELESAI"),
    ] as never);

    const result = await FieldBootstrapService.getForUser("spv-1", "SUPERVISOR");

    expect(result.role).toBe("SUPERVISOR");
    expect(result.areas.map((item) => [item.assignmentId, item.startsOn, item.endsOn])).toEqual([
      ["assignment-1", "2026-12-01", null], ["assignment-2", "2026-12-01", null],
      ["assignment-3", "2026-12-01", null],
    ]);
    expect(result.expenseAreas).toHaveLength(2);
    expect(result.expenseProjects).toEqual([project("p1")]);
    expect(result.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(Date.parse(result.generatedAt))).toBe(false);
  });

  it("memetakan Site Manager beserta supervisor aktif atau null", async () => {
    const assignments = [
      { ...supervisorAssignment("1", "p1"), area: { ...supervisorAssignment("1", "p1").area,
        assignments: [{ supervisor: { id: "spv-1", name: "Rani" } }] } },
      { ...supervisorAssignment("2", "p1"), area: { ...supervisorAssignment("2", "p1").area, assignments: [] } },
    ];
    vi.spyOn(FieldBootstrapRepository, "findSiteManagerAreas").mockResolvedValue(assignments as never);

    const result = await FieldBootstrapService.getForUser("sm-1", "SITE_MANAGER");

    expect(result.areas.map((item) => item.supervisor)).toEqual([
      { id: "spv-1", name: "Rani" }, null,
    ]);
    expect(result.expenseProjects).toHaveLength(1);
  });

  it("menolak role yang tidak didukung", async () => {
    await expect(FieldBootstrapService.getForUser("user-1", "ADMIN"))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("controller menolak request tanpa user", async () => {
    await expect(FieldBootstrapController.get({ user: undefined } as unknown as Request, {} as Response))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
  });

  it("controller mengirim bootstrap untuk user yang sudah terautentikasi", async () => {
    const result = { role: "SUPERVISOR", areas: [], expenseAreas: [], expenseProjects: [], generatedAt: "now" };
    vi.spyOn(FieldBootstrapService, "getForUser").mockResolvedValue(result as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue({} as Response);
    const res = {} as Response;

    await FieldBootstrapController.get({ user: { id: "spv-1", role: "SUPERVISOR" } } as unknown as Request, res);

    expect(ok).toHaveBeenCalledWith(res, "Data lapangan berhasil diambil.", result);
  });

  it("repository menerapkan scope penugasan supervisor aktif dan ordering area", async () => {
    const findMany = vi.spyOn(prisma.areaAssignment, "findMany").mockResolvedValue([] as never);
    const asOf = new Date("2026-12-21T00:00:00.000Z");

    await FieldBootstrapRepository.findSupervisorAreas("spv-1", asOf);

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ supervisorId: "spv-1", startDate: { lte: asOf } }),
      orderBy: { area: { code: "asc" } },
    }));
  });

  it("repository meminta supervisor aktif pada scope Site Manager", async () => {
    const findMany = vi.spyOn(prisma.siteManagerAssignment, "findMany").mockResolvedValue([] as never);
    const asOf = new Date("2026-12-21T00:00:00.000Z");

    await FieldBootstrapRepository.findSiteManagerAreas("sm-1", asOf);

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteManagerId: "sm-1", startDate: { lte: asOf } }),
      orderBy: { area: { code: "asc" } },
    }));
  });
});
