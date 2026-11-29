import { ProjectStatus, ReportStatus } from "@prisma/client";
import {
  isValidDateOnly,
  isValidIanaTimeZone,
  toBusinessDateString,
} from "../../helpers/date.helper.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { assertAreaDateUnlocked, assertAssignmentOnDate } from "./report.guard.js";
import { toIsoDateOnly } from "./report.helper.js";

export interface ReportSubmissionArea {
  project: {
    id: string;
    code: string;
    startDate: Date;
    endDate: Date | null;
    status: ProjectStatus;
    archivedAt: Date | null;
    timezone: string;
    routineHolidays: number[];
  };
  assignments: { supervisorId: string; startDate: Date; endDate: Date | null }[];
  reports: { reportDate: Date; status: ReportStatus }[];
  unlocks: { unlockedThroughDate: Date }[];
}

/** Applies the same project, date, assignment, and progressive-lock rules at both write gates. */
export function assertReportSubmissionAllowed(
  area: ReportSubmissionArea,
  supervisorId: string,
  reportDate: string,
  now: Date,
) {
  assertProjectAcceptsDate(area.project, reportDate, now);
  const assignment = assertAssignmentOnDate(area.assignments, supervisorId, reportDate);
  assertAreaDateUnlocked({
    project: area.project,
    assignment,
    submittedDates: area.reports
      .filter((report) => report.status === ReportStatus.SUBMITTED)
      .map((report) => toIsoDateOnly(report.reportDate)),
    unlocks: area.unlocks,
    targetReportDate: reportDate,
    now,
  });
  return assignment;
}

function assertProjectAcceptsDate(
  project: ReportSubmissionArea["project"],
  reportDate: string,
  now: Date,
): void {
  if (project.status === ProjectStatus.SELESAI || project.archivedAt !== null) {
    throw new ResponseError("PROJECT_ALREADY_COMPLETED");
  }
  if (!isValidDateOnly(reportDate)) throw new ResponseError("REPORT_DATE_INVALID");
  if (!isValidIanaTimeZone(project.timezone)) {
    throw new ResponseError("PROJECT_TIMEZONE_INVALID");
  }
  const startDate = toIsoDateOnly(project.startDate);
  const endDate = project.endDate ? toIsoDateOnly(project.endDate) : null;
  if (reportDate < startDate || (endDate !== null && reportDate > endDate)) {
    throw new ResponseError("REPORT_DATE_OUTSIDE_PROJECT");
  }
  if (reportDate > toBusinessDateString(now, project.timezone)) {
    throw new ResponseError("REPORT_DATE_IN_FUTURE");
  }
}
