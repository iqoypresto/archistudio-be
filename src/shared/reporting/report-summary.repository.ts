import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { toBusinessDateString } from "../../core/time/business-date.js";

export class ReportSummaryRepository {
  /** BR-43/44: seluruh kewajiban penugasan aktif, termasuk hari ini. */
  static async assignmentCounts(supervisorId: string, now: Date) {
    const [counts] = await prisma.$queryRaw<{ onTime: number; late: number; missing: number }[]>(Prisma.sql`WITH ${assignmentSummarySql(supervisorId, now)}`);
    return counts ?? { onTime: 0, late: 0, missing: 0 };
  }
}

/** A composable read-only query, also used by the PostgreSQL fixture check. */
export function assignmentSummarySql(supervisorId: string, now: Date) {
    const today = toBusinessDateString(now);
    return Prisma.sql`
      obligations AS (
        SELECT a.id AS area_id, d::date AS report_date
        FROM area_assignments aa JOIN areas a ON a.id = aa.area_id JOIN projects p ON p.id = a.project_id
        CROSS JOIN LATERAL generate_series(greatest(p.start_date, aa.start_date)::timestamp,
          least(p.end_date, aa.end_date, ${today}::date)::timestamp, interval '1 day') d
        WHERE aa.supervisor_id = ${supervisorId} AND aa.start_date <= ${today}::date
          AND (aa.end_date IS NULL OR aa.end_date >= ${today}::date)
          AND a.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.status <> 'SELESAI'
          AND NOT (extract(dow FROM d)::integer = ANY(p.routine_holidays))
      )
      SELECT count(*) FILTER (WHERE r.supervisor_id = ${supervisorId} AND NOT r.is_late)::integer AS "onTime",
        count(*) FILTER (WHERE r.supervisor_id = ${supervisorId} AND r.is_late)::integer AS late,
        count(*) FILTER (WHERE r.id IS NULL)::integer AS missing
      FROM obligations o LEFT JOIN daily_reports r
        ON r.area_id = o.area_id AND r.report_date = o.report_date AND r.status = 'SUBMITTED'
    `;
}
