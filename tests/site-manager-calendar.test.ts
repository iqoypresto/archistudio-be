import { afterEach, describe, expect, it, vi } from "vitest";
import { weeklyObligations } from "../src/workspaces/fields/site-manager/reports/site-manager-obligation.helper.js";
import { buildObligationDisplay, buildReportDisplay, formatDeadlineLabel, formatPeriodRange } from "../src/shared/site-manager-reports/site-manager-report-display.helper.js";
import { SiteManagerReportValidation } from "../src/shared/site-manager-reports/site-manager-report.validation.js";
import { managerContextSchema } from "../src/workspaces/fields/site-manager/reports/site-manager-context.validation.js";
import { assertManagerWrite } from "../src/shared/site-manager-reports/site-manager-write.repository.js";
import type { Prisma } from "@prisma/client";
const uid = "11111111-1111-4111-8111-111111111111";
function assignment(submittedAt?: Date) { return { startDate: new Date("2026-11-30"), endDate: new Date("2026-12-05"), area: {
  id: "area", code: "A", name: "Area", project: { id: "project", code: "P", name: "Project", startDate: new Date("2026-11-30"), endDate: new Date("2026-12-05") },
  siteManagerReports: submittedAt ? [{ id: "report", routineWeekStart: new Date("2026-11-30"), routineWeekEnd: new Date("2026-12-06"), submittedAt }] : [],
} }; }
describe("SM AC01–04: independent submission/timeliness and bounded historical responsibility", () => {
  afterEach(() => vi.useRealTimers());
  it("formats week period ranges, WIB deadlines, and obligation/report display states on backend", () => {
    expect(formatPeriodRange("2026-11-30", "2026-12-06")).toMatch(/30 Nov.*06 Des 2026/);
    expect(formatPeriodRange("2026-12-28", "2027-01-03")).toMatch(/28 Des 2026.*03 Jan 2027/);
    const deadline = formatDeadlineLabel("2026-12-05T11:00:00.000Z");
    expect(deadline).toMatch(/Sabtu.*05 Des 2026.*18[.:]00 WIB/);
    expect(buildObligationDisplay("saved", "LATE")).toEqual({ statusTone: "submitted", statusLabel: "Terkirim terlambat", actionLabel: "Lihat Laporan" });
    expect(buildObligationDisplay(null, "LATE")).toEqual({ statusTone: "late", statusLabel: "Terlambat", actionLabel: "Buat Susulan" });
    expect(buildObligationDisplay(null, "DUE").actionLabel).toBe("Buat Laporan");
    const display = buildReportDisplay({
      type: "WEEKLY", routineWeekStart: new Date("2026-12-07"), routineWeekEnd: new Date("2026-12-13"),
      eventDate: null, submittedAt: new Date("2026-12-12T10:00:00.000Z"),
    }, false);
    expect(display.periodLabel).toMatch(/07 Des.*13 Des 2026/);
    expect(display.statusLabel).toBe("Tepat Waktu");
    expect(display.statusTone).toBe("on-time");
  });
  it("keeps old missing weekly after assignment/project ends and deduplicates overlapping assignments", () => {
    const result = weeklyObligations([assignment(), assignment()], "2026-12-07", new Date("2026-12-10T01:00:00Z"));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ weekStart: "2026-11-30", weekEnd: "2026-12-06", submissionState: "MISSING", timeliness: "LATE", statusTone: "late", actionLabel: "Buat Susulan", canCreate: true });
  });
  it.each([0, 1])("counts cutoff +%i ms independently from submission", ms => {
    const submitted = new Date(Date.parse("2026-12-05T11:00:00Z") + ms);
    const result = weeklyObligations([assignment(submitted)], "2026-11-30", new Date("2026-12-05T11:00:00Z"));
    expect(result[0]).toMatchObject({ submissionState: "SUBMITTED", timeliness: ms ? "LATE" : "ON_TIME", canCreate: false });
  });
  it("excludes already submitted old weeks from missing backlog", () => {
    expect(weeklyObligations([assignment(new Date("2026-12-06"))], "2026-12-07", new Date("2026-12-10"))).toEqual([]);
  });
  it("requires session, urgent date, distinct photos/positions and SM captions", () => {
    const body = { sessionId: uid, reportId: uid, areaId: uid, eventDate: "2026-12-10", bodyBlocks: [{ type: "paragraph", text: "Keterangan" }], photos: [{ storedFileId: uid, caption: "Bukti", position: 0 }] };
    expect(SiteManagerReportValidation.BODY.urgent.safeParse(body).success).toBe(true);
    expect(SiteManagerReportValidation.BODY.urgent.safeParse({ ...body, sessionId: undefined }).success).toBe(false);
    expect(SiteManagerReportValidation.BODY.urgent.safeParse({ ...body, eventDate: undefined }).success).toBe(false);
    expect(SiteManagerReportValidation.BODY.urgent.safeParse({ ...body, photos: [...body.photos, ...body.photos] }).success).toBe(false);
    expect(managerContextSchema.safeParse({ areaId: uid, type: "WEEKLY", weekStart: "2026-12-07", eventDate: "2026-12-10" }).success).toBe(false);
  });
  it("rejects future urgent and non-Monday/future weekly before querying assignments", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-10T01:00:00Z"));
    const tx = { siteManagerAssignment: { findFirst: vi.fn() } } as unknown as Prisma.TransactionClient;
    const input = { authorId: uid, areaId: uid, type: "URGENT" as const, eventDate: new Date("2026-12-11"), weekStart: null };
    await expect(assertManagerWrite(tx, input)).rejects.toMatchObject({ code: "REPORT_DATE_IN_FUTURE" });
    await expect(assertManagerWrite(tx, { ...input, type: "WEEKLY", eventDate: null, weekStart: new Date("2026-12-08") })).rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    await expect(assertManagerWrite(tx, { ...input, type: "WEEKLY", eventDate: null, weekStart: new Date("2026-12-14") })).rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    expect(tx.siteManagerAssignment.findFirst).not.toHaveBeenCalled();
  });
  it("weekly allows archive policy while urgent requires current assignment plus event date", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-10T01:00:00Z"));
    const running = {
      id: "area", code: "A1", name: "Area",
      project: { id: "p1", code: "P1", name: "Project", status: "BERJALAN", startDate: new Date("2026-11-01"), operationalStartDate: null, endDate: null, completedAt: null as Date | null },
    };
    const find = vi.fn().mockResolvedValue({ area: { ...running, project: { ...running.project, status: "SELESAI", completedAt: new Date("2026-12-04T17:00:00Z") } } });
    const tx = { siteManagerAssignment: { findFirst: find } } as unknown as Prisma.TransactionClient;
    await expect(assertManagerWrite(tx, { authorId: uid, areaId: uid, type: "WEEKLY", weekStart: new Date("2026-11-30"), eventDate: null })).resolves.toMatchObject({ id: "area" });
    await expect(assertManagerWrite(tx, { authorId: uid, areaId: uid, type: "URGENT", weekStart: null, eventDate: new Date("2026-12-09") })).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    find.mockResolvedValue({ area: running });
    await expect(assertManagerWrite(tx, { authorId: uid, areaId: uid, type: "URGENT", weekStart: null, eventDate: new Date("2026-12-09") })).resolves.toMatchObject({ id: "area" });
    expect(find.mock.calls[2]?.[0].where.AND[0]).toMatchObject({ startDate: { lte: new Date("2026-12-10") } });
    find.mockResolvedValue({ area: { ...running, project: { ...running.project, status: "PERSIAPAN" } } });
    await expect(assertManagerWrite(tx, { authorId: uid, areaId: uid, type: "WEEKLY", weekStart: new Date("2026-11-30"), eventDate: null })).rejects.toMatchObject({ code: "PROJECT_NOT_RUNNING" });
    find.mockResolvedValue(null);
    await expect(assertManagerWrite(tx, { authorId: uid, areaId: uid, type: "URGENT", weekStart: null, eventDate: new Date("2026-12-09") })).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
  });
});
