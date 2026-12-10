import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import type { PrismaClient } from "@prisma/client";
/** Explicit dedicated localhost DB only. Does not load credentials from the application .env. */
async function main() {
  const raw = process.env.SM_TEST_DATABASE_URL;
  assert.ok(raw, "Set SM_TEST_DATABASE_URL to a dedicated localhost database named sm_audit_...");
  const url = new URL(raw); assert.ok(["127.0.0.1", "localhost"].includes(url.hostname)); assert.match(url.pathname, /^\/sm_audit_[a-z0-9_]+$/);
  const adminUrl = new URL(url); adminUrl.pathname = "/postgres";
  const admin = new Pool({ connectionString: adminUrl.toString(), max: 2 });
  const database = `sm_audit_${randomUUID().replaceAll("-", "")}`;
  await admin.query(`CREATE DATABASE "${database}"`); url.pathname = `/${database}`;
  process.env.DATABASE_URL = url.toString(); process.env.DIRECT_URL = url.toString(); process.env.NODE_ENV = "test"; process.env.PG_POOL_MAX = "6";
  process.env.CORS_ORIGIN = "http://127.0.0.1:4317";
  const scoped = new Pool({ connectionString: url.toString(), max: 4 }); let client: PrismaClient | undefined;
  try {
    const temp = resolve("../tmp/sm-db-review"); mkdirSync(temp, { recursive: true });
    const ddl = execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "diff", "--from-empty", "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { encoding: "utf8", env: process.env });
    await scoped.query(ddl);
    // Reconstruct the pre-SM layout inside this fresh disposable database, then exercise the real additive migration.
    await scoped.query("DROP TABLE site_manager_report_submissions; ALTER TABLE site_manager_reports DROP COLUMN event_date");
    await scoped.query('CREATE UNIQUE INDEX uq_site_manager_weekly_report_area_week ON site_manager_reports(area_id,routine_week_start) WHERE type=\'WEEKLY\'');
    const guards = readFileSync("prisma/migrations/202612090001_upload_integrity/migration.sql", "utf8");
    await scoped.query(guards.slice(guards.indexOf("CREATE FUNCTION")));
    await scoped.query(readFileSync("prisma/migrations/20261210120000_site_manager_e2e/migration.sql", "utf8"));
    const { prisma } = await import("../src/core/config/prisma.client.js"); client = prisma;
    const { seedManagerAudit } = await import("./site-manager-audit-fixture.js"); const fixture = await seedManagerAudit(prisma);
    const { verifyManagerTransactions } = await import("./site-manager-audit-transactions.js"); await verifyManagerTransactions(prisma, fixture);
    const { verifyManagerReads } = await import("./site-manager-audit-reads.js"); await verifyManagerReads(prisma, fixture);
    const { verifyManagerHttp } = await import("./site-manager-audit-http.js"); await verifyManagerHttp(prisma, fixture);
    if (process.env.SM_BROWSER_AUDIT === "1") {
      writeFileSync(resolve(temp, "browser.env"), `DATABASE_URL=${url}\nDIRECT_URL=${url}\nNODE_ENV=test\nPG_POOL_MAX=6\nCORS_ORIGIN=http://127.0.0.1:4317\nPORT=4318\nGOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=\nGOOGLE_REFRESH_TOKEN=\nGOOGLE_DRIVE_FOLDER_ID=\n`);
      process.stdout.write("Browser fixture ready on dedicated local DB. Press Ctrl+C to finish and clean it.\n");
      await new Promise<void>(done => {
        const keepAlive = setInterval(() => undefined, 1000);
        process.once("SIGINT", () => { clearInterval(keepAlive); done(); });
      });
    }
  } finally { await client?.$disconnect(); await scoped.end(); await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`); await admin.end(); }
}
main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "SM audit failed"}\n`); process.exitCode = 1; });
