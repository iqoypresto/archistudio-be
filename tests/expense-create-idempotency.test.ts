import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tx: { $queryRaw: vi.fn(), expense: { findUnique: vi.fn(), create: vi.fn() }, storedFile: { findFirst: vi.fn() } }, read: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  $transaction: (callback: (tx: unknown) => Promise<unknown>) => callback(mocks.tx),
  expense: { findUniqueOrThrow: mocks.read },
} }));
vi.mock("../src/shared/finance/expense-write.guard.js", () => ({ assertExpenseWriteScope: vi.fn() }));
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";

const input = { id: "expense-a", projectId: "project-a", areaId: "area-a", supervisorId: "spv-a",
  category: "MEAL" as const, expenseDate: new Date("2026-12-09"), amount: 50000n,
  description: "Konsumsi", proofStoredFileId: "proof-a" };

describe("BR-50 — retry penyimpanan pengeluaran", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tx.expense.findUnique.mockResolvedValue(input);
    mocks.read.mockResolvedValue(input);
  });
  it("retry payload identik mengembalikan transaksi yang sama tanpa membuat transaksi kedua", async () => {
    await expect(ExpenseRepository.create(input)).resolves.toEqual(input);
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });
  it("ID sama dengan nominal berbeda menghasilkan konflik", async () => {
    await expect(ExpenseRepository.create({ ...input, amount: 60000n })).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });
  it("ID milik supervisor lain tidak dikembalikan atau ditimpa", async () => {
    await expect(ExpenseRepository.create({ ...input, supervisorId: "spv-b" })).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });
});
