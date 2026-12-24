import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tx: {
    $queryRaw: vi.fn(),
    expense: { findUnique: vi.fn(), create: vi.fn() },
  },
  transaction: vi.fn(),
  assertScope: vi.fn(),
}));

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("../src/shared/finance/expense-write.guard.js", () => ({ assertExpenseWriteScope: mocks.assertScope }));

import { commitExpense, type ExpenseCreateInput } from "../src/shared/finance/expense-write.repository.js";

const input: ExpenseCreateInput = {
  id: "expense-1", projectId: "project-1", areaId: "area-1", supervisorId: "spv-1", category: "MEAL",
  expenseDate: new Date("2026-12-01T00:00:00.000Z"), amount: 125_000n, description: "Konsumsi kru",
  proofStoredFileId: "file-1", proofStoredFileIds: ["file-1", "file-2"],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tx.expense.findUnique.mockResolvedValue(null);
  mocks.tx.$queryRaw.mockResolvedValue([{ id: "file-1" }, { id: "file-2" }]);
  mocks.tx.expense.create.mockResolvedValue({ id: input.id });
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(mocks.tx));
});

describe("commitExpense", () => {
  it.each([
    { proofStoredFileIds: [] },
    { proofStoredFileIds: ["file-1", "file-1"] },
    { proofStoredFileIds: ["file-2", "file-1"] },
    { proofStoredFileIds: Array.from({ length: 11 }, (_, index) => `file-${index}`) },
  ])("rejects invalid proof sets before opening a transaction: %j", async (override) => {
    await expect(commitExpense({ ...input, ...override } as ExpenseCreateInput))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("returns an identical retry and falls back to the primary proof for older rows", async () => {
    mocks.tx.expense.findUnique.mockResolvedValueOnce({
      ...input, proofs: [{ storedFileId: "file-1" }, { storedFileId: "file-2" }],
    }).mockResolvedValueOnce({ ...input, proofStoredFileIds: undefined, proofs: [] });

    await expect(commitExpense(input)).resolves.toEqual({ id: input.id });
    await expect(commitExpense({ ...input, proofStoredFileIds: undefined })).resolves.toEqual({ id: input.id });

    expect(mocks.tx.$queryRaw).not.toHaveBeenCalled();
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });

  it("rejects a reused ID when retry payload differs", async () => {
    mocks.tx.expense.findUnique.mockResolvedValue({
      ...input, amount: 100n, proofs: [{ storedFileId: "file-1" }, { storedFileId: "file-2" }],
    });

    await expect(commitExpense(input)).rejects.toMatchObject({ code: "CONFLICT", statusCode: 409 });
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });

  it("returns null when the locked private proof set is incomplete", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([{ id: "file-1" }]);

    await expect(commitExpense(input)).resolves.toBeNull();
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });

  it("creates the expense and ordered proof relations after validating scope and files", async () => {
    await expect(commitExpense(input)).resolves.toEqual({ id: input.id });

    expect(mocks.assertScope).toHaveBeenCalledWith(mocks.tx, input);
    expect(mocks.tx.expense.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: input.id } }));
    expect(mocks.tx.expense.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        amount: 125_000n,
        proofs: { createMany: { data: [{ storedFileId: "file-1", sortOrder: 0 }, { storedFileId: "file-2", sortOrder: 1 }] } },
      }),
      select: { id: true },
    }));
  });
});
