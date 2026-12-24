import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { assignmentSummarySql, ReportSummaryRepository } from "../src/shared/reporting/report-summary.repository.js";
import { ReportRepository } from "../src/shared/reporting/report.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  $queryRaw: vi.fn(),
  area: { findFirst: vi.fn() },
  dailyReport: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
} }));

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("ReportSummaryRepository and assignmentSummarySql", () => {
  it("builds assignment-scoped obligations in the WIB business date window", () => {
    const now = new Date("2026-12-22T10:30:00.000Z");
    const query = assignmentSummarySql("spv-1", now) as unknown as { sql: string; values: unknown[] };

    expect(query.sql).toContain("generate_series");
    expect(query.sql).toContain("aa.supervisor_id =");
    expect(query.sql).toContain("aa.end_date IS NULL");
    expect(query.sql).toContain("a.deleted_at IS NULL");
    expect(query.sql).toContain("p.status <> 'SELESAI'");
    expect(query.sql).toContain('AS "onTime"');
    expect(query.sql).toContain("AS missing");
    expect(query.values).toContain("spv-1");
    expect(query.values).toContain("2026-12-22");
  });

  it("returns aggregated counts and supplies zero defaults for an empty query", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ onTime: 8, late: 2, missing: 4 }] as never)
      .mockResolvedValueOnce([] as never);

    await expect(ReportSummaryRepository.assignmentCounts("spv-1", new Date("2026-12-22T10:30:00.000Z")))
      .resolves.toEqual({ onTime: 8, late: 2, missing: 4 });
    await expect(ReportSummaryRepository.assignmentCounts("spv-1", new Date("2026-12-22T10:30:00.000Z")))
      .resolves.toEqual({ onTime: 0, late: 0, missing: 0 });
  });
});

describe("ReportRepository read boundaries", () => {
  it("applies supervisor scope to report details when requested", async () => {
    const detail = { id: "report-1" };
    vi.mocked(prisma.dailyReport.findFirst).mockResolvedValue(detail as never);

    await expect(ReportRepository.findReportDetailById("report-1", "spv-1")).resolves.toBe(detail);
    expect(prisma.dailyReport.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "report-1", supervisorId: "spv-1", area: { deletedAt: null, project: { deletedAt: null } } },
      include: expect.any(Object),
    }));
  });

  it("returns rows and counts with optional Office tab counts", async () => {
    const rows = [{ id: "report-1" }];
    vi.mocked(prisma.dailyReport.findMany).mockResolvedValue(rows as never);
    vi.mocked(prisma.dailyReport.count).mockResolvedValue(6);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ active_count: "4", archived_count: "2" }] as never);

    await expect(ReportRepository.findReportsPaginated({
      where: { areaId: "area-1" }, skip: 10, take: 5, orderBy: { reportDate: "desc" }, includeTabCounts: true,
    })).resolves.toEqual([rows, 6, { active: 4, archived: 2 }]);
    expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { areaId: "area-1" }, skip: 10, take: 5,
      orderBy: [{ reportDate: "desc" }, { id: "desc" }], select: expect.any(Object),
    }));
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
  });

  it("skips Office tab counts for callers that do not request them", async () => {
    vi.mocked(prisma.dailyReport.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.dailyReport.count).mockResolvedValue(0);

    await expect(ReportRepository.findReportsPaginated({
      where: {}, skip: 0, take: 10, orderBy: { createdAt: "desc" },
    })).resolves.toEqual([[], 0]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("loads submit context for the requested supervisor and derives the next required date", async () => {
    vi.mocked(prisma.area.findFirst).mockResolvedValue({ id: "area-1" } as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ date: "2026-12-22" }] as never);

    await expect(ReportRepository.findAreaContextForSubmit("area-1", "2026-12-22", "spv-1"))
      .resolves.toMatchObject({ id: "area-1", nextRequiredReportDate: "2026-12-22" });
    expect(prisma.area.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "area-1", deletedAt: null, project: { deletedAt: null } },
      select: expect.objectContaining({
        assignments: expect.objectContaining({ where: { supervisorId: "spv-1" } }),
        reports: expect.objectContaining({ where: { reportDate: new Date("2026-12-22T00:00:00.000Z") } }),
      }),
    }));
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
  });
});
