import { afterEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { assertExpenseWriteScope } from "../src/shared/finance/expense-write.guard.js";

describe("BR-43/50 — recheck assignment sebelum commit pengeluaran", () => {
  afterEach(() => vi.useRealTimers());
  const input = { supervisorId: "spv", projectId: "p", areaId: "a", expenseDate: new Date("2026-12-09") };
  function transaction(rows: unknown[]) {
    return { $queryRaw: vi.fn().mockResolvedValue([]), areaAssignment: { findMany: vi.fn().mockResolvedValue(rows) } } as unknown as Prisma.TransactionClient;
  }
  it("menolak assignment yang berubah sesudah bukti terunggah", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    const tx = transaction([{ areaId: "different", startDate: new Date("2026-12-01"), endDate: null, area: { projectId: "p" } }]);
    await expect(assertExpenseWriteScope(tx, input)).rejects.toMatchObject({ statusCode: 403 });
  });
  it("mengunci lalu menerima tanggal pada assignment yang masih sah", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    const tx = transaction([{ areaId: "a", startDate: new Date("2026-12-01"), endDate: null, area: { projectId: "p" } }]);
    await expect(assertExpenseWriteScope(tx, input)).resolves.toBeUndefined();
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
  });
});
