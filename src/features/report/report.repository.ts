import { DriveUploadSessionStatus, Prisma, ReportStatus, StoragePurpose, StorageTargetType, StoredFileStatus } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import {
  buildPhotoCreateRows,
  replacePhotosInTx,
  REPORT_DETAIL_INCLUDE,
  REPORT_LIST_SELECT,
  type ReportListRecord,
  type ReportMutationData,
} from "./report.prisma.js";
import type { ReportPhotoInput, ReportTabCounts } from "./report.type.js";

interface ReportTabCountRow {
  active_count: number;
  archived_count: number;
}

async function fetchOfficeReportTabCounts(): Promise<ReportTabCounts> {
  const [row] = await prisma.$queryRaw<ReportTabCountRow[]>(Prisma.sql`
    SELECT
      COUNT(*) FILTER (WHERE dr.archived_at IS NULL)::int AS active_count,
      COUNT(*) FILTER (WHERE dr.archived_at IS NOT NULL)::int AS archived_count
    FROM daily_reports dr
    JOIN areas a ON a.id = dr.area_id
    JOIN projects p ON p.id = a.project_id
    WHERE dr.status = 'SUBMITTED' AND a.deleted_at IS NULL AND p.deleted_at IS NULL
  `);
  return {
    active: Number(row?.active_count ?? 0),
    archived: Number(row?.archived_count ?? 0),
  };
}

export class ReportRepository {
  static findReadyRevisionPhotoIds(reportId: string, ids: string[], uploadedById: string) {
    return prisma.storedFile.findMany({
      where: {
        id: { in: ids }, purpose: StoragePurpose.REPORT_PHOTO,
        targetType: StorageTargetType.REPORT, targetId: reportId,
        uploadedById, status: StoredFileStatus.READY,
        uploadSession: { is: { status: DriveUploadSessionStatus.COMPLETED, expiresAt: { gt: new Date() } } },
      },
      select: { id: true },
    });
  }

  /** Mengambil konteks area, penugasan, laporan terkirim, dan buka kunci untuk submit (1 JOIN query). */
  static async findAreaContextForSubmit(areaId: string) {
    return prisma.area.findFirst({
      relationLoadStrategy: "join",
      where: { id: areaId, deletedAt: null, project: { deletedAt: null } },
      select: {
        id: true,
        code: true,
        project: {
          select: {
            id: true,
            code: true,
            startDate: true,
            endDate: true,
            timezone: true,
            routineHolidays: true,
          },
        },
        assignments: { select: { supervisorId: true, startDate: true, endDate: true } },
        reports: {
          select: { id: true, reportDate: true, status: true, supervisorId: true },
        },
        unlocks: {
          orderBy: { unlockedThroughDate: "desc" },
          take: 1,
          select: { unlockedThroughDate: true },
        },
      },
    });
  }

  /** Mengambil detail lengkap laporan harian beserta relasi & revisinya (1 JOIN query). */
  static async findReportDetailById(reportId: string) {
    return prisma.dailyReport.findFirst({
      relationLoadStrategy: "join",
      where: {
        id: reportId,
        area: { deletedAt: null, project: { deletedAt: null } },
      },
      include: REPORT_DETAIL_INCLUDE,
    });
  }

  /** Mengambil daftar laporan berpaginasi, total data, dan hitungan tab secara paralel. */
  static async findReportsPaginated(params: {
    where: Prisma.DailyReportWhereInput;
    skip: number;
    take: number;
    orderBy: Prisma.DailyReportOrderByWithRelationInput;
    includeTabCounts?: boolean;
  }): Promise<readonly [ReportListRecord[], number, ReportTabCounts?]> {
    const [rows, totalItems, tabCounts] = await Promise.all([
      prisma.dailyReport.findMany({
        relationLoadStrategy: "join",
        where: params.where,
        skip: params.skip,
        take: params.take,
        orderBy: params.orderBy,
        select: REPORT_LIST_SELECT,
      }),
      prisma.dailyReport.count({ where: params.where }),
      params.includeTabCounts ? fetchOfficeReportTabCounts() : Promise.resolve(undefined),
    ]);
    return tabCounts ? [rows, totalItems, tabCounts] : [rows, totalItems];
  }

  /** Menyimpan laporan dan foto langsung sebagai SUBMITTED dalam satu transaksi DB. */
  static async createSubmittedReport(input: {
    reportNumber: string; areaId: string; supervisorId: string; reportDate: Date;
    data: ReportMutationData; photos: ReportPhotoInput[]; submittedAt: Date;
    archivedAt: Date | null; isLate: boolean; signedByName: string; signedByTitle: string;
  }) {
    return prisma.dailyReport.create({
      data: {
        reportNumber: input.reportNumber, areaId: input.areaId,
        supervisorId: input.supervisorId, reportDate: input.reportDate,
        status: ReportStatus.SUBMITTED, ...input.data,
        photos: { create: buildPhotoCreateRows(input.photos) },
        submittedAt: input.submittedAt, archivedAt: input.archivedAt,
        isLate: input.isLate, signedByName: input.signedByName,
        signedByTitle: input.signedByTitle,
      },
      include: REPORT_DETAIL_INCLUDE,
    });
  }

  /** Mencatat snapshot revisi dan memperbarui laporan terkirim oleh Owner secara atomik (ADR-05, BR-24). */
  static async reviseReportTransaction(input: {
    reportId: string;
    revisedById: string;
    revisionNo: number;
    changeSummary: string;
    previousSnapshotJson: Prisma.InputJsonValue;
    data: ReportMutationData;
    photos?: ReportPhotoInput[];
    revisedAt: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      await tx.reportRevision.create({
        data: {
          reportId: input.reportId,
          revisionNo: input.revisionNo,
          revisedById: input.revisedById,
          changeSummary: input.changeSummary,
          previousSnapshotJson: input.previousSnapshotJson,
        },
      });
      await replacePhotosInTx(tx, input.reportId, input.photos);
      return tx.dailyReport.update({
        where: { id: input.reportId },
        data: {
          ...input.data,
          isRevised: true,
          revisionNo: input.revisionNo,
          revisedAt: input.revisedAt,
          revisedById: input.revisedById,
        },
        include: REPORT_DETAIL_INCLUDE,
      });
    });
  }
}
