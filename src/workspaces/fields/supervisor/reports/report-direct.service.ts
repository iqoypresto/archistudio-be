import { BUSINESS_TIMEZONE } from "../../../../core/time/business-date.js";
import { Prisma, ReportStatus, StoragePurpose, StorageTargetType, StoredFileStatus, UploadSessionPhotoStatus } from "@prisma/client";
import { isPastCutoff, parseDateOnlyUtc } from "../../../../core/time/business-date.js";
import { logger } from "../../../../core/config/logger.config.js";
import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { archiveTimestamp } from "../../../../shared/reporting/report-archive.helper.js";
import { extractMutationFields, hydrateReportDetail } from "../../../../shared/reporting/report.guard.js";
import { assertSubmitCompleteness, buildReportNumber, toIsoDateOnly } from "../../../../shared/reporting/report.helper.js";
import { assertReportSubmissionAllowed } from "../../../../shared/reporting/report-submission.policy.js";
import { enrichReportPhotoMetadata } from "../../../../shared/reporting/report.metadata.js";
import { ReportRepository } from "../../../../shared/reporting/report.repository.js";
import type { SubmitNewBody } from "../../../../shared/reporting/report.type.js";
import { ReportUploadSessionRepository } from "../../../../shared/reporting/report-upload-session.repository.js";

export class ReportDirectService {
  static async submit(body: SubmitNewBody, user: AuthenticatedUser) {
    const area = await ReportRepository.findAreaContextForSubmit(body.areaId, body.reportDate, user.id);
    if (!area) throw new ResponseError("RESOURCE_NOT_FOUND");
    const existing = area.reports.find((report) => toIsoDateOnly(report.reportDate) === body.reportDate);
    if (existing?.status === ReportStatus.SUBMITTED && existing.supervisorId === user.id) {
      const prior = await ReportRepository.findReportDetailById(existing.id);
      if (prior) return hydrateReportDetail(prior);
    }
    if (existing) throw new ResponseError("REPORT_ALREADY_EXISTS");
    assertReportSubmissionAllowed(area, user.id, body.reportDate, new Date());
    assertSubmitCompleteness({ ...body, photosCount: body.photos.length });
    const finalizingAt = await ReportUploadSessionRepository.claimForFinalizing(
      body.sessionId,
      user.id,
      new Date(),
    );
    if (!finalizingAt) throw new ResponseError("UPLOAD_SESSION_FINALIZING");
    try {
      return await ReportDirectService.persistClaimedSubmission(body, user, area, finalizingAt);
    } catch (error) {
      await ReportDirectService.releaseClaim(body.sessionId, user.id, finalizingAt);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ResponseError("REPORT_ALREADY_EXISTS");
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        throw new ResponseError("CONFLICT", "Laporan sedang diproses. Muat ulang daftar tugas dan coba kembali.");
      }
      throw error;
    }
  }

  private static async persistClaimedSubmission(
    body: SubmitNewBody,
    user: AuthenticatedUser,
    area: NonNullable<Awaited<ReturnType<typeof ReportRepository.findAreaContextForSubmit>>>,
    finalizingAt: Date,
  ) {
    const session = await ReportUploadSessionRepository.findOwned(body.sessionId, user.id);
    if (!session || session.updatedAt.getTime() !== finalizingAt.getTime()) {
      throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    }
    if (session.areaId !== area.id || toIsoDateOnly(session.reportDate) !== body.reportDate) {
      throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    }
    assertReadyPhotos(session.photos, body, user.id);
    const photos = await enrichReportPhotoMetadata(body.photos, area.project.timezone);
    const submittedAt = new Date();
    const created = await ReportUploadSessionRepository.finalizeAndCreateReport({
      sessionId: body.sessionId,
      finalizingAt,
      report: buildReportInput(body, user, area, photos ?? [], submittedAt),
    });
    if (!created) throw new ResponseError("INVALID_FILE_REFERENCE");
    return hydrateReportDetail(created);
  }

  private static async releaseClaim(sessionId: string, userId: string, finalizingAt: Date) {
    try {
      await ReportUploadSessionRepository.releaseFinalizing(sessionId, userId, finalizingAt);
    } catch {
      logger.error("Failed to release report finalization lease", { sessionId });
    }
  }
}

function assertReadyPhotos(
  sessionPhotos: Awaited<ReturnType<typeof ReportUploadSessionRepository.findOwned>> extends infer T
    ? NonNullable<T> extends { photos: infer P } ? P : never
    : never,
  body: SubmitNewBody,
  userId: string,
): void {
  const readyIds = new Set(sessionPhotos.filter((item) =>
    item.status === UploadSessionPhotoStatus.PENDING &&
    item.storedFile.status === StoredFileStatus.READY &&
    item.storedFile.uploadedById === userId &&
    item.storedFile.purpose === StoragePurpose.REPORT_PHOTO &&
    item.storedFile.targetType === StorageTargetType.REPORT_UPLOAD_SESSION &&
    item.storedFile.targetId === body.sessionId,
  ).map((item) => item.storedFileId));
  if (body.photos.some((photo) => !readyIds.has(photo.storedFileId))) {
    throw new ResponseError("INVALID_FILE_REFERENCE");
  }
}

function buildReportInput(
  body: SubmitNewBody,
  user: AuthenticatedUser,
  area: NonNullable<Awaited<ReturnType<typeof ReportRepository.findAreaContextForSubmit>>>,
  photos: NonNullable<Awaited<ReturnType<typeof enrichReportPhotoMetadata>>>,
  submittedAt: Date,
) {
  const reportDate = parseDateOnlyUtc(body.reportDate);
  return {
    reportNumber: buildReportNumber(area.project.code, area.code, body.reportDate),
    areaId: area.id,
    supervisorId: user.id,
    reportDate,
    data: extractMutationFields(body),
    photos,
    submittedAt,
    archivedAt: archiveTimestamp(reportDate, submittedAt),
    isLate: isPastCutoff(submittedAt, body.reportDate, BUSINESS_TIMEZONE, 17),
    signedByName: user.name,
    signedByTitle: user.jobTitle,
  };
}
