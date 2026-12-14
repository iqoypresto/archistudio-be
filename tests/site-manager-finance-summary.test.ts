import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpenseCategory, Role } from "@prisma/client";
import { ManagerExpenseRepository, type FinanceAreaContext, type FinanceAggregateRow } from "../src/workspaces/fields/site-manager/finance/manager-expense.repository.js";
import { ManagerExpenseService } from "../src/workspaces/fields/site-manager/finance/manager-expense.service.js";
import { ManagerExportService } from "../src/workspaces/fields/site-manager/finance/manager-export.service.js";
import { summarizeManagerExpenses } from "../src/workspaces/fields/site-manager/finance/manager-expense-summary.js";
const actor = { id: "sm", username: "sm", role: Role.SITE_MANAGER, name: "SM Uji", jobTitle: "Site Manager" };
const area: FinanceAreaContext = { id: "a", code: "A", name: "Utara", projectId: "p", projectCode: "P", projectName: "Proyek" };
const row: FinanceAggregateRow = { areaId: "a", areaCode: "A", areaName: "Utara", category: ExpenseCategory.MEAL, amount: 300n, count: 2n, photos: 5n, supervisors: [{ id: "s1", name: "Budi" }] };
afterEach(() => vi.restoreAllMocks());
describe("US-36: rekap mingguan dan cakupan ekspor SM", () => {
  it("menghitung uang besar, kontribusi area, jumlah foto dan beberapa pencatat secara presisi", () => {
    const result = summarizeManagerExpenses([row, { ...row, category: ExpenseCategory.OTHER, amount: 100n, count: 1n, photos: 1n, supervisors: [{ id: "s2", name: "Agus" }, { id: "s1", name: "Budi" }] }], [area, { ...area, id: "zero", code: "Z" }]);
    expect(result).toMatchObject({ totalAmount: "400", transactionCount: 3, proofPhotoCount: 6 });
    expect(result.categories.find(c => c.category === "MEAL")).toMatchObject({ amount: "300", percentage: 75, count: 2 });
    expect(result.areaBreakdown[0]).toMatchObject({ percentage: 100, supervisors: [{ id: "s2", name: "Agus" }, { id: "s1", name: "Budi" }] });
    expect(result.areaBreakdown[1]).toMatchObject({ areaId: "zero", amount: "0", percentage: 0, supervisors: [], transactionCount: 0 });
    expect(summarizeManagerExpenses([{ ...row, amount: 9007199254740993n }], [area]).totalAmount).toBe("9007199254740993");
  });
  it("periode kosong tetap memiliki area berizin dan persentase nol", () => {
    const result = summarizeManagerExpenses([], [area]);
    expect(result.totalAmount).toBe("0"); expect(result.areaBreakdown).toHaveLength(1);
    expect(result.categories.every(c => c.percentage === 0 && c.count === 0)).toBe(true);
  });
  it("context dan summary menggunakan batas Seninâ€“Minggu yang sama", async () => {
    const context = vi.spyOn(ManagerExpenseRepository, "context").mockResolvedValue([area]);
    const aggregate = vi.spyOn(ManagerExpenseRepository, "aggregate").mockResolvedValue([row]);
    expect((await ManagerExpenseService.context(actor, "2026-12-07")).projects).toEqual([{ id: "p", code: "P", name: "Proyek" }]);
    expect((await ManagerExpenseService.summary(actor, "p", "2026-12-07", "a", ExpenseCategory.MEAL)).totalAmount).toBe("300");
    expect(context).toHaveBeenLastCalledWith("sm", new Date("2026-12-07"), new Date("2026-12-13"));
    expect(aggregate).toHaveBeenCalledWith({ managerId: "sm", projectId: "p", areaId: "a", category: "MEAL", dateFrom: new Date("2026-12-07"), dateTo: new Date("2026-12-13") });
  });
  it("menolak minggu bukan Senin dan role lain sebelum query", async () => {
    const context = vi.spyOn(ManagerExpenseRepository, "context");
    await expect(ManagerExpenseService.context(actor, "2026-12-08")).rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    await expect(ManagerExpenseService.summary({ ...actor, role: Role.SUPERVISOR }, "p", "2026-12-07")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(context).not.toHaveBeenCalled();
  });
  it("summary dan ekspor menolak area/proyek di luar cakupan sebelum membaca transaksi", async () => {
    vi.spyOn(ManagerExpenseRepository, "context").mockResolvedValue([area]);
    const aggregate = vi.spyOn(ManagerExpenseRepository, "aggregate"); const snapshot = vi.spyOn(ManagerExpenseRepository, "snapshot");
    await expect(ManagerExpenseService.summary(actor, "p", "2026-12-07", "foreign")).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    await expect(ManagerExportService.export(actor, { projectId: "foreign", weekStart: "2026-12-07" })).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    expect(aggregate).not.toHaveBeenCalled(); expect(snapshot).not.toHaveBeenCalled();
  });
  it("ekspor mengirim filter dan minggu yang sama serta menolak melebihi batas", async () => {
    const context = vi.spyOn(ManagerExpenseRepository, "context").mockResolvedValue([area]);
    const snapshot = vi.spyOn(ManagerExpenseRepository, "snapshot").mockResolvedValue(Array(5001).fill({}));
    await expect(ManagerExportService.export(actor, { projectId: "p", weekStart: "2026-12-07", areaId: "a", category: ExpenseCategory.OTHER })).rejects.toMatchObject({ code: "EXPENSE_EXPORT_TOO_LARGE" });
    expect(context).toHaveBeenCalledWith("sm", new Date("2026-12-07"), new Date("2026-12-13"));
    expect(snapshot).toHaveBeenCalledWith({ managerId: "sm", projectId: "p", weekStart: "2026-12-07", areaId: "a", category: "OTHER", dateFrom: new Date("2026-12-07"), dateTo: new Date("2026-12-13") });
  });
});
