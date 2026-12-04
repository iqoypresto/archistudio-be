import { Prisma, Role, SiteManagerReportType } from "@prisma/client";
import { addDaysToDateString, isPastCutoff, parseDateOnlyUtc, toBusinessDateString } from "../../helpers/date.helper.js";
import { PaginationHelper } from "../../helpers/pagination.helper.js";
import type { AuthenticatedUser } from "../../types/express.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { SiteManagerReportRepository } from "./site-manager-report.repository.js";
import type {
  CreateUrgentSiteManagerReport,
  CreateWeeklySiteManagerReport,
  ListSiteManagerReportsQuery,
} from "./site-manager-report.type.js";

function assertManager(user: AuthenticatedUser): void {
  if (user.role !== Role.SITE_MANAGER) throw new ResponseError("FORBIDDEN");
}

function readScope(user: AuthenticatedUser): string | undefined {
  if (user.role === Role.SITE_MANAGER) return user.id;
  if (user.role === Role.OWNER || user.role === Role.ADMIN) return undefined;
  throw new ResponseError("FORBIDDEN");
}

function currentWeekStart(now: Date): string {
  const today = toBusinessDateString(now, "Asia/Jakarta");
  const weekday = parseDateOnlyUtc(today).getUTCDay();
  return addDaysToDateString(today, -((weekday + 6) % 7));
}

function assertMonday(date: string): void {
  if (parseDateOnlyUtc(date).getUTCDay() !== 1) throw new ResponseError("INVALID_WEEK_START");
}

function assertTextBlocks(bodyBlocks: { text: string }[]): void {
  if (bodyBlocks.every((block) => !block.text.trim())) throw new ResponseError("VALIDATION_ERROR");
}

export class SiteManagerReportService {
  static async obligations(user: AuthenticatedUser) {
    assertManager(user);
    const weekStart = currentWeekStart(new Date());
    const saturday = addDaysToDateString(weekStart, 5);
    const dueDate = parseDateOnlyUtc(saturday);
    const rows = await SiteManagerReportRepository.findObligations(user.id, dueDate, parseDateOnlyUtc(weekStart));
    return rows.map((row) => {
      const report = row.area.siteManagerReports[0];
      const late = report ? isPastCutoff(report.submittedAt, saturday, "Asia/Jakarta", 18) : isPastCutoff(new Date(), saturday, "Asia/Jakarta", 18);
      return {
        area: { ...row.area, siteManagerReports: undefined },
        weekStart,
        deadlineAt: `${saturday}T18:00:00+07:00`,
        status: report ? (late ? "LATE" : "SUBMITTED") : late ? "LATE" : "DUE",
        reportId: report?.id ?? null,
        submittedAt: report?.submittedAt.toISOString() ?? null,
      };
    });
  }

  static async createWeekly(user: AuthenticatedUser, body: CreateWeeklySiteManagerReport) {
    assertManager(user);
    assertMonday(body.weekStart);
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
    const today = parseDateOnlyUtc(toBusinessDateString(now, "Asia/Jakarta"));
    if (!await SiteManagerReportRepository.assertAssignment(body.areaId, user.id, today)) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return SiteManagerReportService.create(user, body.reportId, body.areaId, SiteManagerReportType.URGENT, null, body.bodyBlocks, body.photos);
  }

  static async detail(user: AuthenticatedUser, id: string) {
    const scope = readScope(user);
    const report = await SiteManagerReportRepository.findById(id, scope);
    if (!report) throw new ResponseError("RESOURCE_NOT_FOUND");
    return { ...report, photos: report.photos.map((photo) => ({ ...photo, contentPath: `/files/${photo.storedFileId}/content` })) };
  }

  static async list(user: AuthenticatedUser, query: ListSiteManagerReportsQuery) {
    const scope = readScope(user);
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const [items, totalItems] = await SiteManagerReportRepository.findMany(
      {
        userId: scope,
        search: query.search,
        projectId: query.projectId,
        areaId: query.areaId,
        type: query.type,
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        sortOrder: query.sortOrder,
      },
      skip,
      take,
    );
    return {
      data: items.map((item) => ({
        ...item,
        photos: item.photos.map((photo) => ({ ...photo, contentPath: `/files/${photo.storedFileId}/content` })),
      })),
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
    };
  }

  private static async create(user: AuthenticatedUser, id: string, areaId: string, type: SiteManagerReportType, weekDate: string | null, blocks: { type: "paragraph" | "bullet"; text: string }[], photos: { storedFileId: string; caption: string; position: number }[]) {
    try {
      const record = await SiteManagerReportRepository.create({ id, areaId, authorId: user.id, type, weekStart: weekDate ? parseDateOnlyUtc(addDaysToDateString(weekDate, -5)) : null, blocks: blocks as Prisma.InputJsonValue, photos });
      const late = weekDate ? isPastCutoff(record.submittedAt, weekDate, "Asia/Jakarta", 18) : false;
      return { ...record, late };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ResponseError("SITE_MANAGER_WEEKLY_REPORT_EXISTS");
      throw error;
    }
  }
}
