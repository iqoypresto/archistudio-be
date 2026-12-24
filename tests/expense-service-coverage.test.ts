import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpenseCategory, Role } from "@prisma/client";
import { ExpenseContextService } from "../src/shared/finance/expense-context.service.js";
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";
import { ExpenseService } from "../src/shared/finance/expense.service.js";
import type { SharedExpenseExportRow } from "../src/shared/finance/export/xlsx-data.js";

const projectId = "9c63b00c-0c4e-4ac0-9391-71aa5cb8dce1";
const expenseId = "08b5b645-f2a5-46b4-a51c-710aa1f16958";
const fileId = "e85c6380-38a5-43eb-92c2-34bf1063e5bb";

function actor(role: Role, id = "user-1") {
  return { id, role, username: id, name: "Rani", jobTitle: role } as never;
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: expenseId, supervisorId: "spv-1", projectId, category: ExpenseCategory.MEAL,
    expenseDate: new Date("2026-12-21T00:00:00.000Z"), amount: 125_000n, description: "Makan kru",
    proofStoredFileId: fileId, proofs: [{ storedFileId: fileId, sortOrder: 0 }, { storedFileId: "file-2", sortOrder: 1 }],
    area: { id: "area-1", code: "A1", name: "Struktur", deletedAt: null, project: { deletedAt: null }, siteManagerAssignments: [] },
    ...overrides,
  };
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("ExpenseService uncovered behavior", () => {
  it("gates create by role and reports a proof reference rejected at commit", async () => {
    const body = { expenseId, category: "MEAL", expenseDate: "2026-12-21", amount: 125_000, description: "Makan kru", proofStoredFileId: fileId };
    await expect(ExpenseService.create(actor(Role.ADMIN), body as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const resolve = vi.spyOn(ExpenseContextService, "resolve").mockResolvedValue({ areaId: "area-1", projectId });
    vi.spyOn(ExpenseRepository, "create").mockResolvedValue(null as never);
    await expect(ExpenseService.create(actor(Role.SUPERVISOR), body as never)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(resolve).toHaveBeenCalledWith("user-1", body.expenseDate, body);
  });

  it("rejects reversed list dates and computes manager pagination", async () => {
    await expect(ExpenseService.list(actor(Role.ADMIN), {
      page: 1, pageSize: 10, dateFrom: "2026-12-22", dateTo: "2026-12-21",
    } as never)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const find = vi.spyOn(ExpenseRepository, "findManyForSiteManager").mockResolvedValue([[row()] as never, 30] as never);

    const result = await ExpenseService.list(actor(Role.SITE_MANAGER, "sm-1"), {
      page: 2, pageSize: 10, sortBy: "highest", projectId, areaId: "area-1", category: ExpenseCategory.MEAL,
      dateFrom: "2026-12-01", dateTo: "2026-12-21",
    } as never);

    expect(find).toHaveBeenCalledWith(expect.objectContaining({ managerId: "sm-1", projectId, areaId: "area-1" }), 10, 10);
    expect(result.meta).toEqual({ page: 2, pageSize: 10, totalItems: 30, totalPages: 3, hasNextPage: true, hasPreviousPage: true });
    expect(result.data[0]?.amount).toBe("125000");
  });

  it("rejects missing/deleted detail and enforces supervisor ownership", async () => {
    const find = vi.spyOn(ExpenseRepository, "findById").mockResolvedValue(null as never);
    await expect(ExpenseService.detail(actor(Role.ADMIN), expenseId)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce(row({ area: { ...row().area, deletedAt: new Date() } }) as never);
    await expect(ExpenseService.detail(actor(Role.ADMIN), expenseId)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce(row({ supervisorId: "other" }) as never);
    await expect(ExpenseService.detail(actor(Role.SUPERVISOR, "spv-1"), expenseId)).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
  });

  it("enforces Site Manager assignment dates and attaches nullable proof metadata", async () => {
    const expenseRow = row({ area: { ...row().area, siteManagerAssignments: [
      { siteManagerId: "sm-1", startDate: new Date("2026-12-01"), endDate: new Date("2026-12-31") },
    ] } });
    const find = vi.spyOn(ExpenseRepository, "findById").mockResolvedValue(expenseRow as never);
    const metadata = vi.spyOn(ExpenseRepository, "proofMetadata").mockResolvedValue([
      { id: fileId, fileName: "receipt.jpg", sizeBytes: 456, uploadedAt: new Date("2026-12-21T01:00:00Z") },
    ] as never);

    const result = await ExpenseService.detail(actor(Role.SITE_MANAGER, "sm-1"), expenseId);

    expect(find).toHaveBeenCalledWith(expenseId, undefined);
    expect(metadata).toHaveBeenCalledWith([fileId, "file-2"]);
    expect(result.proofPhotos).toEqual([
      expect.objectContaining({ fileName: "receipt.jpg", sizeBytes: 456 }),
      expect.objectContaining({ storedFileId: "file-2", fileName: null, sizeBytes: null, uploadedAt: null }),
    ]);
  });

  it("computes weekly percentages for zero and positive totals and rejects a non-Monday", async () => {
    await expect(ExpenseService.weeklySummary(actor(Role.ADMIN), projectId, "2026-12-22"))
      .rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    const summary = vi.spyOn(ExpenseRepository, "weeklySummary").mockResolvedValueOnce({
      projectId, weekStart: "2026-12-21", weekEnd: "2026-12-27", totalAmount: "0",
      categories: [{ category: ExpenseCategory.MEAL, amount: "0", count: 0 }],
    } as never).mockResolvedValueOnce({
      projectId, weekStart: "2026-12-21", weekEnd: "2026-12-27", totalAmount: "200",
      categories: [{ category: ExpenseCategory.MEAL, amount: "50", count: 1 }],
    } as never);
    await expect(ExpenseService.weeklySummary(actor(Role.ADMIN), projectId, "2026-12-21"))
      .resolves.toMatchObject({ categories: [{ percentage: 0 }] });
    await expect(ExpenseService.weeklySummary(actor(Role.SUPERVISOR), projectId, "2026-12-21"))
      .resolves.toMatchObject({ categories: [{ percentage: 25 }] });
    expect(summary).toHaveBeenCalledTimes(2);
  });

  it("enforces office access and computes period summary percentages", async () => {
    await expect(ExpenseService.periodSummary(actor(Role.SUPERVISOR), {
      projectId, period: "weekly", anchorDate: "2026-12-21",
    } as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.spyOn(ExpenseRepository, "periodSummary").mockResolvedValue({
      totalAmount: "200", totalTransactions: 2,
      categories: [{ category: ExpenseCategory.MEAL, amount: "50", count: 1 }],
    } as never);
    await expect(ExpenseService.periodSummary(actor(Role.OWNER), {
      projectId, period: "weekly", anchorDate: "2026-12-21",
    } as never)).resolves.toMatchObject({ categories: [{ percentage: 25 }] });
  });

  it("exports legacy-week CSV, escapes formula-leading text, and rejects oversize or invalid weeks", async () => {
    const csvRow = {
      expenseDate: new Date("2026-12-21T00:00:00Z"), project: { name: "Villa" }, area: { name: "A1" },
      supervisor: { name: "Rani" }, category: "MEAL", description: "=HYPERLINK(\"x\")", amount: 100n,
    };
    const find = vi.spyOn(ExpenseRepository, "findMany").mockResolvedValue([[csvRow] as never, 1] as never);
    const result = await ExpenseService.exportCsvPeriod(actor(Role.OWNER), { projectId, weekStart: "2026-12-21" });
    expect(result.filename).toBe("pengeluaran-2026-12-21.csv");
    expect(result.csv).toContain("'=HYPERLINK(");
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ dateFrom: new Date("2026-12-21T00:00:00Z") }), 0, 5001);
    await expect(ExpenseService.exportCsvPeriod(actor(Role.OWNER), { projectId, weekStart: "2026-12-22" }))
      .rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    find.mockResolvedValueOnce([Array.from({ length: 5001 }, () => csvRow) as never, 5001] as never);
    await expect(ExpenseService.exportCsvPeriod(actor(Role.OWNER), { projectId, anchorDate: "2026-12-21", period: "daily" }))
      .rejects.toMatchObject({ code: "EXPENSE_EXPORT_TOO_LARGE" });
  });

  it("exports office XLSX and rejects a missing export project or non-office role", async () => {
    await expect(ExpenseService.exportXlsxPeriod(actor(Role.SITE_MANAGER), { projectId, anchorDate: "2026-12-21" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    const snapshot = vi.spyOn(ExpenseRepository, "findOfficeExportSnapshot").mockResolvedValueOnce(null as never);
    await expect(ExpenseService.exportXlsxPeriod(actor(Role.ADMIN), { projectId, anchorDate: "2026-12-21", period: "daily" }))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    snapshot.mockResolvedValueOnce({
      project: { id: projectId, code: "VLA01", name: "Villa", areas: [] }, rows: [] as SharedExpenseExportRow[],
    } as never);
    const result = await ExpenseService.exportXlsxPeriod(actor(Role.ADMIN), { projectId, anchorDate: "2026-12-21", period: "daily" });
    expect(result.filename).toBe("pengeluaran-office-daily-2026-12-21.xlsx");
    expect(result.buffer.subarray(0, 2).toString()).toBe("PK");
  });
});
