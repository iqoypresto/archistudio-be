import type { SiteManagerReportType } from "@prisma/client";
import type { z } from "zod";
import type { SiteManagerReportValidation } from "./site-manager-report.validation.js";

export type CreateWeeklySiteManagerReport = z.infer<typeof SiteManagerReportValidation.BODY.weekly>;
export type CreateUrgentSiteManagerReport = z.infer<typeof SiteManagerReportValidation.BODY.urgent>;
export type SiteManagerReportBody = CreateWeeklySiteManagerReport | CreateUrgentSiteManagerReport;
export type ListSiteManagerReportsQuery = z.infer<typeof SiteManagerReportValidation.QUERY.list>;

export interface SiteManagerReportListFilter {
  userId?: string;
  search?: string;
  projectId?: string;
  areaId?: string;
  type?: SiteManagerReportType;
  dateFrom?: string;
  dateTo?: string;
  sortOrder: "asc" | "desc";
}
