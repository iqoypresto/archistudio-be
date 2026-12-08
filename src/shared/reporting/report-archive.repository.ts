import { Prisma, ReportStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";

export class ReportArchiveRepository {
  /** Conditional update menjaga archivedAt pertama saat request berulang/bersamaan (BR-25). */
  static async archiveBefore(
    scope: Prisma.DailyReportWhereInput, today: Date, now: Date,
  ) {
    return prisma.dailyReport.updateMany({
      where: { AND: [scope, {
        status: ReportStatus.SUBMITTED,
        archivedAt: null,
        reportDate: { lt: today },
      }] },
      data: { archivedAt: now },
    });
  }
}
