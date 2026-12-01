import type { PaginationMeta } from "../../types/pagination.type.js";

export interface SupervisorAreaTaskStatus {
  areaId: string;
  areaCode: string;
  areaName: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectLocation: string;
  timezone: string;
  routineHolidays: number[];
  assignmentStartDate: string;
  assignmentEndDate: string | null;
  pendingDates: string[];
  todayDate: string;
  isTodayRestDay: boolean;
  isTodaySubmitted: boolean;
}

export type SupervisorReportWorkFilter = "ALL" | "LATE" | "MISSING";
export type SupervisorReportWorkStatus = "LATE" | "MISSING" | "READY";
export type SupervisorReportWorkAction = "VIEW_REPORT" | "CREATE_REPORT";

export interface SupervisorReportWorkItem {
  id: string;
  reportId: string | null;
  projectId: string;
  projectName: string;
  areaId: string;
  areaCode: string;
  areaName: string;
  reportDate: string;
  status: SupervisorReportWorkStatus;
  action: SupervisorReportWorkAction;
}

export interface ListMyReportWorkItemsQuery {
  status: SupervisorReportWorkFilter;
  page: number;
  pageSize: number;
}

export interface PaginatedSupervisorReportWorkItems {
  items: SupervisorReportWorkItem[];
  meta: PaginationMeta;
}
