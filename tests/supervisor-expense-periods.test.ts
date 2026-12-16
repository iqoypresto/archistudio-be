import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import { ExpensePeriodService, expensePeriodQuery, periodWindow } from "../src/workspaces/fields/supervisor/finance/expense-period.service.js";
import { ExpensePeriodRepository } from "../src/workspaces/fields/supervisor/finance/expense-period.repository.js";
import { ExpenseService } from "../src/shared/finance/expense.service.js";
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";
import { prisma } from "../src/core/config/prisma.client.js";
const actor = { id: "spv", role: Role.SUPERVISOR, username: "spv", name: "SPV", jobTitle: "Supervisor" };
const query = { projectId: "project", areaId: "area", page: 1, pageSize: 2 };
describe("SPV private expense periods and detail", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-15T04:00:00Z")); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
  it("groups bounded calendar weeks with exact bigint totals and one aggregate", async () => {
    vi.spyOn(ExpensePeriodRepository, "firstDate").mockResolvedValue(new Date("2026-12-01"));
    const totals = vi.spyOn(ExpensePeriodRepository, "totals").mockResolvedValue([{ expenseDate: new Date("2026-12-13"), _sum: { amount: 9007199254740993n } }] as never);
    const result = await ExpensePeriodService.list(actor, query);
    expect(result.meta).toMatchObject({ totalItems: 3, totalPages: 2, hasNextPage: true });
    expect(result.data).toEqual([{ weekStart: "2026-12-14", weekEnd: "2026-12-20", totalAmount: "0" }, { weekStart: "2026-12-07", weekEnd: "2026-12-13", totalAmount: "9007199254740993" }]);
    expect(totals).toHaveBeenCalledExactlyOnceWith("spv", "project", "area", new Date("2026-12-07"), new Date("2026-12-20"));
  });
  it("returns no aggregate and no foreign context metadata when ownership bounds are absent", async () => {
    vi.spyOn(ExpensePeriodRepository, "firstDate").mockResolvedValue(null);
    const totals = vi.spyOn(ExpensePeriodRepository, "totals");
    expect(await ExpensePeriodService.list(actor, query)).toMatchObject({ data: [], earliestWeek: null, meta: { totalItems: 0 } });
    expect(totals).not.toHaveBeenCalled();
  });
  it("does not query transaction totals for a page beyond the end", async () => {
    vi.spyOn(ExpensePeriodRepository, "firstDate").mockResolvedValue(new Date("2026-12-01"));
    const totals = vi.spyOn(ExpensePeriodRepository, "totals");
    expect((await ExpensePeriodService.list(actor, { ...query, page: 3 })).data).toEqual([]);
    expect(totals).not.toHaveBeenCalled();
  });
  it("assigns cross-month weeks by Monday and excludes future months", () => {
    expect(periodWindow("2026-11-01", "2026-12-15", "2026-12")).toMatchObject({ end: "2026-12-14", total: 2 });
    expect(periodWindow("2026-11-01", "2026-12-15", "2027-01").total).toBe(0);
  });
  it("rejects oversized pagination, malformed months and other roles", async () => {
    expect(expensePeriodQuery.safeParse({ ...query, pageSize: 13 }).success).toBe(false);
    expect(expensePeriodQuery.safeParse({ ...query, month: "2026-13" }).success).toBe(false);
    await expect(ExpensePeriodService.list({ ...actor, role: Role.SITE_MANAGER }, query)).rejects.toMatchObject({ statusCode: 403 });
  });
  it("scopes detail SQL before metadata and never hydrates a foreign proof", async () => {
    const detail = vi.spyOn(prisma.expense, "findUnique").mockResolvedValue(null);
    const metadata = vi.spyOn(ExpenseRepository, "proofMetadata");
    await expect(ExpenseService.detail(actor, "other")).rejects.toMatchObject({ statusCode: 404 });
    expect(detail).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "other", supervisorId: actor.id } }));
    expect(metadata).not.toHaveBeenCalled();
  });
  it("keeps owner/project/area/date predicates inside the aggregate query", async () => {
    const aggregate = vi.spyOn(prisma.expense, "groupBy").mockResolvedValue([]);
    await ExpensePeriodRepository.totals("spv", "p", "a", new Date("2026-12-07"), new Date("2026-12-20"));
    expect(aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { supervisorId: "spv", projectId: "p", areaId: "a", expenseDate: { gte: new Date("2026-12-07"), lte: new Date("2026-12-20") } } }));
  });
});
