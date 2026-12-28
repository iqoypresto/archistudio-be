
import { prisma } from "../../core/config/prisma.client.js";
import { areaSelect, areaWithProjectSelect, assignmentSelect, formatArea, supervisorSelect, type RawAreaItem } from "./area.helper.js";
import type { AreaListItem, AssignmentHistoryItem } from "./area.type.js";

export class AreaReadRepository {
static async findManyManagedBySiteManager(projectId: string, siteManagerId: string, asOf = new Date()): Promise<AreaListItem[]> {
    const areas = await prisma.area.findMany({
      where: {
        projectId,
        deletedAt: null,
        siteManagerAssignments: { some: { siteManagerId, startDate: { lte: asOf }, OR: [{ endDate: null }, { endDate: { gte: asOf } }] } },
      },
      select: {
        ...areaSelect,
        assignments: { where: { startDate: { lte: asOf }, OR: [{ endDate: null }, { endDate: { gte: asOf } }] }, take: 1, select: assignmentSelect },
      },
      orderBy: { code: "asc" },
    });
    return (areas as RawAreaItem[]).map(formatArea);
  }
static findSupervisorAssignmentAt(supervisorId: string, asOf: Date, excludeAreaId?: string) {
    return prisma.areaAssignment.findFirst({
      where: {
        supervisorId,
        area: { deletedAt: null, project: { deletedAt: null, status: { not: "SELESAI" } } },
        OR: [{ endDate: null }, { endDate: { gte: asOf } }],
        ...(excludeAreaId && { areaId: { not: excludeAreaId } }),
      },
      select: { id: true, areaId: true },
    });
  }
static async findManyByProjectId(
    projectId: string,
    supervisorUserId?: string,
    asOf = new Date(),
  ): Promise<AreaListItem[]> {
    const activeAssignment = {
      startDate: { lte: asOf },
      OR: [{ endDate: null }, { endDate: { gte: asOf } }],
    };
    const areas = await prisma.area.findMany({
      where: {
        projectId,
        deletedAt: null,
        ...(supervisorUserId && {
          assignments: {
            some: { ...activeAssignment, supervisorId: supervisorUserId },
          },
        }),
      },
      select: {
        ...areaSelect,
        assignments: { where: activeAssignment, take: 1, select: assignmentSelect },
      },
      orderBy: { code: "asc" },
    });
    return (areas as RawAreaItem[]).map(formatArea);
  }
static async findById(areaId: string): Promise<AreaListItem | null> {
    const area = await prisma.area.findFirst({
      where: { id: areaId, deletedAt: null },
      select: areaWithProjectSelect,
    });
    return area ? formatArea(area as RawAreaItem) : null;
  }
static async findByCodeInProject(
    projectId: string,
    code: string,
    excludeAreaId?: string,
  ): Promise<boolean> {
    const count = await prisma.area.count({
      where: {
        projectId,
        code,
        deletedAt: null,
        ...(excludeAreaId && { id: { not: excludeAreaId } }),
      },
    });
    return count > 0;
  }
static async findAssignmentHistory(areaId: string): Promise<AssignmentHistoryItem[]> {
    const list = await prisma.areaAssignment.findMany({
      where: { areaId },
      select: {
        id: true,
        areaId: true,
        supervisorId: true,
        startDate: true,
        endDate: true,
        createdAt: true,
        supervisor: { select: supervisorSelect },
        assignedBy: { select: { id: true, name: true } },
      },
      orderBy: { startDate: "desc" },
    });
    return list as AssignmentHistoryItem[];
  }
}
