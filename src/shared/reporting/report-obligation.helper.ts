import { ReportStatus } from "@prisma/client";
import { computeAreaReportSchedule, type AreaReportScheduleState } from "../../core/time/business-date.js";

interface ObligationReportRecord {
  reportDate: Date;
  status: ReportStatus;
}

interface AreaReportScheduleInput {
  projectStartDate: Date;
  projectEndDate: Date | null;
  assignmentStartDate: Date;
  assignmentEndDate: Date | null;
  todayDate: string;
  routineHolidays: number[];
  reports: ObligationReportRecord[];
}

function toDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Menghitung kalender kewajiban laporan per area. */
export function evaluateAreaReportSchedule(input: AreaReportScheduleInput): {
  schedule: AreaReportScheduleState;
  submittedDates: string[];
} {
  const submittedDates = input.reports
    .filter((report) => report.status === ReportStatus.SUBMITTED)
    .map((report) => toDateString(report.reportDate));
  const schedule = computeAreaReportSchedule({
    projectStartDate: toDateString(input.projectStartDate),
    projectEndDate: input.projectEndDate ? toDateString(input.projectEndDate) : null,
    assignmentStartDate: toDateString(input.assignmentStartDate),
    assignmentEndDate: input.assignmentEndDate ? toDateString(input.assignmentEndDate) : null,
    todayDate: input.todayDate,
    routineHolidays: input.routineHolidays,
    submittedDates,
  });
  return { schedule, submittedDates };
}
