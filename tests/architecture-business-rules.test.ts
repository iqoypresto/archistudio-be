import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportStatus, Role } from "@prisma/client";
import { isPastCutoff } from "../src/core/time/business-date.js";
import { assertReportSubmissionAllowed } from "../src/shared/reporting/report-submission.policy.js";
import { assertCanReadReport } from "../src/shared/reporting/report.guard.js";
import { weeklyObligations } from "../src/workspaces/fields/site-manager/reports/site-manager-obligation.helper.js";
import { makeReportRecord } from "./helpers/report-fixture.helper.js";

describe("Keputusan pengguna — WIB, urutan, susulan, dan baca riwayat", () => {
  afterEach(() => { vi.useRealTimers(); });
  it.each([17, 18])("cutoff %i WIB memiliki presisi satu milidetik", (hour) => {
    const deadline = new Date(`2026-12-05T${hour - 7}:00:00.000Z`);
    expect(isPastCutoff(deadline, "2026-12-05", "Asia/Jakarta", hour)).toBe(false);
    expect(isPastCutoff(new Date(deadline.getTime() + 1), "2026-12-05", "Asia/Jakarta", hour)).toBe(true);
  });
  it("menolak lompatan tanggal, tetapi menerima laporan tertua meski terlambat", () => {
    const area = { ...makeReportRecord().area, reports: [] as { reportDate: Date; status: ReportStatus }[] };
    const now = new Date("2026-11-19T12:00:00Z");
    expect(() => assertReportSubmissionAllowed(area, "sup-1", "2026-11-19", now))
      .toThrow(expect.objectContaining({ code: "PREVIOUS_REPORT_REQUIRED" }));
    expect(() => assertReportSubmissionAllowed(area, "sup-1", "2026-11-16", now)).not.toThrow();
    area.reports.push({ reportDate: new Date("2026-11-16"), status: ReportStatus.SUBMITTED });
    expect(() => assertReportSubmissionAllowed(area, "sup-1", "2026-11-17", now)).not.toThrow();
  });
  it("SM aktif dapat membaca laporan sebelum awal tugas, sedangkan SM area lain ditolak", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-08T01:00:00Z"));
    const report = makeReportRecord();
    report.area.siteManagerAssignments = [{ siteManagerId: "sm", startDate: new Date("2026-12-01"), endDate: null }];
    const user = { id: "sm", role: Role.SITE_MANAGER, username: "sm", name: "SM", jobTitle: "SM" };
    expect(() => assertCanReadReport(report, user)).not.toThrow();
    expect(() => assertCanReadReport(report, { ...user, id: "other" })).toThrow(expect.objectContaining({ code: "AREA_SCOPE_FORBIDDEN" }));
  });
  it("kewajiban weekly lama tetap muncul sesudah minggu berganti", () => {
    const rows = [{ startDate: new Date("2026-11-30"), endDate: null, area: {
      id: "a", code: "A", name: "Area", project: { id: "p", code: "P", name: "Proyek", startDate: new Date("2026-11-30"), endDate: null },
      siteManagerReports: [],
    } }];
    const result = weeklyObligations(rows, "2026-12-07", new Date("2026-12-07T01:00:00Z"));
    expect(result.map((row) => [row.weekStart, row.status])).toEqual([["2026-11-30", "LATE"], ["2026-12-07", "DUE"]]);
  });
});
