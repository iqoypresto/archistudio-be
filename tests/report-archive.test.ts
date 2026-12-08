import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { validate } from "../src/core/http/validate.js";
import { ReportValidation } from "../src/shared/reporting/report.validation.js";
import { ReportStatus, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { archiveTimestamp } from "../src/shared/reporting/report-archive.helper.js";
import { ReportArchiveRepository } from "../src/shared/reporting/report-archive.repository.js";
import { ReportRepository } from "../src/shared/reporting/report.repository.js";
import { ReportReadService } from "../src/shared/reporting/report-read.service.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { makeReportRecord, TEST_AREA_ID, TEST_PROJECT_ID } from "./helpers/report-fixture.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const user = { id: "owner", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const headers = (role: Role) => ({ Cookie: `${AUTH_COOKIES.access}=${signAccessToken({ sid: "a".repeat(64), ...user, sub: user.id, role })}` });
type Envelope = { data?: { archivedAt: string; status: string }[]; error?: { code: string }; meta?: { totalItems: number } };

function mockArchive() {
  return vi.spyOn(ReportArchiveRepository, "archiveBefore").mockResolvedValue({ count: 1 });
}

describe("TASK-14 / US-26 — arsip harian", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it.each([
    ["Asia/Jakarta", "2026-11-16T17:00:00Z"],
    ["Asia/Makassar", "2026-11-16T17:00:00Z"],
    ["Asia/Jayapura", "2026-11-16T17:00:00Z"],
  ])("AC-26.1: tepat pergantian tanggal di %s", (_timezone, midnight) => {
    const date = new Date("2026-11-16T00:00:00Z");
    const now = new Date(midnight);
    expect(archiveTimestamp(date, new Date(now.getTime() - 1))).toBeNull();
    expect(archiveTimestamp(date, now)).toEqual(now);
    expect(archiveTimestamp(new Date("2026-11-18"), now)).toBeNull();
  });

  it.each([Role.OWNER, Role.ADMIN])("AC-26.1: %s menerima daftar arsip setelah pemrosesan scope", async (role) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = new Date("2026-11-16T17:00:00Z");
    vi.setSystemTime(now);
    const update = mockArchive();
    const record = { ...makeReportRecord({ status: ReportStatus.SUBMITTED }), archivedAt: now, _count: { photos: 1 } };
    const list = vi.spyOn(ReportRepository, "findReportsPaginated").mockResolvedValue([[record], 1]);
    const query = validate(ReportValidation.QUERY.archive, { projectId: TEST_PROJECT_ID, areaId: TEST_AREA_ID,
      dateFrom: "2026-11-16", dateTo: "2026-11-16", page: 2, pageSize: 5 });
    const result = await ReportReadService.list(query, { ...user, role }, true);
    expect(result.items[0]?.archivedAt).toBe(now.toISOString());
    expect(result.meta.totalItems).toBe(1);
    expect(update).not.toHaveBeenCalled();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5,
      where: { AND: [expect.objectContaining({ areaId: TEST_AREA_ID,
        area: expect.objectContaining({ projectId: TEST_PROJECT_ID }),
        reportDate: { gte: new Date("2026-11-16"), lte: new Date("2026-11-16") },
      }), { OR: [{ archivedAt: { not: null } }, { reportDate: { lt: new Date("2026-11-17") } }] }] },
    }));
  });

  it("BR-25: Supervisor/anonymous ditolak sebelum pemrosesan; DELETE tidak tersedia", async () => {
    const archive = mockArchive();
    for (const [auth, status] of [[headers(Role.SUPERVISOR), 403], [{}, 401]] as const) {
      const response = await invokeApp<Envelope>(app, { method: "GET", path: "/api/v1/office/reports", headers: auth });
      expect(response.status).toBe(status);
      if (status === 403) expect(response.body.error?.code).toBe("FORBIDDEN");
    }
    await expect(ReportReadService.list({ page: 1, pageSize: 10, sortBy: "reportDate", sortOrder: "desc" },
      { ...user, role: Role.SUPERVISOR }, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const deleted = await invokeApp(app, { method: "DELETE", path: "/api/v1/reports/44444444-4444-4444-8444-444444444444", headers: headers(Role.OWNER) });
    expect(deleted.status).toBe(404);
    expect(archive).not.toHaveBeenCalled();
  });

  it.each(["projectId=bad", "dateFrom=2026-02-30", "dateFrom=2026-11-19&dateTo=2026-11-16", "page=0", "sortBy=unknown"])(
    "validasi menolak %s sebelum update", async (query) => {
      const update = mockArchive();
      expect(() => validate(ReportValidation.QUERY.archive, Object.fromEntries(new URLSearchParams(query))))
        .toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
      expect(update).not.toHaveBeenCalled();
    },
  );

  it("BR-03/25: daftar umum mencakup riwayat arsip, pemrosesan dibatasi area Supervisor", async () => {
    const update = mockArchive();
    const list = vi.spyOn(ReportRepository, "findReportsPaginated").mockResolvedValue([[], 0]);
    await ReportReadService.list({ page: 1, pageSize: 10, sortBy: "reportDate", sortOrder: "desc" }, { ...user, role: Role.SUPERVISOR });
    expect(update).not.toHaveBeenCalled();
    expect(list.mock.calls[0]?.[0].where).not.toHaveProperty("archivedAt");
  });

  it("[Wave 1A / AUD-03] archiveState=active memfilter hanya laporan belum arsip & search mencakup proyek/area/supervisor", async () => {
    mockArchive();
    const list = vi.spyOn(ReportRepository, "findReportsPaginated").mockResolvedValue([[], 0]);
    await ReportReadService.list(
      { page: 1, pageSize: 10, sortBy: "reportDate", sortOrder: "desc", archiveState: "active", search: "Budi" },
      user,
    );
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            expect.objectContaining({
              AND: [
                expect.objectContaining({
                  OR: expect.arrayContaining([
                    { area: { name: { contains: "Budi", mode: "insensitive" } } },
                    { area: { project: { name: { contains: "Budi", mode: "insensitive" } } } },
                    { supervisor: { name: { contains: "Budi", mode: "insensitive" } } },
                  ]),
                }),
              ],
            }),
            { archivedAt: null, reportDate: { gte: expect.any(Date) } },
          ],
        },
      }),
    );
  });
});
