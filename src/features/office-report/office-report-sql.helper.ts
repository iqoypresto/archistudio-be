import { Prisma, ReportType } from "@prisma/client";
import { parseDateOnlyUtc } from "../../helpers/date.helper.js";
import type { OfficeReportListQuery } from "./office-report.type.js";

const REPORT_TYPE_SQL: Record<ReportType, Prisma.Sql> = {
  [ReportType.WORK]: Prisma.sql`dr.report_type = 'WORK'`,
  [ReportType.NO_WORK]: Prisma.sql`dr.report_type = 'NO_WORK'`,
};

const OPEN_REVISION_EXISTS_SQL = Prisma.sql`EXISTS (
  SELECT 1
  FROM daily_report_revision_requests rr
  WHERE rr.report_id = dr.id AND rr.status = 'OPEN'
)`;

function escapeLikePattern(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  return `%${escaped}%`;
}

function buildStatusFilterSql(statusFilter: OfficeReportListQuery["statusFilter"]): Prisma.Sql | null {
  if (statusFilter === "REVISION_REQUESTED") return OPEN_REVISION_EXISTS_SQL;
  if (statusFilter === "LATE") return Prisma.sql`dr.is_late = true`;
  if (statusFilter === "ON_TIME") return Prisma.sql`dr.is_late = false`;
  return null;
}

function buildDateFilterSql(query: OfficeReportListQuery): Prisma.Sql[] {
  if (query.reportDate) {
    return [Prisma.sql`dr.report_date = ${parseDateOnlyUtc(query.reportDate)}`];
  }
  const conditions: Prisma.Sql[] = [];
  if (query.dateFrom) conditions.push(Prisma.sql`dr.report_date >= ${parseDateOnlyUtc(query.dateFrom)}`);
  if (query.dateTo) conditions.push(Prisma.sql`dr.report_date <= ${parseDateOnlyUtc(query.dateTo)}`);
  return conditions;
}

function buildSearchSql(search: string): Prisma.Sql {
  const pattern = escapeLikePattern(search);
  return Prisma.sql`(
    dr.report_number ILIKE ${pattern} ESCAPE '\\'
    OR COALESCE(dr.progress_text, '') ILIKE ${pattern} ESCAPE '\\'
    OR COALESCE(dr.no_work_reason, '') ILIKE ${pattern} ESCAPE '\\'
    OR a.name ILIKE ${pattern} ESCAPE '\\'
    OR a.code ILIKE ${pattern} ESCAPE '\\'
    OR p.name ILIKE ${pattern} ESCAPE '\\'
    OR p.code ILIKE ${pattern} ESCAPE '\\'
    OR u.name ILIKE ${pattern} ESCAPE '\\'
  )`;
}

/** Membentuk klausa WHERE terparameterisasi untuk daftar laporan harian Office (CR-01). */
export function buildOfficeReportsWhereSql(query: OfficeReportListQuery): Prisma.Sql {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`dr.status = 'SUBMITTED'`,
    Prisma.sql`a.deleted_at IS NULL`,
    Prisma.sql`p.deleted_at IS NULL`,
    ...buildDateFilterSql(query),
  ];

  if (query.projectId) conditions.push(Prisma.sql`a.project_id = ${query.projectId}`);
  if (query.areaId) conditions.push(Prisma.sql`dr.area_id = ${query.areaId}`);
  if (query.supervisorId) conditions.push(Prisma.sql`dr.supervisor_id = ${query.supervisorId}`);
  if (query.reportType) conditions.push(REPORT_TYPE_SQL[query.reportType]);

  const statusSql = buildStatusFilterSql(query.statusFilter);
  if (statusSql) conditions.push(statusSql);
  if (query.search) conditions.push(buildSearchSql(query.search));

  return Prisma.join(conditions, " AND ");
}

function buildSecondaryOrderSql(
  sortBy: OfficeReportListQuery["sortBy"],
  sortOrder: OfficeReportListQuery["sortOrder"],
): Prisma.Sql {
  if (sortBy === "createdAt") {
    return sortOrder === "asc"
      ? Prisma.sql`dr.created_at ASC, dr.id ASC`
      : Prisma.sql`dr.created_at DESC, dr.id DESC`;
  }
  if (sortBy === "submittedAt") {
    return sortOrder === "asc"
      ? Prisma.sql`dr.submitted_at ASC, dr.id ASC`
      : Prisma.sql`dr.submitted_at DESC, dr.id DESC`;
  }
  return sortOrder === "asc"
    ? Prisma.sql`dr.report_date ASC, dr.id ASC`
    : Prisma.sql`dr.report_date DESC, dr.id DESC`;
}

/** Membentuk ORDER BY prioritas Office: revisi terbuka selalu teratas, lalu sortBy & tie-breaker id. */
export function buildOfficeReportsPriorityOrderSql(
  sortBy: OfficeReportListQuery["sortBy"],
  sortOrder: OfficeReportListQuery["sortOrder"],
): Prisma.Sql {
  const secondaryOrder = buildSecondaryOrderSql(sortBy, sortOrder);
  return Prisma.sql`ORDER BY CASE WHEN ${OPEN_REVISION_EXISTS_SQL} THEN 0 ELSE 1 END ASC, ${secondaryOrder}`;
}
