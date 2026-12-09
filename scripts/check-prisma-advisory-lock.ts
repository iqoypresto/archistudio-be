import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../src/core/time/business-date.js";
import { assertSupervisorAvailable } from "../src/shared/guards/area-assignment.guard.js";
import { ExpenseContextService } from "../src/shared/finance/expense-context.service.js";
import { assertExpenseWriteScope } from "../src/shared/finance/expense-write.guard.js";

async function assertLockHeld(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<{ held: boolean }[]>(Prisma.sql`
    SELECT EXISTS(SELECT 1 FROM pg_locks WHERE pid = pg_backend_pid()
      AND locktype = 'advisory' AND granted) AS held
  `);
  assert.equal(row?.held, true, "Advisory lock must remain held inside the transaction.");
}

/** Executes SELECT/transaction locks only. Does not create an expense or assignment. */
async function main() {
  const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
  await assert.rejects(() => prisma.$transaction(async tx => {
    await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${randomUUID()}, 0))`);
  }), error => error instanceof Error && /deserialize.*void/s.test(error.message));
  process.stdout.write("PASS reproduced unsupported void result on the previous query\n");
  await prisma.$transaction(async tx => {
    await assertSupervisorAvailable(tx, randomUUID(), today);
    await assertLockHeld(tx);
  });
  process.stdout.write("PASS assignment guard acquires a real transaction lock without a void result\n");
  const username = process.argv[2];
  if (!username) return;
  const user = await prisma.user.findFirst({ where: { username, role: "SUPERVISOR", deletedAt: null }, select: { id: true } });
  if (!user) throw new Error("Supervisor tidak ditemukan.");
  const context = await ExpenseContextService.get(user.id);
  const active = context.active;
  if (!active) throw new Error("Supervisor tidak memiliki konteks expense aktif.");
  await prisma.$transaction(async tx => {
    await assertExpenseWriteScope(tx, { supervisorId: user.id, projectId: active.project.id,
      areaId: active.area.id, expenseDate: today });
    await assertLockHeld(tx);
  });
  process.stdout.write("PASS expense guard and active assignment checked on PostgreSQL; no expense created\n");
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : "Lock verification failed"}\n`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
