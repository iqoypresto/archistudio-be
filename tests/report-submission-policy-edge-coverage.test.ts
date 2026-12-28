import { describe, expect, it } from "vitest";
import { ProjectStatus, ReportStatus } from "@prisma/client";
import { assertReportSubmissionAllowed, type ReportSubmissionArea } from "../src/shared/reporting/report-submission.policy.js";

const now = new Date("2026-12-23T12:00:00.000Z");

function area(overrides: Partial<ReportSubmissionArea> = {}): ReportSubmissionArea {
  return {
    project: {
      id: "project-1",
      code: "P1",
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      endDate: null,
      status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta",
      routineHolidays: [],
    },
    assignments: [{ supervisorId: "supervisor-1", startDate: new Date("2026-12-20T00:00:00.000Z"), endDate: null }],
    reports: [],
    ...overrides,
  };
}

describe("assertReportSubmissionAllowed edge behavior", () => {
  it("honors a precomputed required date and explains both out-of-order cases", () => {
    const required = area({ nextRequiredReportDate: "2026-12-23" });
    expect(assertReportSubmissionAllowed(required, "supervisor-1", "2026-12-23", now)).toBe(required.assignments[0]);

    expect(() => assertReportSubmissionAllowed(area({ nextRequiredReportDate: "2026-12-22" }), "supervisor-1", "2026-12-23", now))
      .toThrow(expect.objectContaining({ code: "PREVIOUS_REPORT_REQUIRED", message: "Selesaikan laporan tanggal 2026-12-22 terlebih dahulu." }));
    expect(() => assertReportSubmissionAllowed(area({ nextRequiredReportDate: null }), "supervisor-1", "2026-12-23", now))
      .toThrow(expect.objectContaining({ code: "PREVIOUS_REPORT_REQUIRED", message: "Tidak ada kewajiban laporan untuk tanggal tersebut." }));
  });

  it("rejects preparing projects and respects operationalStartDate bounds", () => {
    expect(() => assertReportSubmissionAllowed(area({ project: { ...area().project, status: ProjectStatus.PERSIAPAN } }), "supervisor-1", "2026-12-23", now))
      .toThrow(expect.objectContaining({ code: "PROJECT_NOT_RUNNING" }));
    expect(() => assertReportSubmissionAllowed(
      area({ project: { ...area().project, startDate: new Date("2026-12-01T00:00:00.000Z"), operationalStartDate: new Date("2026-12-24T00:00:00.000Z") } }),
      "supervisor-1",
      "2026-12-23",
      now,
    )).toThrow(expect.objectContaining({ code: "REPORT_DATE_OUTSIDE_PROJECT" }));
  });

  it("rejects completed projects, malformed dates, invalid time zones, and dates outside project bounds", () => {
    expect(() => assertReportSubmissionAllowed(area({ project: { ...area().project, status: ProjectStatus.SELESAI } }), "supervisor-1", "2026-12-23", now))
      .toThrow(expect.objectContaining({ code: "PROJECT_ALREADY_COMPLETED" }));
    expect(() => assertReportSubmissionAllowed(area(), "supervisor-1", "2026-02-30", now))
      .toThrow(expect.objectContaining({ code: "REPORT_DATE_INVALID" }));
    expect(() => assertReportSubmissionAllowed(area({ project: { ...area().project, timezone: "No/Such_Zone" } }), "supervisor-1", "2026-12-23", now))
      .toThrow(expect.objectContaining({ code: "PROJECT_TIMEZONE_INVALID" }));
    expect(() => assertReportSubmissionAllowed(area({ project: { ...area().project, startDate: new Date("2026-12-24T00:00:00.000Z") } }), "supervisor-1", "2026-12-23", now))
      .toThrow(expect.objectContaining({ code: "REPORT_DATE_OUTSIDE_PROJECT" }));
    expect(() => assertReportSubmissionAllowed(area({ project: { ...area().project, endDate: new Date("2026-12-22T00:00:00.000Z") } }), "supervisor-1", "2026-12-23", now))
      .toThrow(expect.objectContaining({ code: "REPORT_DATE_OUTSIDE_PROJECT" }));
  });

  it("rejects future reports and dates for which every day is a routine holiday", () => {
    expect(() => assertReportSubmissionAllowed(area(), "supervisor-1", "2026-12-24", now))
      .toThrow(expect.objectContaining({ code: "REPORT_DATE_IN_FUTURE" }));

    const holidayDate = "2026-12-23";
    const holiday = area({
      project: { ...area().project, startDate: new Date("2026-12-23T00:00:00.000Z"), endDate: new Date("2026-12-23T00:00:00.000Z"), routineHolidays: [3] },
      assignments: [{ supervisorId: "supervisor-1", startDate: new Date("2026-12-23T00:00:00.000Z"), endDate: new Date("2026-12-23T00:00:00.000Z") }],
      reports: [],
    });
    expect(() => assertReportSubmissionAllowed(holiday, "supervisor-1", holidayDate, now))
      .toThrow(expect.objectContaining({ code: "PREVIOUS_REPORT_REQUIRED", message: "Tidak ada kewajiban laporan untuk tanggal tersebut." }));
  });

  it("accepts the first required date when both project and assignment end dates are present", () => {
    const bounded = area({
      project: { ...area().project, endDate: new Date("2026-12-24T00:00:00.000Z") },
      assignments: [{ supervisorId: "supervisor-1", startDate: new Date("2026-12-20T00:00:00.000Z"), endDate: new Date("2026-12-24T00:00:00.000Z") }],
      reports: [
        { reportDate: new Date("2026-12-20T00:00:00.000Z"), status: ReportStatus.SUBMITTED },
        { reportDate: new Date("2026-12-21T00:00:00.000Z"), status: ReportStatus.SUBMITTED },
        { reportDate: new Date("2026-12-22T00:00:00.000Z"), status: ReportStatus.SUBMITTED },
        // Exercise defensive filtering if historical data carries a non-submitted status.
        { reportDate: new Date("2026-12-22T00:00:00.000Z"), status: "DRAFT" as ReportStatus },
      ],
    });
    expect(assertReportSubmissionAllowed(bounded, "supervisor-1", "2026-12-23", now)).toBe(bounded.assignments[0]);
  });
});
