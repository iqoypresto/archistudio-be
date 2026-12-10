import { activeAssignmentDates } from "./active-assignment.helper.js";
import { projectSelect, buildSearchFilter, type FindProjectsParams } from "./project-query.helper.js";
import { Prisma, ProjectStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import type { ProjectAccessMeta, ProjectDetail, ProjectListItem } from "./project.type.js";

export class ProjectReadRepository {
private static areaScope(supervisorUserId?: string, siteManagerUserId?: string): Prisma.AreaWhereInput {
    const dates = activeAssignmentDates();
    return { deletedAt: null,
      ...(siteManagerUserId ? { siteManagerAssignments: { some: { siteManagerId: siteManagerUserId, ...dates } } }
        : supervisorUserId ? { assignments: { some: { supervisorId: supervisorUserId, ...dates } } } : {}),
    };
  }
private static byIdScope(id: string, supervisorUserId?: string, siteManagerUserId?: string) {
    const areaWhere = ProjectReadRepository.areaScope(supervisorUserId, siteManagerUserId);
    const where: Prisma.ProjectWhereInput = { id, deletedAt: null,
      ...((siteManagerUserId || supervisorUserId) ? {
        archivedAt: null, status: { not: ProjectStatus.SELESAI }, areas: { some: areaWhere },
      } : {}),
    };
    return { where, areaWhere };
  }
static async findAccessMeta(
    id: string,
    supervisorUserId?: string,
    siteManagerUserId?: string,
  ): Promise<ProjectAccessMeta | null> {
    const { where } = ProjectReadRepository.byIdScope(id, supervisorUserId, siteManagerUserId);
    return prisma.project.findFirst({
      where,
      select: { id: true, code: true, status: true, archivedAt: true, timezone: true, startDate: true, endDate: true },
    });
  }
static async findManyAndCount(params: FindProjectsParams): Promise<[ProjectListItem[], number]> {
    const areaWhere = ProjectReadRepository.areaScope(params.supervisorUserId, params.siteManagerUserId);
    const scopeWhere: Prisma.ProjectWhereInput = params.supervisorUserId || params.siteManagerUserId
      ? { areas: { some: areaWhere } } : {};

    const where: Prisma.ProjectWhereInput = {
      deletedAt: null,
      archivedAt: null,
      status: params.status ?? { not: ProjectStatus.SELESAI },
      AND: [scopeWhere, buildSearchFilter(params.search)],
    };

    const orderBy: Prisma.ProjectOrderByWithRelationInput = {
      [params.sortBy ?? "createdAt"]: params.sortOrder ?? "desc",
    };

    return Promise.all([
      prisma.project.findMany({ where, select: params.siteManagerUserId ? { ...projectSelect, _count: { select: { areas: { where: areaWhere } } } } : projectSelect, skip: params.skip, take: params.take, orderBy }),
      prisma.project.count({ where }),
    ]);
  }
static async countActiveByStatus(): Promise<{ all: number; BERJALAN: number; PERSIAPAN: number }> {
    const groups = await prisma.project.groupBy({
      by: ["status"],
      where: {
        deletedAt: null,
        archivedAt: null,
        status: { in: [ProjectStatus.BERJALAN, ProjectStatus.PERSIAPAN] },
      },
      _count: { _all: true },
    });
    let running = 0;
    let preparing = 0;
    for (const row of groups) {
      if (row.status === ProjectStatus.BERJALAN) running = row._count._all;
      if (row.status === ProjectStatus.PERSIAPAN) preparing = row._count._all;
    }
    return { all: running + preparing, BERJALAN: running, PERSIAPAN: preparing };
  }
static async findArchived(search?: string): Promise<ProjectListItem[]> {
    return prisma.project.findMany({
      where: {
        deletedAt: null,
        AND: [
          { OR: [{ status: ProjectStatus.SELESAI }, { archivedAt: { not: null } }] },
          buildSearchFilter(search),
        ],
      },
      select: projectSelect,
      orderBy: [{ completedAt: "desc" }, { archivedAt: "desc" }, { updatedAt: "desc" }],
    });
  }
static async findById(
    id: string,
    supervisorUserId?: string,
    siteManagerUserId?: string,
  ): Promise<ProjectDetail | null> {
    const { where, areaWhere } = ProjectReadRepository.byIdScope(id, supervisorUserId, siteManagerUserId);
    return prisma.project.findFirst({
      where,
      select: {
        ...projectSelect,
        _count: {
          select: {
            areas: { where: siteManagerUserId ? areaWhere : { deletedAt: null } },
            drawings: { where: { archivedAt: null } },
            commsEntries: true,
            documents: true,
          },
        },
        areas: {
          where: areaWhere,
          select: { id: true, code: true, name: true },
          orderBy: { code: "asc" },
        },
      },
    });
  }
}
