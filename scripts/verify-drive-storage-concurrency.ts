import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { StoragePurpose, Prisma, type PrismaClient } from "@prisma/client";

/** Human-gated: creates a disposable localhost DB and applies only storage test DDL. */
async function main() {
  const raw = process.env.DRIVE_STORAGE_TEST_DATABASE_URL;
  assert.ok(raw, "Set DRIVE_STORAGE_TEST_DATABASE_URL after approval; use a dedicated localhost drive_storage_audit_... DB");
  const url = new URL(raw);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
  assert.match(url.pathname, /^\/drive_storage_audit_[a-z0-9_]+$/);
  const database = `drive_storage_audit_${randomUUID().replaceAll("-", "")}`;
  assert.match(database, /^drive_storage_audit_[a-f0-9]+$/);
  const admin = new Pool({ connectionString: raw, max: 2 });
  let scoped: Pool | undefined; let client: PrismaClient | undefined; let created = false;
  try {
    await admin.query(`CREATE DATABASE "${database}"`); created = true;
    url.pathname = `/${database}`;
    scoped = new Pool({ connectionString: url.toString(), max: 3 });
    await scoped.query('CREATE TABLE projects (id TEXT PRIMARY KEY, code TEXT, name TEXT, deleted_at TIMESTAMPTZ)');
    const purposes = Object.values(StoragePurpose);
    assert.ok(purposes.every(value => /^[A-Z_]+$/.test(value)));
    await scoped.query(`CREATE TYPE "StoragePurpose" AS ENUM (${purposes.map(value => `'${value}'`).join(",")})`);
    await scoped.query(readFileSync("prisma/migrations/20261218180000_drive_folder_and_job/migration.sql", "utf8"));
    Object.assign(process.env, { DATABASE_URL: url.toString(), DIRECT_URL: url.toString(), NODE_ENV: "test", PG_POOL_MAX: "4", GOOGLE_DRIVE_FOLDER_ID: "storage-test-root" });
    const { prisma } = await import("../src/core/config/prisma.client.js"); client = prisma;
    await verifyRegistry(); await verifyClaims(prisma, scoped); await verifyRollback(prisma, scoped);
    process.stdout.write("PASS: real PostgreSQL folder winner, job claims, stale tokens, requested versions and rollback\n");
  } finally {
    await client?.$disconnect(); await scoped?.end();
    if (created) await admin.query(`DROP DATABASE "${database}"`);
    await admin.end();
  }
}

async function verifyRegistry() {
  const { DriveFolderRepository: Folders } = await import("../src/core/storage/drive-folder.repository.js");
  const plan = { rootDriveFolderId: "storage-test-root", scopeKey: "ROOT_PROJECTS", parentDriveFolderId: "storage-test-root", folderName: "Projects" };
  const results = await Promise.all([Folders.plan(plan, "generated-one"), Folders.plan(plan, "generated-two")]);
  assert.ok(results[0]); assert.ok(results[1]);
  assert.equal(results[0].driveFolderId, results[1].driveFolderId);
  assert.equal((await Folders.all("storage-test-root")).length, 1);
}

async function verifyClaims(prisma: PrismaClient, pool: Pool) {
  const { DriveStorageJobRepository: Jobs } = await import("../src/shared/storage/drive-storage-job.repository.js");
  await Jobs.enqueueGlobal();
  const claims = await Promise.all([Jobs.claim("storage-test-root"), Jobs.claim("storage-test-root")]);
  const job = claims.find(item => item !== null); assert.ok(job);
  assert.equal(claims.filter(Boolean).length, 1);
  await Jobs.enqueueGlobal();
  assert.equal(await Jobs.complete(job), 1);
  let row = (await Jobs.list("storage-test-root"))[0]!;
  assert.equal(row.status, "PENDING"); assert.equal(row.requested_version, 2); assert.equal(row.completed_version, 1);
  const old = await Jobs.claim("storage-test-root"); assert.ok(old);
  await pool.query("UPDATE drive_storage_jobs SET locked_until=now()-interval '1 second' WHERE id=$1", [old.id]);
  const replacement = await Jobs.claim("storage-test-root"); assert.ok(replacement);
  assert.notEqual(old.token, replacement.token);
  assert.equal(await Jobs.complete(old), 0); assert.equal(await Jobs.complete(replacement), 1);
  row = (await Jobs.list("storage-test-root"))[0]!;
  assert.equal(row.status, "DONE");
  await prisma.$executeRaw(Prisma.sql`DELETE FROM drive_storage_jobs`);
}

async function verifyRollback(prisma: PrismaClient, pool: Pool) {
  const { DriveStorageJobRepository: Jobs } = await import("../src/shared/storage/drive-storage-job.repository.js");
  await assert.rejects(prisma.$transaction(async tx => {
    await tx.$executeRaw(Prisma.sql`INSERT INTO projects(id,code,name) VALUES ('rollback-project','P','Project')`);
    await Jobs.enqueue(tx, "rollback-project"); throw new Error("rollback proof");
  }), /rollback proof/);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM projects")).rows[0].count, 0);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM drive_storage_jobs")).rows[0].count, 0);
}
void main().catch(() => { process.stderr.write("FAIL: isolated storage concurrency verification; inspect local fixture/configuration\n"); process.exitCode = 1; });
