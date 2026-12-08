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
    return { ...report, late: report.routineWeekStart ? isPastCutoff(report.submittedAt, addDaysToDateString(report.routineWeekStart.toISOString().slice(0, 10), 5), BUSINESS_TIMEZONE, 18) : false, photos: report.photos.map((photo) => ({ ...photo, contentPath: `/files/${photo.storedFileId}/content` })) };
  }
static async list(user: AuthenticatedUser, page: number, pageSize: number) {
    const scope = readScope(user);
    const [items, totalItems] = await SiteManagerReportRepository.findMany(scope, (page - 1) * pageSize, pageSize);
    return { data: items.map((item) => ({ ...item, late: item.routineWeekStart ? isPastCutoff(item.submittedAt, addDaysToDateString(item.routineWeekStart.toISOString().slice(0, 10), 5), BUSINESS_TIMEZONE, 18) : false, photos: item.photos.map((photo) => ({ ...photo, contentPath: `/files/${photo.storedFileId}/content` })) })), meta: { page, pageSize, totalItems, totalPages: Math.ceil(totalItems / pageSize), hasNextPage: page * pageSize < totalItems, hasPreviousPage: page > 1 } };
  }
}
