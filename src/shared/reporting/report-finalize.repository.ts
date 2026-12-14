import { readyReportPhotoWhere, hasExactReportPhotos } from "../uploads/report-photo-eligibility.js";
import { lockSubmissionScope } from "./report-scope-lock.repository.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { submissionContext } from "./report-schedule.repository.js";
import { retryTransaction } from "../../core/database/transaction-retry.js";
import { lockReportUpload, lockUploadFiles } from "../uploads/upload-lock.repository.js";
import { Prisma, UploadSessionPhotoStatus, UploadSessionStatus } from "@prisma/client";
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
    const created = await retryTransaction(() => prisma.$transaction(async (tx) => {
      if (!await lockSubmissionScope(tx, input.report.areaId)) return null;
      await lockReportUpload(tx, input.sessionId);
      await lockUploadFiles(tx, storedFileIds);
      const area = await submissionContext(tx, input.report.areaId,
        input.report.reportDate.toISOString().slice(0, 10), input.report.supervisorId);
      if (!area) return null;
      assertReportSubmissionAllowed(
        area,
        input.report.supervisorId,
        input.report.reportDate.toISOString().slice(0, 10),
        new Date(),
      );
      const session = await tx.reportUploadSession.findUniqueOrThrow({
        where: { id: input.sessionId }, select: {
          status: true, updatedAt: true, areaId: true, supervisorId: true, reportDate: true,
          photos: { where: { storedFileId: { in: storedFileIds }, status: "PENDING",
            storedFile: { is: readyReportPhotoWhere({ purpose: "REPORT_PHOTO", uploadedById: input.report.supervisorId,
              targetType: "REPORT_UPLOAD_SESSION", targetId: input.sessionId }) } }, select: { storedFileId: true } },
        },
      });
      if (
        session.status !== UploadSessionStatus.FINALIZING ||
        session.updatedAt.getTime() !== input.finalizingAt.getTime() ||
        session.areaId !== input.report.areaId ||
        session.supervisorId !== input.report.supervisorId ||
        session.reportDate.getTime() !== input.report.reportDate.getTime()
      ) return null;
      if (!hasExactReportPhotos(storedFileIds, session.photos.map(photo => ({ id: photo.storedFileId })), 15)) return null;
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
      const attached = await tx.reportUploadSessionPhoto.updateMany({
        where: { sessionId: input.sessionId, storedFileId: { in: storedFileIds }, status: "PENDING" }, data: { status: UploadSessionPhotoStatus.ATTACHED },
      });
      if (attached.count !== storedFileIds.length) throw new ResponseError("INVALID_FILE_REFERENCE");
      const committed = await tx.reportUploadSession.updateMany({ where: {
        id: input.sessionId, status: "FINALIZING", updatedAt: input.finalizingAt,
      }, data: { status: UploadSessionStatus.COMMITTED } });
      if (committed.count !== 1) throw new ResponseError("UPLOAD_SESSION_FINALIZING");
      return created;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      // Bounded transaction; external I/O is excluded and P2034 retries are limited.
      maxWait: 2_000,
      timeout: 10_000,
    }));
    if (!created) return null;
    // Read response-only relations after commit so they cannot expire the write transaction.
    return prisma.dailyReport.findUniqueOrThrow({
      where: { id: created.id }, include: REPORT_DETAIL_INCLUDE,
    });
  }
}
