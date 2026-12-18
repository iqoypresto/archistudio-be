import { ResponseError } from "../../core/errors/response-error.util.js";
import { DriveFolderRepository, type FolderPlan, type FolderRow } from "../../core/storage/drive-folder.repository.js";
import { createDriveFolder, generateDriveId, getDriveFolder, findManagedDriveFolder, DRIVE_FOLDER_MIME } from "../../core/storage/drive-folder.adapter.js";
import { DriveFolderBlockedError } from "../../core/storage/drive-error.js";
import { folderProperties } from "../../core/storage/drive-folder.constants.js";

function assertPlan(row: FolderRow, plan: FolderPlan) {
  if (row.parentDriveFolderId !== plan.parentDriveFolderId || row.projectId !== (plan.projectId ?? null) ||
    row.purpose !== (plan.purpose ?? null)) throw new DriveFolderBlockedError("registryPlanMismatch");
}

async function realize(row: FolderRow, signal: AbortSignal): Promise<FolderRow> {
  const properties = folderProperties(row.rootDriveFolderId, row.scopeKey);
  await createDriveFolder({ id: row.driveFolderId, parentId: row.parentDriveFolderId,
    name: row.folderName, appProperties: properties }, signal);
  const meta = await getDriveFolder(row.driveFolderId, signal);
  const valid = meta.id === row.driveFolderId && meta.mimeType === DRIVE_FOLDER_MIME && !meta.trashed &&
    meta.parents?.includes(row.parentDriveFolderId) && Object.entries(properties).every(([key, value]) => meta.appProperties?.[key] === value);
  if (!valid) {
    await DriveFolderRepository.block(row, "folderMetadataMismatch");
    throw new DriveFolderBlockedError("folderMetadataMismatch");
  }
  const result = await DriveFolderRepository.ready(row, meta.name);
  if (result?.status !== "READY") throw new ResponseError("STORAGE_UNAVAILABLE");
  return result;
}

export async function ensureDriveFolder(plan: FolderPlan, signal: AbortSignal): Promise<FolderRow> {
  signal.throwIfAborted();
  let row = await DriveFolderRepository.find(plan.rootDriveFolderId, plan.scopeKey);
  if (!row) {
    const existing = await findManagedDriveFolder(plan.rootDriveFolderId, plan.scopeKey, signal);
    row = await DriveFolderRepository.plan(plan, existing?.id ?? await generateDriveId(signal));
  }
  if (!row) throw new ResponseError("STORAGE_UNAVAILABLE");
  assertPlan(row, plan);
  if (row.status === "BLOCKED") throw new DriveFolderBlockedError(row.lastErrorCode ?? "folderBlocked");
  return row.status === "READY" ? row : realize(row, signal);
}
