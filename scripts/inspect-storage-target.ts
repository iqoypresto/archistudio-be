import "dotenv/config";
import { Pool } from "pg";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

/** Read-only database preflight; private metadata snapshot, never prints credentials. */
async function main() {
  const runtime = new URL(process.env.DATABASE_URL!), direct = new URL(process.env.DIRECT_URL!);
  if (runtime.hostname !== direct.hostname || runtime.pathname !== direct.pathname || runtime.username !== direct.username) {
    throw new Error("runtimeMigrationTargetsDiffer");
  }
  const pool = new Pool({ connectionString: direct.toString(), max: 1, connectionTimeoutMillis: 15_000 });
  try {
    await pool.query("BEGIN READ ONLY");
    const identity = (await pool.query("SELECT current_database() AS database,current_schema() AS schema")).rows[0];
    const history = (await pool.query("SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations ORDER BY started_at")).rows as {
      migration_name: string; checksum: string; finished_at: Date | null; rolled_back_at: Date | null;
    }[];
    const folders = (await readdir("prisma/migrations", { withFileTypes: true })).filter(row => row.isDirectory()).map(row => row.name).sort();
    const applied = history.filter(row => row.finished_at && !row.rolled_back_at);
    const pending = folders.filter(name => !applied.some(row => row.migration_name === name));
    const failed = history.filter(row => !row.finished_at && !row.rolled_back_at).map(row => row.migration_name);
    const modified: string[] = [];
    const lineEndingOnly: string[] = [];
    for (const migration of applied) {
      if (!folders.includes(migration.migration_name)) continue;
      const content = await readFile(join("prisma/migrations", migration.migration_name, "migration.sql"));
      if (createHash("sha256").update(content).digest("hex") !== migration.checksum) {
        const text = content.toString("utf8").replace(/\r\n/g, "\n");
        const variants = [text, text.replace(/\n/g, "\r\n")];
        if (variants.some(value => createHash("sha256").update(value).digest("hex") === migration.checksum)) lineEndingOnly.push(migration.migration_name);
        else modified.push(migration.migration_name);
      }
    }
    const files = (await pool.query(`SELECT id,drive_file_id,drive_folder_id,purpose,target_type,target_id,target_qualifier,
      file_name,mime_type,size_bytes,status,uploaded_at,created_at FROM stored_files ORDER BY id`)).rows;
    const counts = (await pool.query("SELECT status,count(*)::int AS count FROM stored_files GROUP BY status ORDER BY status")).rows;
    const directory = resolve(".local-backups", `drive-rollout-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const report = { target: { host: direct.hostname, port: direct.port, ...identity }, appliedCount: applied.length, pending, failed, modifiedApplied: modified, lineEndingOnly, counts };
    await writeFile(join(directory, "preflight.json"), JSON.stringify(report, null, 2), { mode: 0o600 });
    await writeFile(join(directory, "stored-files-before.json"), JSON.stringify(files, null, 2), { mode: 0o600 });
    await writeFile(join(directory, "migration-history-before.json"), JSON.stringify(history, null, 2), { mode: 0o600 });
    await pool.query("ROLLBACK");
    process.stdout.write(`${JSON.stringify({ ...report, snapshotDirectory: directory })}\n`);
    if (failed.length || modified.length || pending.some(name => name !== "20261218180000_drive_folder_and_job")) process.exitCode = 2;
  } finally { await pool.end(); }
}
void main().catch(() => { process.stderr.write("Storage target preflight failed; no migration performed\n"); process.exitCode = 1; });
