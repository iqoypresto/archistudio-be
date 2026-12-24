import { beforeEach, describe, expect, it, vi } from "vitest";
import { SiteManagerReportType } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(), assignmentFindMany: vi.fn(), reportFindUnique: vi.fn(), reportFindMany: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
    siteManagerAssignment: { findMany: mocks.assignmentFindMany },
    siteManagerReport: { findUnique: mocks.reportFindUnique, findMany: mocks.reportFindMany },
  },
}));

import { SiteManagerReportRepository } from "../src/shared/site-manager-reports/site-manager-report.repository.js";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

describe("SiteManagerReportRepository coverage", () => {
  it("loads scoped project options and obligations", async () => {
    mocks.queryRaw.mockResolvedValue([{ id: "project-1", code: "P1", name: "Project" }]);
    await expect(SiteManagerReportRepository.findProjects("manager-1")).resolves.toEqual([
      { id: "project-1", code: "P1", name: "Project" },
    ]);
    const obligations = [{ id: "assignment-1", area: { id: "area-1" } }];
    mocks.assignmentFindMany.mockResolvedValue(obligations);
    await expect(SiteManagerReportRepository.findObligations("manager-1", new Date("2026-12-07"), new Date("2026-11-30")))
      .resolves.toBe(obligations);
    expect(mocks.assignmentFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteManagerId: "manager-1" }),
      orderBy: { area: { code: "asc" } },
    }));
  });

  it("returns null for invisible reports and fetches visible detail with either scope", async () => {
    mocks.queryRaw.mockResolvedValueOnce([]);
    await expect(SiteManagerReportRepository.findById("report-1", "manager-1")).resolves.toBeNull();
    expect(mocks.reportFindUnique).not.toHaveBeenCalled();

    const detail = { id: "report-1", type: SiteManagerReportType.WEEKLY };
    mocks.queryRaw.mockResolvedValueOnce([{ id: "report-1" }]);
    mocks.reportFindUnique.mockResolvedValueOnce(detail);
    await expect(SiteManagerReportRepository.findById("report-1", "manager-1")).resolves.toBe(detail);

    mocks.queryRaw.mockResolvedValueOnce([{ id: "report-2" }]);
    mocks.reportFindUnique.mockResolvedValueOnce({ id: "report-2" });
    await expect(SiteManagerReportRepository.findById("report-2")).resolves.toEqual({ id: "report-2" });
    expect(mocks.reportFindUnique).toHaveBeenCalledTimes(2);
  });

  it("builds filtered pagination and restores requested SQL ID ordering", async () => {
    mocks.queryRaw.mockResolvedValueOnce([{ id: "first" }, { id: "second" }, { id: "missing" }])
      .mockResolvedValueOnce([{ total: 3n }]);
    const second = { id: "second", areaId: "area-1" };
    const first = { id: "first", areaId: "area-2" };
    mocks.reportFindMany.mockResolvedValue([second, first]);

    await expect(SiteManagerReportRepository.findMany("manager-1", 4, 2, {
      projectId: "project-1", areaId: "area-1", type: "WEEKLY", dateFrom: "2026-12-01", dateTo: "2026-12-31",
    })).resolves.toEqual([[first, second], 3]);
    expect(mocks.reportFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["first", "second", "missing"] } } }));

    mocks.queryRaw.mockResolvedValueOnce([{ id: "first" }]).mockResolvedValueOnce([]);
    mocks.reportFindMany.mockResolvedValueOnce([first]);
    await expect(SiteManagerReportRepository.findMany(undefined, 0, 10)).resolves.toEqual([[first], 0]);
  });

  it("returns an empty page with a numeric count and supports unfiltered reads", async () => {
    mocks.queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await expect(SiteManagerReportRepository.findMany(undefined, 0, 10)).resolves.toEqual([[], 0]);
    expect(mocks.reportFindMany).not.toHaveBeenCalled();

    mocks.queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 5n }]);
    await expect(SiteManagerReportRepository.findMany(undefined, 0, 10)).resolves.toEqual([[], 5]);
  });
});
