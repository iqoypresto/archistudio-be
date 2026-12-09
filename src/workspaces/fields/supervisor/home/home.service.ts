import { FieldBootstrapService } from "../../../../shared/field-home/field-bootstrap.service.js";
import { ReportSummaryRepository } from "../../../../shared/reporting/report-summary.repository.js";
import { ReportObligationService } from "../reports/report-obligation.service.js";

export class SupervisorHomeService {
  static async get(userId: string, now = new Date()) {
    const [bootstrap, reportTasks, counts] = await Promise.all([
      FieldBootstrapService.getForUser(userId, "SUPERVISOR"),
      ReportObligationService.getMyAreasStatus(userId, now),
      ReportSummaryRepository.assignmentCounts(userId, now),
    ]);
    return { ...bootstrap, generatedAt: now.toISOString(), reportTasks,
      assignmentSummary: counts };
  }
}
