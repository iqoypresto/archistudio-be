import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { RuntimeLeaseRepository } from "../../core/database/runtime-lease.repository.js";
import { DriveStorageCleanupService, STORAGE_CLEANUP_DEFAULTS } from "./drive-storage-cleanup.service.js";

export class OwnerMaintenanceService {
  static async cleanup(user: AuthenticatedUser) {
    if (user.role !== "OWNER") throw new ResponseError("FORBIDDEN");
    const token = await RuntimeLeaseRepository.claim("maintenance:upload-cleanup", 15 * 60_000);
    if (!token) return { skipped: true, filesDeleted: 0, failures: 0 };
    return {
      skipped: false,
      ...await DriveStorageCleanupService.cleanupExpiredAndPending(undefined, undefined, {
        maxFiles: STORAGE_CLEANUP_DEFAULTS.maxFiles,
      }),
    };
  }
}
