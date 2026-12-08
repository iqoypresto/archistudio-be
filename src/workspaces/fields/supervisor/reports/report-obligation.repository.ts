import { BUSINESS_TIMEZONE } from "../../../../core/time/business-date.js";
import { Prisma, ReportStatus } from "@prisma/client";
import { prisma } from "../../../../core/config/prisma.client.js";

export class ReportObligationRepository {
  /** Mengambil penugasan aktif Supervisor beserta tanggal laporan untuk menghitung kewajiban. */
  static async findActiveAssignmentsForSupervisor(supervisorId: string, asOf = new Date()) {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT aa.id
      FROM area_assignments aa
      JOIN areas a ON a.id = aa.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE aa.supervisor_id = ${supervisorId}
        AND a.deleted_at IS NULL
        AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.status != 'SELESAI'
        AND aa.start_date <= (${asOf}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date
        AND (aa.end_date IS NULL OR aa.end_date >= (${asOf}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date)
    `);
    return prisma.areaAssignment.findMany({
      where: {
        id: { in: rows.map((row) => row.id) },
        area: {
          deletedAt: null,
          project: { deletedAt: null },
        },
      },
      orderBy: [
        { area: { project: { name: "asc" } } },
        { area: { code: "asc" } },
      ],
      select: {
        id: true,
        startDate: true,
        endDate: true,
        area: {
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
            reports: {
              select: {
                id: true,
                reportDate: true,
                status: true,
                supervisorId: true,
              },
            },
          },
        },
      },
    });
  }

  /** Mengambil laporan terlambat yang masih aktif untuk daftar tindak lanjut Supervisor. */
  static async findLateReportsForSupervisor(supervisorId: string, asOf = new Date()) {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT r.id
      FROM daily_reports r
      JOIN areas a ON a.id = r.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE r.supervisor_id = ${supervisorId}
        AND r.status = 'SUBMITTED'
        AND r.is_late = TRUE
        AND r.archived_at IS NULL
        AND a.deleted_at IS NULL
        AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.status != 'SELESAI'
        AND r.report_date <= (${asOf}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date
        AND EXISTS (
            SELECT 1
            FROM area_assignments aa
            WHERE aa.area_id = r.area_id
              AND aa.supervisor_id = ${supervisorId}
              AND aa.start_date <= r.report_date
              AND (aa.end_date IS NULL OR aa.end_date >= r.report_date)
          )
    `);
    return prisma.dailyReport.findMany({
      where: {
        id: { in: rows.map((row) => row.id) },
        status: ReportStatus.SUBMITTED,
      },
      orderBy: [{ reportDate: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        reportDate: true,
        area: {
          select: {
            id: true,
            code: true,
            name: true,
            project: { select: { id: true, name: true } },
          },
        },
      },
    });
  }
}

export type ActiveAssignmentRecord = Awaited<
  ReturnType<typeof ReportObligationRepository.findActiveAssignmentsForSupervisor>
>[number];
