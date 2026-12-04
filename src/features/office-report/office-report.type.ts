import type { z } from "zod";
import type { DailyReportDetail, DailyReportListItem } from "../report/report.type.js";
import type { OfficeReportValidation } from "./office-report.validation.js";

export type OfficeReportListQuery = z.infer<typeof OfficeReportValidation.QUERY.list>;

export interface OfficeReportListItem extends DailyReportListItem {
  hasOpenRevisionRequest: boolean;
}

export type OfficeReportDetail = DailyReportDetail;
