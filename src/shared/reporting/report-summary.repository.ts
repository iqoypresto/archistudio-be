import { prisma } from "../../core/config/prisma.client.js";

export class ReportSummaryRepository {
  static async weeklyCounts(supervisorId: string, start: Date, end: Date) {
    const groups = await prisma.dailyReport.groupBy({ by: ["isLate"], where: {
      supervisorId, status: "SUBMITTED", reportDate: { gte: start, lte: end },
      area: { deletedAt: null, project: { deletedAt: null } },
    }, _count: { _all: true } });
    return { completed: groups.find((row) => !row.isLate)?._count._all ?? 0,
      late: groups.find((row) => row.isLate)?._count._all ?? 0 };
  }
}
