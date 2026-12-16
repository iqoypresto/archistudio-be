import { Prisma } from "@prisma/client";
import type { DashboardSystemOverview } from "./dashboard.type.js";

export const RECENT_ACTIVITY_DAYS = 7;

export interface OverviewAggregateRow {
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

export function mapOverviewRow(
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

export function buildOwnerOverviewSql(includeOwnerMetrics: boolean, since: Date, todayJakarta: Date) {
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
            (fl.freelance_unpaid_count + flc.freelance_unpaid_count + ag.agent_unpaid_count)::int AS unpaid_count,
            (fl.freelance_unpaid_amount + flc.freelance_remaining_amount + ag.agent_remaining_amount) AS total_unpaid_amount,
            fl.overdue_unpaid_count,
            (fl.freelance_unpaid_count + flc.freelance_unpaid_count)::int AS freelance_unpaid_count,
            ag.agent_unpaid_count
          FROM (
            SELECT
              COUNT(*)::int AS freelance_unpaid_count,
              COALESCE(SUM(pr.amount), 0)::numeric AS freelance_unpaid_amount,
              COUNT(*) FILTER (WHERE pr.due_date IS NOT NULL AND pr.due_date < ${todayJakarta})::int AS overdue_unpaid_count
            FROM payment_records pr
            JOIN external_payees ep ON ep.id = pr.payee_id
            WHERE ep.type = 'FREELANCE' AND pr.status = 'UNPAID'
          ) fl
          CROSS JOIN (
            SELECT
              COUNT(*) FILTER (WHERE fc.remaining > 0)::int AS freelance_unpaid_count,
              COALESCE(SUM(GREATEST(fc.remaining, 0)), 0)::numeric AS freelance_remaining_amount
            FROM (
              SELECT
                ac.contract_amount - COALESCE(SUM(ap.amount) FILTER (WHERE ap.status = 'ACTIVE'), 0) AS remaining
              FROM agent_contracts ac
              JOIN external_payees ep ON ep.id = ac.payee_id
              LEFT JOIN agent_payments ap ON ap.contract_id = ac.id
              WHERE ep.type = 'FREELANCE'
              GROUP BY ac.id, ac.contract_amount
            ) fc
          ) flc
          CROSS JOIN (
            SELECT
              COUNT(*) FILTER (WHERE c.remaining > 0)::int AS agent_unpaid_count,
              COALESCE(SUM(GREATEST(c.remaining, 0)), 0)::numeric AS agent_remaining_amount
            FROM (
              SELECT
                ac.contract_amount - COALESCE(SUM(ap.amount) FILTER (WHERE ap.status = 'ACTIVE'), 0) AS remaining
              FROM agent_contracts ac
              JOIN external_payees ep ON ep.id = ac.payee_id
              LEFT JOIN agent_payments ap ON ap.contract_id = ac.id
              WHERE ep.type = 'AGENT'
              GROUP BY ac.id, ac.contract_amount
            ) c
          ) ag
        ) pay`
    : Prisma.empty;

  return { ownerFragments, payJoin };
}
