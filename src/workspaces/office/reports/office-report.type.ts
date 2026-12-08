import type { z } from "zod";
import type { DailyReportDetail, DailyReportListItem } from "../../../shared/reporting/report.type.js";
import type { OfficeReportValidation } from "./office-report.validation.js";

export type OfficeReportListQuery = z.infer<typeof OfficeReportValidation.QUERY.list>;

export type OfficeReportListItem = DailyReportListItem;

export type OfficeReportDetail = DailyReportDetail;
