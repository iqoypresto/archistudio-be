import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";
import { projectSelect, buildSearchFilter, type FindProjectsParams } from "./project-query.helper.js";
import { Prisma, ProjectStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import type { ProjectAccessMeta, ProjectDetail, ProjectListItem } from "./project.type.js";

export class ProjectReadRepository {
private static async findCurrentAssignedAreaIds(userId: string): Promise<string[]> {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT aa.area_id AS id
      FROM area_assignments aa
      JOIN areas a ON a.id = aa.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE aa.supervisor_id = ${userId}
        AND a.deleted_at IS NULL
        AND p.deleted_at IS NULL
        AND aa.start_date <= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date
        AND (aa.end_date IS NULL OR aa.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date)
    `);
    return rows.map((row) => row.id);
  }
private static async findCurrentManagedAreaIds(userId: string): Promise<string[]> {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT sma.area_id AS id
      FROM site_manager_assignments sma
      JOIN areas a ON a.id = sma.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE sma.site_manager_id = ${userId}
        AND a.deleted_at IS NULL
        AND p.deleted_at IS NULL
        AND sma.start_date <= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date
        AND (sma.end_date IS NULL OR sma.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date)
    `);
    return rows.map((row) => row.id);
  }
private static async byIdScope(id: string, supervisorUserId?: string, siteManagerUserId?: string) {
    const assignedAreaIds = siteManagerUserId
      ? await ProjectReadRepository.findCurrentManagedAreaIds(siteManagerUserId)
      : supervisorUserId ? await ProjectReadRepository.findCurrentAssignedAreaIds(supervisorUserId) : [];
    const where: Prisma.ProjectWhereInput = {
      id,
      deletedAt: null,
      ...(siteManagerUserId && {
        archivedAt: null,
        status: { not: ProjectStatus.SELESAI },
        areas: { some: { deletedAt: null, id: { in: assignedAreaIds } } },
      }),
      ...(supervisorUserId && !siteManagerUserId && {
        archivedAt: null,
        status: { not: ProjectStatus.SELESAI },
        areas: { some: { deletedAt: null, id: { in: assignedAreaIds } } },
      }),
    };
    return { where, assignedAreaIds };
  }
static async findAccessMeta(
    id: string,
    supervisorUserId?: string,
    siteManagerUserId?: string,
  ): Promise<ProjectAccessMeta | null> {
    const { where } = await ProjectReadRepository.byIdScope(id, supervisorUserId, siteManagerUserId);
    return prisma.project.findFirst({
      where,
      select: { id: true, code: true, status: true, archivedAt: true, timezone: true, startDate: true, endDate: true },
    });
  }
static async findManyAndCount(params: FindProjectsParams): Promise<[ProjectListItem[], number]> {
    const assignedAreaIds = params.siteManagerUserId
      ? await ProjectReadRepository.findCurrentManagedAreaIds(params.siteManagerUserId)
      : params.supervisorUserId ? await ProjectReadRepository.findCurrentAssignedAreaIds(params.supervisorUserId) : [];
    const scopeWhere: Prisma.ProjectWhereInput = params.siteManagerUserId
      ? {
          areas: { some: { deletedAt: null, id: { in: assignedAreaIds } } },
        }
      : params.supervisorUserId
        ? {
            areas: { some: { deletedAt: null, id: { in: assignedAreaIds } } },
          }
        : {};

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
      prisma.project.findMany({ where, select: projectSelect, skip: params.skip, take: params.take, orderBy }),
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
    const { where, assignedAreaIds } = await ProjectReadRepository.byIdScope(id, supervisorUserId, siteManagerUserId);
    return prisma.project.findFirst({
      where,
      select: {
        ...projectSelect,
        _count: {
          select: {
            areas: { where: { deletedAt: null } },
            drawings: { where: { archivedAt: null } },
            commsEntries: true,
            documents: true,
          },
        },
        areas: {
          where: {
            deletedAt: null,
            ...(siteManagerUserId
              ? { id: { in: assignedAreaIds } }
              : supervisorUserId
                ? { id: { in: assignedAreaIds } }
                : {}),
          },
          select: { id: true, code: true, name: true },
          orderBy: { code: "asc" },
        },
      },
    });
  }
}
