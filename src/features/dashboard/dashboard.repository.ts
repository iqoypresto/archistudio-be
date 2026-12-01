import { Prisma, ProjectStatus, ReportStatus } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import { parseDateOnlyUtc } from "../../helpers/date.helper.js";
import { DashboardOverviewRepository } from "./dashboard-overview.repository.js";

async function fetchActiveAssignmentIdsByProjectTimezone(projectId: string | undefined, now: Date) {
  const projectPredicate = projectId ? Prisma.sql`AND p.id = ${projectId}` : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT aa.id
    FROM area_assignments aa
    JOIN areas a ON a.id = aa.area_id
    JOIN projects p ON p.id = a.project_id
    WHERE a.deleted_at IS NULL
      AND p.deleted_at IS NULL
      AND p.archived_at IS NULL
      AND p.status = 'BERJALAN'
      AND aa.start_date <= (${now}::timestamptz AT TIME ZONE p.timezone)::date
      AND (aa.end_date IS NULL OR aa.end_date >= (${now}::timestamptz AT TIME ZONE p.timezone)::date)
      ${projectPredicate}
  `);
  return rows.map((row) => row.id);
}

export class DashboardRepository {
  /** Menghitung jumlah proyek aktif berstatus BERJALAN (non-arsip & non-selesai). */
  static async countActiveProjects(projectId?: string) {
    return prisma.project.count({
      where: {
        deletedAt: null,
        archivedAt: null,
        status: ProjectStatus.BERJALAN,
        ...(projectId ? { id: projectId } : {}),
      },
    });
  }

  /** Mengambil seluruh area aktif pada proyek BERJALAN beserta penugasan, laporan, dan unlock. */
  static async findActiveAreasWithDetails(projectId?: string, explicitDate?: string, now = new Date()) {
    const assignmentWhere: Prisma.AreaAssignmentWhereInput = explicitDate
      ? (() => {
          const targetDate = parseDateOnlyUtc(explicitDate);
          return {
            startDate: { lte: targetDate },
            OR: [{ endDate: null }, { endDate: { gte: targetDate } }],
          };
        })()
      : { id: { in: await fetchActiveAssignmentIdsByProjectTimezone(projectId, now) } };
    return prisma.area.findMany({
      relationLoadStrategy: "join",
      where: {
        deletedAt: null,
        project: {
          deletedAt: null,
          archivedAt: null,
          status: ProjectStatus.BERJALAN,
          ...(projectId ? { id: projectId } : {}),
        },
      },
      orderBy: [
        { project: { name: "asc" } },
        { code: "asc" },
      ],
      select: {
        id: true,
        code: true,
        name: true,
        project: {
          select: {
            id: true,
            code: true,
            name: true,
            location: true,
            startDate: true,
            endDate: true,
            timezone: true,
            routineHolidays: true,
          },
        },
        assignments: {
          where: assignmentWhere,
          take: 1,
          select: {
            id: true,
            startDate: true,
            endDate: true,
            supervisor: {
              select: {
                id: true,
                name: true,
                jobTitle: true,
                role: true,
                isActive: true,
              },
            },
          },
        },
        reports: {
          orderBy: { reportDate: "desc" },
          select: {
            id: true,
            reportNumber: true,
            reportDate: true,
            status: true,
            submittedAt: true,
            isLate: true,
            supervisorId: true,
          },
        },
        unlocks: {
          orderBy: { unlockedThroughDate: "desc" },
          take: 1,
          select: {
            unlockedThroughDate: true,
            reason: true,
          },
        },
      },
    });
  }

  /** Mengambil ringkasan lintas sistem untuk Dashboard Office. */
  static async getSystemOverview(includeOwnerMetrics: boolean, now = new Date()) {
    return DashboardOverviewRepository.getSystemOverview(includeOwnerMetrics, now);
  }

  /** Mengambil rekap laporan terkirim untuk kalkulasi keterlambatan per pengawas (BR-21). */
  static async findSubmittedReportsForLateness(params: {
    projectId?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }) {
    return prisma.dailyReport.findMany({
      relationLoadStrategy: "join",
      where: {
        status: ReportStatus.SUBMITTED,
        area: {
          deletedAt: null,
          project: {
            deletedAt: null,
            ...(params.projectId ? { id: params.projectId } : {}),
          },
        },
        ...(params.dateFrom || params.dateTo
          ? {
              reportDate: {
                ...(params.dateFrom ? { gte: params.dateFrom } : {}),
                ...(params.dateTo ? { lte: params.dateTo } : {}),
              },
            }
          : {}),
      },
      select: {
        id: true,
        isLate: true,
        supervisor: {
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            jobTitle: true,
          },
        },
      },
    });
  }
}
