import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { SiteManagerReportRepository } from "../src/shared/site-manager-reports/site-manager-report.repository.js";
import { SiteManagerReportValidation } from "../src/shared/site-manager-reports/site-manager-report.validation.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

const mockQueryRaw = vi.hoisted(() => vi.fn());
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: { $queryRaw: mockQueryRaw, siteManagerReport: { findMany: vi.fn() } },
}));

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const AREA_ID = "22222222-2222-4222-8222-222222222222";

interface ApiEnvelope {
  success: boolean;
  data?: unknown[];
  error?: { code: string; message: string; fields?: Record<string, string[]> };
}

function officeHeader(role: Role = Role.OWNER) {
  const token = signAccessToken({
    sid: "a".repeat(64),
    sub: "owner-1",
    role,
    username: "owner",
    name: "Owner",
    jobTitle: "Owner",
  });
  return { Cookie: `${AUTH_COOKIES.access}=${token}` };
}

describe("CR-06.6 — Filter Rentang Tanggal Laporan Site Manager", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mockQueryRaw.mockReset();
  });

  it("validasi menerima rentang valid & menolak dateFrom > dateTo (422 VALIDATION_ERROR)", () => {
    const ok = SiteManagerReportValidation.QUERY.list.safeParse({
      dateFrom: "2026-12-01",
      dateTo: "2026-12-01",
    });
    expect(ok.success).toBe(true);

    const invalid = SiteManagerReportValidation.QUERY.list.safeParse({
      dateFrom: "2026-12-17",
      dateTo: "2026-12-10",
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.path).toEqual(["dateTo"]);
      expect(invalid.error.issues[0]?.message).toBe("Tanggal akhir tidak boleh lebih awal dari tanggal mulai.");
    }
  });

  it("GET /api/v1/office/site-manager/reports meneruskan dateFrom & dateTo ke repository", async () => {
    const findSpy = vi.spyOn(SiteManagerReportRepository, "findMany").mockResolvedValue([[], 0]);
    const res = await invokeApp<ApiEnvelope>(app, {
      method: "GET",
      path: `/api/v1/office/site-manager/reports?projectId=${PROJECT_ID}&areaId=${AREA_ID}&type=WEEKLY&dateFrom=2026-12-01&dateTo=2026-12-17`,
      headers: officeHeader(Role.ADMIN),
    });
    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith(undefined, 0, 20, {
      projectId: PROJECT_ID,
      areaId: AREA_ID,
      type: "WEEKLY",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-17",
    });
  });

  it("GET /api/v1/office/site-manager/reports mengembalikan 422 bila dateFrom > dateTo", async () => {
    const res = await invokeApp<ApiEnvelope>(app, {
      method: "GET",
      path: "/api/v1/office/site-manager/reports?dateFrom=2026-12-20&dateTo=2026-12-10",
      headers: officeHeader(Role.OWNER),
    });
    expect(res.status).toBe(422);
    expect(res.body.error?.code).toBe("VALIDATION_ERROR");
    expect(res.body.error?.fields?.dateTo).toContain("Tanggal akhir tidak boleh lebih awal dari tanggal mulai.");
  });

  it("SiteManagerReportRepository.findMany menyusun filter tanggal efektif WEEKLY/URGENT dengan fallback WIB", async () => {
    mockQueryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: 0n }]);
    await SiteManagerReportRepository.findMany("sm-1", 0, 20, {
      projectId: PROJECT_ID,
      areaId: AREA_ID,
      type: "URGENT",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-17",
    });

    const sqlQuery = mockQueryRaw.mock.calls[0]?.[0] as { strings: string[]; values: unknown[] };
    const joinedSql = sqlQuery.strings.join("?");
    expect(joinedSql).toContain("COALESCE(sr.routine_week_start, (sr.submitted_at AT TIME ZONE ?)::date)");
    expect(joinedSql).toContain("COALESCE(sr.event_date, (sr.submitted_at AT TIME ZONE ?)::date)");
    expect(joinedSql).toContain("ORDER BY sr.submitted_at DESC, sr.id DESC");
    expect(sqlQuery.values).toContain("2026-12-01");
    expect(sqlQuery.values).toContain("2026-12-17");
    expect(sqlQuery.values).toContain("sm-1");
  });
});
