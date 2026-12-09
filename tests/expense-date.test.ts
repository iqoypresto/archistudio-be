import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpenseValidation } from "../src/shared/finance/expense.validation.js";
import { UploadValidation } from "../src/shared/uploads/upload.validation.js";
import { ExpenseContextService } from "../src/shared/finance/expense-context.service.js";
import { ExpenseContextRepository } from "../src/shared/finance/expense-context.repository.js";
import { assertExpenseWriteScope } from "../src/shared/finance/expense-write.guard.js";
import type { Prisma } from "@prisma/client";
import { app } from "../src/app.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { supHeader } from "./helpers/upload-target.fixture.js";
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const id = "11111111-1111-4111-8111-111111111111";
const expense = { expenseId: id, category: "MEAL", amount: 60000, description: "Konsumsi", proofStoredFileId: id };
const proof = { purpose: "expense-proof", areaId: id, projectId: id, expenseId: id,
  file: { fileName: "nota.jpg", contentType: "image/jpeg", fileSizeBytes: 100 } };

describe("Tanggal pengeluaran — validasi body, upload, service dan commit WIB", () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  it("body simpan dan upload menolak besok sebelum akses data, menerima hari ini dan sebelumnya", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T16:59:59Z"));
    for (const expenseDate of ["2026-12-08", "2026-12-09", "2026-12-10", "2026-02-30"]) {
      const allowed = ["2026-12-08", "2026-12-09"].includes(expenseDate);
      expect(ExpenseValidation.BODY.create.safeParse({ ...expense, expenseDate }).success).toBe(allowed);
      expect(UploadValidation.BODY.fieldAttachmentSession.safeParse({ ...proof, expenseDate }).success).toBe(allowed);
    }
  });
  it("batas schema dihitung ulang pada pergantian hari WIB", () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T16:59:59Z"));
    expect(ExpenseValidation.BODY.create.safeParse({ ...expense, expenseDate: "2026-12-10" }).success).toBe(false);
    vi.setSystemTime(new Date("2026-12-09T17:00:00Z"));
    expect(ExpenseValidation.BODY.create.safeParse({ ...expense, expenseDate: "2026-12-10" }).success).toBe(true);
    expect(UploadValidation.BODY.fieldAttachmentSession.safeParse({ ...proof, expenseDate: "2026-12-10" }).success).toBe(true);
  });
  it("service menolak bypass schema sebelum membaca penugasan", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    const active = vi.spyOn(ExpenseContextRepository, "active");
    await expect(ExpenseContextService.resolve("spv", "2026-12-10")).rejects.toMatchObject({ code: "REPORT_DATE_IN_FUTURE" });
    expect(active).not.toHaveBeenCalled();
  });
  it("guard transaksi tetap menolak besok bila validasi sebelumnya dilewati", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    const findMany = vi.fn();
    const tx = { $queryRaw: vi.fn().mockResolvedValue([]), areaAssignment: { findMany } } as unknown as Prisma.TransactionClient;
    await expect(assertExpenseWriteScope(tx, { supervisorId: "spv", projectId: id, areaId: id,
      expenseDate: new Date("2026-12-10") })).rejects.toMatchObject({ code: "REPORT_DATE_IN_FUTURE" });
    expect(findMany).not.toHaveBeenCalled();
  });
  it("POST API menolak besok untuk catatan dan sesi bukti sebelum query/create", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    const create = vi.spyOn(ExpenseRepository, "create");
    const findArea = vi.spyOn(UploadRepository, "findAreaWithAssignments");
    for (const [path, body] of [
      ["/api/v1/fields/supervisor/expenses", { ...expense, expenseDate: "2026-12-10" }],
      ["/api/v1/uploads/sessions", { ...proof, expenseDate: "2026-12-10" }],
    ] as const) {
      const response = await invokeApp<{ error?: { code: string } }>(app, { method: "POST", path, body, headers: supHeader() });
      expect(response.status).toBe(422);
      expect(response.body.error?.code).toBe("VALIDATION_ERROR");
    }
    expect(create).not.toHaveBeenCalled();
    expect(findArea).not.toHaveBeenCalled();
  });
});
