import { Prisma } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../helpers/date.helper.js";
import type { DashboardSystemOverview } from "./dashboard.type.js";

const RECENT_ACTIVITY_DAYS = 7;

interface OverviewAggregateRow {
  running_projects: number;
  preparing_projects: number;
  completed_projects: number;
  archived_manual_projects: number;
  areas_without_site_manager: number;
  total_active_users: number;
  inactive_users: number;
  owner_count: number;
  admin_count: number;
  site_manager_count: number;
  supervisor_count: number;
  unassigned_areas: number;
  inactive_supervisor_areas: number;
  comms_in_count: number;
  comms_out_count: number;
  drawings_count: number;
  documents_count: number | null;
  unpaid_count: number | null;
  total_unpaid_amount: Prisma.Decimal | number | null;
  overdue_unpaid_count: number | null;
  freelance_unpaid_count: number | null;
  agent_unpaid_count: number | null;
}

function roundMoney(value: Prisma.Decimal | number | null): number {
  return Math.round(Number(value ?? 0) * 100) / 100;
}

function mapOverviewRow(
  row: OverviewAggregateRow,
  includeOwnerMetrics: boolean,
): DashboardSystemOverview {
  return {
    projects: {
      running: Number(row.running_projects),
      preparing: Number(row.preparing_projects),
      completed: Number(row.completed_projects),
      archivedManual: Number(row.archived_manual_projects),
      areasWithoutSiteManager: Number(row.areas_without_site_manager),
    },
    team: {
      totalActive: Number(row.total_active_users),
      inactiveCount: Number(row.inactive_users),
      ownerCount: Number(row.owner_count),
      adminCount: Number(row.admin_count),
      siteManagerCount: Number(row.site_manager_count),
      supervisorCount: Number(row.supervisor_count),
      unassignedAreasCount: Number(row.unassigned_areas),
      areasWithInactiveSupervisorCount: Number(row.inactive_supervisor_areas),
    },
    recentActivity: {
      days: RECENT_ACTIVITY_DAYS,
      commsInCount: Number(row.comms_in_count),
      commsOutCount: Number(row.comms_out_count),
      drawingsCount: Number(row.drawings_count),
      documentsCount: includeOwnerMetrics ? Number(row.documents_count ?? 0) : null,
    },
    payments: includeOwnerMetrics
      ? {
          unpaidCount: Number(row.unpaid_count ?? 0),
          totalUnpaidAmount: roundMoney(row.total_unpaid_amount),
          overdueUnpaidCount: Number(row.overdue_unpaid_count ?? 0),
          freelanceUnpaidCount: Number(row.freelance_unpaid_count ?? 0),
          agentUnpaidCount: Number(row.agent_unpaid_count ?? 0),
        }
      : null,
  };
}

export class DashboardOverviewRepository {
  /** Mengambil seluruh ringkasan lintas sistem dalam 1 single SQL agregasi (OWNER & ADMIN). */
  static async getSystemOverview(
    includeOwnerMetrics: boolean,
    now = new Date(),
  ): Promise<DashboardSystemOverview> {
    const since = new Date(now.getTime() - RECENT_ACTIVITY_DAYS * 86_400_000);
    const todayJakarta = parseDateOnlyUtc(toBusinessDateString(now, "Asia/Jakarta"));

    const ownerFragments = includeOwnerMetrics
      ? Prisma.sql`
          (SELECT COUNT(*)::int FROM project_documents pd
             JOIN projects p ON p.id = pd.project_id
             JOIN stored_files sf ON sf.id = pd.stored_file_id
            WHERE p.deleted_at IS NULL AND sf.uploaded_at >= ${since}) AS documents_count,
          pay.unpaid_count,
          pay.total_unpaid_amount,
          pay.overdue_unpaid_count,
          pay.freelance_unpaid_count,
          pay.agent_unpaid_count`
      : Prisma.sql`
          NULL::int AS documents_count,
          NULL::int AS unpaid_count,
          NULL::numeric AS total_unpaid_amount,
          NULL::int AS overdue_unpaid_count,
          NULL::int AS freelance_unpaid_count,
          NULL::int AS agent_unpaid_count`;

    const payJoin = includeOwnerMetrics
      ? Prisma.sql`
          CROSS JOIN (
            SELECT
              COUNT(*)::int AS unpaid_count,
              COALESCE(SUM(pr.amount), 0) AS total_unpaid_amount,
              COUNT(*) FILTER (WHERE pr.due_date IS NOT NULL AND pr.due_date < ${todayJakarta})::int AS overdue_unpaid_count,
              COUNT(*) FILTER (WHERE ep.type = 'FREELANCE')::int AS freelance_unpaid_count,
              COUNT(*) FILTER (WHERE ep.type <> 'FREELANCE')::int AS agent_unpaid_count
            FROM payment_records pr
            JOIN external_payees ep ON ep.id = pr.payee_id
            WHERE pr.status = 'UNPAID'
          ) pay`
      : Prisma.empty;

    const [row] = await prisma.$queryRaw<OverviewAggregateRow[]>(Prisma.sql`
      SELECT
        proj.running_projects,
        proj.preparing_projects,
        proj.completed_projects,
        proj.archived_manual_projects,
        proj.without_site_manager,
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
          (SELECT COUNT(*)::int FROM areas a JOIN projects p ON p.id = a.project_id WHERE a.deleted_at IS NULL AND p.archived_at IS NULL AND p.status = 'BERJALAN' AND NOT EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id = a.id AND sma.start_date <= ${todayJakarta} AND (sma.end_date IS NULL OR sma.end_date >= ${todayJakarta}))) AS areas_without_site_manager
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
                AND aa.start_date <= (${now}::timestamptz AT TIME ZONE p.timezone)::date
                AND (aa.end_date IS NULL OR aa.end_date >= (${now}::timestamptz AT TIME ZONE p.timezone)::date)
            )
          )::int AS unassigned_areas,
          COUNT(*) FILTER (
            WHERE EXISTS (
              SELECT 1 FROM area_assignments aa
              JOIN users u ON u.id = aa.supervisor_id
              WHERE aa.area_id = a.id AND u.is_active = false
                AND aa.start_date <= (${now}::timestamptz AT TIME ZONE p.timezone)::date
                AND (aa.end_date IS NULL OR aa.end_date >= (${now}::timestamptz AT TIME ZONE p.timezone)::date)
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
