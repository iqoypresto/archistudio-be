import { ResponseError } from "../../core/errors/response-error.util.js";
import { logger } from "../../core/config/logger.config.js";
import { DriveError, DriveFolderBlockedError } from "../../core/storage/drive-error.js";
import { DriveFolderRepository, type FolderRow } from "../../core/storage/drive-folder.repository.js";
import { getDriveFolder, DRIVE_FOLDER_MIME } from "../../core/storage/drive-folder.adapter.js";
import { PROJECT_FOLDER_NAMES, PROJECT_PURPOSES, projectFolderScope, storageRootId } from "../../core/storage/drive-folder.constants.js";
import { renameDriveFile } from "../../core/storage/drive-parent.adapter.js";
import { createDriveFolderEnsureContext, ensureDriveFolder, type DriveFolderEnsureContext } from "./drive-folder-ensure.service.js";
import { DriveStorageJobRepository, type StorageJob } from "./drive-storage-job.repository.js";
import { sanitizeLabel } from "../uploads/upload-file-name.helper.js";
import { runFolderPool } from "./storage-folder-pool.js";

const STEP_SOFT_BUDGET_MS = 5_500;
const STEP_HARD_TIMEOUT_MS = 8_000;
const STEP_LEASE_SECONDS = 30;
const RECENT_VERIFY_MS = 60_000;

interface StepBudget { startedAt: number; budgetMs: number }
interface StepOutcome { yielded: boolean }

const hasBudget = (budget?: StepBudget) => !budget || Date.now() - budget.startedAt < budget.budgetMs;
const isRecentlyVerified = (row: FolderRow | undefined, nowMs = Date.now()) =>
  Boolean(row?.status === "READY" && row.lastVerifiedAt && nowMs - new Date(row.lastVerifiedAt).getTime() < RECENT_VERIFY_MS);

async function globalFolder(root: string, scope: string, name: string, parent: string, signal: AbortSignal, context?: DriveFolderEnsureContext) {
  return ensureDriveFolder({ rootDriveFolderId: root, scopeKey: scope, folderName: name, parentDriveFolderId: parent }, signal, context);
}

async function resolveGlobalStep(root: string, scope: string, name: string, parent: string, signal: AbortSignal,
  context: DriveFolderEnsureContext, budget?: StepBudget): Promise<{ row: FolderRow; remote: boolean }> {
  const existing = context.rows.get(scope) ?? (budget ? await DriveFolderRepository.find(root, scope) ?? undefined : undefined);
  if (existing) context.rows.set(scope, existing);
  if (budget && isRecentlyVerified(existing)) return { row: existing!, remote: false };
  return { row: await globalFolder(root, scope, name, parent, signal, context), remote: true };
}

async function bootstrap(root: string, signal: AbortSignal, budget?: StepBudget): Promise<StepOutcome> {
  const context = createDriveFolderEnsureContext(undefined, budget ? await DriveFolderRepository.all(root) : []);
  let progressed = 0;
  const run = async (scope: string, name: string, parent: string): Promise<FolderRow | null> => {
    if (budget && progressed > 0 && !hasBudget(budget)) return null;
    const { row, remote } = await resolveGlobalStep(root, scope, name, parent, signal, context, budget);
    if (remote) progressed += 1;
    return row;
  };
  if (!await run("ROOT_PROJECTS", "Projects", root)) return { yielded: true };
  const hr = await run("ROOT_HR", "HR-Payments", root);
  if (!hr) return { yielded: true };
  if (!await run("HR_AGENT", "Agent", hr.driveFolderId)) return { yielded: true };
  if (!await run("HR_FREELANCE", "Freelance", hr.driveFolderId)) return { yielded: true };
  if (!await run("PDF_CACHE", "_Cache-PDF", root)) return { yielded: true };
  return { yielded: false };
}

async function ensureProjectRoot(job: StorageJob, project: { id: string; code: string; name: string }, parentId: string,
  signal: AbortSignal, context: DriveFolderEnsureContext, budget?: StepBudget): Promise<{ row: FolderRow; remote: boolean }> {
  const name = `[${sanitizeLabel(project.code, 24)}] ${sanitizeLabel(project.name, 80)}`;
  const scope = projectFolderScope(project.id, "ROOT");
  const existing = context.rows.get(scope);
  if (budget && existing && isRecentlyVerified(existing) && existing.folderName === name) return { row: existing, remote: false };
  const row = await ensureDriveFolder({ rootDriveFolderId: job.root, scopeKey: scope, projectId: project.id,
    folderName: name, parentDriveFolderId: parentId }, signal, context);
  if (row.folderName !== name) {
    await renameDriveFile(row.driveFolderId, name, signal);
    await DriveFolderRepository.confirmName(row, name);
  }
  return { row, remote: true };
}

