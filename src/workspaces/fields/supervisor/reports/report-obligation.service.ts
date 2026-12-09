import { ReportWorkItemRepository } from "./report-work-item.repository.js";
import { ReportAreaStatusRepository } from "./report-area-status.repository.js";
import type { ListMyReportWorkItemsQuery } from "../../../../shared/reporting/report-obligation.type.js";

export class ReportObligationService {
  static getMyAreasStatus(supervisorId: string, now = new Date()) {
    return ReportAreaStatusRepository.list(supervisorId, now);
  }
  static listMyReportWorkItems(supervisorId: string, query: ListMyReportWorkItemsQuery, now = new Date()) {
    return ReportWorkItemRepository.list(supervisorId, query, now);
  }
}
