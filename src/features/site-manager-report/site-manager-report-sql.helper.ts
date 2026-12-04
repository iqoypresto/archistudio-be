import { Prisma, SiteManagerReportType } from "@prisma/client";
import type { SiteManagerReportListFilter } from "./site-manager-report.type.js";

const REPORT_TYPE_SQL: Record<SiteManagerReportType, Prisma.Sql> = {
  [SiteManagerReportType.WEEKLY]: Prisma.sql`sr.type = 'WEEKLY'`,
  [SiteManagerReportType.URGENT]: Prisma.sql`sr.type = 'URGENT'`,
};

function escapeLikePattern(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  return `%${escaped}%`;
}

/** Klausa scope penugasan Site Manager berdasarkan tanggal laporan (WEEKLY/URGENT). */
export function managerAssignmentScopeSql(userId: string): Prisma.Sql {
  const reportDate = Prisma.sql`CASE WHEN sr.type = 'WEEKLY' THEN sr.routine_week_start + 5 ELSE (sr.submitted_at AT TIME ZONE 'Asia/Jakarta')::date END`;
  return Prisma.sql`EXISTS (
    SELECT 1 FROM site_manager_assignments sma
    WHERE sma.area_id = sr.area_id
      AND sma.site_manager_id = ${userId}
      AND sma.start_date <= ${reportDate}
      AND (sma.end_date IS NULL OR sma.end_date >= ${reportDate})
  )`;
}

function buildSearchSql(search: string): Prisma.Sql {
  const pattern = escapeLikePattern(search);
  return Prisma.sql`(
    p.name ILIKE ${pattern} ESCAPE '\\'
    OR p.code ILIKE ${pattern} ESCAPE '\\'
    OR a.name ILIKE ${pattern} ESCAPE '\\'
    OR a.code ILIKE ${pattern} ESCAPE '\\'
    OR u.name ILIKE ${pattern} ESCAPE '\\'
    OR sr.body_blocks::text ILIKE ${pattern} ESCAPE '\\'
  )`;
}

/** Membentuk klausa WHERE SQL terparameterisasi untuk daftar laporan Site Manager (CR-01). */
export function buildSiteManagerReportWhereSql(filter: SiteManagerReportListFilter): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];

  if (filter.userId) conditions.push(managerAssignmentScopeSql(filter.userId));
  if (filter.projectId) conditions.push(Prisma.sql`a.project_id = ${filter.projectId}`);
  if (filter.areaId) conditions.push(Prisma.sql`sr.area_id = ${filter.areaId}`);
  if (filter.type) conditions.push(REPORT_TYPE_SQL[filter.type]);
  if (filter.dateFrom) {
    conditions.push(Prisma.sql`(sr.submitted_at AT TIME ZONE 'Asia/Jakarta')::date >= ${filter.dateFrom}::date`);
  }
  if (filter.dateTo) {
    conditions.push(Prisma.sql`(sr.submitted_at AT TIME ZONE 'Asia/Jakarta')::date <= ${filter.dateTo}::date`);
  }
  if (filter.search) conditions.push(buildSearchSql(filter.search));

  return conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty;
}

/** Membentuk klausa ORDER BY deterministik berdasarkan submitted_at dan id (URGENT tidak di-pin). */
export function buildSiteManagerReportOrderSql(sortOrder: "asc" | "desc"): Prisma.Sql {
  return sortOrder === "asc"
    ? Prisma.sql`ORDER BY sr.submitted_at ASC, sr.id ASC`
    : Prisma.sql`ORDER BY sr.submitted_at DESC, sr.id DESC`;
}
