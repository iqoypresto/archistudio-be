import { UploadCleanerRepository } from "../uploads/upload-cleaner.repository.js";
import { DriveStorageCleanupService } from "../uploads/drive-storage-cleanup.service.js";
import { UploadSessionStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { ReportUploadSessionRepository } from "./report-upload-session.repository.js";
import { ReportRepository } from "./report.repository.js";
import { assertReportSubmissionAllowed } from "./report-submission.policy.js";

const SESSION_HOURS = 24;
const SUPERVISOR_CANCEL_MAX_FILES = 15;
const SUPERVISOR_CANCEL_TIMEOUT_MS = 8_000;

export class ReportUploadSessionService {
  static create(input: { areaId: string; reportDate: string }, user: AuthenticatedUser) {
    return ReportUploadSessionService.createForAssignedArea(input, user);
  }

  private static async createForAssignedArea(input: { areaId: string; reportDate: string }, user: AuthenticatedUser) {
    const area = await ReportRepository.findAreaContextForSubmit(input.areaId, input.reportDate, user.id);
    if (!area) throw new ResponseError("RESOURCE_NOT_FOUND");
    assertReportSubmissionAllowed(area, user.id, input.reportDate, new Date());
    if (area.reports.some((report) => report.reportDate.toISOString().slice(0, 10) === input.reportDate)) {
      throw new ResponseError("REPORT_ALREADY_EXISTS");
    }
    return ReportUploadSessionRepository.create({
      supervisorId: user.id, areaId: input.areaId,
      reportDate: new Date(`${input.reportDate}T00:00:00.000Z`),
      expiresAt: new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000),
    });
  }

  static async assertCanSign(input: { sessionId: string; areaId: string; reportDate: string }, user: AuthenticatedUser) {
    const session = await ReportUploadSessionRepository.findForSign(
      input.sessionId, user.id, input.areaId, new Date(`${input.reportDate}T00:00:00.000Z`),
    );
    if (!session) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    if (!await ReportUploadSessionRepository.renewForSign(session.id, user.id)) {
      throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    }
    return session;
  }

  static async cancel(sessionId: string, user: AuthenticatedUser) {
    const status = await ReportUploadSessionRepository.requestCancellation(sessionId, user.id);
    if (!status) throw new ResponseError("RESOURCE_NOT_FOUND");
    if (status === UploadSessionStatus.COMMITTED || status === UploadSessionStatus.FINALIZING) {
      throw new ResponseError("INVALID_FILE_REFERENCE", "Laporan sudah terkirim atau sedang disimpan.");
    }
    if (status === UploadSessionStatus.CLEANED) return { cancelled: true, photosDeleted: 0, cleanupPending: false };

    const result = await DriveStorageCleanupService.cleanupExpiredAndPending(sessionId, undefined, {
      maxFiles: SUPERVISOR_CANCEL_MAX_FILES,
      timeoutMs: SUPERVISOR_CANCEL_TIMEOUT_MS,
    });
    const cleanupPending = await UploadCleanerRepository.hasPendingForSession(sessionId);
    if (!cleanupPending) await ReportUploadSessionRepository.markCleaned(sessionId);
    return { cancelled: true, photosDeleted: result.filesDeleted, cleanupPending };
  }

  static async cleanupExpired(): Promise<{ sessions: number; photosDeleted: number; failures: number }> {
    const result = await DriveStorageCleanupService.cleanupExpiredAndPending();
    return { sessions: 0, photosDeleted: result.filesDeleted, failures: result.failures };
  }
}
