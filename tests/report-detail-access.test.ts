import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { OfficeReportRepository } from "../src/workspaces/office/reports/office-report.repository.js";
import { ReportStatus, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { ReportRepository } from "../src/shared/reporting/report.repository.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { makeReportRecord, TEST_REPORT_ID } from "./helpers/report-fixture.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
vi.mock("../src/shared/reporting/report-archive.service.js", () => ({
  ReportArchiveService: { process: vi.fn().mockResolvedValue(undefined) },
}));

interface ApiEnvelope<T = Record<string, unknown>> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

function authHeaderFor(role: Role, id = "user-1", name = "Owner Utama") {
  return {
    Cookie: `${AUTH_COOKIES.access}=${signAccessToken({
      sid: "a".repeat(64),
      sub: id,
      role,
      username: role.toLowerCase(),
      name,
      jobTitle: role,
    })}`,
  };
}

describe("akses detail laporan harian", () => {
  afterEach(() => vi.restoreAllMocks());

  it("menolak Supervisor membaca laporan area lain dan mengizinkan Owner/Admin", async () => {
    vi.spyOn(ReportRepository, "findReportDetailById").mockResolvedValue(
      makeReportRecord({ status: ReportStatus.SUBMITTED }) as never,
    );

    const forbiddenRes = await invokeApp<ApiEnvelope>(app, {
      method: "GET",
      path: `/api/v1/fields/supervisor/reports/${TEST_REPORT_ID}`,
      headers: authHeaderFor(Role.SUPERVISOR, "sup-lain", "Pengawas Lain"),
    });
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error?.code).toBe("AREA_SCOPE_FORBIDDEN");

    vi.spyOn(OfficeReportRepository, "findDetailById").mockResolvedValue(makeReportRecord() as never);
    const adminRes = await invokeApp<ApiEnvelope<{ signedByName: string }>>(app, {
      method: "GET",
      path: `/api/v1/office/reports/${TEST_REPORT_ID}`,
      headers: authHeaderFor(Role.ADMIN, "admin-1", "Admin Studio"),
    });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data?.signedByName).toBe("Budi Pengawas");
  });
});
