import { Prisma } from "@prisma/client";
import { prisma } from "../../../../core/config/prisma.client.js";
import { toBusinessDateString } from "../../../../core/time/business-date.js";
import { PaginationHelper } from "../../../../core/http/pagination.helper.js";
import type { ListMyReportWorkItemsQuery, SupervisorReportWorkItem } from "../../../../shared/reporting/report-obligation.type.js";

export class ReportWorkItemRepository {
  static async list(userId: string, query: ListMyReportWorkItemsQuery, now: Date) {
    const today = toBusinessDateString(now);
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const search = (query.search ?? "").replace(/[\\%_]/g, "\\$&");
    const [row] = await prisma.$queryRaw<{ total: number; items: SupervisorReportWorkItem[] }[]>(Prisma.sql`
      WITH active AS (
        SELECT a.id, a.code, a.name, p.id AS project_id, p.name AS project_name,
          p.routine_holidays, greatest(p.start_date, aa.start_date) AS start_date,
          least(p.end_date, aa.end_date, ${today}::date) AS end_date
        FROM area_assignments aa JOIN areas a ON a.id = aa.area_id JOIN projects p ON p.id = a.project_id
        WHERE aa.supervisor_id = ${userId} AND aa.start_date <= ${today}::date
          AND (aa.end_date IS NULL OR aa.end_date >= ${today}::date)
          AND a.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.status <> 'SELESAI'
      ), pending AS (
        SELECT a.*, d::date AS date, min(d::date) OVER (PARTITION BY a.id) AS first_date
        FROM active a CROSS JOIN LATERAL generate_series(a.start_date::timestamp, a.end_date::timestamp, interval '1 day') d
        WHERE NOT (extract(dow FROM d)::integer = ANY(a.routine_holidays))
          AND NOT EXISTS (SELECT 1 FROM daily_reports r WHERE r.area_id = a.id AND r.report_date = d::date AND r.status = 'SUBMITTED')
      ), items AS (
        SELECT 'obligation:' || id || ':' || to_char(date,'YYYY-MM-DD') AS id, NULL::text AS "reportId",
          project_id AS "projectId", project_name AS "projectName", id AS "areaId", code AS "areaCode", name AS "areaName",
          to_char(date,'YYYY-MM-DD') AS "reportDate", CASE WHEN date < ${today}::date THEN 'MISSING' ELSE 'READY' END AS status,
          'CREATE_REPORT' AS action, date = first_date AS "canCreate",
          CASE WHEN date = first_date THEN NULL ELSE 'PREVIOUS_REPORT_REQUIRED' END AS "blockedReason",
          ${now}::timestamptz > ((date + time '17:00') AT TIME ZONE 'Asia/Jakarta') AS "wouldBeLate"
        FROM pending
        UNION ALL
        SELECT 'late:' || r.id, r.id, p.id, p.name, a.id, a.code, a.name, to_char(r.report_date,'YYYY-MM-DD'),
          'LATE', 'VIEW_REPORT', false, NULL, true
        FROM daily_reports r JOIN areas a ON a.id = r.area_id JOIN projects p ON p.id = a.project_id
        WHERE r.supervisor_id = ${userId} AND r.status = 'SUBMITTED' AND r.is_late AND r.archived_at IS NULL
          AND r.report_date <= ${today}::date AND a.deleted_at IS NULL AND p.deleted_at IS NULL
          AND p.archived_at IS NULL AND p.status <> 'SELESAI'
          AND EXISTS (SELECT 1 FROM area_assignments aa WHERE aa.area_id = a.id AND aa.supervisor_id = ${userId}
            AND aa.start_date <= r.report_date AND (aa.end_date IS NULL OR aa.end_date >= r.report_date))
      ), filtered AS (
        SELECT * FROM items WHERE (${query.status} = 'ALL' OR status = ${query.status})
          AND (${search} = '' OR "projectName" ILIKE ${`%${search}%`} OR "areaName" ILIKE ${`%${search}%`} OR "areaCode" ILIKE ${`%${search}%`})
      ), paged AS (
        SELECT * FROM filtered ORDER BY "reportDate", "projectName", "areaName", id LIMIT ${take} OFFSET ${skip}
      ) SELECT (SELECT count(*)::integer FROM filtered) AS total,
        coalesce((SELECT jsonb_agg(to_jsonb(paged)) FROM paged), '[]'::jsonb) AS items`);
    return { items: row?.items ?? [], meta: PaginationHelper.buildMeta(page, pageSize, row?.total ?? 0) };
  }
}
