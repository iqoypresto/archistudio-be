import { Prisma } from "@prisma/client";
import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";

export const SUBMISSION_AREA_SELECT = Prisma.validator<Prisma.AreaSelect>()({
  id: true, code: true,
  project: { select: { id: true, code: true, startDate: true, operationalStartDate: true, endDate: true,
    status: true, timezone: true, routineHolidays: true } },
  assignments: { select: { supervisorId: true, startDate: true, endDate: true } },
  reports: { select: { id: true, reportDate: true, status: true, supervisorId: true } },
});

export async function submissionContext(tx: Prisma.TransactionClient, areaId: string, date?: string, userId?: string) {
  const area = await tx.area.findFirst({
    where: { id: areaId, deletedAt: null, project: { deletedAt: null } },
    select: { ...SUBMISSION_AREA_SELECT,
      ...(date && { reports: { ...SUBMISSION_AREA_SELECT.reports, where: { reportDate: new Date(`${date}T00:00:00Z`) } } }),
      ...(userId && { assignments: { ...SUBMISSION_AREA_SELECT.assignments, where: { supervisorId: userId } } }),
    },
  });
  if (!area || !date || !userId) return area;
  const rows = await tx.$queryRaw<{ date: string }[]>(Prisma.sql`
    SELECT to_char(day, 'YYYY-MM-DD') AS date
    FROM areas a JOIN projects p ON p.id = a.project_id
    JOIN area_assignments aa ON aa.area_id = a.id
    CROSS JOIN LATERAL generate_series(
      greatest(coalesce(p.operational_start_date, p.start_date), aa.start_date)::timestamp,
      least(p.end_date, aa.end_date, (${new Date()}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date)::timestamp,
      interval '1 day') day
    WHERE a.id = ${areaId} AND aa.supervisor_id = ${userId}
      AND aa.start_date <= ${date}::date AND (aa.end_date IS NULL OR aa.end_date >= ${date}::date)
      AND NOT (extract(dow FROM day)::integer = ANY(p.routine_holidays))
      AND NOT EXISTS (SELECT 1 FROM daily_reports r WHERE r.area_id = a.id AND r.report_date = day::date AND r.status = 'SUBMITTED')
    ORDER BY day LIMIT 1`);
  return { ...area, nextRequiredReportDate: rows[0]?.date ?? null };
}
