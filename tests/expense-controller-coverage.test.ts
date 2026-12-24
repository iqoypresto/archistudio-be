import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { ExpenseController } from "../src/shared/finance/expense.controller.js";
import { ExpenseContextService } from "../src/shared/finance/expense-context.service.js";
import { ExpenseService } from "../src/shared/finance/expense.service.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";

const user = { id: "user-1", role: "SUPERVISOR" };
const projectId = "9c63b00c-0c4e-4ac0-9391-71aa5cb8dce1";
const expenseId = "08b5b645-f2a5-46b4-a51c-710aa1f16958";
const fileId = "e85c6380-38a5-43eb-92c2-34bf1063e5bb";

function req(overrides: Record<string, unknown> = {}): Request {
  return { query: {}, body: {}, params: {}, user, ...overrides } as unknown as Request;
}

function res() {
  return {
    setHeader: vi.fn(), send: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(),
  } as unknown as Response & { setHeader: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> };
}

afterEach(() => vi.restoreAllMocks());

describe("ExpenseController", () => {
  it("mengirim context dan menolak request context tanpa user", async () => {
    const context = { areas: [], projects: [] };
    vi.spyOn(ExpenseContextService, "get").mockResolvedValue(context as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue({} as Response);
    const response = res();

    await ExpenseController.context(req(), response);
    expect(ExpenseContextService.get).toHaveBeenCalledWith(user.id);
    expect(ok).toHaveBeenCalledWith(response, "Konteks keuangan berhasil diambil.", context);
    await expect(ExpenseController.context(req({ user: undefined }), response))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
  });

  it("mengirim CSV dan XLSX privat dengan nama file dari service", async () => {
    vi.spyOn(ExpenseService, "exportCsvPeriod").mockResolvedValue({ csv: "Tanggal,Nominal\n", filename: "expense.csv" } as never);
    vi.spyOn(ExpenseService, "exportXlsxPeriod").mockResolvedValue({ buffer: Buffer.from("xlsx"), filename: "expense.xlsx" } as never);
    const csv = res();
    const xlsx = res();

    await ExpenseController.exportCsv(req({ query: { projectId, anchorDate: "2026-12-21" } }), csv);
    await ExpenseController.exportXlsx(req({ query: { projectId, anchorDate: "2026-12-21" } }), xlsx);

    expect(ExpenseService.exportCsvPeriod).toHaveBeenCalledWith(user, { projectId, anchorDate: "2026-12-21" });
    expect(csv.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(csv.setHeader).toHaveBeenCalledWith("Content-Type", "text/csv; charset=utf-8");
    expect(csv.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="expense.csv"');
    expect(csv.send).toHaveBeenCalledWith("Tanggal,Nominal\n");
    expect(xlsx.setHeader).toHaveBeenCalledWith("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(xlsx.send).toHaveBeenCalledWith(Buffer.from("xlsx"));
  });

  it("menolak periode ekspor invalid sebelum service dipanggil", async () => {
    const exportCsv = vi.spyOn(ExpenseService, "exportCsvPeriod");
    await expect(ExpenseController.exportCsv(req({ query: { projectId, period: "weekly" } }), res()))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(exportCsv).not.toHaveBeenCalled();
  });

  it("membuat pengeluaran lalu mengembalikan list berpaginasi", async () => {
    const body = {
      expenseId, category: "MEAL", expenseDate: "2026-12-21", amount: 125_000,
      description: "Makan kru", proofStoredFileId: fileId,
    };
    const created = { id: expenseId, ...body };
    const result = { data: [created], meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 } };
    vi.spyOn(ExpenseService, "create").mockResolvedValue(created as never);
    vi.spyOn(ExpenseService, "list").mockResolvedValue(result as never);
    const createdResponse = vi.spyOn(ResponseHelper, "created").mockReturnValue({} as Response);
    const paginated = vi.spyOn(ResponseHelper, "paginated").mockReturnValue({} as Response);
    const response = res();

    await ExpenseController.create(req({ body }), response);
    await ExpenseController.list(req(), response);

    expect(createdResponse).toHaveBeenCalledWith(response, "Pengeluaran berhasil dicatat.", created);
    expect(ExpenseService.list).toHaveBeenCalledWith(user, { page: 1, pageSize: 20 });
    expect(paginated).toHaveBeenCalledWith(response, "Data pengeluaran berhasil diambil.", result.data, result.meta);
  });

  it("mengirim detail, period summary, dan weekly summary tervalidasi", async () => {
    const detail = { id: expenseId };
    const period = { totalAmount: 125_000, transactionCount: 1 };
    const weekly = { amount: 125_000, count: 1 };
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue({} as Response);
    vi.spyOn(ExpenseService, "detail").mockResolvedValue(detail as never);
    vi.spyOn(ExpenseService, "periodSummary").mockResolvedValue(period as never);
    vi.spyOn(ExpenseService, "weeklySummary").mockResolvedValue(weekly as never);
    const response = res();

    await ExpenseController.detail(req({ params: { expenseId } }), response);
    await ExpenseController.periodSummary(req({ query: { projectId, anchorDate: "2026-12-21" } }), response);
    await ExpenseController.weeklySummary(req({ query: { projectId, weekStart: "2026-12-21" } }), response);

    expect(ok).toHaveBeenNthCalledWith(1, response, "Detail pengeluaran berhasil diambil.", detail);
    expect(ok).toHaveBeenNthCalledWith(2, response, "Rekap pengeluaran periode berhasil dihitung.", period);
    expect(ok).toHaveBeenNthCalledWith(3, response, "Rekap mingguan berhasil dihitung.", weekly);
    expect(ExpenseService.weeklySummary).toHaveBeenCalledWith(user, projectId, "2026-12-21", undefined);
  });
});
