import { DriveFolderRepository } from "../src/core/storage/drive-folder.repository.js";
import { getDriveFolder, DRIVE_FOLDER_MIME } from "../src/core/storage/drive-folder.adapter.js";
import { folderProperties, PROJECT_PURPOSES, projectFolderScope } from "../src/core/storage/drive-folder.constants.js";
import { DriveMigrationRepository } from "../src/shared/storage/drive-migration.repository.js";
import { DriveStorageJobRepository } from "../src/shared/storage/drive-storage-job.repository.js";
import { getDriveFileMetadata } from "../src/core/storage/drive-file.adapter.js";
import { sanitizeLabel } from "../src/shared/uploads/upload-file-name.helper.js";
import { filePlan } from "./drive-migration/file-plan.js";
import { storageOptions } from "./drive-migration/cli-options.js";
import { finishCli, safeFailure } from "./drive-migration/run.js";

async function main() {
  const options = storageOptions(process.argv.slice(2));
  if (options.apply) throw new Error("Verification is read-only");
  const counts: Record<string, number> = {};
  const report = (id: string, result: string) => { counts[result] = (counts[result] ?? 0) + 1; process.stdout.write(`${JSON.stringify({ id, result })}\n`); };
  if (!await DriveFolderRepository.assertNamespace(options.root) || !await DriveStorageJobRepository.namespaceMatches(options.root)) throw new Error("Root mismatch");
  const folders = await DriveFolderRepository.all(options.root);
  for (const scope of ["ROOT_PROJECTS", "ROOT_HR", "HR_AGENT", "HR_FREELANCE", "PDF_CACHE"]) {
    if (!folders.some(row => row.scopeKey === scope)) report(scope, "missingGlobalFolder");
  }
  let projectCursor: string | undefined;
  do {
    const projects = await DriveMigrationRepository.projects(projectCursor);
    for (const project of projects) {
      for (const purpose of ["ROOT", ...PROJECT_PURPOSES] as const) {
        if (!folders.some(row => row.scopeKey === projectFolderScope(project.id, purpose))) report(project.id, `missingProjectFolder:${purpose}`);
      }
    }
    projectCursor = projects.at(-1)?.id;
  } while (projectCursor);
  for (const folder of folders) {
    if (folder.status !== "READY") { report(folder.id, folder.status); continue; }
    try {
      const meta = await getDriveFolder(folder.driveFolderId, AbortSignal.timeout(30_000));
      const properties = folderProperties(options.root, folder.scopeKey);
      const valid = meta.mimeType === DRIVE_FOLDER_MIME && !meta.trashed && meta.parents?.includes(folder.parentDriveFolderId) &&
        Object.entries(properties).every(([key, value]) => meta.appProperties?.[key] === value);
      if (!valid) { report(folder.id, "folderMismatch"); continue; }
      if (folder.projectId && folder.scopeKey.endsWith(":ROOT")) {
        const project = await DriveMigrationRepository.project(folder.projectId);
        if (project && meta.name !== `[${sanitizeLabel(project.code, 24)}] ${sanitizeLabel(project.name, 80)}`) report(folder.id, "staleName");
      }
    } catch (error) { report(folder.id, safeFailure(error)); }
  }
  let cursor: string | undefined;
  do {
    const files = await DriveMigrationRepository.page(cursor);
    for (const file of files) {
      try {
        const plan = await filePlan(options.root, file);
        if (plan.result !== "OK" || plan.folder?.status !== "READY") { report(file.id, plan.result === "OK" ? "foldersNotReady" : plan.result); continue; }
        const meta = await getDriveFileMetadata(file.driveFileId!, AbortSignal.timeout(30_000));
        if (meta.trashed) report(file.id, "trashed");
        if (!meta.parents?.includes(plan.folder.driveFolderId) || file.driveFolderId !== plan.folder.driveFolderId) report(file.id, "fileParentMismatch");
        if (meta.name !== file.fileName) report(file.id, "fileNameMismatch");
      } catch (error) { report(file.id, safeFailure(error)); }
    }
    cursor = files.at(-1)?.id;
  } while (cursor);
  const jobs = await DriveStorageJobRepository.list(options.root);
  for (const job of jobs) if (job.status !== "DONE") report(String(job.id), `job:${String(job.status)}`);
  process.stdout.write(`${JSON.stringify({ issues: counts })}\n`);
  if (Object.keys(counts).length) process.exitCode = 2;
}
finishCli(main);
