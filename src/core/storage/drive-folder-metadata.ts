import type { FolderPlan } from "./drive-folder.repository.js";
import type { DriveFolderMetadata } from "./drive-folder.adapter.js";
import { DRIVE_FOLDER_MIME } from "./drive-folder.adapter.js";
import { folderProperties } from "./drive-folder.constants.js";

export type FolderIdentityPlan = Pick<FolderPlan, "rootDriveFolderId" | "scopeKey" | "parentDriveFolderId">;

/** Stable safe categories only; never includes provider messages or credentials. */
export function folderMetadataProblem(meta: DriveFolderMetadata, plan: FolderIdentityPlan, id: string): string | null {
  if (meta.trashed) return "folderTrashed";
  if (meta.id !== id || meta.mimeType !== DRIVE_FOLDER_MIME) return "folderMetadataMismatch";
  if (!meta.parents?.includes(plan.parentDriveFolderId)) return "folderParentMismatch";
  const expected = folderProperties(plan.rootDriveFolderId, plan.scopeKey);
  return Object.entries(expected).every(([key, value]) => meta.appProperties?.[key] === value)
    ? null : "folderMetadataMismatch";
}
