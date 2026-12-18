import { getDriveFileMetadata } from "../../core/storage/drive-file.adapter.js";
import { renameDriveFile } from "../../core/storage/drive-parent.adapter.js";
import { DriveMigrationRepository } from "./drive-migration.repository.js";

export async function renameStoredFile(input: {
  id: string; driveId: string; sourceName: string; targetName: string; beforeRename: () => Promise<void>;
}, signal: AbortSignal): Promise<string> {
  const file = await DriveMigrationRepository.file(input.id);
  if (!file || file.status !== "READY" || file.driveFileId !== input.driveId ||
    ![input.sourceName, input.targetName].includes(file.fileName)) return "skippedChanged";
  const meta = await getDriveFileMetadata(input.driveId, signal);
  if (meta.trashed) return "trashed";
  if (![input.sourceName, input.targetName].includes(meta.name ?? "")) return "nameConflict";
  if (meta.name !== input.targetName) {
    await input.beforeRename();
    await renameDriveFile(input.driveId, input.targetName, signal);
    const renamed = await getDriveFileMetadata(input.driveId, signal);
    if (renamed.name !== input.targetName) throw new Error("renameNotConfirmed");
  }
  if (file.fileName === input.targetName) return "alreadyNamed";
  const updated = await DriveMigrationRepository.syncName(file, input.targetName);
  return updated.count ? "renamed" : "skippedChanged";
}
