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
  static async obligations(user: AuthenticatedUser) {
    assertManager(user);
    const weekStart = currentWeekStart(new Date());
    const saturday = addDaysToDateString(weekStart, 5);
    const dueDate = parseDateOnlyUtc(saturday);
    const rows = await SiteManagerReportRepository.findObligations(user.id, dueDate, parseDateOnlyUtc(weekStart));
    return weeklyObligations(rows, weekStart, new Date());
  }

  static async createWeekly(user: AuthenticatedUser, body: CreateWeeklySiteManagerReport) {
    assertManager(user);
    assertMonday(body.weekStart);
    if (body.weekStart > currentWeekStart(new Date())) throw new ResponseError("INVALID_WEEK_START");
    assertTextBlocks(body.bodyBlocks);
    const dueDateString = addDaysToDateString(body.weekStart, 5);
    const dueDate = parseDateOnlyUtc(dueDateString);
    if (!await SiteManagerReportRepository.assertAssignment(body.areaId, user.id, dueDate)) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return SiteManagerReportService.create(user, body.reportId, body.areaId, SiteManagerReportType.WEEKLY, dueDateString, body.bodyBlocks, body.photos);
  }

  static async createUrgent(user: AuthenticatedUser, body: CreateUrgentSiteManagerReport) {
    assertManager(user);
    assertTextBlocks(body.bodyBlocks);
    const now = new Date();
    const today = parseDateOnlyUtc(toBusinessDateString(now, BUSINESS_TIMEZONE));
    if (!await SiteManagerReportRepository.assertAssignment(body.areaId, user.id, today)) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return SiteManagerReportService.create(user, body.reportId, body.areaId, SiteManagerReportType.URGENT, null, body.bodyBlocks, body.photos);
  }

  private static async create(user: AuthenticatedUser, id: string, areaId: string, type: SiteManagerReportType, weekDate: string | null, blocks: { type: "paragraph" | "bullet"; text: string }[], photos: { storedFileId: string; caption: string; position: number }[]) {
    try {
      const record = await SiteManagerReportRepository.create({ id, areaId, authorId: user.id, type, weekStart: weekDate ? parseDateOnlyUtc(addDaysToDateString(weekDate, -5)) : null, blocks: blocks as Prisma.InputJsonValue, photos });
      const late = weekDate ? isPastCutoff(record.submittedAt, weekDate, BUSINESS_TIMEZONE, 18) : false;
      return { ...record, late };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ResponseError("SITE_MANAGER_WEEKLY_REPORT_EXISTS");
      throw error;
    }
  }
}
