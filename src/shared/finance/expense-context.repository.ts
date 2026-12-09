import { prisma } from "../../core/config/prisma.client.js";

export class ExpenseContextRepository {
  static active(supervisorId: string, today: Date) {
    return prisma.areaAssignment.findMany({
      where: { supervisorId, startDate: { lte: today }, OR: [{ endDate: null }, { endDate: { gte: today } }],
        area: { deletedAt: null, project: { deletedAt: null, archivedAt: null, status: "BERJALAN" } } },
      select: { id: true, startDate: true, endDate: true,
        area: { select: { id: true, code: true, name: true, projectId: true,
          project: { select: { id: true, code: true, name: true } } } } },
      take: 2,
    });
  }

  static async history(supervisorId: string) {
    const areas = await prisma.area.findMany({
      where: { expenses: { some: { supervisorId } } },
      select: { id: true, code: true, name: true,
        project: { select: { id: true, code: true, name: true } } },
      orderBy: [{ project: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
    });
    return areas.map(({ project, ...area }) => ({ project, area }));
  }
}
