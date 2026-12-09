import type { Request, Response } from "express";
import { COMMON_MESSAGES } from "../../core/http/message.constant.js";
import { ResponseHelper } from "../../core/http/response.helper.js";






import { DriveStorageCleanupService } from "./drive-storage-cleanup.service.js";



export class UploadCleanupController {
static async cleanupUploadSessions(_req: Request, res: Response): Promise<void> {
    const result = await DriveStorageCleanupService.cleanupExpiredAndPending();
    ResponseHelper.ok(res, COMMON_MESSAGES.UPDATED, result);
  }
}
