import { prisma } from "../../core/config/prisma.client.js";

const PROJECT_SELECT = { id: true, code: true, name: true, status: true, timezone: true } as const;

export class FieldBootstrapRepository {
  static findSupervisorAreas(userId: string, asOf: Date) {
    return prisma.areaAssignment.findMany({
      where: {
        supervisorId: userId,
        startDate: { lte: asOf },
        OR: [{ endDate: null }, { endDate: { gte: asOf } }],
        area: { deletedAt: null, project: { deletedAt: null } },
      },
      select: {
        id: true, startDate: true, endDate: true,
        area: { select: { id: true, code: true, name: true, project: { select: PROJECT_SELECT } } },
      },
      orderBy: { area: { code: "asc" } },
    });
  }

  static findSiteManagerAreas(userId: string, asOf: Date) {
    return prisma.siteManagerAssignment.findMany({
      where: {
        siteManagerId: userId,
        startDate: { lte: asOf },
        OR: [{ endDate: null }, { endDate: { gte: asOf } }],
        area: { deletedAt: null, project: { deletedAt: null, archivedAt: null, status: { not: "SELESAI" } } },
      },
      select: {
        id: true, startDate: true, endDate: true,
        area: {
          select: {
            id: true, code: true, name: true,
            project: { select: PROJECT_SELECT },
            assignments: {
              where: { startDate: { lte: asOf }, OR: [{ endDate: null }, { endDate: { gte: asOf } }] },
              take: 1, select: { supervisor: { select: { id: true, name: true } } },
            },
          },
        },
      },
      orderBy: { area: { code: "asc" } },
    });
  }
}
