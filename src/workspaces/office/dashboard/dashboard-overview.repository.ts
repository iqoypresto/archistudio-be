import { BUSINESS_TIMEZONE } from "../../../core/time/business-date.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../../core/time/business-date.js";
import { buildOwnerOverviewSql, mapOverviewRow, RECENT_ACTIVITY_DAYS, type OverviewAggregateRow } from "./dashboard-overview.helper.js";
import type { DashboardSystemOverview } from "./dashboard.type.js";

export class DashboardOverviewRepository {
  /** Mengambil seluruh ringkasan lintas sistem dalam 1 single SQL agregasi (OWNER & ADMIN). */
  static async getSystemOverview(
    includeOwnerMetrics: boolean,
    now = new Date(),
  ): Promise<DashboardSystemOverview> {
    const since = new Date(now.getTime() - RECENT_ACTIVITY_DAYS * 86_400_000);
    const todayJakarta = parseDateOnlyUtc(toBusinessDateString(now, BUSINESS_TIMEZONE));
    const { ownerFragments, payJoin } = buildOwnerOverviewSql(includeOwnerMetrics, since, todayJakarta);

    const [row] = await prisma.$queryRaw<OverviewAggregateRow[]>(Prisma.sql`
      SELECT
        proj.running_projects,
        proj.preparing_projects,
        proj.completed_projects,
        proj.archived_manual_projects,
        proj.areas_without_site_manager,
        usr.total_active_users,
        usr.inactive_users,
        usr.owner_count,
        usr.admin_count,
        usr.site_manager_count,
        usr.supervisor_count,
        ar.unassigned_areas,
        ar.inactive_supervisor_areas,
        cm.comms_in_count,
        cm.comms_out_count,
        (SELECT COUNT(*)::int FROM drawings d
           JOIN projects p ON p.id = d.project_id
           JOIN stored_files sf ON sf.id = d.stored_file_id
          WHERE d.archived_at IS NULL AND p.deleted_at IS NULL AND sf.uploaded_at >= ${since}) AS drawings_count,
        ${ownerFragments}
      FROM (
        SELECT
          COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'BERJALAN')::int AS running_projects,
          COUNT(*) FILTER (WHERE archived_at IS NULL AND status = 'PERSIAPAN')::int AS preparing_projects,
          COUNT(*) FILTER (WHERE status = 'SELESAI')::int AS completed_projects,
          COUNT(*) FILTER (WHERE archived_at IS NOT NULL AND status <> 'SELESAI')::int AS archived_manual_projects,
          (SELECT COUNT(*)::int FROM areas a JOIN projects p ON p.id = a.project_id WHERE a.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.status = 'BERJALAN' AND NOT EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id = a.id AND sma.start_date <= ${todayJakarta} AND (sma.end_date IS NULL OR sma.end_date >= ${todayJakarta}))) AS areas_without_site_manager
        FROM projects
        WHERE deleted_at IS NULL
      ) proj
      CROSS JOIN (
        SELECT
          COUNT(*) FILTER (WHERE is_active = true)::int AS total_active_users,
          COUNT(*) FILTER (WHERE is_active = false)::int AS inactive_users,
          COUNT(*) FILTER (WHERE is_active = true AND role = 'OWNER')::int AS owner_count,
          COUNT(*) FILTER (WHERE is_active = true AND role = 'ADMIN')::int AS admin_count,
          COUNT(*) FILTER (WHERE is_active = true AND role = 'SITE_MANAGER')::int AS site_manager_count,
          COUNT(*) FILTER (WHERE is_active = true AND role = 'SUPERVISOR')::int AS supervisor_count
        FROM users
        WHERE deleted_at IS NULL
      ) usr
      CROSS JOIN (
        SELECT
          COUNT(*) FILTER (
            WHERE NOT EXISTS (
              SELECT 1 FROM area_assignments aa
              WHERE aa.area_id = a.id
                AND aa.start_date <= (${now}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date
                AND (aa.end_date IS NULL OR aa.end_date >= (${now}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date)
            )
          )::int AS unassigned_areas,
          COUNT(*) FILTER (
            WHERE EXISTS (
              SELECT 1 FROM area_assignments aa
              JOIN users u ON u.id = aa.supervisor_id
              WHERE aa.area_id = a.id AND u.is_active = false
                AND aa.start_date <= (${now}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date
                AND (aa.end_date IS NULL OR aa.end_date >= (${now}::timestamptz AT TIME ZONE ${BUSINESS_TIMEZONE})::date)
            )
          )::int AS inactive_supervisor_areas
        FROM areas a
        JOIN projects p ON p.id = a.project_id
        WHERE a.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.status = 'BERJALAN'
      ) ar
      CROSS JOIN (
        SELECT
          COUNT(*) FILTER (WHERE ce.direction = 'INBOUND')::int AS comms_in_count,
          COUNT(*) FILTER (WHERE ce.direction = 'OUTBOUND')::int AS comms_out_count
        FROM comms_entries ce
        JOIN projects p ON p.id = ce.project_id
        WHERE p.deleted_at IS NULL AND ce.created_at >= ${since}
      ) cm
      ${payJoin}
    `);

    return mapOverviewRow(row!, includeOwnerMetrics);
  }
}
