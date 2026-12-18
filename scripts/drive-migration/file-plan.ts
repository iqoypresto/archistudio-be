import { DriveFolderRepository } from "../../src/core/storage/drive-folder.repository.js";
import { projectFolderScope, PROJECT_PURPOSES, type ProjectPurpose } from "../../src/core/storage/drive-folder.constants.js";
import { resolveMigrationContext, type MigrationContext } from "../../src/shared/storage/drive-migration-context.service.js";
import type { MigrationFile } from "../../src/shared/storage/drive-migration.repository.js";

export function contextScope(purpose: MigrationFile["purpose"], context: MigrationContext): string | null {
  if (purpose === "PAYMENT_PROOF") return context.payeeType ? context.payeeType === "AGENT" ? "HR_AGENT" : "HR_FREELANCE" : null;
  return context.projectId && PROJECT_PURPOSES.includes(purpose as ProjectPurpose) ? projectFolderScope(context.projectId, purpose as ProjectPurpose) : null;
}
export async function filePlan(root: string, file: MigrationFile) {
  const result = await resolveMigrationContext(file);
  if (result.status !== "OK") return { result: result.status };
  const scope = contextScope(file.purpose, result.context);
  const folder = scope ? await DriveFolderRepository.find(root, scope) : null;
  return { result: "OK", scope, folder, context: result.context };
}
