import { ResponseError } from "../../core/errors/response-error.util.js";
import { DriveFolderRepository, type FolderPlan, type FolderRow } from "../../core/storage/drive-folder.repository.js";
import { createDriveFolder, generateDriveId, getDriveFolder, findManagedDriveFolder, type DriveFolderMetadata } from "../../core/storage/drive-folder.adapter.js";
import { DriveError, DriveFolderBlockedError } from "../../core/storage/drive-error.js";
import { folderProperties } from "../../core/storage/drive-folder.constants.js";
import { folderMetadataProblem } from "../../core/storage/drive-folder-metadata.js";

/** Per-job cache avoids repeated remote parent GETs and project registry reads. */
export interface DriveFolderEnsureContext {
  metadata: Map<string, Promise<DriveFolderMetadata>>;
  rows: Map<string, FolderRow>;
  preloadedProjectId?: string;
}

export function createDriveFolderEnsureContext(projectId?: string, rows: FolderRow[] = []): DriveFolderEnsureContext {
  return { metadata: new Map(), rows: new Map(rows.map(row => [row.scopeKey, row])), preloadedProjectId: projectId };
}

function assertPlan(row: FolderRow, plan: FolderPlan) {
  if (row.parentDriveFolderId !== plan.parentDriveFolderId || row.projectId !== (plan.projectId ?? null) ||
    row.purpose !== (plan.purpose ?? null)) throw new DriveFolderBlockedError("registryPlanMismatch");
}

function rememberRow(row: FolderRow, context?: DriveFolderEnsureContext): FolderRow {
  context?.rows.set(row.scopeKey, row);
  return row;
}

async function lookupRow(plan: FolderPlan, context?: DriveFolderEnsureContext): Promise<FolderRow | null> {
  if (context) {
    const cached = context.rows.get(plan.scopeKey);
    if (cached) return cached;
    if (context.preloadedProjectId && plan.projectId === context.preloadedProjectId) return null;
  }
  const row = await DriveFolderRepository.find(plan.rootDriveFolderId, plan.scopeKey);
  return row ? rememberRow(row, context) : null;
}

async function readFolderMetadata(id: string, signal: AbortSignal, context?: DriveFolderEnsureContext, useCache = true) {
  if (!context || !useCache) {
    const meta = await getDriveFolder(id, signal);
    context?.metadata.set(id, Promise.resolve(meta));
    return meta;
  }
  const cached = context.metadata.get(id);
  if (cached) return cached;
  const pending = getDriveFolder(id, signal).catch(error => {
    context.metadata.delete(id);
    throw error;
  });
  context.metadata.set(id, pending);
  return pending;
}

async function realize(row: FolderRow, signal: AbortSignal, context?: DriveFolderEnsureContext): Promise<FolderRow> {
  const properties = folderProperties(row.rootDriveFolderId, row.scopeKey);
  await createDriveFolder({ id: row.driveFolderId, parentId: row.parentDriveFolderId,
    name: row.folderName, appProperties: properties }, signal);
  const meta = await verifyRemote(row, signal, context, false);
  const result = await DriveFolderRepository.ready(row, meta.name);
  if (result?.status !== "READY") throw new ResponseError("STORAGE_UNAVAILABLE");
  return rememberRow(result, context);
}

async function verifyRemote(row: FolderRow, signal: AbortSignal, context?: DriveFolderEnsureContext, useCache = true) {
  try {
    const meta = await readFolderMetadata(row.driveFolderId, signal, context, useCache);
    const problem = folderMetadataProblem(meta, row, row.driveFolderId);
    if (problem) throw new DriveFolderBlockedError(problem);
    return meta;
  } catch (error) {
    const problem = error instanceof DriveFolderBlockedError ? error.reason
      : error instanceof DriveError && error.httpStatus === 404 ? "folderMissing" : null;
    if (!problem) throw error;
    context?.rows.delete(row.scopeKey);
    context?.metadata.delete(row.driveFolderId);
    await DriveFolderRepository.block(row, problem);
    throw new DriveFolderBlockedError(problem);
  }
}

async function verifyReady(row: FolderRow, signal: AbortSignal, context?: DriveFolderEnsureContext) {
  const meta = await verifyRemote(row, signal, context, true);
  const result = await DriveFolderRepository.verified(row, meta.name);
  if (result?.status !== "READY" || result.driveFolderId !== row.driveFolderId) throw new ResponseError("STORAGE_UNAVAILABLE");
  return rememberRow(result, context);
}

export async function ensureDriveFolder(plan: FolderPlan, signal: AbortSignal, context?: DriveFolderEnsureContext): Promise<FolderRow> {
  signal.throwIfAborted();
  let row = await lookupRow(plan, context);
  if (!row) {
    const existing = await findManagedDriveFolder(plan.rootDriveFolderId, plan.scopeKey, signal);
    if (existing) {
      const problem = folderMetadataProblem(existing, plan, existing.id);
      if (problem) throw new DriveFolderBlockedError(problem);
    }
    row = await DriveFolderRepository.plan(plan, existing?.id ?? await generateDriveId(signal));
    if (row) rememberRow(row, context);
    if (existing && row?.driveFolderId === existing.id) {
      assertPlan(row, plan);
      if (row.status === "BLOCKED") throw new DriveFolderBlockedError(row.lastErrorCode ?? "folderBlocked");
      if (row.status === "PLANNED") {
        const ready = await DriveFolderRepository.ready(row, existing.name);
        if (ready?.status !== "READY") throw new ResponseError("STORAGE_UNAVAILABLE");
        return rememberRow(ready, context);
      }
    }
  }
  if (!row) throw new ResponseError("STORAGE_UNAVAILABLE");
  assertPlan(row, plan);
  if (row.status === "BLOCKED") throw new DriveFolderBlockedError(row.lastErrorCode ?? "folderBlocked");
  return row.status === "READY" ? verifyReady(row, signal, context) : realize(row, signal, context);
}
