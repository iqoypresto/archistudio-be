import { ResponseError } from "../../core/errors/response-error.util.js";
import { env } from "../../core/config/env.config.js";
import { logger } from "../../core/config/logger.config.js";
import { DriveError, DriveFolderBlockedError } from "../../core/storage/drive-error.js";
import { DriveFolderRepository } from "../../core/storage/drive-folder.repository.js";
import { getDriveFolder, DRIVE_FOLDER_MIME } from "../../core/storage/drive-folder.adapter.js";
import { PROJECT_FOLDER_NAMES, PROJECT_PURPOSES, projectFolderScope, storageRootId } from "../../core/storage/drive-folder.constants.js";
import { renameDriveFile } from "../../core/storage/drive-parent.adapter.js";
import { createDriveFolderEnsureContext, ensureDriveFolder, type DriveFolderEnsureContext } from "./drive-folder-ensure.service.js";
import { DriveStorageJobRepository, type StorageJob } from "./drive-storage-job.repository.js";
import { sanitizeLabel } from "../uploads/upload-file-name.helper.js";
import { runFolderPool } from "./storage-folder-pool.js";

async function globalFolder(root: string, scope: string, name: string, parent: string, signal: AbortSignal, context?: DriveFolderEnsureContext) {
  return ensureDriveFolder({ rootDriveFolderId: root, scopeKey: scope, folderName: name, parentDriveFolderId: parent }, signal, context);
}

async function bootstrap(root: string, signal: AbortSignal) {
  const context = createDriveFolderEnsureContext();
  await globalFolder(root, "ROOT_PROJECTS", "Projects", root, signal, context);
  const hr = await globalFolder(root, "ROOT_HR", "HR-Payments", root, signal, context);
  await globalFolder(root, "HR_AGENT", "Agent", hr.driveFolderId, signal, context);
  await globalFolder(root, "HR_FREELANCE", "Freelance", hr.driveFolderId, signal, context);
  await globalFolder(root, "PDF_CACHE", "_Cache-PDF", root, signal, context);
}

async function projectFolders(job: StorageJob, signal: AbortSignal) {
  if (!job.projectId) throw new ResponseError("STORAGE_UNAVAILABLE");
  const project = await DriveStorageJobRepository.project(job.projectId);
  if (!project) throw new ResponseError("RESOURCE_NOT_FOUND");
  // Explicit archive backfills are allowed; no automatic Drive deletion on soft-delete.
  const rows = await DriveFolderRepository.projectRows(job.root, project.id);
  const context = createDriveFolderEnsureContext(project.id, rows);
  const parent = await globalFolder(job.root, "ROOT_PROJECTS", "Projects", job.root, signal, context);
  const name = `[${sanitizeLabel(project.code, 24)}] ${sanitizeLabel(project.name, 80)}`;
  const folder = await ensureDriveFolder({ rootDriveFolderId: job.root, scopeKey: projectFolderScope(project.id, "ROOT"),
    projectId: project.id, folderName: name, parentDriveFolderId: parent.driveFolderId }, signal, context);
  if (folder.folderName !== name) {
    await renameDriveFile(folder.driveFolderId, name, signal);
    await DriveFolderRepository.confirmName(folder, name);
  }
  await runFolderPool(PROJECT_PURPOSES, signal, async (purpose, childSignal) => {
    const startedAt = Date.now();
    await ensureDriveFolder({ rootDriveFolderId: job.root, scopeKey: projectFolderScope(project.id, purpose),
      projectId: project.id, purpose, folderName: PROJECT_FOLDER_NAMES[purpose], parentDriveFolderId: folder.driveFolderId }, childSignal, context);
    logger.info("Storage folder verified", { jobId: job.id, scope: purpose, elapsedMs: Date.now() - startedAt });
  });
}

export async function assertStorageNamespace(signal: AbortSignal) {
  const root = storageRootId();
  if (!await DriveFolderRepository.assertNamespace(root) || !await DriveStorageJobRepository.namespaceMatches(root)) {
    throw new ResponseError("STORAGE_UNAVAILABLE", "Root konfigurasi berbeda dari registry penyimpanan.");
  }
  const meta = await getDriveFolder(root, signal);
  if (meta.id !== root || meta.mimeType !== DRIVE_FOLDER_MIME || meta.trashed || meta.capabilities?.canAddChildren === false) {
    throw new ResponseError("STORAGE_UNAVAILABLE", "Root penyimpanan tidak dapat digunakan.");
  }
  return root;
}

/** Validate before the claim loop, including when a misconfigured worker has no matching jobs. */
export async function preflightStorageWorker(parent: AbortSignal) {
  if (![env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REFRESH_TOKEN].every(value => Boolean(value?.trim()))) {
    throw new DriveError(400, "oauthConfigMissing");
  }
  await assertStorageNamespace(AbortSignal.any([parent, AbortSignal.timeout(45_000)]));
}

/** One durable job per invocation; runner owns lifecycle, scheduling and shutdown. */
export async function runStorageJob(parentSignal?: AbortSignal): Promise<boolean> {
  const signal = parentSignal ? AbortSignal.any([parentSignal, AbortSignal.timeout(45_000)]) : AbortSignal.timeout(45_000);
  const root = storageRootId();
  const job = await DriveStorageJobRepository.claim(root);
  if (!job) return false;
  const startedAt = Date.now();
  const context = { jobId: job.id, projectId: job.projectId, kind: job.kind, attempt: job.attempt };
  logger.info("Storage provisioning started", context);
  try {
    await assertStorageNamespace(signal);
    if (job.kind === "GLOBAL_SYNC") await bootstrap(root, signal);
    else await projectFolders(job, signal);
    const completed = await DriveStorageJobRepository.complete(job);
    if (completed !== 1) logger.warn("Storage job lease lost before completion", { ...context, elapsedMs: Date.now() - startedAt });
    else logger.info("Storage provisioning completed", { ...context, elapsedMs: Date.now() - startedAt });
  } catch (error) {
    const code = error instanceof DriveFolderBlockedError ? error.reason : error instanceof DriveError ? `${error.httpStatus}:${error.reason}` : error instanceof ResponseError ? error.code : "operationInterrupted";
    const blocked = error instanceof DriveFolderBlockedError || (error instanceof DriveError ? !error.retryable && ![401, 404].includes(error.httpStatus) :
      error instanceof ResponseError && error.code === "RESOURCE_NOT_FOUND");
    const deferred = await DriveStorageJobRepository.fail(job, code, blocked);
    logger.warn(deferred === 1 ? "Storage provisioning deferred" : "Storage job lease lost before failure update",
      { ...context, code, elapsedMs: Date.now() - startedAt });
  }
  return true;
}
