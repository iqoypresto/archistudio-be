import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpenseCategory } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { ExpenseContextRepository } from "../src/shared/finance/expense-context.repository.js";
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";

const start = new Date("2026-12-01T00:00:00.000Z");
const end = new Date("2026-12-07T00:00:00.000Z");

afterEach(() => vi.restoreAllMocks());

describe("Expense repositories", () => {
  it("queries active context and maps historical areas", async () => {
    const activeRows = [{ id: "assignment-1", startDate: start, endDate: null }];
    const active = vi.spyOn(prisma.areaAssignment, "findMany").mockResolvedValue(activeRows as never);
    await expect(ExpenseContextRepository.active("spv-1", start)).resolves.toEqual(activeRows);
    expect(active).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ supervisorId: "spv-1", startDate: { lte: start } }),
      take: 2,
    }));

    const rows = [{ id: "a1", code: "A1", name: "Struktur", project: { id: "p1", code: "P1", name: "Villa" } }];
    const history = vi.spyOn(prisma.area, "findMany").mockResolvedValue(rows as never);
    await expect(ExpenseContextRepository.history("spv-1")).resolves.toEqual([
      { area: { id: "a1", code: "A1", name: "Struktur" }, project: rows[0]!.project },
    ]);
    expect(history).toHaveBeenCalledWith(expect.objectContaining({ where: { expenses: { some: { supervisorId: "spv-1" } } } }));
  });

  it("builds personal list filters and each supported ordering", async () => {
    const findMany = vi.spyOn(prisma.expense, "findMany").mockResolvedValue([] as never);
    vi.spyOn(prisma.expense, "count").mockResolvedValue(0);
    for (const sortBy of ["highest", "oldest", "newest"] as const) {
      await ExpenseRepository.findMany({
        projectId: "p1", areaId: "a1", supervisorId: "spv-1", managerId: "sm-1", category: ExpenseCategory.MEAL,
        dateFrom: start, dateTo: end, sortBy,
      }, 10, 5);
    }
    const calls = findMany.mock.calls.map(([arg]) => arg as { where: unknown; orderBy: unknown; skip: number; take: number });
    expect(calls[0]!.orderBy).toEqual([{ amount: "desc" }, { expenseDate: "desc" }, { id: "desc" }]);
    expect(calls[1]!.orderBy).toEqual([{ expenseDate: "asc" }, { id: "asc" }]);
    expect(calls[2]!.orderBy).toEqual([{ expenseDate: "desc" }, { id: "desc" }]);
    expect(calls[0]!.where).toMatchObject({ supervisorId: "spv-1", area: { siteManagerAssignments: { some: { siteManagerId: "sm-1" } } } });
    expect(calls[0]).toMatchObject({ skip: 10, take: 5 });
  });

  it("summarizes periods, drops zero-count groups, and sorts by amount then category", async () => {
    vi.spyOn(prisma.expense, "groupBy").mockResolvedValue([
      { category: ExpenseCategory.OTHER, _sum: { amount: 100n }, _count: { _all: 1 } },
      { category: ExpenseCategory.MEAL, _sum: { amount: 100n }, _count: { _all: 2 } },
      { category: ExpenseCategory.LODGING, _sum: { amount: null }, _count: { _all: 0 } },
    ] as never);

    const result = await ExpenseRepository.periodSummary({ projectId: "p1", start, end, areaId: "a1", category: ExpenseCategory.MEAL });

    expect(result).toEqual({
      totalAmount: "200", totalTransactions: 3,
      categories: [
        { category: ExpenseCategory.MEAL, amount: "100", count: 2 },
        { category: ExpenseCategory.OTHER, amount: "100", count: 1 },
      ],
    });
  });

  it("returns null for a missing project, then maps export rows with proof fallback", async () => {
    const findProject = vi.spyOn(prisma.project, "findFirst").mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: "p1", code: "P1", name: "Villa", areas: [{ id: "a1", code: "A1", name: "Struktur" }],
    } as never);
    const findMany = vi.spyOn(prisma.expense, "findMany").mockResolvedValue([{
      id: "e1", expenseDate: start, category: ExpenseCategory.MEAL, description: "Makan", amount: 100n,
      project: { code: "P1", name: "Villa" }, area: { id: "a1", code: "A1", name: "Struktur" },
      supervisor: { name: "Rani" }, proofs: [],
    }, {
      id: "e2", expenseDate: end, category: ExpenseCategory.OTHER, description: "Lain", amount: 50n,
      project: { code: "P1", name: "Villa" }, area: { id: "a1", code: "A1", name: "Struktur" },
      supervisor: { name: "Rani" }, proofs: [{ storedFileId: "f1" }, { storedFileId: "f2" }],
    }] as never);
    const input = { projectId: "p1", dateFrom: start, dateTo: end };

    await expect(ExpenseRepository.findOfficeExportSnapshot(input)).resolves.toBeNull();
    const snapshot = await ExpenseRepository.findOfficeExportSnapshot(input);

    expect(findProject).toHaveBeenCalledTimes(2);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 5001 }));
    expect(snapshot?.rows.map((row) => row.proofPhotoCount)).toEqual([1n, 2n]);
  });

  it("returns all categories for weekly summaries and site-manager SQL", async () => {
    vi.spyOn(prisma.expense, "groupBy").mockResolvedValue([
      { category: ExpenseCategory.MEAL, _sum: { amount: 250n }, _count: { _all: 2 } },
    ] as never);
    const personal = await ExpenseRepository.weeklySummary("p1", "spv-1", undefined, start, end);
    expect(personal.categories).toHaveLength(Object.values(ExpenseCategory).length);
    expect(personal.categories.find((item) => item.category === ExpenseCategory.MEAL)).toEqual({ category: ExpenseCategory.MEAL, amount: "250", count: 2 });
    expect(personal.categories.find((item) => item.category === ExpenseCategory.OTHER)).toEqual({ category: ExpenseCategory.OTHER, amount: "0", count: 0 });

    const query = vi.spyOn(prisma, "$queryRaw").mockResolvedValue([
      { category: ExpenseCategory.MEAL, amount: 250n, count: 2n },
    ] as never);
    const manager = await ExpenseRepository.weeklySummaryForSiteManager("sm-1", "p1", start, end, "a1");
    expect(query).toHaveBeenCalledOnce();
    expect((query.mock.calls[0]![0] as { sql: string }).sql).toContain("site_manager_assignments");
    expect(manager.totalAmount).toBe("250");
    expect(manager.categories.find((item) => item.category === ExpenseCategory.MEAL)?.count).toBe(2);
  });

  it("scopes and orders site-manager list queries, returning empty pages without a detail query", async () => {
    const query = vi.spyOn(prisma, "$queryRaw").mockResolvedValueOnce([{ id: "e1" }] as never).mockResolvedValueOnce([{ total: 1n }] as never);
    const records = vi.spyOn(prisma.expense, "findMany").mockResolvedValue([{ id: "e1" }] as never);
    const rows = await ExpenseRepository.findManyForSiteManager({
      managerId: "sm-1", projectId: "p1", areaId: "a1", category: ExpenseCategory.MEAL,
      dateFrom: start, dateTo: end, sortBy: "highest",
    }, 0, 20);
    expect(rows).toEqual([[{ id: "e1" }], 1]);
    expect((query.mock.calls[0]![0] as { sql: string }).sql).toContain("e.category::text");
    expect(records).toHaveBeenCalledOnce();

    query.mockReset();
    query.mockResolvedValueOnce([] as never).mockResolvedValueOnce([] as never);
    records.mockClear();
    await expect(ExpenseRepository.findManyForSiteManager({ managerId: "sm-1" }, 0, 20)).resolves.toEqual([[], 0]);
    expect(records).not.toHaveBeenCalled();
  });
});
