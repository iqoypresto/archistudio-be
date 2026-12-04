import { Prisma, ReportStatus } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import {
  OFFICE_REPORT_DETAIL_INCLUDE,
  OFFICE_REPORT_LIST_SELECT,
  type OfficeReportDetailRecord,
  type OfficeReportListRecord,
} from "./office-report.prisma.js";
import {
  buildOfficeReportsPriorityOrderSql,
  buildOfficeReportsWhereSql,
} from "./office-report-sql.helper.js";
import type { OfficeReportListQuery } from "./office-report.type.js";

const OFFICE_REPORT_FROM_SQL = Prisma.sql`
  FROM daily_reports dr
  JOIN areas a ON a.id = dr.area_id
  JOIN projects p ON p.id = a.project_id
  JOIN users u ON u.id = dr.supervisor_id
`;

export interface FindOfficeReportsPaginatedParams {
  where: Prisma.DailyReportWhereInput;
  query?: OfficeReportListQuery;
  skip: number;
  take: number;
  orderBy: Prisma.DailyReportOrderByWithRelationInput[];
}

export class OfficeReportRepository {
  /** Mengambil daftar laporan harian Office dengan prioritas Perlu Revisi & pagination akurat (CR-01). */
  static async findPaginated(
    params: FindOfficeReportsPaginatedParams,
  ): Promise<readonly [OfficeReportListRecord[], number]> {
    if (!params.query) {
      return OfficeReportRepository.findPaginatedPrisma(params);
    }

    const whereSql = buildOfficeReportsWhereSql(params.query);
    const orderSql = buildOfficeReportsPriorityOrderSql(params.query.sortBy, params.query.sortOrder);
    const [idRows, countRows] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT dr.id ${OFFICE_REPORT_FROM_SQL}
        WHERE ${whereSql}
        ${orderSql}
        OFFSET ${params.skip} LIMIT ${params.take}
      `),
      prisma.$queryRaw<{ total: bigint }[]>(Prisma.sql`
        SELECT COUNT(*)::bigint AS total ${OFFICE_REPORT_FROM_SQL}
        WHERE ${whereSql}
      `),
    ]);

    const totalItems = Number(countRows[0]?.total ?? 0n);
    if (!idRows.length) return [[], totalItems] as const;

    const orderedRows = await OfficeReportRepository.hydrateOrderedRows(idRows);
    return [orderedRows, totalItems] as const;
  }

  private static async hydrateOrderedRows(idRows: { id: string }[]): Promise<OfficeReportListRecord[]> {
    const rows = await prisma.dailyReport.findMany({
      where: { id: { in: idRows.map((row) => row.id) } },
      select: OFFICE_REPORT_LIST_SELECT,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return idRows
      .map((row) => byId.get(row.id))
      .filter((row): row is OfficeReportListRecord => Boolean(row));
  }

  private static async findPaginatedPrisma(
    params: FindOfficeReportsPaginatedParams,
  ): Promise<readonly [OfficeReportListRecord[], number]> {
    const [rows, totalItems] = await Promise.all([
      prisma.dailyReport.findMany({
        where: params.where,
        skip: params.skip,
        take: params.take,
        orderBy: params.orderBy,
        select: OFFICE_REPORT_LIST_SELECT,
      }),
      prisma.dailyReport.count({ where: params.where }),
    ]);
    return [rows, totalItems] as const;
  }

  /** Mengambil detail 1 laporan harian Office tanpa relasi area.reports yang tak terbatas. */
  static async findDetailById(reportId: string): Promise<OfficeReportDetailRecord | null> {
    return prisma.dailyReport.findFirst({
      where: {
        id: reportId,
        status: ReportStatus.SUBMITTED,
        area: { deletedAt: null, project: { deletedAt: null } },
      },
      include: OFFICE_REPORT_DETAIL_INCLUDE,
    });
  }
}
