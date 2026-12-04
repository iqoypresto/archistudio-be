import { ProjectStatus, ReportStatus, ReportType, Role, StoragePurpose, StorageTargetType, StoredFileStatus, WeatherType } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { OfficeReportRepository } from "../src/features/office-report/office-report.repository.js";
import { sanitizeReportPdfFilename } from "../src/features/pdf-export/single-report-pdf.service.js";
import { ReportArchiveService } from "../src/features/report/report-archive.service.js";
import { signAccessToken } from "../src/utils/auth/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/configs/prisma-client.config.js", () => ({ prisma: {} }));
vi.mock("../src/utils/rate-limit/rate-limit.repository.js", () => ({
  consumeRateLimitBucket: vi.fn().mockResolvedValue({ hits: 1, resetAt: new Date(Date.now() + 3_600_000) }),
}));

const REPORT_ID = "44444444-4444-4444-8444-444444444444";
const AREA_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-12-01T08:00:00.000Z");

function authHeader(role: Role, sub = "user-1") {
  return {
    Authorization: `Bearer ${signAccessToken({
      sid: "b".repeat(64),
      sub,
      role,
      username: role.toLowerCase(),
      name: role,
      jobTitle: role,
    })}`,
  };
}

function makeListRecord(overrides?: Partial<{ archivedAt: Date | null; openRevisions: number }>) {
  return {
    id: REPORT_ID,
    reportNumber: "LH/CLIENT26/A/20261201",
    reportDate: new Date("2026-12-01T00:00:00.000Z"),
    reportType: ReportType.WORK,
    status: ReportStatus.SUBMITTED,
    isLate: true,
    isRevised: true,
    submittedAt: now,
    archivedAt: overrides?.archivedAt ?? new Date("2026-12-02T00:00:00.000Z"),
    signedByName: "Budi Supervisor",
    signedByTitle: "Supervisor",
    area: {
      id: AREA_ID,
      code: "A",
      name: "Struktur",
      project: {
        id: PROJECT_ID,
        code: "CLIENT26",
        name: "Renovasi Kantor",
        timezone: "Asia/Jakarta",
        status: ProjectStatus.BERJALAN,
        archivedAt: null,
      },
    },
    supervisor: { id: "sup-1", name: "Budi Supervisor", jobTitle: "Supervisor", role: Role.SUPERVISOR },
    _count: { photos: 2, revisionRequests: overrides?.openRevisions ?? 1 },
  };
}

function makeDetailRecord() {
  return {
    id: REPORT_ID,
    reportNumber: "LH/CLIENT26/A/20261201",
    areaId: AREA_ID,
    supervisorId: "sup-1",
    reportDate: new Date("2026-12-01T00:00:00.000Z"),
    reportType: ReportType.WORK,
    status: ReportStatus.SUBMITTED,
    progressText: "Pemasangan rangka plafon lantai 2 selesai 80%.",
    obstaclesText: "Tidak ada kendala berarti.",
    tomorrowPlanText: "Lanjut penutupan gypsum.",
    weather: WeatherType.CERAH,
    workerCount: 7,
    noWorkReason: null,
    locationText: "Lantai 2 Sayap Barat",
    submittedAt: now,
    isLate: false,
    signedByName: "Budi Supervisor",
    signedByTitle: "Supervisor",
    isRevised: true,
    revisionNo: 1,
    revisedAt: now,
    revisedById: "owner-1",
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    area: {
      id: AREA_ID,
      code: "A",
      name: "Struktur",
      deletedAt: null,
      project: {
        id: PROJECT_ID,
        code: "CLIENT26",
        name: "Renovasi Kantor",
        location: "Jakarta Selatan",
        clientName: "PT Klien",
        timezone: "Asia/Jakarta",
        status: ProjectStatus.BERJALAN,
        archivedAt: null,
        deletedAt: null,
      },
    },
    supervisor: { id: "sup-1", name: "Budi Supervisor", jobTitle: "Supervisor", role: Role.SUPERVISOR },
    photos: [] as Array<{
      id: string;
      reportId: string;
      storedFileId: string;
      caption: string | null;
      sortOrder: number;
      takenAt: Date | null;
      createdAt: Date;
      storedFile: {
        id: string;
        driveFileId: string | null;
        driveFolderId: string;
        purpose: StoragePurpose;
        targetType: StorageTargetType;
        targetId: string;
        targetQualifier: string | null;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        status: StoredFileStatus;
        uploadedById: string;
        uploadedAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
      };
    }>,
    revisions: [],
    revisionRequests: [],
  };
}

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
      data: Array<{ id: string; hasOpenRevisionRequest: boolean; lateLabel: string | null }>;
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
    expect(res.body.data[0]?.hasOpenRevisionRequest).toBe(true);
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
    expect(res.headers["content-disposition"]).toContain('filename="LH-CLIENT26-A-20261201.pdf"');
    expect(res.rawBuffer.subarray(0, 4).toString("ascii")).toBe("%PDF");
  });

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
    expect(sanitizeReportPdfFilename("LH/PROJ 01/A/../2026")).toBe("LH-PROJ-01-A-..-2026.pdf");
  });
});
