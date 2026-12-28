import { Prisma } from "@prisma/client";
import { prisma } from "../../../../core/config/prisma.client.js";
import { toBusinessDateString } from "../../../../core/time/business-date.js";
import type { SupervisorAreaTaskStatus } from "../../../../shared/reporting/report-obligation.type.js";

export class ReportAreaStatusRepository {
  static list(userId: string, now: Date): Promise<SupervisorAreaTaskStatus[]> {
    const today = toBusinessDateString(now);
    return prisma.$queryRaw<SupervisorAreaTaskStatus[]>(Prisma.sql`
      SELECT a.id AS "areaId", a.code AS "areaCode", a.name AS "areaName", p.id AS "projectId",
        p.code AS "projectCode", p.name AS "projectName", p.location AS "projectLocation", p.timezone,
        p.routine_holidays AS "routineHolidays", to_char(aa.start_date,'YYYY-MM-DD') AS "assignmentStartDate",
        to_char(aa.end_date,'YYYY-MM-DD') AS "assignmentEndDate", dates.pending[1] AS "nextAllowedReportDate",
        coalesce(${now}::timestamptz > ((dates.pending[1]::date + time '17:00') AT TIME ZONE 'Asia/Jakarta'), false) AS "wouldBeLate",
        coalesce(dates.pending, ARRAY[]::text[]) AS "pendingDates", ${today}::text AS "todayDate",
        extract(dow FROM ${today}::date)::integer = ANY(p.routine_holidays) AS "isTodayRestDay",
        EXISTS(SELECT 1 FROM daily_reports r WHERE r.area_id = a.id AND r.report_date = ${today}::date AND r.status = 'SUBMITTED') AS "isTodaySubmitted"
      FROM area_assignments aa JOIN areas a ON a.id = aa.area_id JOIN projects p ON p.id = a.project_id
      LEFT JOIN LATERAL (
        SELECT array_agg(to_char(d,'YYYY-MM-DD') ORDER BY d) AS pending
        FROM generate_series(greatest(coalesce(p.operational_start_date, p.start_date), aa.start_date)::timestamp,
          least(p.end_date, aa.end_date, ${today}::date)::timestamp, interval '1 day') d
        WHERE NOT (extract(dow FROM d)::integer = ANY(p.routine_holidays))
          AND NOT EXISTS(SELECT 1 FROM daily_reports r WHERE r.area_id = a.id AND r.report_date = d::date AND r.status = 'SUBMITTED')
      ) dates ON true
      WHERE aa.supervisor_id = ${userId} AND aa.start_date <= ${today}::date
        AND (aa.end_date IS NULL OR aa.end_date >= ${today}::date)
        AND a.deleted_at IS NULL AND p.deleted_at IS NULL AND p.status = 'BERJALAN'
      ORDER BY p.name, a.code, a.id`);
  }
}
