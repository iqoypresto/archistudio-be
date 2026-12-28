import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";
import { Prisma, SiteManagerReportType } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";

export const REPORT_LIST_SELECT = {
  id: true, type: true, eventDate: true, routineWeekStart: true, routineWeekEnd: true, bodyBlocks: true, submittedAt: true,
  area: { select: { id: true, code: true, name: true, project: { select: { id: true, code: true, name: true } } } },
  author: { select: { id: true, name: true } },
  photos: { orderBy: { position: "asc" as const }, select: { storedFileId: true, caption: true, position: true, storedFile: { select: { fileName: true, mimeType: true, sizeBytes: true } } } },
};

export const REPORT_SELECT = {
  id: true, type: true, eventDate: true, routineWeekStart: true, routineWeekEnd: true, bodyBlocks: true, submittedAt: true,
  area: { select: { id: true, code: true, name: true, project: { select: { id: true, code: true, name: true, location: true, clientName: true } } } },
  author: { select: { id: true, name: true, jobTitle: true } },
  photos: { orderBy: { position: "asc" as const }, select: { storedFileId: true, caption: true, position: true, storedFile: { select: { fileName: true, mimeType: true, sizeBytes: true } } } },
};

function managerAssignmentScope(userId: string) {
  const reportDate = Prisma.sql`CASE WHEN sr.type = 'WEEKLY' THEN sr.routine_week_start + 5 ELSE COALESCE(sr.event_date, (sr.submitted_at AT TIME ZONE ${BUSINESS_TIMEZONE})::date) END`;
  return Prisma.sql`EXISTS (
    SELECT 1 FROM site_manager_assignments sma
    WHERE sma.area_id = sr.area_id
      AND sma.site_manager_id = ${userId}
      AND sma.start_date <= ${reportDate}
      AND (sma.end_date IS NULL OR sma.end_date >= ${reportDate})
  )`;
}

function effectiveReportDateSql() {
  return Prisma.sql`CASE WHEN sr.type = 'WEEKLY' THEN COALESCE(sr.routine_week_start, (sr.submitted_at AT TIME ZONE ${BUSINESS_TIMEZONE})::date) ELSE COALESCE(sr.event_date, (sr.submitted_at AT TIME ZONE ${BUSINESS_TIMEZONE})::date) END`;
}

export class SiteManagerReportRepository {
  static findProjects(userId: string) {
    return prisma.$queryRaw<{ id: string; code: string; name: string }[]>(Prisma.sql`
      SELECT DISTINCT p.id,p.code,p.name FROM site_manager_reports sr JOIN areas a ON a.id=sr.area_id JOIN projects p ON p.id=a.project_id
      WHERE a.deleted_at IS NULL AND p.deleted_at IS NULL AND ${managerAssignmentScope(userId)} ORDER BY p.name,p.id`);
  }
  static findObligations(userId: string, dueDate: Date, weekStart: Date) {
    return prisma.siteManagerAssignment.findMany({
      where: { siteManagerId: userId, startDate: { lte: dueDate }, area: { deletedAt: null, project: { deletedAt: null, status: "BERJALAN" } } },
      select: {
        id: true, startDate: true, endDate: true, area: { select: { id: true, code: true, name: true, project: { select: { id: true, code: true, name: true, startDate: true, operationalStartDate: true, endDate: true, completedAt: true } }, siteManagerReports: { where: { type: SiteManagerReportType.WEEKLY, routineWeekStart: { lte: weekStart } }, select: { id: true, routineWeekStart: true, routineWeekEnd: true, submittedAt: true } } } },
      },
      orderBy: { area: { code: "asc" } },
    });
  }

  static findById(id: string, userId?: string) {
    const scope = userId ? Prisma.sql`AND ${managerAssignmentScope(userId)}` : Prisma.empty;
    return prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT sr.id FROM site_manager_reports sr
      WHERE sr.id = ${id} ${scope} AND EXISTS (SELECT 1 FROM areas a JOIN projects p ON p.id=a.project_id WHERE a.id=sr.area_id AND a.deleted_at IS NULL AND p.deleted_at IS NULL)
      LIMIT 1
    `).then(async (rows) => rows.length
      ? prisma.siteManagerReport.findUnique({ where: { id }, select: REPORT_SELECT })
      : null);
  }

  static async findMany(
    userId: string | undefined,
    skip: number,
    take: number,
    filters: { projectId?: string; areaId?: string; type?: string; dateFrom?: string; dateTo?: string } = {},
  ) {
    const conditions = [Prisma.sql`EXISTS (SELECT 1 FROM areas a JOIN projects p ON p.id=a.project_id WHERE a.id=sr.area_id AND a.deleted_at IS NULL AND p.deleted_at IS NULL)`];
    if (userId) conditions.push(managerAssignmentScope(userId));
    if (filters.areaId) conditions.push(Prisma.sql`sr.area_id=${filters.areaId}`);
    if (filters.projectId) conditions.push(Prisma.sql`EXISTS (SELECT 1 FROM areas a WHERE a.id=sr.area_id AND a.project_id=${filters.projectId})`);
    if (filters.type) conditions.push(Prisma.sql`sr.type::text=${filters.type}`);
    if (filters.dateFrom) conditions.push(Prisma.sql`(${effectiveReportDateSql()}) >= ${filters.dateFrom}::date`);
    if (filters.dateTo) conditions.push(Prisma.sql`(${effectiveReportDateSql()}) <= ${filters.dateTo}::date`);
    const scope = Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
    const [ids, countRows] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT sr.id FROM site_manager_reports sr
        ${scope}
        ORDER BY sr.submitted_at DESC, sr.id DESC
        OFFSET ${skip} LIMIT ${take}
      `),
      prisma.$queryRaw<{ total: bigint }[]>(Prisma.sql`
        SELECT COUNT(*)::bigint AS total FROM site_manager_reports sr ${scope}
      `),
    ]);
    if (!ids.length) return [[], Number(countRows[0]?.total ?? 0)] as const;
    const items = await prisma.siteManagerReport.findMany({
      where: { id: { in: ids.map((item) => item.id) } }, select: REPORT_LIST_SELECT,
    });
    const byId = new Map(items.map((item) => [item.id, item]));
    return [ids.map((item) => byId.get(item.id)!).filter(Boolean), Number(countRows[0]?.total ?? 0)] as const;
  }
}
