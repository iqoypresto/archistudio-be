import { getDriveFileMetadata } from "../../core/storage/drive-file.adapter.js";
import { moveDriveFile } from "../../core/storage/drive-parent.adapter.js";
import { DriveMigrationRepository } from "./drive-migration.repository.js";
import { resolveMigrationContext } from "./drive-migration-context.service.js";
import { projectFolderScope, type ProjectPurpose } from "../../core/storage/drive-folder.constants.js";
import { DriveFolderRepository } from "../../core/storage/drive-folder.repository.js";

export interface MoveRequest {
  id: string; driveId: string; root: string; targetFolderId: string; knownFolders: Set<string>; expectedScope: string;
  beforeMove: (parents: string[]) => Promise<void>;
}
export async function moveStoredFile(input: MoveRequest, signal: AbortSignal): Promise<string> {
  const file = await DriveMigrationRepository.file(input.id);
  if (!file || file.status !== "READY" || file.driveFileId !== input.driveId) return "skippedChanged";
  const resolved = await resolveMigrationContext(file);
  if (resolved.status !== "OK") return resolved.status;
  const scope = file.purpose === "PAYMENT_PROOF" ? resolved.context.payeeType === "AGENT" ? "HR_AGENT" : "HR_FREELANCE" :
    projectFolderScope(resolved.context.projectId!, file.purpose as ProjectPurpose);
  const folder = await DriveFolderRepository.find(input.root, scope);
  if (scope !== input.expectedScope || folder?.status !== "READY" || folder.driveFolderId !== input.targetFolderId) return "skippedChanged";
  const metadata = await getDriveFileMetadata(input.driveId, signal);
  if (metadata.trashed) return "trashed";
  const parents = metadata.parents ?? [];
  if (parents.some(parent => parent !== input.root && !input.knownFolders.has(parent)) || !parents.length) return "unexpectedLocation";
  const already = parents.includes(input.targetFolderId);
  if (!already) {
    await input.beforeMove(parents);
    await moveDriveFile({ fileId: input.driveId, targetFolderId: input.targetFolderId, removeParents: parents }, signal);
    const moved = await getDriveFileMetadata(input.driveId, signal);
    if (!moved.parents?.includes(input.targetFolderId)) throw new Error("moveNotConfirmed");
  }
  if (file.driveFolderId === input.targetFolderId) return already ? "alreadyInTarget" : "moved";
  const result = await DriveMigrationRepository.syncFolder(file, input.targetFolderId);
  return result.count ? already ? "dbSyncedOnly" : "moved" : "skippedChanged";
}
