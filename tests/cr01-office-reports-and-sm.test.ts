import { ProjectStatus, ReportStatus, ReportType, Role, SiteManagerReportType } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/configs/prisma-client.config.js";
import { buildOfficeReportsWhere } from "../src/features/office-report/office-report.helper.js";
import { OfficeReportRepository } from "../src/features/office-report/office-report.repository.js";
import {
  buildOfficeReportsPriorityOrderSql,
  buildOfficeReportsWhereSql,
} from "../src/features/office-report/office-report-sql.helper.js";
import { OfficeReportValidation } from "../src/features/office-report/office-report.validation.js";
import { SiteManagerReportRepository } from "../src/features/site-manager-report/site-manager-report.repository.js";
import {
  buildSiteManagerReportOrderSql,
  buildSiteManagerReportWhereSql,
} from "../src/features/site-manager-report/site-manager-report-sql.helper.js";
import { signAccessToken } from "../src/utils/auth/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/configs/prisma-client.config.js", () => ({
  prisma: {
    $queryRaw: vi.fn(),
    dailyReport: { findMany: vi.fn() },
    siteManagerReport: { findMany: vi.fn() },
  },
}));

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const AREA_ID = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-12-03T08:00:00.000Z");

function authHeader(role: Role, sub = "user-cr01") {
  return {
    Authorization: `Bearer ${signAccessToken({
      sid: "c".repeat(64), sub, role, username: role.toLowerCase(), name: role, jobTitle: role,
    })}`,
  };
}

function makeOfficeReportRow(id: string, openRevisions: number, isLate: boolean) {
  return {
    id, reportNumber: `LH/PRJ/A/${id}`, reportDate: new Date("2026-12-01T00:00:00.000Z"),
    reportType: ReportType.WORK, status: ReportStatus.SUBMITTED, isLate, isRevised: false,
    submittedAt: now, archivedAt: null, signedByName: "Budi", signedByTitle: "Supervisor",
    area: {
      id: AREA_ID, code: "A", name: "Struktur",
      project: { id: PROJECT_ID, code: "PRJ", name: "Villa", timezone: "Asia/Jakarta", status: ProjectStatus.BERJALAN, archivedAt: null },
    },
    supervisor: { id: "sup-1", name: "Budi", jobTitle: "Supervisor", role: Role.SUPERVISOR },
    _count: { photos: 1, revisionRequests: openRevisions },
  };
}

describe("CR-01 — Office Daily Reports (statusFilter & prioritas Perlu Revisi)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("menerima statusFilter valid, menolak nilai invalid (422), dan menyusun SQL prioritas revisi terbuka di atas", async () => {
    const findSpy = vi.spyOn(OfficeReportRepository, "findPaginated").mockResolvedValue([[], 0]);
    for (const statusFilter of ["ALL", "REVISION_REQUESTED", "LATE", "ON_TIME"] as const) {
      const res = await invokeApp(app, {
        method: "GET",
        path: `/api/v1/office/reports?statusFilter=${statusFilter}&sortBy=submittedAt&sortOrder=asc`,
        headers: authHeader(Role.OWNER),
      });
      expect(res.status).toBe(200);
    }
    expect(findSpy).toHaveBeenCalledTimes(4);

    const invalid = await invokeApp(app, {
      method: "GET",
      path: "/api/v1/office/reports?statusFilter=UNKNOWN",
      headers: authHeader(Role.ADMIN),
    });
    expect(invalid.status).toBe(422);

    const parsedRev = OfficeReportValidation.QUERY.list.parse({ statusFilter: "REVISION_REQUESTED" });
    expect(buildOfficeReportsWhere(parsedRev).revisionRequests).toEqual({ some: { status: "OPEN" } });
    expect(buildOfficeReportsWhereSql(parsedRev).sql).toContain("daily_report_revision_requests");

    const parsedLate = OfficeReportValidation.QUERY.list.parse({ statusFilter: "LATE" });
    expect(buildOfficeReportsWhere(parsedLate).isLate).toBe(true);
    expect(buildOfficeReportsWhereSql(parsedLate).sql).toContain("dr.is_late = true");

    const parsedOnTime = OfficeReportValidation.QUERY.list.parse({ statusFilter: "ON_TIME" });
    expect(buildOfficeReportsWhere(parsedOnTime).isLate).toBe(false);
    expect(buildOfficeReportsWhereSql(parsedOnTime).sql).toContain("dr.is_late = false");

    const orderSql = buildOfficeReportsPriorityOrderSql("submittedAt", "asc").sql;
    expect(orderSql).toContain("CASE WHEN EXISTS");
    expect(orderSql).toContain("rr.status = 'OPEN'");
    expect(orderSql).toContain("dr.submitted_at ASC, dr.id ASC");
  });

  it("OfficeReportRepository.findPaginated menjaga urutan prioritas SQL dan totalItems akurat saat hidrasi", async () => {
    const rowRev = makeOfficeReportRow("rep-rev", 1, false);
    const rowNorm = makeOfficeReportRow("rep-norm", 0, true);
    vi.mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([{ id: "rep-rev" }, { id: "rep-norm" }])
      .mockResolvedValueOnce([{ total: 12n }]);
    vi.mocked(prisma.dailyReport.findMany).mockResolvedValueOnce([rowNorm, rowRev] as never);

    const query = OfficeReportValidation.QUERY.list.parse({ page: 2, pageSize: 2, sortBy: "reportDate", sortOrder: "desc" });
    const [rows, total] = await OfficeReportRepository.findPaginated({
      where: buildOfficeReportsWhere(query),
      query,
      skip: 2,
      take: 2,
      orderBy: [{ reportDate: "desc" }, { id: "desc" }],
    });

    expect(total).toBe(12);
    expect(rows.map((r) => r.id)).toEqual(["rep-rev", "rep-norm"]);
  });
});

