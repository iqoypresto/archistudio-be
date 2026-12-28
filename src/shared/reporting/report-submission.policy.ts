import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";
import { ProjectStatus, ReportStatus } from "@prisma/client";
import { computeAreaReportSchedule, isValidDateOnly, isValidIanaTimeZone, toBusinessDateString } from "../../core/time/business-date.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { assertAssignmentOnDate } from "./report.guard.js";
import { toIsoDateOnly } from "./report.helper.js";

export interface ReportSubmissionArea {
  nextRequiredReportDate?: string | null;
  project: {
    id: string;
    code: string;
    startDate: Date;
    operationalStartDate?: Date | null;
    endDate: Date | null;
    status: ProjectStatus;
    timezone: string;
    routineHolidays: number[];
  };
  assignments: { supervisorId: string; startDate: Date; endDate: Date | null }[];
  reports: { reportDate: Date; status: ReportStatus }[];
}

/** Menegakkan urutan tertua; keterlambatan tidak menghapus hak kirim. */
export function assertReportSubmissionAllowed(
  area: ReportSubmissionArea,
  supervisorId: string,
  reportDate: string,
  now: Date,
) {
  assertProjectAcceptsDate(area.project, reportDate, now);
  const assignment = assertAssignmentOnDate(area.assignments, supervisorId, reportDate);
  if ("nextRequiredReportDate" in area) {
    if (area.nextRequiredReportDate !== reportDate) throw new ResponseError("PREVIOUS_REPORT_REQUIRED",
      area.nextRequiredReportDate ? `Selesaikan laporan tanggal ${area.nextRequiredReportDate} terlebih dahulu.` : "Tidak ada kewajiban laporan untuk tanggal tersebut.");
    return assignment;
  }
  const effectiveProjectStart = area.project.operationalStartDate ?? area.project.startDate;
  const schedule = computeAreaReportSchedule({
    projectStartDate: toIsoDateOnly(effectiveProjectStart),
    projectEndDate: area.project.endDate ? toIsoDateOnly(area.project.endDate) : null,
    assignmentStartDate: toIsoDateOnly(assignment.startDate),
    assignmentEndDate: assignment.endDate ? toIsoDateOnly(assignment.endDate) : null,
    todayDate: toBusinessDateString(now), routineHolidays: area.project.routineHolidays,
    submittedDates: area.reports.filter((row) => row.status === ReportStatus.SUBMITTED)
      .map((row) => toIsoDateOnly(row.reportDate)),
  });
  const nextDate = schedule.pendingDates[0];
  if (nextDate !== reportDate) {
    throw new ResponseError("PREVIOUS_REPORT_REQUIRED", nextDate
      ? `Selesaikan laporan tanggal ${nextDate} terlebih dahulu.`
      : "Tidak ada kewajiban laporan untuk tanggal tersebut.");
  }
  return assignment;
}

function assertProjectAcceptsDate(
  project: ReportSubmissionArea["project"],
  reportDate: string,
  now: Date,
): void {
  if (project.status === ProjectStatus.SELESAI) {
    throw new ResponseError("PROJECT_ALREADY_COMPLETED");
  }
  if (project.status !== ProjectStatus.BERJALAN) {
    throw new ResponseError("PROJECT_NOT_RUNNING");
  }
  if (!isValidDateOnly(reportDate)) throw new ResponseError("REPORT_DATE_INVALID");
  if (!isValidIanaTimeZone(project.timezone)) {
    throw new ResponseError("PROJECT_TIMEZONE_INVALID");
  }
  const startDate = toIsoDateOnly(project.operationalStartDate ?? project.startDate);
  const endDate = project.endDate ? toIsoDateOnly(project.endDate) : null;
  if (reportDate < startDate || (endDate !== null && reportDate > endDate)) {
    throw new ResponseError("REPORT_DATE_OUTSIDE_PROJECT");
  }
  if (reportDate > toBusinessDateString(now, BUSINESS_TIMEZONE)) {
    throw new ResponseError("REPORT_DATE_IN_FUTURE");
  }
}
