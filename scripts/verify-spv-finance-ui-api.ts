import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import type { PrismaClient } from "@prisma/client";
import { CookieSmokeClient } from "./cookie-smoke-client.js";

async function main() {
  const raw = process.env.SPV_TEST_DATABASE_URL;
  assert.ok(raw, "Use an explicit disposable localhost PostgreSQL URL");
  const url = new URL(raw); assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.port, "15449");
  const database = `spv_finance_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: url.toString(), max: 1 });
  await admin.query(`CREATE DATABASE "${database}"`); url.pathname = `/${database}`;
  Object.assign(process.env, { DATABASE_URL: url.toString(), DIRECT_URL: url.toString(), NODE_ENV: "test", PG_POOL_MAX: "4", CORS_ORIGIN: "http://127.0.0.1:3002", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", GOOGLE_REFRESH_TOKEN: "", GOOGLE_DRIVE_FOLDER_ID: "" });
  const pool = new Pool({ connectionString: url.toString(), max: 2 });
  let client: PrismaClient | undefined; let stop: (() => Promise<void>) | undefined;
  const out = resolve("../output/spv-finance-api-e2e"); mkdirSync(out, { recursive: true });
  try {
    // Generate DDL without applying migrations to any application database.
    const ddl = execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "diff", "--from-empty", "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { encoding: "utf8", env: process.env });
    await pool.query(ddl);
    const { prisma } = await import("../src/core/config/prisma.client.js"); client = prisma;
    const { seedSpvDesign } = await import("./spv-design-e2e-fixture.js"); const f = await seedSpvDesign(prisma);
    const { app } = await import("../src/app.js"); const server = app.listen(4002, "127.0.0.1");
    await new Promise<void>(done => server.once("listening", done));
    stop = () => new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()));
    const api = new CookieSmokeClient("http://127.0.0.1:4002/api/v1", "http://127.0.0.1:3002");
    assert.equal((await api.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: "spv.design", password: "SpvLocalAudit123!" }) })).status, 200);
    const own = await prisma.expense.findFirstOrThrow({ where: { supervisorId: f.spv.id } });
    const foreignId = randomUUID();
    const foreignProof = await prisma.storedFile.create({ data: { purpose: "EXPENSE_PROOF", targetType: "EXPENSE", targetId: foreignId, targetQualifier: f.area.id, uploadedById: f.other.id, driveFolderId: "dummy-no-drive", driveFileId: randomUUID(), status: "READY", fileName: "proof.jpg", mimeType: "image/jpeg", sizeBytes: 200 } });
    await prisma.expense.create({ data: { id: foreignId, projectId: f.project.id, areaId: f.area.id, supervisorId: f.other.id, category: "MEAL", expenseDate: own.expenseDate, amount: 999999n, description: "PRIVATE OTHER", proofStoredFileId: foreignProof.id } });
    const sameNames = await prisma.storedFile.findMany({ where: { fileName: "proof.jpg" }, select: { id: true } });
    assert.equal(sameNames.length, 2); assert.equal(new Set(sameNames.map(file => file.id)).size, 2);
    const periodsPath = `/fields/supervisor/expenses/periods?projectId=${f.project.id}&areaId=${f.area.id}`;
    const periods = await api.request(periodsPath + "&pageSize=1&supervisorId=" + f.other.id);
    assert.equal(periods.status, 200); assert.equal(periods.body.data.length, 1);
    assert.equal(periods.body.data[0].totalAmount, own.amount.toString());
    assert.ok(periods.body.meta.totalItems >= 3); assert.equal(periods.body.meta.hasNextPage, true);
    const second = await api.request(periodsPath + "&pageSize=1&page=2");
    assert.equal(second.body.data.length, 1); assert.equal(second.body.data[0].totalAmount, "0");
    const forbiddenContext = await api.request(`/fields/supervisor/expenses/periods?projectId=${f.project.id}&areaId=${f.excluded.id}`);
    assert.equal(forbiddenContext.body.earliestWeek, null); assert.deepEqual(forbiddenContext.body.data, []);
    assert.equal((await api.request(periodsPath + "&pageSize=13")).status, 422);
    assert.equal((await api.request(periodsPath + "&month=2026-13")).status, 422);
    const detail = await api.request(`/fields/supervisor/expenses/${own.id}`);
    assert.equal(detail.status, 200); assert.equal(detail.body.data.supervisorId, f.spv.id);
    assert.equal(detail.body.data.proofPhotos[0].fileName, "proof.jpg");
    assert.equal(detail.body.data.proofPhotos[0].sizeBytes, 100);
    assert.equal(JSON.stringify(detail.body).includes("driveFileId"), false);
    assert.equal((await api.request(`/fields/supervisor/expenses/${foreignId}`)).status, 404);
    const fileDenied = await api.request(`/files/${foreignProof.id}/content`);
    assert.ok([403, 404].includes(fileDenied.status));
    const summary = await api.request(`/fields/supervisor/expenses/weekly-summary?projectId=${f.project.id}&areaId=${f.area.id}&weekStart=${periods.body.data[0].weekStart}`);
    assert.equal(summary.body.data.totalAmount, own.amount.toString());
    const list = await api.request(`/fields/supervisor/expenses?projectId=${f.project.id}&areaId=${f.area.id}&pageSize=10`);
    assert.equal(list.body.meta.totalItems, 1); assert.equal(list.body.data[0].id, own.id);
    const { verifyFinanceWrite } = await import("./spv-finance-write-audit.js");
    const writeAudit = await verifyFinanceWrite(prisma, api, f);
    writeFileSync(resolve(out, "results.json"), JSON.stringify({ passed: true, writeAudit, checks: ["real HTTP session + disposable PostgreSQL", "identical proof names retain distinct IDs and owners", "period totals exclude another SPV in same area", "period pagination and zero weeks", "foreign area reveals no range metadata", "oversized take/month rejected", "own detail proof metadata", "foreign detail 404 before hydration", "foreign file denied before Drive", "list/summary totals agree"] }, null, 2));
    process.stdout.write("SPV finance PostgreSQL/HTTP privacy checks passed.\n");
  } finally {
    await stop?.(); await client?.$disconnect(); await pool.end();
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`); await admin.end();
  }
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.stack : "SPV E2E failed"}\n`); process.exitCode = 1; });
