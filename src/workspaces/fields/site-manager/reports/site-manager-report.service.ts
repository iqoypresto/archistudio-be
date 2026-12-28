import { SiteManagerSubmitRepository } from "../../../../shared/site-manager-reports/site-manager-submit.repository.js";
import { buildReportDisplay } from "../../../../shared/site-manager-reports/site-manager-report-display.helper.js";
import { BUSINESS_TIMEZONE } from "../../../../core/time/business-date.js";
import { SiteManagerReportReadService } from "../../../../shared/site-manager-reports/site-manager-report-read.service.js";
import { weeklyObligations } from "./site-manager-obligation.helper.js";
import { Prisma, Role, SiteManagerReportType } from "@prisma/client";
import { addDaysToDateString, isPastCutoff, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { SiteManagerReportRepository } from "../../../../shared/site-manager-reports/site-manager-report.repository.js";
import type { CreateUrgentSiteManagerReport, CreateWeeklySiteManagerReport } from "../../../../shared/site-manager-reports/site-manager-report.type.js";

function assertManager(user: AuthenticatedUser): void {
  if (user.role !== Role.SITE_MANAGER) throw new ResponseError("FORBIDDEN");
}

function currentWeekStart(now: Date): string {
  const today = toBusinessDateString(now, BUSINESS_TIMEZONE);
  const weekday = parseDateOnlyUtc(today).getUTCDay();
  return addDaysToDateString(today, -((weekday + 6) % 7));
}

function assertMonday(date: string): void {
  if (parseDateOnlyUtc(date).getUTCDay() !== 1) throw new ResponseError("INVALID_WEEK_START");
}

function assertTextBlocks(bodyBlocks: { text: string }[]): void {
  if (bodyBlocks.every((block) => !block.text.trim())) throw new ResponseError("VALIDATION_ERROR");
}

export class SiteManagerReportService extends SiteManagerReportReadService {
  static async obligations(user: AuthenticatedUser, query: { page: number; pageSize: number; projectId?: string } = { page: 1, pageSize: 20 }) {
    assertManager(user);
    const now = new Date();
    const weekStart = currentWeekStart(now);
    const saturday = addDaysToDateString(weekStart, 5);
    const dueDate = parseDateOnlyUtc(saturday);
    const [rows, reportProjects] = await Promise.all([SiteManagerReportRepository.findObligations(user.id, dueDate, parseDateOnlyUtc(weekStart)), SiteManagerReportRepository.findProjects(user.id)]);
    const allItems = weeklyObligations(rows, weekStart, now);
    const missing = allItems.filter(item => !item.reportId);
    const filtered = missing.filter(item => !query.projectId || item.area.project.id === query.projectId);
    const currentWeekMissing = missing.filter(i => i.weekStart === weekStart).length;
    const overdueMissing = missing.filter(i => i.weekStart < weekStart).length;
    return { items: filtered.slice((query.page - 1) * query.pageSize, query.page * query.pageSize),
      summary: { currentWeekMissing, overdueMissing, totalMissing: currentWeekMissing + overdueMissing },
      projects: [...new Map([...allItems.map(i => i.area.project), ...reportProjects].map(p => [p.id, p])).values()],
      meta: { page: query.page, pageSize: query.pageSize, totalItems: filtered.length,
        totalPages: Math.ceil(filtered.length / query.pageSize), hasNextPage: query.page * query.pageSize < filtered.length,
        hasPreviousPage: query.page > 1 } };
  }

  static async createWeekly(user: AuthenticatedUser, body: CreateWeeklySiteManagerReport) {
    assertManager(user);
    assertMonday(body.weekStart);
    if (body.weekStart > currentWeekStart(new Date())) throw new ResponseError("INVALID_WEEK_START");
    assertTextBlocks(body.bodyBlocks);
    return SiteManagerReportService.create(user, body, SiteManagerReportType.WEEKLY, body.weekStart);
  }

  static async createUrgent(user: AuthenticatedUser, body: CreateUrgentSiteManagerReport) {
    assertManager(user);
    assertTextBlocks(body.bodyBlocks);
    return SiteManagerReportService.create(user, body, SiteManagerReportType.URGENT, null);
  }

  private static async create(user: AuthenticatedUser, body: CreateWeeklySiteManagerReport | CreateUrgentSiteManagerReport, type: SiteManagerReportType, weekStart: string | null) {
    try {
      const record = await SiteManagerSubmitRepository.create({ id: body.reportId, sessionId: body.sessionId,
        areaId: body.areaId, authorId: user.id, type, weekStart: weekStart ? parseDateOnlyUtc(weekStart) : null,
        eventDate: "eventDate" in body ? parseDateOnlyUtc(body.eventDate) : null, blocks: body.bodyBlocks as Prisma.InputJsonValue, photos: body.photos });
      const late = weekStart ? isPastCutoff(record.submittedAt, addDaysToDateString(weekStart, 5), BUSINESS_TIMEZONE, 18) : false;
      return { ...record, late, ...buildReportDisplay(record, late) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ResponseError(type === "WEEKLY" ? "SITE_MANAGER_WEEKLY_REPORT_EXISTS" : "SM_SUBMISSION_CONFLICT");
      throw error;
    }
  }
}
