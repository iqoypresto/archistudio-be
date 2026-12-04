import { PaginationHelper } from "../../helpers/pagination.helper.js";
import type { AuthenticatedUser } from "../../types/express.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import {
  assertOfficeReportRole,
  buildOfficeReportsOrderBy,
  buildOfficeReportsWhere,
  mapOfficeReportDetail,
  mapOfficeReportListItem,
} from "./office-report.helper.js";
import { OfficeReportRepository } from "./office-report.repository.js";
import type { OfficeReportDetail, OfficeReportListQuery } from "./office-report.type.js";

export class OfficeReportService {
  /** Mengambil daftar tunggal seluruh riwayat laporan harian Office (0 write-on-GET). */
  static async list(query: OfficeReportListQuery, user: AuthenticatedUser) {
    assertOfficeReportRole(user);
    const where = buildOfficeReportsWhere(query);
    const orderBy = buildOfficeReportsOrderBy(query.sortBy, query.sortOrder);
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const [rows, totalItems] = await OfficeReportRepository.findPaginated({
      where,
      query,
      skip,
      take,
      orderBy,
    });
    return {
      items: rows.map(mapOfficeReportListItem),
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
    };
  }

  /** Mengambil detail 1 laporan harian Office tanpa mutasi arsip. */
  static async detail(reportId: string, user: AuthenticatedUser): Promise<OfficeReportDetail> {
    assertOfficeReportRole(user);
    const record = await OfficeReportRepository.findDetailById(reportId);
    if (!record) throw new ResponseError("RESOURCE_NOT_FOUND");
    return mapOfficeReportDetail(record);
  }
}
