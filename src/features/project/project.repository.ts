import { Prisma, ProjectStatus } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import type { ProjectAccessMeta, ProjectDetail, ProjectListItem } from "./project.type.js";

const projectSelect = Prisma.validator<Prisma.ProjectSelect>()({
  id: true,
  code: true,
  name: true,
  location: true,
  clientName: true,
  startDate: true,
  endDate: true,
  status: true,
  timezone: true,
  routineHolidays: true,
  completedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      areas: { where: { deletedAt: null } },
    },
  },
});

function buildSearchFilter(search?: string): Prisma.ProjectWhereInput {
  if (!search) return {};
  return {
    OR: [
      { name: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
      { location: { contains: search, mode: "insensitive" } },
      { clientName: { contains: search, mode: "insensitive" } },
    ],
  };
}

export interface FindProjectsParams {
  skip: number;
  take: number;
  search?: string;
  status?: ProjectStatus;
  sortBy?: "name" | "code" | "startDate" | "createdAt";
  sortOrder?: "asc" | "desc";
  supervisorUserId?: string;
  siteManagerUserId?: string;
}

export class ProjectRepository {
  private static async findCurrentAssignedAreaIds(userId: string): Promise<string[]> {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT aa.area_id AS id
      FROM area_assignments aa
      JOIN areas a ON a.id = aa.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE aa.supervisor_id = ${userId}
        AND a.deleted_at IS NULL
        AND p.deleted_at IS NULL
        AND aa.start_date <= (CURRENT_TIMESTAMP AT TIME ZONE p.timezone)::date
        AND (aa.end_date IS NULL OR aa.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE p.timezone)::date)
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
        AND sma.start_date <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
        AND (sma.end_date IS NULL OR sma.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date)
    `);
    return rows.map((row) => row.id);
  }

  private static async byIdScope(id: string, supervisorUserId?: string, siteManagerUserId?: string) {
    const assignedAreaIds = siteManagerUserId
      ? await ProjectRepository.findCurrentManagedAreaIds(siteManagerUserId)
      : supervisorUserId ? await ProjectRepository.findCurrentAssignedAreaIds(supervisorUserId) : [];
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

  /** Memuat hanya kolom yang diperlukan untuk guard akses dan status proyek. */
  static async findAccessMeta(
    id: string,
    supervisorUserId?: string,
    siteManagerUserId?: string,
  ): Promise<ProjectAccessMeta | null> {
    const { where } = await ProjectRepository.byIdScope(id, supervisorUserId, siteManagerUserId);
    return prisma.project.findFirst({
      where,
      select: { id: true, code: true, status: true, archivedAt: true, timezone: true, startDate: true, endDate: true },
    });
  }

  /** Mengambil daftar project aktif (non-arsip & non-selesai) berpaginasi (US-04, BR-03, BR-39, BR-41). */
  static async findManyAndCount(params: FindProjectsParams): Promise<[ProjectListItem[], number]> {
    const assignedAreaIds = params.siteManagerUserId
      ? await ProjectRepository.findCurrentManagedAreaIds(params.siteManagerUserId)
      : params.supervisorUserId ? await ProjectRepository.findCurrentAssignedAreaIds(params.supervisorUserId) : [];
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

  /** Menghitung jumlah proyek aktif (non-arsip & non-selesai) per status untuk Office. */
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

  /** Mengambil daftar project di Archive (status SELESAI atau arsip manual) (US-22, BR-39). */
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

  /** Mengambil detail project beserta ringkasan area; field role dibatasi pada project aktif sesuai scope (BR-03, BR-39, BR-41). */
  static async findById(
    id: string,
    supervisorUserId?: string,
    siteManagerUserId?: string,
  ): Promise<ProjectDetail | null> {
    const { where, assignedAreaIds } = await ProjectRepository.byIdScope(id, supervisorUserId, siteManagerUserId);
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

  /** Mencari project aktif berdasarkan kode unik (BR-13). */
  static async findByCode(code: string, excludeId?: string): Promise<boolean> {
    const count = await prisma.project.count({
      where: { code, deletedAt: null, ...(excludeId && { id: { not: excludeId } }) },
    });
    return count > 0;
  }

  /** Menyimpan master data project baru (US-04, BR-07, BR-11, BR-13). */
  static async create(data: {
    code: string;
    name: string;
    location: string;
    clientName: string;
    startDate: Date;
    endDate?: Date | null;
    status: ProjectStatus;
    timezone: string;
    routineHolidays: number[];
  }): Promise<ProjectListItem> {
    return prisma.project.create({
      data: { ...data, endDate: data.endDate ?? null },
      select: projectSelect,
    });
  }

  /** Memperbarui master data project (US-04, BR-07, BR-11). */
  static async update(id: string, data: Prisma.ProjectUpdateInput): Promise<ProjectListItem> {
    return prisma.project.update({ where: { id }, data, select: projectSelect });
  }

  /** Menandai project SELESAI dan otomatis masuk Archive berdasarkan completedAt (US-22, BR-12, BR-39). */
  static async markCompleted(id: string, completedAt: Date): Promise<ProjectListItem> {
    return prisma.project.update({
      where: { id },
      data: { status: ProjectStatus.SELESAI, completedAt, archivedAt: null },
      select: projectSelect,
    });
  }

  /** Mengarsipkan project secara manual tanpa menghapus permanen (US-22, BR-39). */
  static async markArchived(id: string, archivedAt: Date): Promise<ProjectListItem> {
    return prisma.project.update({
      where: { id },
      data: { archivedAt },
      select: projectSelect,
    });
  }

  /** Memulihkan project dari Archive ke status PERSIAPAN atau BERJALAN (US-22, BR-39). */
  static async restoreProject(id: string, status: ProjectStatus): Promise<ProjectListItem> {
    return prisma.project.update({
      where: { id },
      data: { status, completedAt: null, archivedAt: null },
      select: projectSelect,
    });
  }
}
