import { DriveMigrationRepository } from "../src/shared/storage/drive-migration.repository.js";
import { DriveFolderRepository } from "../src/core/storage/drive-folder.repository.js";
import { moveStoredFile } from "../src/shared/storage/drive-file-move.service.js";
import { filePlan } from "./drive-migration/file-plan.js";
import { storageOptions } from "./drive-migration/cli-options.js";
import { finishCli, safeFailure, withStorageRun } from "./drive-migration/run.js";
import type { JournalEntry } from "./drive-migration/journal.js";
import { retryDriveOperation } from "../src/core/storage/drive-operation-retry.js";

async function main() {
  const options = storageOptions(process.argv.slice(2));
  await withStorageRun(options, async (signal, journal) => {
    const folders = await DriveFolderRepository.all(options.root);
    const knownFolders = new Set(folders.map(row => row.driveFolderId));
    const counts: Record<string, number> = {}; let cursor: string | undefined;
    do {
      const files = await DriveMigrationRepository.page(cursor);
      for (let offset = 0; offset < files.length; offset += 3) {
        const outcomes = await Promise.allSettled(files.slice(offset, offset + 3).map(async file => {
          signal.throwIfAborted();
          let result: string = "failed";
          let targetScope: string | null | undefined;
          let entry: JournalEntry = { root: options.root, storedFileId: file.id, driveFileId: file.driveFileId!, action: "move", result };
          try {
            const plan = await filePlan(options.root, file);
            targetScope = plan.scope;
            result = plan.result;
            if (plan.result === "OK") {
              result = plan.folder?.status === "READY" ? file.driveFolderId === plan.folder.driveFolderId ? "dbAlreadyInTarget" : "remainingToMove" : "foldersNotReady";
              entry = { ...entry, targetFolderId: plan.folder?.driveFolderId };
              if (options.apply && plan.folder?.status === "READY") {
                const targetFolderId = plan.folder.driveFolderId, operationSignal = AbortSignal.any([signal, AbortSignal.timeout(45_000)]);
                result = await retryDriveOperation(() => moveStoredFile({ id: file.id, driveId: file.driveFileId!, root: options.root,
                  targetFolderId, knownFolders, expectedScope: plan.scope!,
                  beforeMove: parents => journal!.write({ ...entry, sourceParentIds: parents, result: "intent" }) }, operationSignal), operationSignal);
              }
            }
          } catch (error) { result = safeFailure(error); }
          counts[result] = (counts[result] ?? 0) + 1;
          process.stdout.write(`${JSON.stringify({ storedFileId: file.id, sourceFolderId: file.driveFolderId,
            targetScope, targetFolderId: entry.targetFolderId, result })}\n`);
          if (options.apply) await journal!.write({ ...entry, result });
        }));
        for (const outcome of outcomes) if (outcome.status === "rejected") throw outcome.reason;
      }
      cursor = files.at(-1)?.id;
    } while (cursor);
    process.stdout.write(`${JSON.stringify({ summary: counts })}\n`);
    if (Object.keys(counts).some(key => !["moved", "dbSyncedOnly", "alreadyInTarget", "dbAlreadyInTarget"].includes(key))) process.exitCode = 2;
  }, true);
}
finishCli(main);
