import { isRestDay, toBusinessDateString } from "../../helpers/date.helper.js";
import { PaginationHelper } from "../../helpers/pagination.helper.js";
import { evaluateAreaReportSchedule } from "./report-lock.helper.js";
import {
  ReportLockRepository,
  type ActiveAssignmentRecord,
} from "./report-lock.repository.js";
import type {
  ListMyReportWorkItemsQuery,
  PaginatedSupervisorReportWorkItems,
  SupervisorAreaTaskStatus,
  SupervisorReportWorkItem,
} from "./report-lock.type.js";

function toDateStr(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Memetakan satu record penugasan menjadi status kewajiban lapor terhitung. */
function mapAssignmentToAreaTaskStatus(
  record: ActiveAssignmentRecord,
  now: Date,
): SupervisorAreaTaskStatus {
  const { area } = record;
  const { project } = area;
  const todayDate = toBusinessDateString(now, "Asia/Jakarta");
  const { schedule, submittedDates } = evaluateAreaReportSchedule({
    projectStartDate: area.project.startDate,
    projectEndDate: area.project.endDate,
    assignmentStartDate: record.startDate,
    assignmentEndDate: record.endDate,
    todayDate,
    routineHolidays: area.project.routineHolidays,
    reports: area.reports,
  });
  return {
    areaId: area.id,
    areaCode: area.code,
    areaName: area.name,
    projectId: project.id,
    projectCode: project.code,
    projectName: project.name,
    projectLocation: project.location,
    timezone: project.timezone,
    routineHolidays: project.routineHolidays,
    assignmentStartDate: toDateStr(record.startDate),
    assignmentEndDate: record.endDate ? toDateStr(record.endDate) : null,
    pendingDates: schedule.pendingDates,
    overdueDates: schedule.pendingDates.filter((date) => date < todayDate),
    todayDate,
    isTodayRestDay: isRestDay(todayDate, project.routineHolidays),
    isTodaySubmitted: submittedDates.includes(todayDate),
  };
}

export class ReportLockService {
  /** Mengambil kewajiban laporan dan tanggal yang belum dikirim per area Supervisor. */
  static async getMyAreasStatus(
    supervisorId: string,
    now = new Date(),
  ): Promise<SupervisorAreaTaskStatus[]> {
    const assignments =
      await ReportLockRepository.findActiveAssignmentsForSupervisor(supervisorId, now);
    return assignments.map((record) => mapAssignmentToAreaTaskStatus(record, now));
  }

  /** Menyusun daftar laporan terlambat dan kewajiban belum terkirim; filter dan paging tetap di backend. */
  static async listMyReportWorkItems(
    supervisorId: string,
    query: ListMyReportWorkItemsQuery,
    now = new Date(),
  ): Promise<PaginatedSupervisorReportWorkItems> {
    const [assignments, lateReports] = await Promise.all([
      ReportLockRepository.findActiveAssignmentsForSupervisor(supervisorId, now),
      ReportLockRepository.findLateReportsForSupervisor(supervisorId, now),
    ]);
    const areas = assignments.map((record) => mapAssignmentToAreaTaskStatus(record, now));

    const pendingItems: SupervisorReportWorkItem[] = areas.flatMap((area) =>
      area.pendingDates.map((reportDate) => {
        const isOverdue = reportDate < area.todayDate;
        const status = isOverdue ? "MISSING" : "READY";
        return {
          id: `obligation:${area.areaId}:${reportDate}`,
          reportId: null,
          projectId: area.projectId,
          projectName: area.projectName,
          areaId: area.areaId,
          areaCode: area.areaCode,
          areaName: area.areaName,
          reportDate,
          status,
          action: "CREATE_REPORT",
        };
      }),
    );

    const lateItems: SupervisorReportWorkItem[] = lateReports.map((report) => ({
      id: `late:${report.id}`,
      reportId: report.id,
      projectId: report.area.project.id,
      projectName: report.area.project.name,
      areaId: report.area.id,
      areaCode: report.area.code,
      areaName: report.area.name,
      reportDate: toDateStr(report.reportDate),
      status: "LATE",
      action: "VIEW_REPORT",
    }));

    const allItems = [...pendingItems, ...lateItems]
      .filter((item) =>
        query.status === "ALL" ||
        (query.status === "LATE" && item.status === "LATE") ||
          (query.status === "MISSING" && item.status === "MISSING"),
      )
      .sort((a, b) =>
        a.reportDate.localeCompare(b.reportDate) ||
        a.projectName.localeCompare(b.projectName, "id") ||
        a.areaName.localeCompare(b.areaName, "id"),
      );

    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    return {
      items: allItems.slice(skip, skip + take),
      meta: PaginationHelper.buildMeta(page, pageSize, allItems.length),
    };
  }

}
