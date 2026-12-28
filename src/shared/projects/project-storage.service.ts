import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { DriveFolderRepository } from "../../core/storage/drive-folder.repository.js";
import { PROJECT_PURPOSES, projectFolderScope, storageRootId } from "../../core/storage/drive-folder.constants.js";
import { DriveStorageJobRepository } from "../storage/drive-storage-job.repository.js";
import { runProjectStorageStep } from "../storage/drive-storage-job.service.js";
import { ProjectReadService } from "./project-read.service.js";
import { projectStorageProblem } from "./project-storage-problem.helper.js";

/** Readiness is operational state, independent of business status and dates. */
export class ProjectStorageService {
  static async status(actor: AuthenticatedUser, id: string) {
    if (actor.role !== "OWNER" && actor.role !== "ADMIN") throw new ResponseError("FORBIDDEN");
    const project = await ProjectReadService.assertCanAccessProject(actor, id);
    const root = storageRootId();
    const [rows, projectJob, globalJob] = await Promise.all([
      DriveFolderRepository.projectRows(root, id), DriveStorageJobRepository.projectStatus(root, id),
      DriveStorageJobRepository.globalStatus(root),
    ]);
    const globalPending = globalJob && globalJob.status !== "DONE";
    const job = globalPending ? globalJob : projectJob;
    const expected = ["ROOT", ...PROJECT_PURPOSES] as const;
    const folders = expected.map(purpose => rows.find(row => row.scopeKey === projectFolderScope(id, purpose)));
    const readyCount = folders.filter(folder => folder?.status === "READY").length;
    const blocked = folders.some(folder => folder?.status === "BLOCKED") || job?.status === "BLOCKED";
    const state = blocked ? "ATTENTION" : readyCount === expected.length && !globalPending ? "READY" : !job || job.status === "DONE" ? "ATTENTION" : "PREPARING";
    return { state, readyCount, totalCount: expected.length, startedAt: job?.createdAt ?? null,
      retrying: job?.status === "RETRY_WAIT", projectName: project.name,
      takingLonger: Boolean(job && Date.now() - job.createdAt.getTime() > 60_000),
      jobStatus: job?.status ?? null, attemptCount: job?.attemptCount ?? 0,
      nextRetryAt: job?.status === "RETRY_WAIT" ? job.nextRunAt ?? null : null,
      leaseReclaimable: Boolean(job?.status === "RUNNING" && job.lockedUntil && job.lockedUntil.getTime() <= Date.now()),
      problem: projectStorageProblem(folders.find(folder => folder?.status === "BLOCKED")?.lastErrorCode ?? job?.lastErrorCode)
        ?? (blocked || !job || (job.status === "DONE" && readyCount !== expected.length) ? "STORAGE_CHECK_REQUIRED" : null),
    };
  }

  /** Advances one bounded provisioning step for this project, safe for Vercel Hobby timeouts. */
  static async ensure(actor: AuthenticatedUser, id: string) {
    if (actor.role !== "OWNER" && actor.role !== "ADMIN") throw new ResponseError("FORBIDDEN");
    await ProjectReadService.assertCanAccessProject(actor, id);
    const progressed = await runProjectStorageStep(id);
    return { ...(await ProjectStorageService.status(actor, id)), progressed };
  }
}
