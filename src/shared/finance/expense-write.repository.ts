import { ExpenseCategory, Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { assertExpenseWriteScope } from "./expense-write.guard.js";

export interface ExpenseCreateInput {
  id: string; projectId: string; areaId: string; supervisorId: string; category: ExpenseCategory;
  expenseDate: Date; amount: bigint; description: string; proofStoredFileId: string; proofStoredFileIds?: string[];
}
const retrySelect = { id: true, supervisorId: true, projectId: true, areaId: true, category: true,
  expenseDate: true, amount: true, description: true, proofStoredFileId: true,
  proofs: { orderBy: { sortOrder: "asc" as const }, select: { storedFileId: true } } };
type ExistingExpense = Prisma.ExpenseGetPayload<{ select: typeof retrySelect }>;
function assertIdentical(existing: ExistingExpense, input: ExpenseCreateInput, ids: string[]) {
  const proofIds = existing.proofs?.length ? existing.proofs.map(photo => photo.storedFileId) : [existing.proofStoredFileId];
  if (existing.supervisorId !== input.supervisorId || existing.projectId !== input.projectId || existing.areaId !== input.areaId ||
    existing.category !== input.category || existing.expenseDate.getTime() !== input.expenseDate.getTime() ||
    existing.amount !== input.amount || existing.description !== input.description || existing.proofStoredFileId !== input.proofStoredFileId ||
    JSON.stringify(proofIds) !== JSON.stringify(ids)) throw new ResponseError("CONFLICT", "ID pengeluaran sudah digunakan untuk transaksi lain.");
}

export async function commitExpense(input: ExpenseCreateInput) {
  const { proofStoredFileIds, ...fields } = input;
  const ids = proofStoredFileIds ?? [input.proofStoredFileId];
  if (!ids.length || ids.length > 10 || new Set(ids).size !== ids.length || ids[0] !== input.proofStoredFileId) throw new ResponseError("VALIDATION_ERROR");
  return prisma.$transaction(async tx => {
    await assertExpenseWriteScope(tx, input);
    const existing = await tx.expense.findUnique({ where: { id: input.id }, select: retrySelect });
    if (existing) { assertIdentical(existing, input, ids); return { id: existing.id }; }
    // Expense proofs have no report/session parent. Lock and validate the exact private set in one query.
    const files = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM stored_files
      WHERE id IN (${Prisma.join([...ids].sort())}) AND status = 'READY' AND purpose = 'EXPENSE_PROOF'
        AND target_type = 'EXPENSE' AND target_id = ${input.id} AND target_qualifier = ${input.areaId}
        AND uploaded_by_id = ${input.supervisorId} ORDER BY id FOR UPDATE`);
    if (files.length !== ids.length) return null;
    return tx.expense.create({ data: { ...fields, proofs: { createMany: {
      data: ids.map((storedFileId, sortOrder) => ({ storedFileId, sortOrder })),
    } } }, select: { id: true } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 5_000, timeout: 20_000 });
}
