import { Prisma } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import { parseDateOnlyUtc } from "../../helpers/date.helper.js";

interface LateReportRow {
  id: string;
  report_date: Date | string;
  area_id: string;
  area_code: string;
  area_name: string;
  project_id: string;
  project_name: string;
}

export class ReportLockRepository {
  /** Mengambil daftar penugasan aktif supervisor beserta laporan dan riwayat buka kunci (BR-03, BR-08, BR-20). */
  static async findActiveAssignmentsForSupervisor(supervisorId: string, asOf = new Date()) {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT aa.id
      FROM area_assignments aa
      JOIN areas a ON a.id = aa.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE aa.supervisor_id = ${supervisorId}
        AND a.deleted_at IS NULL
        AND p.deleted_at IS NULL
        AND aa.start_date <= (${asOf}::timestamptz AT TIME ZONE p.timezone)::date
        AND (aa.end_date IS NULL OR aa.end_date >= (${asOf}::timestamptz AT TIME ZONE p.timezone)::date)
    `);
    if (rows.length === 0) return [];
    return prisma.areaAssignment.findMany({
      relationLoadStrategy: "join",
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
            unlocks: {
              orderBy: { unlockedThroughDate: "desc" },
              take: 1,
              select: { unlockedThroughDate: true },
            },
          },
        },
      },
    });
  }

  /** Mengambil laporan terlambat yang masih aktif dalam 1 SQL JOIN untuk daftar tindak lanjut Supervisor. */
  static async findLateReportsForSupervisor(supervisorId: string, asOf = new Date()) {
    const rows = await prisma.$queryRaw<LateReportRow[]>(Prisma.sql`
      SELECT
        r.id,
        r.report_date,
        a.id AS area_id,
        a.code AS area_code,
        a.name AS area_name,
        p.id AS project_id,
        p.name AS project_name
      FROM daily_reports r
      JOIN areas a ON a.id = r.area_id
      JOIN projects p ON p.id = a.project_id
      WHERE r.supervisor_id = ${supervisorId}
        AND r.status = 'SUBMITTED'
        AND r.is_late = TRUE
        AND r.archived_at IS NULL
        AND a.deleted_at IS NULL
        AND p.deleted_at IS NULL
        AND r.report_date <= (${asOf}::timestamptz AT TIME ZONE p.timezone)::date
        AND (
          p.site_manager_id = ${supervisorId}
          OR EXISTS (
            SELECT 1
            FROM area_assignments aa
            WHERE aa.area_id = r.area_id
              AND aa.supervisor_id = ${supervisorId}
              AND aa.start_date <= r.report_date
              AND (aa.end_date IS NULL OR aa.end_date >= r.report_date)
          )
        )
      ORDER BY r.report_date ASC, r.created_at ASC
    `);
    return rows.map((row) => ({
      id: row.id,
      reportDate:
        row.report_date instanceof Date
          ? row.report_date
          : parseDateOnlyUtc(String(row.report_date).slice(0, 10)),
      area: {
        id: row.area_id,
        code: row.area_code,
        name: row.area_name,
        project: { id: row.project_id, name: row.project_name },
      },
    }));
  }
}

export type ActiveAssignmentRecord = Awaited<
  ReturnType<typeof ReportLockRepository.findActiveAssignmentsForSupervisor>
>[number];
