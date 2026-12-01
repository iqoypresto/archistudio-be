import { prisma } from "../../configs/prisma-client.config.js";

export class AreaSiteManagerRepository {
  static findActiveForArea(areaId: string, _asOf: Date) {
    return prisma.siteManagerAssignment.findFirst({
      where: { areaId, endDate: null },
      select: { id: true, siteManagerId: true, startDate: true },
    });
  }

  static replaceAssignment(input: {
    areaId: string; currentId?: string; endDate?: Date; siteManagerId: string;
    startDate: Date; assignedById: string;
  }) {
    return prisma.$transaction(async (tx) => {
      if (input.currentId && input.endDate) {
        await tx.siteManagerAssignment.update({ where: { id: input.currentId }, data: { endDate: input.endDate } });
      }
      return tx.siteManagerAssignment.create({
        data: { areaId: input.areaId, siteManagerId: input.siteManagerId, startDate: input.startDate, assignedById: input.assignedById },
        select: { id: true, areaId: true, siteManagerId: true, startDate: true, endDate: true, siteManager: { select: { id: true, name: true } } },
      });
    });
  }
}
