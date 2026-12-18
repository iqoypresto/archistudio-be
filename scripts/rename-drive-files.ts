import { DriveMigrationRepository } from "../src/shared/storage/drive-migration.repository.js";
import { renameStoredFile } from "../src/shared/storage/drive-file-rename.service.js";
import { buildContextFileName } from "../src/shared/uploads/upload-file-name.helper.js";
import { filePlan } from "./drive-migration/file-plan.js";
import { storageOptions } from "./drive-migration/cli-options.js";
import { finishCli, safeFailure, withStorageRun } from "./drive-migration/run.js";
import type { JournalEntry } from "./drive-migration/journal.js";
import { retryDriveOperation } from "../src/core/storage/drive-operation-retry.js";

async function main() {
  const options = storageOptions(process.argv.slice(2));
  await withStorageRun(options, async (signal, journal) => {
    let cursor: string | undefined; const counts: Record<string, number> = {};
    do {
      const files = await DriveMigrationRepository.page(cursor);
      for (const file of files) {
        signal.throwIfAborted(); let result = "UNMAPPED"; let targetName: string | undefined;
        let entry: JournalEntry = { root: options.root, storedFileId: file.id, driveFileId: file.driveFileId!, action: "rename", sourceName: file.fileName, result };
        try {
          const plan = await filePlan(options.root, file);
          result = plan.result;
          if (plan.result === "OK" && plan.context && plan.folder?.status === "READY" && file.driveFolderId === plan.folder.driveFolderId) {
            const previous = journal ? [...journal.previous].reverse().find(row => row.action === "rename" && row.storedFileId === file.id && row.driveFileId === file.driveFileId && row.targetName) : undefined;
            const requiresDate = ["REPORT_PHOTO", "SITE_MANAGER_REPORT_PHOTO"].includes(file.purpose);
            if (requiresDate && !plan.context.reportDate) { result = "UNMAPPED"; }
            else if (!previous && / - [A-F0-9]{6}\.[a-z0-9]+$/i.test(file.fileName)) { result = "alreadyNamed"; }
            else {
              targetName = previous?.targetName ?? buildContextFileName(file.purpose, plan.context,
                { fileName: file.fileName, contentType: file.mimeType }, file.uploadedAt ?? file.createdAt, file.id.replaceAll("-", "").slice(0, 6).toUpperCase());
              entry = { ...entry, sourceName: previous?.sourceName ?? file.fileName, targetName };
              result = file.fileName === targetName ? "alreadyNamed" : "planned";
              if (options.apply) {
                const operationSignal = AbortSignal.any([signal, AbortSignal.timeout(45_000)]);
                result = await retryDriveOperation(() => renameStoredFile({ id: file.id, driveId: file.driveFileId!, sourceName: entry.sourceName!, targetName: targetName!,
                  beforeRename: () => journal!.write({ ...entry, result: "intent" }) }, operationSignal), operationSignal);
              }
            }
          } else if (plan.result === "OK") result = "foldersNotReady";
        } catch (error) { result = safeFailure(error); }
        counts[result] = (counts[result] ?? 0) + 1;
        process.stdout.write(`${JSON.stringify({ storedFileId: file.id, oldName: file.fileName, newName: targetName, result })}\n`);
        if (options.apply) await journal!.write({ ...entry, result });
      }
      cursor = files.at(-1)?.id;
    } while (cursor);
    process.stdout.write(`${JSON.stringify({ summary: counts })}\n`);
    if (Object.keys(counts).some(key => !["renamed", "alreadyNamed"].includes(key))) process.exitCode = 2;
  }, true);
}
finishCli(main);