async function projectFolders(job: StorageJob, signal: AbortSignal, budget?: StepBudget): Promise<StepOutcome> {
  if (!job.projectId) throw new ResponseError("STORAGE_UNAVAILABLE");
  const project = await DriveStorageJobRepository.project(job.projectId);
  if (!project) throw new ResponseError("RESOURCE_NOT_FOUND");
  const rows = await DriveFolderRepository.projectRows(job.root, project.id);
  const context = createDriveFolderEnsureContext(project.id, rows);
  let progressed = 0;
  const parentResult = await resolveGlobalStep(job.root, "ROOT_PROJECTS", "Projects", job.root, signal, context, budget);
  if (parentResult.remote) progressed += 1;
  if (budget && progressed > 0 && !hasBudget(budget)) return { yielded: true };
  const rootResult = await ensureProjectRoot(job, project, parentResult.row.driveFolderId, signal, context, budget);
  if (rootResult.remote) progressed += 1;
  const pending = budget
    ? PROJECT_PURPOSES.filter(purpose => !isRecentlyVerified(context.rows.get(projectFolderScope(project.id, purpose))))
    : PROJECT_PURPOSES;
  if (budget && pending.length === 0) return { yielded: false };
  if (budget && progressed > 0 && !hasBudget(budget)) return { yielded: true };
  const batch = budget ? pending.slice(0, 2) : pending;
  await runFolderPool(batch, signal, async (purpose, childSignal) => {
    const startedAt = Date.now();
    await ensureDriveFolder({ rootDriveFolderId: job.root, scopeKey: projectFolderScope(project.id, purpose),
      projectId: project.id, purpose, folderName: PROJECT_FOLDER_NAMES[purpose], parentDriveFolderId: rootResult.row.driveFolderId }, childSignal, context);
    logger.info("Storage folder verified", { jobId: job.id, scope: purpose, elapsedMs: Date.now() - startedAt });
  });
  return { yielded: Boolean(budget && pending.length > batch.length) };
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

async function executeClaimedJob(job: StorageJob, signal: AbortSignal, budget?: StepBudget): Promise<void> {
  const startedAt = Date.now();
  const context = { jobId: job.id, projectId: job.projectId, kind: job.kind, attempt: job.attempt };
  logger.info("Storage provisioning started", context);
  try {
    await assertStorageNamespace(signal);
    const outcome = job.kind === "GLOBAL_SYNC"
      ? await bootstrap(job.root, signal, budget)
      : await projectFolders(job, signal, budget);
    if (outcome.yielded) {
      const yielded = await DriveStorageJobRepository.yield(job);
      logger.info(yielded === 1 ? "Storage provisioning step yielded" : "Storage job lease lost before yield",
        { ...context, elapsedMs: Date.now() - startedAt });
      return;
    }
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
}

/** One bounded provisioning step for Vercel Hobby / serverless HTTP requests. */
export async function runProjectStorageStep(projectId: string, parentSignal?: AbortSignal): Promise<boolean> {
  const signal = parentSignal ? AbortSignal.any([parentSignal, AbortSignal.timeout(STEP_HARD_TIMEOUT_MS)]) : AbortSignal.timeout(STEP_HARD_TIMEOUT_MS);
  const root = storageRootId();
  const job = await DriveStorageJobRepository.claimForProject(root, projectId, STEP_LEASE_SECONDS);
  if (!job) return false;
  await executeClaimedJob(job, signal, { startedAt: Date.now(), budgetMs: STEP_SOFT_BUDGET_MS });
  return true;
}

/** Full durable job execution for bounded operator CLI drain scripts. */
export async function runStorageJob(parentSignal?: AbortSignal): Promise<boolean> {
  const signal = parentSignal ? AbortSignal.any([parentSignal, AbortSignal.timeout(45_000)]) : AbortSignal.timeout(45_000);
  const root = storageRootId();
  const job = await DriveStorageJobRepository.claim(root);
  if (!job) return false;
  await executeClaimedJob(job, signal);
  return true;
}