describe("CR-01 — Site Manager Reports (filter, search, sortOrder & kompatibilitas /field/*)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("meneruskan seluruh query filter Office ke repository dan menyusun SQL Asia/Jakarta tanpa pin URGENT", async () => {
    const repoSpy = vi.spyOn(SiteManagerReportRepository, "findMany").mockResolvedValue([[], 0]);
    const res = await invokeApp(app, {
      method: "GET",
      path: `/api/v1/office/site-manager/reports?search=%20besi%20&projectId=${PROJECT_ID}&areaId=${AREA_ID}&type=URGENT&dateFrom=2026-12-01&dateTo=2026-12-04&sortOrder=asc&page=2&pageSize=10`,
      headers: authHeader(Role.OWNER),
    });

    expect(res.status).toBe(200);
    expect(repoSpy).toHaveBeenCalledWith(
      {
        userId: undefined,
        search: "besi",
        projectId: PROJECT_ID,
        areaId: AREA_ID,
        type: SiteManagerReportType.URGENT,
        dateFrom: "2026-12-01",
        dateTo: "2026-12-04",
        sortOrder: "asc",
      },
      10,
      10,
    );

    const whereSql = buildSiteManagerReportWhereSql({
      search: "besi", projectId: PROJECT_ID, areaId: AREA_ID,
      type: SiteManagerReportType.URGENT, dateFrom: "2026-12-01", dateTo: "2026-12-04", sortOrder: "asc",
    });
    expect(whereSql.sql).toContain("sr.body_blocks::text ILIKE");
    expect(whereSql.sql).toContain("AT TIME ZONE 'Asia/Jakarta')::date >=");
    expect(whereSql.sql).toContain("sr.type = 'URGENT'");

    const orderDesc = buildSiteManagerReportOrderSql("desc").sql;
    const orderAsc = buildSiteManagerReportOrderSql("asc").sql;
    expect(orderDesc).toBe("ORDER BY sr.submitted_at DESC, sr.id DESC");
    expect(orderAsc).toBe("ORDER BY sr.submitted_at ASC, sr.id ASC");
  });

  it("menolak query invalid (422) dan menjaga backward-compatibility /field/site-manager/reports dengan scope SM", async () => {
    const [badDate, badType, badSearch] = await Promise.all([
      invokeApp(app, {
        method: "GET",
        path: "/api/v1/office/site-manager/reports?dateFrom=2026-12-10&dateTo=2026-12-01",
        headers: authHeader(Role.ADMIN),
      }),
      invokeApp(app, {
        method: "GET",
        path: "/api/v1/office/site-manager/reports?type=DAILY",
        headers: authHeader(Role.ADMIN),
      }),
      invokeApp(app, {
        method: "GET",
        path: `/api/v1/office/site-manager/reports?search=${"a".repeat(101)}`,
        headers: authHeader(Role.ADMIN),
      }),
    ]);
    expect([badDate.status, badType.status, badSearch.status]).toEqual([422, 422, 422]);

    const repoSpy = vi.spyOn(SiteManagerReportRepository, "findMany").mockResolvedValue([[], 0]);
    const fieldRes = await invokeApp(app, {
      method: "GET",
      path: "/api/v1/field/site-manager/reports",
      headers: authHeader(Role.SITE_MANAGER, "sm-user-1"),
    });
    expect(fieldRes.status).toBe(200);
    expect(repoSpy).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "sm-user-1", sortOrder: "desc" }),
      0,
      20,
    );
  });
});
