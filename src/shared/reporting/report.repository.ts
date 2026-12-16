import { submissionContext } from "./report-schedule.repository.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { REPORT_DETAIL_INCLUDE, REPORT_LIST_SELECT, type ReportListRecord } from "./report.prisma.js";
import type { ReportTabCounts } from "./report.type.js";

async function fetchOfficeReportTabCounts(): Promise<ReportTabCounts> {
  const [row] = await prisma.$queryRaw<{ active_count: number; archived_count: number }[]>(Prisma.sql`
    SELECT
      COUNT(*) FILTER (WHERE dr.archived_at IS NULL)::int AS active_count,
      COUNT(*) FILTER (WHERE dr.archived_at IS NOT NULL)::int AS archived_count
    FROM daily_reports dr
    JOIN areas a ON a.id = dr.area_id
    JOIN projects p ON p.id = a.project_id
    WHERE dr.status = 'SUBMITTED' AND a.deleted_at IS NULL AND p.deleted_at IS NULL
  `);
  return { active: Number(row?.active_count ?? 0), archived: Number(row?.archived_count ?? 0) };
}

export class ReportRepository {
  /** Mengambil konteks area, penugasan, dan laporan terkirim untuk submit. */
  static async findAreaContextForSubmit(areaId: string, date?: string, userId?: string) {
    return submissionContext(prisma, areaId, date, userId);
  }

  /** Mengambil detail laporan harian lengkap sesuai cakupan akses. */
  static async findReportDetailById(reportId: string, supervisorId?: string) {
    return prisma.dailyReport.findFirst({
      where: {
        id: reportId,
        ...(supervisorId ? { supervisorId } : {}),
        area: { deletedAt: null, project: { deletedAt: null } },
      },
      include: REPORT_DETAIL_INCLUDE,
    });
  }

  /** Mengambil daftar laporan, total data, dan hitungan tab Office. */
  static async findReportsPaginated(params: {
    where: Prisma.DailyReportWhereInput;
    skip: number;
    take: number;
    orderBy: Prisma.DailyReportOrderByWithRelationInput;
    includeTabCounts?: boolean;
  }): Promise<readonly [ReportListRecord[], number, ReportTabCounts?]> {
    const [rows, totalItems, tabCounts] = await Promise.all([
      prisma.dailyReport.findMany({
        where: params.where,
        skip: params.skip,
        take: params.take,
        orderBy: [params.orderBy, { id: "desc" }],
        select: REPORT_LIST_SELECT,
      }),
      prisma.dailyReport.count({ where: params.where }),
      params.includeTabCounts ? fetchOfficeReportTabCounts() : Promise.resolve(undefined),
    ]);
    return tabCounts ? [rows, totalItems, tabCounts] : [rows, totalItems];
  }

}
