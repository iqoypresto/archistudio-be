import { REPORT_ID, authHeader, makeListRecord, makeDetailRecord } from "./helpers/office-report-pdf.fixture.js";
vi.mock("../src/core/pdf/pdf-artifact.service.js", () => ({
  cachedPdf: async (_source: unknown, filename: string, build: (signal: AbortSignal) => Promise<Buffer>) =>
    ({ filename, buffer: await build(AbortSignal.timeout(15_000)) }),
}));
import { Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { OfficeReportRepository } from "../src/workspaces/office/reports/office-report.repository.js";
import { sanitizeReportPdfFilename } from "../src/workspaces/office/pdf-export/single-report-pdf.service.js";
import { ReportArchiveService } from "../src/shared/reporting/report-archive.service.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
vi.mock("../src/core/http/rate-limit.repository.js", () => ({
  consumeRateLimitBucket: vi.fn().mockResolvedValue({ hits: 1, resetAt: new Date(Date.now() + 3_600_000) }),
}));

describe("Paket B — Office Unified Reports & Single Report PDF (E2E-11, E2E-12)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("[E2E-11] GET /office/reports mengembalikan daftar tunggal default pageSize=20 tanpa write-on-GET & tanpa tabCounts", async () => {
    const archiveSpy = vi.spyOn(ReportArchiveService, "process").mockResolvedValue(undefined);
    const findSpy = vi.spyOn(OfficeReportRepository, "findPaginated").mockResolvedValue([
      [makeListRecord()],
      1,
    ]);

    const res = await invokeApp<{
      success: boolean;
      data: Array<{ id: string; lateLabel: string | null }>;
      meta: { page: number; pageSize: number; totalItems: number };
      tabCounts?: unknown;
    }>(app, {
      method: "GET",
      path: "/api/v1/office/reports?view=archive&archiveState=active",
      headers: authHeader(Role.OWNER),
    });

    expect(res.status).toBe(200);
    expect(archiveSpy).not.toHaveBeenCalled();
    expect(res.body.tabCounts).toBeUndefined();
    expect(res.body.meta.pageSize).toBe(20);
    expect(res.body.data[0]?.lateLabel).toBe("Terlambat");
    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 20,
        skip: 0,
        orderBy: [{ reportDate: "desc" }, { id: "desc" }],
      }),
    );
  });

  it("[E2E-11] GET /office/reports/archive tetap kompatibel read-only dengan header Deprecation", async () => {
    const archiveSpy = vi.spyOn(ReportArchiveService, "process").mockResolvedValue(undefined);
    vi.spyOn(OfficeReportRepository, "findPaginated").mockResolvedValue([[makeListRecord()], 1]);

    const res = await invokeApp(app, {
      method: "GET",
      path: "/api/v1/office/reports/archive",
      headers: authHeader(Role.ADMIN),
    });

    expect(res.status).toBe(200);
    expect(res.headers.deprecation).toBe("true");
    expect(archiveSpy).not.toHaveBeenCalled();
  });

  it("[E2E-11] menolak dateFrom > dateTo (422) dan menolak role Field mengakses /office/reports (403)", async () => {
    const [badDate, supForbidden] = await Promise.all([
      invokeApp(app, {
        method: "GET",
        path: "/api/v1/office/reports?dateFrom=2026-12-10&dateTo=2026-12-01",
        headers: authHeader(Role.OWNER),
      }),
      invokeApp(app, {
        method: "GET",
        path: "/api/v1/office/reports",
        headers: authHeader(Role.SUPERVISOR),
      }),
    ]);

    expect(badDate.status).toBe(422);
    expect(supForbidden.status).toBe(403);
  });

  it("[E2E-12] GET /office/reports/:id/pdf menghasilkan PDF satu laporan dengan filename tersanitasi & Cache-Control private", async () => {
    vi.spyOn(OfficeReportRepository, "findDetailById").mockResolvedValue(makeDetailRecord());

    const res = await invokeApp(app, {
      method: "GET",
      path: `/api/v1/office/reports/${REPORT_ID}/pdf`,
      headers: authHeader(Role.ADMIN),
    });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.headers["content-disposition"]).toContain('filename="CLIENT26 - Area A - Laporan Harian - 1 Des 2026.pdf"');
    expect(res.rawBuffer.subarray(0, 4).toString("ascii")).toBe("%PDF");
  }, 20_000);

  it("[E2E-12] menolak ID tidak ditemukan (404), menolak role non-Office (403), dan sanitasi nama file aman", async () => {
    vi.spyOn(OfficeReportRepository, "findDetailById").mockResolvedValue(null);

    const [notFound, forbidden] = await Promise.all([
      invokeApp(app, {
        method: "GET",
        path: `/api/v1/office/reports/${REPORT_ID}/pdf`,
        headers: authHeader(Role.OWNER),
      }),
      invokeApp(app, {
        method: "GET",
        path: `/api/v1/office/reports/${REPORT_ID}/pdf`,
        headers: authHeader(Role.SITE_MANAGER),
      }),
    ]);

    expect(notFound.status).toBe(404);
    expect(forbidden.status).toBe(403);
    expect(sanitizeReportPdfFilename("LH/PROJ 01/A/../2026")).toBe("Laporan Harian - LH PROJ 01 A .. 2026.pdf");
  });
});
