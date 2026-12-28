import { DriveMigrationRepository } from "../src/shared/storage/drive-migration.repository.js";
import { resolveMigrationContext } from "../src/shared/storage/drive-migration-context.service.js";
import { DriveStorageJobRepository } from "../src/shared/storage/drive-storage-job.repository.js";
import { DriveFolderRepository } from "../src/core/storage/drive-folder.repository.js";
import { PROJECT_FOLDER_NAMES } from "../src/core/storage/drive-folder.constants.js";
import { storageOptions } from "./drive-migration/cli-options.js";
import { finishCli, withStorageRun } from "./drive-migration/run.js";

async function main() {
  const options = storageOptions(process.argv.slice(2), ["--status", "--sync-names", "--recheck-blocked"]);
  if (options.flags.has("--status")) {
    if (options.apply) throw new Error("Status is read-only");
    process.stdout.write(`${JSON.stringify(await DriveStorageJobRepository.list(options.root), null, 2)}\n`); return;
  }
  await withStorageRun(options, async signal => {
    process.stdout.write(`${JSON.stringify({ globalFolders: ["Projects", "HR-Payments/Agent", "HR-Payments/Freelance", "_Cache-PDF"], subfolders: Object.values(PROJECT_FOLDER_NAMES) })}\n`);
    if (options.apply) {
      if (options.flags.has("--recheck-blocked")) await DriveFolderRepository.recheck(options.root);
      await DriveStorageJobRepository.enqueueGlobal();
    }
    const seen = new Set<string>(); let cursor: string | undefined;
    do {
      const projects = await DriveMigrationRepository.projects(cursor);
      for (const project of projects) {
        signal.throwIfAborted(); seen.add(project.id);
        process.stdout.write(`${JSON.stringify({ projectId: project.id, code: project.code, name: project.name, scope: `PROJECT:${project.id}`, action: options.apply ? "enqueued" : "planned" })}\n`);
        if (options.apply) await DriveStorageJobRepository.enqueueProject(project.id);
      }
      cursor = projects.at(-1)?.id;
    } while (cursor);
    cursor = undefined;
    do {
      const files = await DriveMigrationRepository.page(cursor);
      for (const file of files) {
        signal.throwIfAborted(); const result = await resolveMigrationContext(file);
        if (result.status !== "OK" || !result.context.projectId || seen.has(result.context.projectId)) continue;
        seen.add(result.context.projectId);
        process.stdout.write(`${JSON.stringify({ projectId: result.context.projectId, historical: true, action: options.apply ? "enqueued" : "planned" })}\n`);
        if (options.apply) await DriveStorageJobRepository.enqueueProject(result.context.projectId);
      }
      cursor = files.at(-1)?.id;
    } while (cursor);
    process.stdout.write(`${JSON.stringify({ projects: seen.size, foldersPerProject: 7, note: "Open the project page or run scripts/process-storage-queue.ts to process queued jobs" })}\n`);
  });
}
finishCli(main);
