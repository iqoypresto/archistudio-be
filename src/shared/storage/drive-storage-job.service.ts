import { ResponseError } from "../../core/errors/response-error.util.js";
import { logger } from "../../core/config/logger.config.js";
import { DriveError, DriveFolderBlockedError } from "../../core/storage/drive-error.js";
import { DriveFolderRepository } from "../../core/storage/drive-folder.repository.js";
import { getDriveFolder, DRIVE_FOLDER_MIME } from "../../core/storage/drive-folder.adapter.js";
import { PROJECT_FOLDER_NAMES, PROJECT_PURPOSES, projectFolderScope, storageRootId } from "../../core/storage/drive-folder.constants.js";
import { renameDriveFile } from "../../core/storage/drive-parent.adapter.js";
import { ensureDriveFolder } from "./drive-folder-ensure.service.js";
import { DriveStorageJobRepository, type StorageJob } from "./drive-storage-job.repository.js";
import { sanitizeLabel } from "../uploads/upload-file-name.helper.js";

async function globalFolder(root: string, scope: string, name: string, parent: string, signal: AbortSignal) {
  return ensureDriveFolder({ rootDriveFolderId: root, scopeKey: scope, folderName: name, parentDriveFolderId: parent }, signal);
}

async function bootstrap(root: string, signal: AbortSignal) {
  await globalFolder(root, "ROOT_PROJECTS", "Projects", root, signal);
  const hr = await globalFolder(root, "ROOT_HR", "HR-Payments", root, signal);
  await globalFolder(root, "HR_AGENT", "Agent", hr.driveFolderId, signal);
  await globalFolder(root, "HR_FREELANCE", "Freelance", hr.driveFolderId, signal);
  await globalFolder(root, "PDF_CACHE", "_Cache-PDF", root, signal);
}

async function projectFolders(job: StorageJob, signal: AbortSignal) {
  if (!job.projectId) throw new ResponseError("STORAGE_UNAVAILABLE");
  const project = await DriveStorageJobRepository.project(job.projectId);
  if (!project) throw new ResponseError("RESOURCE_NOT_FOUND");
  // Explicit archive backfills are allowed; no automatic Drive deletion on soft-delete.
  const parent = await globalFolder(job.root, "ROOT_PROJECTS", "Projects", job.root, signal);
  const name = `[${sanitizeLabel(project.code, 24)}] ${sanitizeLabel(project.name, 80)}`;
  const folder = await ensureDriveFolder({ rootDriveFolderId: job.root, scopeKey: projectFolderScope(project.id, "ROOT"),
    projectId: project.id, folderName: name, parentDriveFolderId: parent.driveFolderId }, signal);
  if (folder.folderName !== name) {
    await renameDriveFile(folder.driveFolderId, name, signal);
    await DriveFolderRepository.confirmName(folder, name);
  }
  for (const purpose of PROJECT_PURPOSES) {
    signal.throwIfAborted();
    await ensureDriveFolder({ rootDriveFolderId: job.root, scopeKey: projectFolderScope(project.id, purpose),
      projectId: project.id, purpose, folderName: PROJECT_FOLDER_NAMES[purpose], parentDriveFolderId: folder.driveFolderId }, signal);
  }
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

/** One durable job per invocation; runner owns lifecycle, scheduling and shutdown. */
export async function runStorageJob(parentSignal?: AbortSignal): Promise<boolean> {
  const signal = parentSignal ? AbortSignal.any([parentSignal, AbortSignal.timeout(45_000)]) : AbortSignal.timeout(45_000);
  const root = storageRootId();
  const job = await DriveStorageJobRepository.claim(root);
  if (!job) return false;
  try {
    await assertStorageNamespace(signal);
    if (job.kind === "GLOBAL_SYNC") await bootstrap(root, signal);
    else await projectFolders(job, signal);
    await DriveStorageJobRepository.complete(job);
    logger.info("Storage provisioning completed", { jobId: job.id });
  } catch (error) {
    const code = error instanceof DriveFolderBlockedError ? error.reason : error instanceof DriveError ? `${error.httpStatus}:${error.reason}` : error instanceof ResponseError ? error.code : "operationInterrupted";
    const blocked = error instanceof DriveFolderBlockedError || (error instanceof DriveError ? !error.retryable && ![401, 404].includes(error.httpStatus) :
      error instanceof ResponseError && error.code === "RESOURCE_NOT_FOUND");
    await DriveStorageJobRepository.fail(job, code, blocked);
    logger.warn("Storage provisioning deferred", { jobId: job.id, code });
  }
  return true;
}
