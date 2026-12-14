import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";
import { ExpenseValidation } from "../src/shared/finance/expense.validation.js";
import { ManagerExpenseRepository } from "../src/workspaces/fields/site-manager/finance/manager-expense.repository.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $queryRaw: vi.fn(), expense: { findMany: vi.fn() } } }));
afterEach(() => vi.resetAllMocks());
describe("SM finance: ordering and assignment SQL", () => {
  it.each([["newest", "e.expense_date DESC, e.id DESC"], ["oldest", "e.expense_date ASC, e.id ASC"], ["highest", "e.amount DESC, e.expense_date DESC, e.id DESC"]] as const)("applies %s before pagination with a stable tie break", async (sortBy, order) => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ id: "b" }, { id: "a" }]).mockResolvedValueOnce([{ total: 30n }]);
    vi.mocked(prisma.expense.findMany).mockResolvedValue([{ id: "a" }, { id: "b" }] as never);
    const [rows, total] = await ExpenseRepository.findManyForSiteManager({ managerId: "sm", projectId: "p", areaId: "a", category: "MEAL", dateFrom: new Date("2026-12-07"), dateTo: new Date("2026-12-13"), sortBy }, 20, 20);
    expect(rows.map(row => row.id)).toEqual(["b", "a"]); expect(total).toBe(30);
    const query = vi.mocked(prisma.$queryRaw).mock.calls[0]![0] as { sql: string; values: unknown[] };
    expect(query.sql).toContain(`ORDER BY ${order} OFFSET`);
    expect(query.sql).toContain("sma.start_date <= e.expense_date"); expect(query.sql).toContain("sma.end_date >= e.expense_date");
    expect(query.values).toEqual(expect.arrayContaining(["sm", "p", "a", "MEAL", 20]));
  });
  it("context uses assignment overlap and only authorized expenses inside the requested week", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([]);
    const from = new Date("2026-12-07"); const to = new Date("2026-12-13");
    await ManagerExpenseRepository.context("sm", from, to);
    const query = vi.mocked(prisma.$queryRaw).mock.calls[0]![0] as { sql: string; values: unknown[] };
    expect(query.values).toEqual(expect.arrayContaining([from, to, "sm"]));
    expect(query.sql).toContain("sma.start_date<="); expect(query.sql).toContain("sma.end_date>=");
    expect(query.sql).toContain("e.expense_date>="); expect(query.sql).toContain("e.expense_date<=");
    expect(query.sql).toContain("sma.start_date<=e.expense_date");
  });
  it("rejects invalid sort keys at the API boundary", () => {
    expect(ExpenseValidation.QUERY.list.safeParse({ sortBy: "amount; DROP TABLE expenses" }).success).toBe(false);
  });
});
