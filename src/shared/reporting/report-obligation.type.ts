import type { PaginationMeta } from "../../core/http/pagination.type.js";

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
  nextAllowedReportDate: string | null;
  wouldBeLate: boolean;
  pendingDates: string[];
  todayDate: string;
  isTodayRestDay: boolean;
  isTodaySubmitted: boolean;
}

type SupervisorReportWorkFilter = "ALL" | "LATE" | "MISSING";
type SupervisorReportWorkStatus = "MISSING" | "READY";
type SupervisorReportWorkAction = "CREATE_REPORT";

export interface SupervisorReportWorkItem {
  id: string;
  reportId: null;
  projectId: string;
  projectName: string;
  areaId: string;
  areaCode: string;
  areaName: string;
  reportDate: string;
  status: SupervisorReportWorkStatus;
  action: SupervisorReportWorkAction;
  canCreate: boolean;
  blockedReason: "PREVIOUS_REPORT_REQUIRED" | null;
  requiredReportDate: string | null;
  wouldBeLate: boolean;
}

export interface ListMyReportWorkItemsQuery {
  search?: string;
  status: SupervisorReportWorkFilter;
  page: number;
  pageSize: number;
}

export interface PaginatedSupervisorReportWorkItems {
  items: SupervisorReportWorkItem[];
  meta: PaginationMeta;
}
