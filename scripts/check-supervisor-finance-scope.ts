import assert from "node:assert/strict";
import { Role } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { ExpenseContextService } from "../src/shared/finance/expense-context.service.js";
import { ExpenseService } from "../src/shared/finance/expense.service.js";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../src/core/time/business-date.js";

/** Read-only: compare scoped list and aggregate; never upload/create/update expenses. */
async function main() {
  const username = process.argv[2];
  if (!username) throw new Error("Usage: tsx scripts/check-supervisor-finance-scope.ts <username>");
  const user = await prisma.user.findFirst({ where: { username, role: Role.SUPERVISOR, deletedAt: null },
    select: { id: true, username: true, name: true, role: true, jobTitle: true } });
  if (!user) throw new Error("Supervisor tidak ditemukan.");
  const context = await ExpenseContextService.get(user.id);
  const selected = context.active ?? context.history[0];
  if (!selected) { process.stdout.write("Tidak ada konteks expense untuk akun ini; tidak ada mutasi dilakukan.\n"); return; }
  const latest = await prisma.expense.findFirst({ where: { supervisorId: user.id, areaId: selected.area.id, projectId: selected.project.id },
    select: { expenseDate: true }, orderBy: { expenseDate: "desc" } });
  const day = latest?.expenseDate.toISOString().slice(0, 10) ?? toBusinessDateString(new Date());
  const weekStart = addDaysToDateString(day, -((parseDateOnlyUtc(day).getUTCDay() + 6) % 7));
  const weekEnd = addDaysToDateString(weekStart, 6);
  let sum = 0n; let count = 0; let page = 1;
  for (;;) {
    const result = await ExpenseService.list(user, { projectId: selected.project.id, areaId: selected.area.id,
      dateFrom: weekStart, dateTo: weekEnd, page, pageSize: 100 });
    for (const row of result.data) {
      assert.equal(row.supervisorId, user.id); assert.equal(row.areaId, selected.area.id); assert.equal(row.projectId, selected.project.id);
      const date = row.expenseDate.toISOString().slice(0, 10);
      assert.ok(date >= weekStart && date <= weekEnd);
      sum += BigInt(row.amount); count += 1;
    }
    if (!result.meta.hasNextPage) { assert.equal(count, result.meta.totalItems); break; }
    if (++page > 10) throw new Error("Reconciliation bounded to 1,000 records; narrow the verification context.");
  }
  const summary = await ExpenseService.weeklySummary(user, selected.project.id, weekStart, selected.area.id);
  assert.equal(summary.totalAmount, sum.toString());
  assert.equal(summary.categories.reduce((total, item) => total + item.count, 0), count);
  const foreign = await prisma.expense.findFirst({ where: { supervisorId: { not: user.id } }, select: { id: true } });
  if (foreign) await assert.rejects(() => ExpenseService.detail(user, foreign.id), { code: "AREA_SCOPE_FORBIDDEN", statusCode: 403 });
  process.stdout.write(JSON.stringify({ username, weekStart, weekEnd, records: count, totalAmount: sum.toString(),
    historyContexts: context.history.length, foreignDetailDenied: Boolean(foreign), reconciled: true }, null, 2) + "\n");
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : "Reconciliation failed"}\n`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
