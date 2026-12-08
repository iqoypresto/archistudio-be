import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";
import { Prisma, SiteManagerReportType, StoragePurpose, StorageTargetType, StoredFileStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

const REPORT_SELECT = {
  id: true, type: true, routineWeekStart: true, bodyBlocks: true, submittedAt: true,
  area: { select: { id: true, code: true, name: true, project: { select: { id: true, code: true, name: true } } } },
  author: { select: { id: true, name: true } },
  photos: { orderBy: { position: "asc" as const }, select: { storedFileId: true, caption: true, position: true } },
};

function managerAssignmentScope(userId: string) {
  const reportDate = Prisma.sql`CASE WHEN sr.type = 'WEEKLY' THEN sr.routine_week_start + 5 ELSE (sr.submitted_at AT TIME ZONE ${BUSINESS_TIMEZONE})::date END`;
  return Prisma.sql`EXISTS (
    SELECT 1 FROM site_manager_assignments sma
    WHERE sma.area_id = sr.area_id
      AND sma.site_manager_id = ${userId}
      AND sma.start_date <= ${reportDate}
      AND (sma.end_date IS NULL OR sma.end_date >= ${reportDate})
  )`;
}

export class SiteManagerReportRepository {
  static findObligations(userId: string, dueDate: Date, weekStart: Date) {
    return prisma.siteManagerAssignment.findMany({
      where: { siteManagerId: userId, startDate: { lte: dueDate }, area: { deletedAt: null, project: { deletedAt: null, archivedAt: null } } },
      select: {
        id: true, startDate: true, endDate: true, area: { select: { id: true, code: true, name: true, project: { select: { id: true, code: true, name: true, startDate: true, endDate: true } }, siteManagerReports: { where: { type: SiteManagerReportType.WEEKLY, routineWeekStart: { lte: weekStart } }, select: { id: true, routineWeekStart: true, submittedAt: true } } } },
      },
      orderBy: { area: { code: "asc" } },
    });
  }

  static async assertAssignment(areaId: string, userId: string, date: Date): Promise<boolean> {
    return Boolean(await prisma.siteManagerAssignment.findFirst({ where: { areaId, siteManagerId: userId, startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }], area: { deletedAt: null, project: { deletedAt: null, archivedAt: null } } }, select: { id: true } }));
  }

  static async create(input: { id: string; areaId: string; authorId: string; type: SiteManagerReportType; weekStart: Date | null; blocks: Prisma.InputJsonValue; photos: { storedFileId: string; caption: string; position: number }[] }) {
    return prisma.$transaction(async (tx) => {
      const fileIds = input.photos.map((item) => item.storedFileId);
      const readyFiles = fileIds.length ? await tx.storedFile.findMany({ where: { id: { in: fileIds }, status: StoredFileStatus.READY, purpose: StoragePurpose.SITE_MANAGER_REPORT_PHOTO, targetType: StorageTargetType.SITE_MANAGER_REPORT, targetId: input.id, targetQualifier: input.areaId, uploadedById: input.authorId }, select: { id: true } }) : [];
      if (readyFiles.length !== fileIds.length) throw new ResponseError("SITE_MANAGER_REPORT_PHOTO_INVALID");
      return tx.siteManagerReport.create({
        data: { id: input.id, areaId: input.areaId, authorId: input.authorId, type: input.type, routineWeekStart: input.weekStart, bodyBlocks: input.blocks, photos: { create: input.photos } },
        select: REPORT_SELECT,
      });
    });
  }

  static findById(id: string, userId?: string) {
    const scope = userId ? Prisma.sql`AND ${managerAssignmentScope(userId)}` : Prisma.empty;
    return prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT sr.id FROM site_manager_reports sr
      WHERE sr.id = ${id} ${scope}
      LIMIT 1
    `).then(async (rows) => rows.length
      ? prisma.siteManagerReport.findUnique({ where: { id }, select: REPORT_SELECT })
      : null);
  }

  static async findMany(userId: string | undefined, skip: number, take: number) {
    const scope = userId ? Prisma.sql`WHERE ${managerAssignmentScope(userId)}` : Prisma.empty;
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
      where: { id: { in: ids.map((item) => item.id) } }, select: REPORT_SELECT,
    });
    const byId = new Map(items.map((item) => [item.id, item]));
    return [ids.map((item) => byId.get(item.id)!).filter(Boolean), Number(countRows[0]?.total ?? 0)] as const;
  }
}
