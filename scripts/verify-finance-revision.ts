import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import express from "express";
/** Disposable localhost database only; tests finance routes with injected test actors, without login or Drive. */
async function main() {
  const input = new URL(process.env.SM_TEST_DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(input.hostname)); assert.match(input.pathname, /^\/sm_audit_[a-z0-9_]+$/);
  const database = `sm_audit_${randomUUID().replaceAll("-", "")}`;
  const adminUrl = new URL(input); adminUrl.pathname = "/postgres";
  const admin = new Pool({ connectionString: adminUrl.toString() });
  await admin.query(`CREATE DATABASE "${database}"`); input.pathname = `/${database}`;
  process.env.DATABASE_URL = input.toString(); process.env.NODE_ENV = "test";
  const pool = new Pool({ connectionString: input.toString() });
  let disconnect: (() => Promise<void>) | undefined;
  try {
    await pool.query(`CREATE TYPE "ExpenseCategory" AS ENUM ('MEAL','TRANSPORT_FUEL','LODGING','MATERIAL_SUPPLIES','OTHER');
      CREATE TABLE projects (id text PRIMARY KEY, code text, name text, deleted_at timestamptz);
      CREATE TABLE areas (id text PRIMARY KEY, project_id text, code text, name text, deleted_at timestamptz);
      CREATE TABLE users (id text PRIMARY KEY, name text);
      CREATE TABLE site_manager_assignments (id text PRIMARY KEY, area_id text, site_manager_id text, start_date date, end_date date);
      CREATE TABLE expenses (id text PRIMARY KEY, project_id text, area_id text, supervisor_id text, category "ExpenseCategory", expense_date date, amount bigint, description text, proof_stored_file_id text, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE expense_proofs (id text PRIMARY KEY, expense_id text, stored_file_id text, sort_order int);`);
    const [project, area, zero, foreign, historical, future, spv1, spv2, manager, other] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const;
    await pool.query("INSERT INTO projects(id,code,name) VALUES ($1,'P','Project Uji')", [project]);
    for (const [id, code] of [[area, "A"], [zero, "Z"], [foreign, "F"], [historical, "H"], [future, "T"]]) await pool.query("INSERT INTO areas(id,project_id,code,name) VALUES ($1,$2,$3,$3)", [id, project, code]);
    await pool.query("INSERT INTO users(id,name) VALUES ($1,'Budi'),($2,'Agus')", [spv1, spv2]);
    for (const [id, owner, start, end] of [[area, manager, "2026-12-07", "2026-12-10"], [zero, manager, "2026-12-08", "2026-12-13"], [foreign, other, "2026-12-01", null], [historical, manager, "2026-11-01", "2026-11-30"], [future, manager, "2026-12-14", null]]) {
      await pool.query("INSERT INTO site_manager_assignments VALUES ($1,$2,$3,$4,$5)", [randomUUID(), id, owner, start, end]);
    }
    const ids: string[] = [];
    for (const [a, spv, date, amount, category] of [[area, spv1, "2026-12-08", 300, "MEAL"], [area, spv2, "2026-12-10", 600, "OTHER"], [area, spv1, "2026-12-11", 9000, "MEAL"], [foreign, spv2, "2026-12-09", 8000, "MEAL"], [historical, spv1, "2026-11-30", 200, "MEAL"], [future, spv1, "2026-12-13", 7000, "MEAL"]]) {
      const id = randomUUID(); ids.push(id);
      await pool.query("INSERT INTO expenses(id,project_id,area_id,supervisor_id,category,expense_date,amount,description,proof_stored_file_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [id, project, a, spv, category, date, amount, `Transaksi ${amount}`, randomUUID()]);
      for (let i = 0; i < 2; i++) await pool.query("INSERT INTO expense_proofs VALUES ($1,$2,$3,$4)", [randomUUID(), id, randomUUID(), i]);
    }
    const { prisma } = await import("../src/core/config/prisma.client.js"); disconnect = () => prisma.$disconnect();
    const { expenseRouter } = await import("../src/workspaces/fields/site-manager/finance/expense.route.js");
    const { errorHandler } = await import("../src/core/http/error-handler.middleware.js");
    const app = express(); app.use((req, _res, next) => { req.user = { id: req.headers["x-test-actor"] === "other" ? other : manager, username: "uji", role: "SITE_MANAGER", name: "SM Uji", jobTitle: "SM" }; next(); });
    app.use("/expenses", expenseRouter); app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1"); await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address(); assert.ok(address && typeof address !== "string"); const base = `http://127.0.0.1:${address.port}/expenses`;
    try {
      const query = `projectId=${project}&weekStart=2026-12-07`;
      const get = async (suffix: string, actor?: string) => { const response = await fetch(base + suffix, { headers: actor ? { "x-test-actor": actor } : {} }); return { status: response.status, body: await response.json() }; };
      const context = await get("/context?weekStart=2026-12-07");
      assert.deepEqual(context.body.data.areas.map((a: { id: string }) => a.id).sort(), [area, zero].sort());
      const summary = await get(`/weekly-summary?${query}`); assert.equal(summary.status, 200);
      assert.equal(summary.body.data.totalAmount, "900"); assert.equal(summary.body.data.proofPhotoCount, 4);
      assert.equal(summary.body.data.transactionCount, 2); assert.equal(summary.body.data.areaBreakdown.length, 2);
      assert.equal(summary.body.data.areaBreakdown[0].supervisors.length, 2);
      assert.equal(summary.body.data.areaBreakdown[1].amount, "0");
      const list = `?projectId=${project}&dateFrom=2026-12-07&dateTo=2026-12-13&pageSize=1`;
      for (const [sort, expected] of [["newest", ids[1]], ["oldest", ids[0]], ["highest", ids[1]]]) {
        const response = await get(`${list}&sortBy=${sort}`); assert.equal(response.body.data[0].id, expected); assert.equal(response.body.meta.totalItems, 2);
      }
      const page2 = await get(`${list}&sortBy=highest&page=2`); assert.equal(page2.body.data[0].id, ids[0]);
      const meal = await get(`/weekly-summary?${query}&category=MEAL&areaId=${area}`); assert.equal(meal.body.data.totalAmount, "300");
      assert.equal((await get(`/weekly-summary?${query}&areaId=${foreign}`)).status, 403);
      assert.equal((await get(`/weekly-summary?${query}`, "other")).body.data.totalAmount, "8000");
      assert.equal((await get(`/${ids[2]}`)).status, 403); assert.equal((await get(`/${ids[0]}`)).status, 200);
      const old = await get("/context?weekStart=2026-11-30"); assert.ok(old.body.data.areas.some((a: { id: string }) => a.id === historical));
      assert.equal((await get(`/weekly-summary?projectId=${project}&weekStart=2026-11-30&areaId=${historical}`)).body.data.totalAmount, "200");
      const excel = await fetch(`${base}/export.xlsx?${query}&category=MEAL`); assert.equal(excel.status, 200);
      const { readXlsxZip } = await import("../src/workspaces/fields/site-manager/finance/export/xlsx-zip.js");
      const zip = readXlsxZip(Buffer.from(await excel.arrayBuffer())); const xml = zip.get("xl/worksheets/sheet2.xml")!.toString();
      assert.ok(xml.includes("Transaksi 300")); for (const denied of [600, 9000, 8000, 7000]) assert.ok(!xml.includes(`Transaksi ${denied}`));
      assert.equal((await fetch(`${base}/export.xlsx?${query}&areaId=${foreign}`)).status, 403);
      assert.equal((await get("/context?weekStart=2026-12-08")).status, 422);
      console.log("PASS finance real HTTP/PostgreSQL: weekly overlap, historical scope, zero areas, multiple SPV, summaries, stable ordering + pagination, detail denial, filtered XLSX");
    } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  } finally {
    await disconnect?.(); await pool.end(); await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`); await admin.end();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
