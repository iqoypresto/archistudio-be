import { afterEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { assertExpenseWriteScope } from "../src/shared/finance/expense-write.guard.js";

describe("BR-43/50 — recheck assignment sebelum commit pengeluaran", () => {
  afterEach(() => vi.useRealTimers());
  const input = { supervisorId: "spv", projectId: "p", areaId: "a", expenseDate: new Date("2026-12-09") };
  function transaction(rows: unknown[], preparing: unknown = null) {
    return {
      $queryRaw: vi.fn().mockResolvedValue([{ id: "a" }]),
      areaAssignment: {
        findMany: vi.fn().mockResolvedValue(rows),
        findFirst: vi.fn().mockResolvedValue(preparing),
      },
    } as unknown as Prisma.TransactionClient;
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
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    const query = vi.mocked(tx.$queryRaw).mock.calls[0]![0] as Prisma.Sql;
    expect(query.sql).toContain("pg_advisory_xact_lock");
    expect(query.sql).toContain("FOR SHARE OF p");
    expect(query.sql).toContain("FOR UPDATE OF a");
    expect(vi.mocked(tx.areaAssignment.findMany).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(tx.$queryRaw).mock.invocationCallOrder[0]!);
  });
  it("menolak project berstatus PERSIAPAN dengan PROJECT_NOT_RUNNING", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    const tx = transaction([], { id: "assign-prep" });
    await expect(assertExpenseWriteScope(tx, input)).rejects.toMatchObject({ code: "PROJECT_NOT_RUNNING", statusCode: 422 });
  });
  it("menolak pasangan project/area asing sebelum membaca penugasan", async () => {
    const tx = transaction([]); vi.mocked(tx.$queryRaw).mockResolvedValue([]);
    await expect(assertExpenseWriteScope(tx, input)).rejects.toMatchObject({ statusCode: 403 });
    expect(tx.areaAssignment.findMany).not.toHaveBeenCalled();
  });
});
