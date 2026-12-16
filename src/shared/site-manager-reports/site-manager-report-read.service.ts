import { siteManagerReportBlocks, siteManagerReportText } from "./site-manager-report-text.js";
import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";

import { Role } from "@prisma/client";
import { addDaysToDateString, isPastCutoff } from "../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { SiteManagerReportRepository } from "./site-manager-report.repository.js";

function readScope(user: AuthenticatedUser): string | undefined {
  if (user.role === Role.SITE_MANAGER) return user.id;
  if (user.role === Role.OWNER || user.role === Role.ADMIN) return undefined;
  throw new ResponseError("FORBIDDEN");
}
export class SiteManagerReportReadService {
static async detail(user: AuthenticatedUser, id: string) {
    const scope = readScope(user);
    const report = await SiteManagerReportRepository.findById(id, scope);
    if (!report) throw new ResponseError("RESOURCE_NOT_FOUND");
    return { ...report, bodyBlocks: siteManagerReportBlocks(report.bodyBlocks), late: report.routineWeekStart ? isPastCutoff(report.submittedAt, addDaysToDateString(report.routineWeekStart.toISOString().slice(0, 10), 5), BUSINESS_TIMEZONE, 18) : false, photos: report.photos.map((photo) => ({ ...photo, contentPath: `/files/${photo.storedFileId}/content` })) };
  }
  static async list(
    user: AuthenticatedUser,
    page: number,
    pageSize: number,
    filters: { projectId?: string; areaId?: string; type?: string } = {},
  ) {
    const scope = readScope(user);
    const [items, totalItems] = await SiteManagerReportRepository.findMany(
      scope,
      (page - 1) * pageSize,
      pageSize,
      filters,
    );
    const data = items.map((item) => {
      const late = item.routineWeekStart
        ? isPastCutoff(
            item.submittedAt,
            addDaysToDateString(item.routineWeekStart.toISOString().slice(0, 10), 5),
            BUSINESS_TIMEZONE,
            18,
          )
        : false;
      const preview = siteManagerReportText(item.bodyBlocks).slice(0, 200);
      return {
        id: item.id,
        type: item.type,
        eventDate: item.eventDate,
        routineWeekStart: item.routineWeekStart,
        submittedAt: item.submittedAt,
        area: item.area,
        author: item.author,
        late,
        preview,
        photoCount: item.photos.length,
      };
    });
    return {
      data,
      meta: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
        hasNextPage: page * pageSize < totalItems,
        hasPreviousPage: page > 1,
      },
    };
  }
}
