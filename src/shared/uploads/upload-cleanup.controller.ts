import type { Request, Response } from "express";
import { COMMON_MESSAGES } from "../../core/http/message.constant.js";
import { ResponseHelper } from "../../core/http/response.helper.js";






import { ReportUploadSessionService } from "../reporting/report-upload-session.service.js";
import { DriveStorageCleanupService } from "./drive-storage-cleanup.service.js";



export class UploadCleanupController {
static async cleanupUploadSessions(_req: Request, res: Response): Promise<void> {
    const [reportResult, driveResult] = await Promise.all([
      ReportUploadSessionService.cleanupExpired(),
      DriveStorageCleanupService.cleanupExpiredAndPending(),
    ]);
    const result = {
      sessions: reportResult.sessions,
      photosDeleted: reportResult.photosDeleted,
      filesDeleted: driveResult.filesDeleted,
      failures: reportResult.failures + driveResult.failures,
    };
    ResponseHelper.ok(res, COMMON_MESSAGES.UPDATED, result);
  }
}
