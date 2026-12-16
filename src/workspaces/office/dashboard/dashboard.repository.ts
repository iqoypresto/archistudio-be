import { BUSINESS_TIMEZONE, parseDateOnlyUtc } from "../../../core/time/business-date.js";
import { Prisma, ProjectStatus, ReportStatus } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import { DashboardOverviewRepository } from "./dashboard-overview.repository.js";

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

  /** Mengambil area aktif pada proyek berjalan beserta penugasan dan laporan tanggal target. */
  static async findActiveAreasWithDetails(
    projectId?: string,
    explicitDate?: string,
    now = new Date(),
    targetDate?: Date,
  ) {
    const reportDateFilter = targetDate ?? (explicitDate ? parseDateOnlyUtc(explicitDate) : undefined);
    const assignmentPredicate = explicitDate
      ? Prisma.sql`aa.start_date <= ${explicitDate}::date
          AND (aa.end_date IS NULL OR aa.end_date >= ${explicitDate}::date)`
      : Prisma.sql`aa.start_date <= (${now}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date
          AND (aa.end_date IS NULL OR aa.end_date >= (${now}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date)`;
    const projectPredicate = projectId ? Prisma.sql`AND p.id = ${projectId}` : Prisma.empty;
    const assignmentRows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT aa.id
      FROM area_assignments aa
      JOIN areas a ON a.id = aa.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE a.deleted_at IS NULL
        AND p.deleted_at IS NULL
        AND p.archived_at IS NULL
        AND p.status = 'BERJALAN'
        AND
        ${assignmentPredicate}
        ${projectPredicate}
    `);
    const activeAssignmentIds = assignmentRows.map((row) => row.id);
    return prisma.area.findMany({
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
          where: { id: { in: activeAssignmentIds } },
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
          where: reportDateFilter ? { reportDate: reportDateFilter } : undefined,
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
