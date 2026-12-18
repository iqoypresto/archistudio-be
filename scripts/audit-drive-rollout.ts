import { readFile, writeFile } from "node:fs/promises";
import { resolve, relative, isAbsolute, join } from "node:path";
import { createHash } from "node:crypto";
import { Prisma, StoragePurpose } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { storageRootId } from "../src/core/storage/drive-folder.constants.js";
import { getDriveFileMetadata, downloadDriveFileBuffer } from "../src/core/storage/drive-file.adapter.js";

type Snapshot = Record<string, unknown> & { id: string; status: string; drive_folder_id: string; file_name: string };
const stableFields = ["drive_file_id", "purpose", "target_type", "target_id", "target_qualifier", "mime_type", "size_bytes", "status", "uploaded_at", "created_at"];

async function auditDatabase(directory: string) {
  const before = JSON.parse(await readFile(join(directory, "stored-files-before.json"), "utf8")) as Snapshot[];
  const after = await prisma.$queryRaw<Snapshot[]>(Prisma.sql`SELECT id,drive_file_id,drive_folder_id,purpose,target_type,target_id,
    target_qualifier,file_name,mime_type,size_bytes,status,uploaded_at,created_at FROM stored_files ORDER BY id`);
  const byId = new Map(after.map(row => [row.id, row]));
  const unexpected: { id: string; fields: string[] }[] = [];
  let changedLocations = 0, changedNames = 0, deletedUntouched = 0;
  for (const old of before) {
    const current = byId.get(old.id);
    if (!current) { unexpected.push({ id: old.id, fields: ["missingRecord"] }); continue; }
    const fields = stableFields.filter(key => JSON.stringify(old[key]) !== JSON.stringify(current[key]));
    if (fields.length) unexpected.push({ id: old.id, fields });
    if (old.drive_folder_id !== current.drive_folder_id) changedLocations += 1;
    if (old.file_name !== current.file_name) changedNames += 1;
    if (old.status === "DELETED" && !fields.length && old.file_name === current.file_name && old.drive_folder_id === current.drive_folder_id) deletedUntouched += 1;
  }
  const folders = await prisma.$queryRaw<{ status: string; count: number }[]>(Prisma.sql`SELECT status::text,count(*)::int AS count FROM drive_folders GROUP BY status`);
  const jobs = await prisma.$queryRaw<{ status: string; count: number }[]>(Prisma.sql`SELECT status::text,count(*)::int AS count FROM drive_storage_jobs GROUP BY status`);
  const result = { beforeCount: before.length, afterCount: after.length, changedLocations, changedNames, deletedUntouched,
    addedRecords: after.filter(row => !before.some(old => old.id === row.id)).length, unexpected,
    readyStillAtRoot: after.filter(row => row.status === "READY" && row.drive_folder_id === storageRootId()).length, folders, jobs };
  await writeFile(join(directory, "stored-files-after.json"), JSON.stringify(after, null, 2), { mode: 0o600 });
  return result;
}

async function auditDownloads() {
  const results = [];
  for (const purpose of [StoragePurpose.REPORT_PHOTO, StoragePurpose.SITE_MANAGER_REPORT_PHOTO, StoragePurpose.EXPENSE_PROOF, StoragePurpose.PAYMENT_PROOF]) {
    const file = await prisma.storedFile.findFirst({ where: { status: "READY", purpose, driveFileId: { not: null } }, orderBy: { id: "asc" } });
    if (!file?.driveFileId) continue;
    const signal = AbortSignal.timeout(30_000);
    const metadata = await getDriveFileMetadata(file.driveFileId, signal);
    const buffer = await downloadDriveFileBuffer(file.driveFileId, file.sizeBytes, signal);
    results.push({ purpose, bytes: buffer.length, sizeMatches: buffer.length === file.sizeBytes && Number(metadata.size) === file.sizeBytes,
      checksumMatches: createHash("md5").update(buffer).digest("hex") === metadata.md5Checksum,
      nameMatches: metadata.name === file.fileName, parentMatches: metadata.parents?.includes(file.driveFolderId) === true });
  }
  return results;
}

async function main() {
  const directory = resolve(process.argv[2] ?? "");
  const scoped = relative(resolve(".local-backups"), directory);
  if (!scoped || scoped.startsWith("..") || isAbsolute(scoped)) throw new Error("Use a task directory inside .local-backups");
  try {
    const database = await auditDatabase(directory), downloads = await auditDownloads();
    const report = { at: new Date().toISOString(), database, downloads };
    await writeFile(join(directory, "final-audit.json"), JSON.stringify(report, null, 2), { mode: 0o600 });
    process.stdout.write(`${JSON.stringify(report)}\n`);
    if (database.unexpected.length || database.addedRecords || database.readyStillAtRoot || downloads.some(row => !row.sizeMatches || !row.checksumMatches || !row.nameMatches || !row.parentMatches)) process.exitCode = 2;
  } finally { await prisma.$disconnect(); }
}
void main().catch(() => { process.stderr.write("Read-only rollout audit failed; inspect private task reports\n"); process.exitCode = 1; });
