import { Prisma, StoredFileStatus, StoragePurpose, StorageTargetType, UploadSessionPhotoStatus, UploadSessionStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { assertReportSubmissionAllowed } from "./report-submission.policy.js";
import { buildPhotoCreateRows, REPORT_DETAIL_INCLUDE, type ReportMutationData } from "./report.prisma.js";
import type { ReportPhotoInput } from "./report.type.js";

export class ReportFinalizeRepository {
static async finalizeAndCreateReport(input: {
    sessionId: string;
    finalizingAt: Date;
    report: {
      reportNumber: string; areaId: string; supervisorId: string; reportDate: Date;
      data: ReportMutationData; photos: ReportPhotoInput[];
      submittedAt: Date; archivedAt: Date | null; isLate: boolean; signedByName: string; signedByTitle: string;
    };
  }) {
    const storedFileIds = input.report.photos.map((photo) => photo.storedFileId);
    const created = await prisma.$transaction(async (tx) => {
      const area = await tx.area.findFirst({
        where: { id: input.report.areaId, deletedAt: null, project: { deletedAt: null } },
        select: {
          id: true,
          project: {
            select: {
              id: true, code: true, startDate: true, endDate: true, status: true,
              archivedAt: true, timezone: true, routineHolidays: true,
            },
          },
          assignments: { select: { supervisorId: true, startDate: true, endDate: true } },
          reports: { select: { reportDate: true, status: true } },
        },
      });
      if (!area) return null;
      assertReportSubmissionAllowed(
        area,
        input.report.supervisorId,
        input.report.reportDate.toISOString().slice(0, 10),
        new Date(),
      );
      const session = await tx.reportUploadSession.findUniqueOrThrow({
        where: { id: input.sessionId }, include: { photos: { include: { storedFile: true } } },
      });
      if (
        session.status !== UploadSessionStatus.FINALIZING ||
        session.updatedAt.getTime() !== input.finalizingAt.getTime() ||
        session.areaId !== input.report.areaId ||
        session.supervisorId !== input.report.supervisorId ||
        session.reportDate.getTime() !== input.report.reportDate.getTime()
      ) return null;
      const validPhotos = session.photos.filter((item) => item.status === UploadSessionPhotoStatus.PENDING &&
        item.storedFile.status === StoredFileStatus.READY && item.storedFile.purpose === StoragePurpose.REPORT_PHOTO &&
        item.storedFile.uploadedById === input.report.supervisorId &&
        item.storedFile.targetType === StorageTargetType.REPORT_UPLOAD_SESSION && item.storedFile.targetId === input.sessionId);
      if (!storedFileIds.length || storedFileIds.some((id) => !validPhotos.some((item) => item.storedFileId === id))) {
        return null;
      }
      const created = await tx.dailyReport.create({
        data: {
          reportNumber: input.report.reportNumber, areaId: input.report.areaId,
          supervisorId: input.report.supervisorId, reportDate: input.report.reportDate,
          status: "SUBMITTED", ...input.report.data,
          photos: { create: buildPhotoCreateRows(input.report.photos) },
          submittedAt: input.report.submittedAt, archivedAt: input.report.archivedAt,
          isLate: input.report.isLate, signedByName: input.report.signedByName,
          signedByTitle: input.report.signedByTitle,
        }, select: { id: true },
      });
      await tx.reportUploadSessionPhoto.updateMany({
        where: { sessionId: input.sessionId, storedFileId: { in: storedFileIds } }, data: { status: UploadSessionPhotoStatus.ATTACHED },
      });
      await tx.reportUploadSession.update({ where: { id: input.sessionId }, data: { status: UploadSessionStatus.COMMITTED } });
      return created;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      // Remote database round trips can exceed Prisma's default five seconds.
      maxWait: 5_000,
      timeout: 30_000,
    });
    if (!created) return null;
    // Read response-only relations after commit so they cannot expire the write transaction.
    return prisma.dailyReport.findUniqueOrThrow({
      where: { id: created.id }, include: REPORT_DETAIL_INCLUDE,
    });
  }
}
