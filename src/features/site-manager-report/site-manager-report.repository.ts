import { Prisma, SiteManagerReportType, StoragePurpose, StorageTargetType, StoredFileStatus } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import {
  buildSiteManagerReportOrderSql,
  buildSiteManagerReportWhereSql,
  managerAssignmentScopeSql,
} from "./site-manager-report-sql.helper.js";
import type { SiteManagerReportListFilter } from "./site-manager-report.type.js";

const REPORT_SELECT = {
  id: true, type: true, routineWeekStart: true, bodyBlocks: true, submittedAt: true,
  area: { select: { id: true, code: true, name: true, project: { select: { id: true, code: true, name: true } } } },
  author: { select: { id: true, name: true } },
  photos: { orderBy: { position: "asc" as const }, select: { storedFileId: true, caption: true, position: true } },
};

const LIST_FROM_SQL = Prisma.sql`
  FROM site_manager_reports sr
  JOIN areas a ON a.id = sr.area_id
  JOIN projects p ON p.id = a.project_id
  JOIN users u ON u.id = sr.author_id
`;

export class SiteManagerReportRepository {
  static findObligations(userId: string, dueDate: Date, weekStart: Date) {
    return prisma.siteManagerAssignment.findMany({
      where: {
        siteManagerId: userId,
        startDate: { lte: dueDate },
        OR: [{ endDate: null }, { endDate: { gte: dueDate } }],
        area: { deletedAt: null, project: { deletedAt: null, archivedAt: null } },
      },
      select: {
        id: true,
        area: {
          select: {
            id: true, code: true, name: true,
            project: { select: { id: true, code: true, name: true } },
            siteManagerReports: {
              where: { type: SiteManagerReportType.WEEKLY, routineWeekStart: weekStart },
              take: 1,
              select: { id: true, submittedAt: true },
            },
          },
        },
      },
      orderBy: { area: { code: "asc" } },
    });
  }

  static async assertAssignment(areaId: string, userId: string, date: Date): Promise<boolean> {
    return Boolean(await prisma.siteManagerAssignment.findFirst({
      where: {
        areaId,
        siteManagerId: userId,
        startDate: { lte: date },
        OR: [{ endDate: null }, { endDate: { gte: date } }],
        area: { deletedAt: null, project: { deletedAt: null, archivedAt: null } },
      },
      select: { id: true },
    }));
  }

  static async create(input: {
    id: string; areaId: string; authorId: string; type: SiteManagerReportType;
    weekStart: Date | null; blocks: Prisma.InputJsonValue;
    photos: { storedFileId: string; caption: string; position: number }[];
  }) {
    return prisma.$transaction(async (tx) => {
      const fileIds = input.photos.map((item) => item.storedFileId);
      const readyFiles = fileIds.length
        ? await tx.storedFile.findMany({
            where: {
              id: { in: fileIds },
              status: StoredFileStatus.READY,
              purpose: StoragePurpose.SITE_MANAGER_REPORT_PHOTO,
              targetType: StorageTargetType.SITE_MANAGER_REPORT,
              targetId: input.id,
              targetQualifier: input.areaId,
              uploadedById: input.authorId,
            },
            select: { id: true },
          })
        : [];
      if (readyFiles.length !== fileIds.length) throw new ResponseError("SITE_MANAGER_REPORT_PHOTO_INVALID");
      return tx.siteManagerReport.create({
        data: {
          id: input.id, areaId: input.areaId, authorId: input.authorId,
          type: input.type, routineWeekStart: input.weekStart,
          bodyBlocks: input.blocks, photos: { create: input.photos },
        },
        select: REPORT_SELECT,
      });
    });
  }

  static findById(id: string, userId?: string) {
    const scope = userId ? Prisma.sql`AND ${managerAssignmentScopeSql(userId)}` : Prisma.empty;
    return prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT sr.id FROM site_manager_reports sr
      WHERE sr.id = ${id} ${scope}
      LIMIT 1
    `).then(async (rows) => (rows.length
      ? prisma.siteManagerReport.findUnique({ where: { id }, select: REPORT_SELECT })
      : null));
  }

  /** Mengambil daftar laporan Site Manager dengan filter, search, sortOrder & pagination (CR-01). */
  static async findMany(filter: SiteManagerReportListFilter, skip: number, take: number) {
    const whereSql = buildSiteManagerReportWhereSql(filter);
    const orderSql = buildSiteManagerReportOrderSql(filter.sortOrder);
    const [ids, countRows] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT sr.id ${LIST_FROM_SQL}
        ${whereSql}
        ${orderSql}
        OFFSET ${skip} LIMIT ${take}
      `),
      prisma.$queryRaw<{ total: bigint }[]>(Prisma.sql`
        SELECT COUNT(*)::bigint AS total ${LIST_FROM_SQL}
        ${whereSql}
      `),
    ]);
    const totalItems = Number(countRows[0]?.total ?? 0n);
    if (!ids.length) return [[], totalItems] as const;
    const items = await prisma.siteManagerReport.findMany({
      where: { id: { in: ids.map((item) => item.id) } },
      select: REPORT_SELECT,
    });
    const byId = new Map(items.map((item) => [item.id, item]));
    return [ids.map((item) => byId.get(item.id)!).filter(Boolean), totalItems] as const;
  }
}
