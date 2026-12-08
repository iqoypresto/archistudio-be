import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { ReportArchiveService } from "../src/shared/reporting/report-archive.service.js";
import { ReportRepository } from "../src/shared/reporting/report.repository.js";
import { REPORT_DETAIL_INCLUDE } from "../src/shared/reporting/report.prisma.js";
import { FileRepository } from "../src/shared/files/file.repository.js";
import { DashboardRepository } from "../src/workspaces/office/dashboard/dashboard.repository.js";
import { fetchProjectAndAreas } from "../src/workspaces/office/pdf-export/pdf-export.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  project: { findMany: vi.fn(), findFirst: vi.fn() },
  area: { findFirst: vi.fn() },
  dailyReport: { updateMany: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
  storedFile: { findUnique: vi.fn() },
} }));

describe("BR-25 — kondisi atomik dan pembaca data historis", () => {
  afterEach(() => vi.resetAllMocks());

  it("proses arsip eksplisit memakai satu batas WIB tanpa query timezone", async () => {
    vi.mocked(prisma.dailyReport.updateMany).mockResolvedValue({ count: 0 });
    const now = new Date("2026-11-16T16:00:00Z");
    const scope = { areaId: "area-a" };
    await ReportArchiveService.process(scope, now);
    expect(prisma.project.findMany).not.toHaveBeenCalled();
    expect(prisma.dailyReport.updateMany).toHaveBeenCalledExactlyOnceWith({ where: { AND: [scope, {
      status: "SUBMITTED", archivedAt: null, reportDate: { lt: new Date("2026-11-16") },
    }] }, data: { archivedAt: now } });
  });

  it("detail/foto, kewajiban laporan, rekap, dan PDF tidak menyembunyikan arsip", async () => {
    await ReportRepository.findReportDetailById("historical");
    await FileRepository.findById("historical");
    for (const [args] of vi.mocked(prisma.dailyReport.findFirst).mock.calls) {
      expect(args?.where).not.toHaveProperty("archivedAt");
    }
    const fileQuery = JSON.stringify(vi.mocked(prisma.storedFile.findUnique).mock.calls[0]?.[0]);
    expect(fileQuery).not.toContain("archivedAt");
    await ReportRepository.findAreaContextForSubmit("area-a");
    const context = vi.mocked(prisma.area.findFirst).mock.calls[0]?.[0];
    expect(context?.select?.reports).not.toHaveProperty("where.archivedAt");
    expect(REPORT_DETAIL_INCLUDE.area.select.reports.where).toEqual({ status: "SUBMITTED" });
    await DashboardRepository.findSubmittedReportsForLateness({});
    expect(vi.mocked(prisma.dailyReport.findMany).mock.calls[0]?.[0]?.where).not.toHaveProperty("archivedAt");
    await fetchProjectAndAreas("project-a", new Date("2026-11-16"));
    expect(vi.mocked(prisma.project.findFirst).mock.calls[0]?.[0]).toMatchObject({
      select: { areas: { select: { assignments: expect.any(Object), reports: {
        where: { reportDate: new Date("2026-11-16"), status: "SUBMITTED" },
      } } } },
    });
    const pdfQuery = JSON.stringify(vi.mocked(prisma.project.findFirst).mock.calls[0]?.[0]);
    expect(pdfQuery).not.toContain("archivedAt");
  });
});
