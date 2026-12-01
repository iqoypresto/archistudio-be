import { Prisma, ProjectStatus, ReportStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../../types/express.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { ReportRepository } from "./report.repository.js";
import { ReportReadService } from "./report-read.service.js";
import { enrichReportPhotoMetadata } from "./report.metadata.js";
import {
  buildMergedCompletenessInput,
  extractMutationFields,
  hydrateReportDetail,
} from "./report.guard.js";
import {
  assertSubmitCompleteness,
  buildRevisionSnapshotJson,
} from "./report.helper.js";
import type { DailyReportDetail, ListReportsQuery, ReviseReportBody } from "./report.type.js";

export class ReportService {
  /** Mengambil daftar laporan terkirim berpaginasi sesuai cakupan role (BR-03). */
  static async listReports(query: ListReportsQuery, user: AuthenticatedUser) {
    return ReportReadService.list(query, user);
  }

  /** Detail laporan historis tetap tersedia sesuai scope pengguna (BR-03, BR-25). */
  static async getReportById(reportId: string, user: AuthenticatedUser): Promise<DailyReportDetail> {
    return ReportReadService.detail(reportId, user);
  }

  /** Merevisi laporan terkirim khusus OWNER dan menyimpan snapshot sebelum perubahan. */
  static async reviseReport(reportId: string, body: ReviseReportBody, user: AuthenticatedUser, now = new Date()) {
    if (user.role !== Role.OWNER && user.role !== Role.SUPERVISOR) throw new ResponseError("REPORT_LOCKED_AFTER_SUBMIT");
    const existing = await ReportRepository.findReportDetailById(reportId);
    if (!existing) throw new ResponseError("RESOURCE_NOT_FOUND");
    if (existing.status !== ReportStatus.SUBMITTED) {
      throw new ResponseError("VALIDATION_ERROR", "Hanya laporan terkirim yang dapat direvisi oleh Owner.");
    }
    if (user.role === Role.SUPERVISOR && (existing.supervisorId !== user.id || existing.revisionRequests.length === 0)) {
      throw new ResponseError("REPORT_REVISION_REQUIRED");
    }
    if (
      existing.area.project.status === ProjectStatus.SELESAI ||
      existing.area.project.archivedAt != null
    ) {
      throw new ResponseError(
        "PROJECT_ALREADY_COMPLETED",
        "Project sudah selesai atau diarsipkan sehingga laporan bersifat baca saja hingga dipulihkan oleh Owner.",
      );
    }
    if (body.photos) await ReportService.assertRevisionPhotos(body.photos.map((photo) => photo.storedFileId), existing, user.id);
    const photos = await enrichReportPhotoMetadata(body.photos, existing.area.project.timezone);
    const complete = buildMergedCompletenessInput(existing, body);
    assertSubmitCompleteness(complete);
    const snapshot = buildRevisionSnapshotJson(existing) as unknown as Prisma.InputJsonValue;
    const revised = await ReportRepository.reviseReportTransaction({
      reportId,
      revisedById: user.id,
      revisionNo: existing.revisionNo + 1,
      changeSummary: body.changeSummary,
      previousSnapshotJson: snapshot,
      data: extractMutationFields(body),
      photos,
      revisedAt: now,
    });
    return hydrateReportDetail(revised);
  }

  static async requestRevision(reportId: string, reason: string, user: AuthenticatedUser) {
    if (user.role !== Role.SUPERVISOR && user.role !== Role.SITE_MANAGER) throw new ResponseError("FORBIDDEN");
    const report = await ReportRepository.findReportDetailById(reportId);
    if (!report) throw new ResponseError("RESOURCE_NOT_FOUND");
    if (report.status !== ReportStatus.SUBMITTED) throw new ResponseError("VALIDATION_ERROR");
    const reportDate = report.reportDate.toISOString().slice(0, 10);
    if (user.role === Role.SUPERVISOR && report.supervisorId !== user.id) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    if (user.role === Role.SITE_MANAGER && !report.area.siteManagerAssignments.some((item) => item.siteManagerId === user.id && reportDate >= item.startDate.toISOString().slice(0, 10) && (!item.endDate || reportDate <= item.endDate.toISOString().slice(0, 10)))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    try {
      return await ReportRepository.createRevisionRequest(reportId, user.id, reason);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ResponseError("REPORT_REVISION_REQUEST_EXISTS");
      throw error;
    }
  }

  private static async assertRevisionPhotos(
    ids: string[],
    existing: NonNullable<Awaited<ReturnType<typeof ReportRepository.findReportDetailById>>>,
    userId: string,
  ): Promise<void> {
    const currentIds = new Set(existing.photos.map((photo) => photo.storedFileId));
    const requestedNewIds = ids.filter((id) => !currentIds.has(id));
    const newIds = [...new Set(requestedNewIds)];
    if (newIds.length !== requestedNewIds.length) throw new ResponseError("INVALID_FILE_REFERENCE");
    const valid = await ReportRepository.findReadyRevisionPhotoIds(existing.id, newIds, userId);
    if (valid.length !== newIds.length) throw new ResponseError("INVALID_FILE_REFERENCE");
  }
}
