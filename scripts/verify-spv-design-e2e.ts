import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import type { PrismaClient } from "@prisma/client";
import { CookieSmokeClient } from "./cookie-smoke-client.js";

async function main() {
  const raw = process.env.SPV_TEST_DATABASE_URL;
  assert.ok(raw, "Use an explicit disposable localhost PostgreSQL URL");
  const url = new URL(raw); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, "15449");
  const database = `spv_design_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: url.toString(), max: 1 });
  await admin.query(`CREATE DATABASE "${database}"`); url.pathname = `/${database}`;
  Object.assign(process.env, { DATABASE_URL: url.toString(), DIRECT_URL: url.toString(), NODE_ENV: "test", PG_POOL_MAX: "4", CORS_ORIGIN: "http://127.0.0.1:3000", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", GOOGLE_REFRESH_TOKEN: "", GOOGLE_DRIVE_FOLDER_ID: "" });
  const pool = new Pool({ connectionString: url.toString(), max: 2 });
  let client: PrismaClient | undefined; let stop: (() => Promise<void>) | undefined;
  const out = resolve("../output/spv-design-e2e"); mkdirSync(out, { recursive: true });
  try {
    // Generate DDL without applying migrations to any application database.
    const ddl = execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "diff", "--from-empty", "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { encoding: "utf8", env: process.env });
    await pool.query(ddl);
    const { prisma } = await import("../src/core/config/prisma.client.js"); client = prisma;
    const { seedSpvDesign } = await import("./spv-design-e2e-fixture.js"); const f = await seedSpvDesign(prisma);
    const { app } = await import("../src/app.js"); const server = app.listen(4000, "127.0.0.1");
    await new Promise<void>(done => server.once("listening", done));
    stop = () => new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
    const api = new CookieSmokeClient("http://127.0.0.1:4000/api/v1", "http://127.0.0.1:3000");
    assert.equal((await api.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: "spv.design", password: "SpvLocalAudit123!" }) })).status, 200);
    const first = await api.request("/fields/supervisor/reports/my-obligations?page=1&pageSize=10&status=ALL");
    assert.equal(first.status, 200); assert.equal(first.body.meta.totalItems, 13); assert.equal(first.body.meta.totalPages, 2);
    assert.equal(first.body.data.length, 10); assert.equal(first.body.data[0].reportDate, f.oldestDate);
    assert.equal(first.body.data.filter((r: { canCreate: boolean }) => r.canCreate).length, 1);
    for (const r of first.body.data) { assert.equal(r.reportId, null); assert.equal(r.action, "CREATE_REPORT"); assert.equal(r.areaId, f.area.id); }
    const second = await api.request("/fields/supervisor/reports/my-obligations?page=2&pageSize=10&status=ALL");
    assert.equal(second.body.data.length, 3); assert.equal(second.body.meta.totalItems, 13);
    assert.equal((await api.request("/fields/supervisor/reports/my-obligations?status=LATE")).body.data.length, 0);
    const history = await api.request("/fields/supervisor/reports?scope=own&pageSize=100");
    assert.deepEqual(history.body.data.map((r: { id: string }) => r.id).sort(), [f.late.id, f.onTime.id].sort());
    const { verifySpvReportPrivacy } = await import("./spv-report-privacy-audit.js");
    const privacy = await verifySpvReportPrivacy(prisma, api, f);
    writeFileSync(resolve(out, "privacy-results.json"), JSON.stringify(privacy, null, 2));
    writeFileSync(resolve(out, "fixture.json"), JSON.stringify(f));
    const code = await new Promise<number | null>((done, reject) => {
      const child = spawn(process.execPath, ["tests/browser/spv-design-e2e.mjs"], { cwd: resolve("../fe"), windowsHide: true, stdio: "inherit" });
      child.once("error", reject); child.once("exit", done);
    });
    assert.equal(code, 0, "Browser E2E failed");
    const remaining = await api.request("/fields/supervisor/reports/my-obligations?pageSize=100");
    assert.equal(remaining.body.meta.totalItems, 12);
    assert.ok(remaining.body.data.every((r: { reportDate: string }) => r.reportDate !== f.oldestDate));
    const sent = await prisma.dailyReport.findUniqueOrThrow({ where: { areaId_reportDate: { areaId: f.area.id, reportDate: new Date(f.oldestDate) } } });
    assert.equal(sent.isLate, true);
    const afterHistory = await api.request("/fields/supervisor/reports?scope=own&pageSize=100");
    assert.equal(afterHistory.body.data.length, 3); assert.ok(afterHistory.body.data.some((r: { id: string }) => r.id === sent.id));
    await prisma.dailyReport.createMany({ data: remaining.body.data.map((r: { reportDate: string }) => ({ reportNumber: `COMPLETE-${r.reportDate}`, areaId: f.area.id, supervisorId: f.spv.id, reportDate: new Date(r.reportDate), reportType: "NO_WORK" as const, noWorkReason: "Dummy", submittedAt: new Date() })) });
    const empty = await api.request("/fields/supervisor/reports/my-obligations");
    assert.equal(empty.body.data.length, 0); assert.equal(empty.body.meta.totalItems, 0);
    const emptyCode = await new Promise<number | null>((done, reject) => {
      const child = spawn(process.execPath, ["tests/browser/spv-empty-list-check.mjs"], { cwd: resolve("../fe"), windowsHide: true, stdio: "inherit" });
      child.once("error", reject); child.once("exit", done);
    });
    assert.equal(emptyCode, 0);
    writeFileSync(resolve(out, "backend-results.json"), JSON.stringify({ passed: true, checks: ["authenticated real HTTP + PostgreSQL", "13 pending, 2 pages", "late/on-time submitted excluded", "other supervisor excluded", "legacy LATE filter empty", "real browser submit persisted and decremented total", "submitted remains in own history", "all complete returns empty"], driveUpload: "READY metadata fixture; no Google Drive requests" }, null, 2));
    process.stdout.write("SPV PostgreSQL/HTTP/browser E2E passed.\n");
  } finally {
    await stop?.(); await client?.$disconnect(); await pool.end();
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`); await admin.end();
  }
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.stack : "SPV E2E failed"}\n`); process.exitCode = 1; });
