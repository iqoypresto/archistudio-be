import { Role } from "@prisma/client";
import { PaginationHelper } from "../../core/http/pagination.helper.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";
import { assertCanReadReport, buildReportsWhere, hydrateReportDetail } from "./report.guard.js";
import { mapReportListItem } from "./report.helper.js";
import { ReportRepository } from "./report.repository.js";
import type { ListReportsQuery } from "./report.type.js";

export class ReportReadService {
  static async list(query: ListReportsQuery, user: AuthenticatedUser, archive = false) {
    if (archive && user.role !== Role.OWNER && user.role !== Role.ADMIN) {
      throw new ResponseError("FORBIDDEN");
    }
    const scope = buildReportsWhere(query, user);
    const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
    const where = archive || query.archiveState === "archived"
      ? { AND: [scope, { OR: [{ archivedAt: { not: null } }, { reportDate: { lt: today } }] }] }
      : query.archiveState === "active"
        ? { AND: [scope, { archivedAt: null, reportDate: { gte: today } }] }
        : scope;
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const [rows, totalItems, tabCounts] = await ReportRepository.findReportsPaginated({
      where, skip, take, orderBy: { [query.sortBy]: query.sortOrder },
      includeTabCounts: user.role === Role.OWNER || user.role === Role.ADMIN,
    });
    return {
      items: rows.map(mapReportListItem),
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
      ...(tabCounts ? { tabCounts } : {}),
    };
  }

  static async detail(reportId: string, user: AuthenticatedUser) {
    const record = await ReportRepository.findReportDetailById(reportId, user.role === Role.SUPERVISOR ? user.id : undefined);
    if (!record) throw new ResponseError("RESOURCE_NOT_FOUND");
    assertCanReadReport(record, user);
    return hydrateReportDetail(record);
  }
}
