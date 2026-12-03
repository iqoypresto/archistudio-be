import { Prisma, ReportStatus } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import {
  OFFICE_REPORT_DETAIL_INCLUDE,
  OFFICE_REPORT_LIST_SELECT,
  type OfficeReportDetailRecord,
  type OfficeReportListRecord,
} from "./office-report.prisma.js";

export class OfficeReportRepository {
  /** Menjalankan tepat 2 query inti paralel (rows + count) tanpa write-on-GET & tanpa tabCounts. */
  static async findPaginated(params: {
    where: Prisma.DailyReportWhereInput;
    skip: number;
    take: number;
    orderBy: Prisma.DailyReportOrderByWithRelationInput[];
  }): Promise<readonly [OfficeReportListRecord[], number]> {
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
    return [rows, totalItems];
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
