import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { PrismaClient } from "@prisma/client";
import type { CookieSmokeClient } from "./cookie-smoke-client.js";
import type { seedSpvDesign } from "./spv-design-e2e-fixture.js";
type Fixture = Awaited<ReturnType<typeof seedSpvDesign>>;

async function proofs(prisma: PrismaClient, f: Fixture, expenseId: string) {
  const rows = Array.from({ length: 10 }, (_, i) => ({ id: randomUUID(), purpose: "EXPENSE_PROOF" as const, targetType: "EXPENSE" as const,
    targetId: expenseId, targetQualifier: f.area.id, uploadedById: f.spv.id, driveFolderId: "dummy-no-drive", driveFileId: randomUUID(), status: "READY" as const,
    fileName: `Bukti-Pengeluaran-${f.today}-${String(i+1).padStart(2,"0")}.jpg`, mimeType: "image/jpeg", sizeBytes: 100, uploadedAt: new Date() }));
  await prisma.storedFile.createMany({ data: rows });
  return rows.map(row => row.id);
}
function body(f: Fixture, expenseId: string, ids: string[], description = "WRITE-AUDIT") {
  return { expenseId, projectId: f.project.id, areaId: f.area.id, category: "MEAL", expenseDate: f.today, amount: 60000, description, proofStoredFileId: ids[0], proofStoredFileIds: ids };
}
const post = (api: CookieSmokeClient, payload: ReturnType<typeof body>) => api.request("/fields/supervisor/expenses", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
});

async function assignmentRace(prisma: PrismaClient, api: CookieSmokeClient, f: Fixture) {
  const id = randomUUID(), ids = await proofs(prisma, f, id);
  let pending: ReturnType<typeof post> | undefined;
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${f.spv.id}, 0))`;
    await tx.areaAssignment.updateMany({ where: { supervisorId: f.spv.id, areaId: f.area.id }, data: { endDate: new Date(Date.parse(f.today)-86400000) } });
    pending = post(api, body(f, id, ids));
    // Wait until the request has read the old assignment and is blocked on its mutation lock.
    let blocked = false;
    for (let i=0; i<100 && !blocked; i++) {
      const rows = await tx.$queryRaw<{ blocked: boolean }[]>`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory' AND pid <> pg_backend_pid()) AS blocked`;
      blocked = rows[0]!.blocked; if (!blocked) await delay(20);
    }
    assert.ok(blocked, "Expense must wait for the assignment mutation lock");
  }, { timeout: 10_000 });
  const result = await pending!;
  assert.equal(result.status, 403); assert.equal(result.body.error.code, "AREA_SCOPE_FORBIDDEN");
  assert.equal(await prisma.expense.count({ where: { id } }), 0);
  await prisma.areaAssignment.updateMany({ where: { supervisorId: f.spv.id, areaId: f.area.id }, data: { endDate: null } });
}

export async function verifyFinanceWrite(prisma: PrismaClient, api: CookieSmokeClient, f: Fixture) {
  const id = randomUUID(), ids = await proofs(prisma, f, id);
  await prisma.$executeRaw`CREATE FUNCTION spv_audit_slow_expense() RETURNS trigger LANGUAGE plpgsql AS $audit$
    BEGIN IF NEW.description = 'SLOW-COMMIT-AUDIT' THEN PERFORM pg_sleep(5.3); END IF; RETURN NEW; END; $audit$`;
  await prisma.$executeRaw`CREATE TRIGGER spv_audit_slow_expense BEFORE INSERT ON expenses FOR EACH ROW EXECUTE FUNCTION spv_audit_slow_expense()`;
  const payload = body(f, id, ids, "SLOW-COMMIT-AUDIT"), started = performance.now();
  const saved = await post(api, payload), slowCommitMs = Math.round(performance.now()-started);
  assert.equal(saved.status, 201, JSON.stringify(saved.body)); assert.ok(slowCommitMs >= 5300);
  assert.equal(saved.body.data.amount, "60000");
  assert.deepEqual(saved.body.data.proofPhotos.map((photo: { storedFileId: string }) => photo.storedFileId), ids);
  assert.equal((await post(api, payload)).body.data.id, id);
  assert.equal(await prisma.expense.count({ where: { id } }), 1);
  assert.equal(await prisma.expenseProof.count({ where: { expenseId: id } }), 10);
  assert.equal((await post(api, { ...payload, amount: 60001 })).status, 409);
  const concurrentId = randomUUID(), concurrentIds = await proofs(prisma, f, concurrentId), same = body(f, concurrentId, concurrentIds);
  const concurrent = await Promise.all([post(api, same), post(api, same)]);
  assert.ok(concurrent.every(response => response.status === 201), JSON.stringify(concurrent));
  assert.equal(await prisma.expense.count({ where: { id: concurrentId } }), 1);
  assert.equal(await prisma.expenseProof.count({ where: { expenseId: concurrentId } }), 10);
  const invalidId = randomUUID();
  const rejected = await post(api, body(f, invalidId, ids));
  assert.equal(rejected.body.error.code, "INVALID_FILE_REFERENCE");
  assert.equal(await prisma.expense.count({ where: { id: invalidId } }), 0);
  await assignmentRace(prisma, api, f);
  await prisma.$executeRaw`DROP TRIGGER spv_audit_slow_expense ON expenses`;
  await prisma.$executeRaw`DROP FUNCTION spv_audit_slow_expense()`;
  return { passed: true, slowCommitMs, photosPerExpense: 10, checks: ["commit exceeds old 5s deadline successfully", "10 ordered proof relations", "idempotent retry", "same-ID concurrent requests create one expense", "payload conflict rejected", "foreign transaction proofs rejected", "fresh scope check after waiting for assignment mutation"] };
}
