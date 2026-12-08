import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import { FieldBootstrapService } from "../../../../shared/field-home/field-bootstrap.service.js";
import { ReportSummaryRepository } from "../../../../shared/reporting/report-summary.repository.js";
import { ReportObligationService } from "../reports/report-obligation.service.js";

export class SupervisorHomeService {
  static async get(userId: string, now = new Date()) {
    const today = toBusinessDateString(now);
    const weekStart = addDaysToDateString(today, -((parseDateOnlyUtc(today).getUTCDay() + 6) % 7));
    const weekEnd = addDaysToDateString(weekStart, 6);
    const [bootstrap, reportTasks, counts] = await Promise.all([
      FieldBootstrapService.getForUser(userId, "SUPERVISOR"),
      ReportObligationService.getMyAreasStatus(userId, now),
      ReportSummaryRepository.weeklyCounts(userId, parseDateOnlyUtc(weekStart), parseDateOnlyUtc(weekEnd)),
    ]);
    const overdue = reportTasks.reduce((total, area) => total + area.pendingDates.filter(
      (date) => date < today && date >= weekStart && date <= weekEnd,
    ).length, 0);
    return { ...bootstrap, generatedAt: now.toISOString(), reportTasks,
      weeklySummary: { weekStart, weekEnd, ...counts, overdue } };
  }
}
