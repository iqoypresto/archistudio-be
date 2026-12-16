import { ExpenseCategory, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponseError } from "../src/core/errors/response-error.util.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { parseDateOnlyUtc } from "../src/core/time/business-date.js";
import { resolveExpensePeriodRange } from "../src/shared/finance/expense-period.helper.js";
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";
import { ExpenseService } from "../src/shared/finance/expense.service.js";
import { ExpenseValidation } from "../src/shared/finance/expense.validation.js";
import type { SharedExpenseExportRow } from "../src/shared/finance/export/xlsx-data.js";
import { readXlsxZip } from "../src/shared/finance/export/xlsx-zip.js";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const AREA_ID = "22222222-2222-4222-8222-222222222222";
const SUP_ID = "33333333-3333-4333-8333-333333333333";
const FILE_ID = "44444444-4444-4444-8444-444444444444";

const ownerUser: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner Office", jobTitle: "Owner" };
const adminUser: AuthenticatedUser = { id: "admin-1", role: Role.ADMIN, username: "admin", name: "Admin Office", jobTitle: "Admin" };
const smUser: AuthenticatedUser = { id: "sm-1", role: Role.SITE_MANAGER, username: "sm", name: "Site Manager", jobTitle: "Site Manager" };
const spvUser: AuthenticatedUser = { id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "Supervisor", jobTitle: "Supervisor" };

function makeExpenseRecord(overrides?: { id?: string; description?: string; amount?: bigint; category?: ExpenseCategory; expenseDate?: Date }) {
  const now = new Date("2026-12-14T08:00:00.000Z");
  return {
    id: overrides?.id ?? "exp-1",
    projectId: PROJECT_ID,
    areaId: AREA_ID,
    supervisorId: SUP_ID,
    category: overrides?.category ?? ExpenseCategory.MATERIAL_SUPPLIES,
    expenseDate: overrides?.expenseDate ?? parseDateOnlyUtc("2026-12-10"),
    amount: overrides?.amount ?? 250_000n,
    description: overrides?.description ?? "Beli semen",
    proofStoredFileId: FILE_ID,
    createdAt: now,
    updatedAt: now,
    proofs: [{ storedFileId: FILE_ID, sortOrder: 0 }],
    project: { id: PROJECT_ID, code: "PRJ-01", name: "Villa Ubud" },
    area: { id: AREA_ID, code: "AR-01", name: "Lantai 1" },
    supervisor: { id: SUP_ID, name: "Budi SPV" },
  };
}

function makeExportRow(index: number, dateStr = "2026-12-10"): SharedExpenseExportRow {
  return {
    id: `exp-${index}`,
    expenseDate: parseDateOnlyUtc(dateStr),
    projectCode: "PRJ-01",
    projectName: "Villa Ubud",
    areaId: AREA_ID,
    areaCode: "AR-01",
    areaName: "Lantai 1",
    supervisorName: "Budi SPV",
    category: ExpenseCategory.MATERIAL_SUPPLIES,
    description: `Pembelian #${index}`,
    amount: 150_000n,
    proofPhotoCount: 2n,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("resolveExpensePeriodRange", () => {
  it("mengembalikan rentang 1 hari untuk periode daily", () => {
    expect(resolveExpensePeriodRange("daily", "2026-12-14")).toEqual({
      period: "daily",
      anchorDate: "2026-12-14",
      dateFrom: "2026-12-14",
      dateTo: "2026-12-14",
    });
  });

  it("menghitung Senin-Minggu UTC untuk periode weekly pada hari Rabu, Minggu, dan lintas tahun", () => {
    expect(resolveExpensePeriodRange("weekly", "2026-12-09")).toEqual({
      period: "weekly",
      anchorDate: "2026-12-09",
      dateFrom: "2026-12-07",
      dateTo: "2026-12-13",
    });
    expect(resolveExpensePeriodRange("weekly", "2026-12-13")).toEqual({
      period: "weekly",
      anchorDate: "2026-12-13",
      dateFrom: "2026-12-07",
      dateTo: "2026-12-13",
    });
    expect(resolveExpensePeriodRange("weekly", "2026-01-01")).toEqual({
      period: "weekly",
      anchorDate: "2026-01-01",
      dateFrom: "2025-12-29",
      dateTo: "2026-01-04",
    });
  });

  it("menghitung akhir bulan untuk Feb kabisat 2024, Feb non-kabisat 2026, dan Desember 31", () => {
    expect(resolveExpensePeriodRange("monthly", "2024-02-15")).toEqual({
      period: "monthly",
      anchorDate: "2024-02-15",
      dateFrom: "2024-02-01",
      dateTo: "2024-02-29",
    });
    expect(resolveExpensePeriodRange("monthly", "2026-02-10")).toEqual({
      period: "monthly",
      anchorDate: "2026-02-10",
      dateFrom: "2026-02-01",
      dateTo: "2026-02-28",
    });
    expect(resolveExpensePeriodRange("monthly", "2026-12-31")).toEqual({
      period: "monthly",
      anchorDate: "2026-12-31",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
    });
  });
});

describe("ExpenseValidation period & export schemas", () => {
  it("memberikan default period weekly pada periodSummary dan mewajibkan anchorDate atau weekStart pada exportPeriod", () => {
    const parsedSummary = ExpenseValidation.QUERY.periodSummary.parse({
      projectId: PROJECT_ID,
      anchorDate: "2026-12-14",
    });
    expect(parsedSummary.period).toBe("weekly");

    expect(() => ExpenseValidation.QUERY.exportPeriod.parse({ projectId: PROJECT_ID })).toThrow();
    expect(ExpenseValidation.QUERY.exportPeriod.parse({ projectId: PROJECT_ID, weekStart: "2026-12-07" }).weekStart).toBe("2026-12-07");
  });
});

describe("ExpenseService.periodSummary", () => {
  it("mengembalikan categories kosong saat 0 transaksi", async () => {
    const spy = vi.spyOn(ExpenseRepository, "periodSummary").mockResolvedValue({
      totalAmount: "0",
      totalTransactions: 0,
      categories: [],
    });

    const result = await ExpenseService.periodSummary(ownerUser, {
      projectId: PROJECT_ID,
      period: "daily",
      anchorDate: "2026-12-14",
    });

    expect(spy).toHaveBeenCalledWith({
      projectId: PROJECT_ID,
      start: parseDateOnlyUtc("2026-12-14"),
      end: parseDateOnlyUtc("2026-12-14"),
      areaId: undefined,
      category: undefined,
    });
    expect(result).toEqual({
      projectId: PROJECT_ID,
      period: "daily",
      anchorDate: "2026-12-14",
      dateFrom: "2026-12-14",
      dateTo: "2026-12-14",
      totalAmount: "0",
      totalTransactions: 0,
      categories: [],
    });
  });

  it("menghitung persentase 2 desimal dan mempertahankan urutan amount DESC untuk ADMIN/OWNER", async () => {
    const spy = vi.spyOn(ExpenseRepository, "periodSummary").mockResolvedValue({
      totalAmount: "300000",
      totalTransactions: 3,
      categories: [
        { category: ExpenseCategory.MATERIAL_SUPPLIES, amount: "200000", count: 2 },
        { category: ExpenseCategory.MEAL, amount: "100000", count: 1 },
      ],
    });

    const result = await ExpenseService.periodSummary(adminUser, {
      projectId: PROJECT_ID,
      period: "monthly",
      anchorDate: "2026-12-14",
      areaId: AREA_ID,
      category: ExpenseCategory.MATERIAL_SUPPLIES,
    });

    expect(spy).toHaveBeenCalledWith({
      projectId: PROJECT_ID,
      start: parseDateOnlyUtc("2026-12-01"),
      end: parseDateOnlyUtc("2026-12-31"),
      areaId: AREA_ID,
      category: ExpenseCategory.MATERIAL_SUPPLIES,
    });
    expect(result.totalAmount).toBe("300000");
    expect(result.totalTransactions).toBe(3);
    expect(result.categories).toEqual([
      { category: ExpenseCategory.MATERIAL_SUPPLIES, amount: "200000", count: 2, percentage: 66.66 },
      { category: ExpenseCategory.MEAL, amount: "100000", count: 1, percentage: 33.33 },
    ]);
  });

  it("menolak role non-Office dengan 403 FORBIDDEN", async () => {
    for (const nonOffice of [smUser, spvUser]) {
      await expect(
        ExpenseService.periodSummary(nonOffice, {
          projectId: PROJECT_ID,
          period: "weekly",
          anchorDate: "2026-12-14",
        }),
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
    }
  });
});

describe("ExpenseService.list", () => {
  it("meneruskan sortBy, dateFrom, dateTo, areaId, dan category ke ExpenseRepository.findMany", async () => {
    const spy = vi.spyOn(ExpenseRepository, "findMany").mockResolvedValue([[makeExpenseRecord()], 1]);

    const result = await ExpenseService.list(ownerUser, {
      projectId: PROJECT_ID,
      areaId: AREA_ID,
      category: ExpenseCategory.MATERIAL_SUPPLIES,
      sortBy: "highest",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      page: 2,
      pageSize: 10,
    });

    expect(spy).toHaveBeenCalledWith(
      {
        projectId: PROJECT_ID,
        areaId: AREA_ID,
        category: ExpenseCategory.MATERIAL_SUPPLIES,
        sortBy: "highest",
        dateFrom: parseDateOnlyUtc("2026-12-01"),
        dateTo: parseDateOnlyUtc("2026-12-31"),
        supervisorId: undefined,
        managerId: undefined,
      },
      10,
      10,
    );
    expect(result.data).toHaveLength(1);
    expect(result.meta.totalItems).toBe(1);
  });
});

describe("ExpenseService.exportCsvPeriod", () => {
  it("mendukung filter periode fleksibel + areaId + category serta formula escaping CSV", async () => {
    const spy = vi
      .spyOn(ExpenseRepository, "findMany")
      .mockResolvedValue([[makeExpenseRecord({ description: "=SUM(A1:A2)" })], 1]);

    const { csv, filename } = await ExpenseService.exportCsvPeriod(ownerUser, {
      projectId: PROJECT_ID,
      period: "daily",
      anchorDate: "2026-12-10",
      areaId: AREA_ID,
      category: ExpenseCategory.MATERIAL_SUPPLIES,
    });

    expect(spy).toHaveBeenCalledWith(
      {
        projectId: PROJECT_ID,
        areaId: AREA_ID,
        category: ExpenseCategory.MATERIAL_SUPPLIES,
        dateFrom: parseDateOnlyUtc("2026-12-10"),
        dateTo: parseDateOnlyUtc("2026-12-10"),
      },
      0,
      5001,
    );
    expect(filename).toBe("pengeluaran-daily-2026-12-10.csv");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=SUM(A1:A2)"`);
  });

  it("mempertahankan kompatibilitas legacy weekStart dan menolak > 5000 baris serta role SUPERVISOR", async () => {
    const findManySpy = vi.spyOn(ExpenseRepository, "findMany").mockResolvedValue([[], 0]);
    const legacy = await ExpenseService.exportCsvPeriod(adminUser, {
      projectId: PROJECT_ID,
      weekStart: "2026-12-07",
    });
    expect(legacy.filename).toBe("pengeluaran-2026-12-07.csv");
    expect(findManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        dateFrom: parseDateOnlyUtc("2026-12-07"),
        dateTo: parseDateOnlyUtc("2026-12-13"),
      }),
      0,
      5001,
    );

    const tooMany = Array.from({ length: 5001 }, (_, i) => makeExpenseRecord({ id: `exp-${i}` }));
    findManySpy.mockResolvedValueOnce([tooMany, 5001]);
    await expect(
      ExpenseService.exportCsvPeriod(ownerUser, { projectId: PROJECT_ID, period: "monthly", anchorDate: "2026-12-10" }),
    ).rejects.toMatchObject({ code: "EXPENSE_EXPORT_TOO_LARGE" });

    await expect(
      ExpenseService.exportCsvPeriod(spvUser, { projectId: PROJECT_ID, period: "daily", anchorDate: "2026-12-10" }),
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
  });
});

describe("ExpenseService.exportXlsxPeriod", () => {
  it("menghasilkan buffer XLSX valid (ZIP magic bytes PK\\x03\\x04) dengan judul Office untuk daily, weekly, monthly, dan tanggal masa depan", async () => {
    const spy = vi.spyOn(ExpenseRepository, "findOfficeExportSnapshot").mockResolvedValue({
      project: { id: PROJECT_ID, code: "PRJ-01", name: "Villa Ubud", areas: [{ id: AREA_ID, code: "AR-01", name: "Lantai 1" }] },
      rows: [makeExportRow(1, "2026-12-10")],
    });

    for (const scenario of [
      { period: "daily" as const, anchorDate: "2026-12-10", expectedFrom: "2026-12-10", expectedTo: "2026-12-10" },
      { period: "weekly" as const, anchorDate: "2026-12-10", expectedFrom: "2026-12-07", expectedTo: "2026-12-13" },
      { period: "monthly" as const, anchorDate: "2026-12-10", expectedFrom: "2026-12-01", expectedTo: "2026-12-31" },
      { period: "daily" as const, anchorDate: "2099-01-15", expectedFrom: "2099-01-15", expectedTo: "2099-01-15" },
    ]) {
      const { buffer, filename } = await ExpenseService.exportXlsxPeriod(ownerUser, {
        projectId: PROJECT_ID,
        period: scenario.period,
        anchorDate: scenario.anchorDate,
        areaId: AREA_ID,
        category: ExpenseCategory.MATERIAL_SUPPLIES,
      });

      expect(spy).toHaveBeenLastCalledWith({
        projectId: PROJECT_ID,
        dateFrom: parseDateOnlyUtc(scenario.expectedFrom),
        dateTo: parseDateOnlyUtc(scenario.expectedTo),
        areaId: AREA_ID,
        category: ExpenseCategory.MATERIAL_SUPPLIES,
      });
      expect(filename.endsWith(".xlsx")).toBe(true);
      expect(buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);

      const entries = readXlsxZip(buffer);
      expect(entries.get("xl/worksheets/sheet1.xml")?.toString("utf8")).toContain("LAPORAN PENGELUARAN OFFICE — DASHBOARD &amp; REKAP");
      expect(entries.get("xl/worksheets/sheet2.xml")?.toString("utf8")).toContain("Office: Owner Office");
      expect(entries.get("docProps/core.xml")?.toString("utf8")).toContain("<dc:title>Ekspor Pengeluaran Office</dc:title>");
    }
  });

  it("menolak proyek tidak ditemukan, baris > 5000, dan role non-Office", async () => {
    const spy = vi.spyOn(ExpenseRepository, "findOfficeExportSnapshot").mockResolvedValueOnce(null);
    const missingErr = await ExpenseService.exportXlsxPeriod(adminUser, {
      projectId: PROJECT_ID,
      period: "weekly",
      anchorDate: "2026-12-10",
    }).catch((err: unknown) => err);
    expect(missingErr).toBeInstanceOf(ResponseError);
    expect(missingErr).toMatchObject({ statusCode: 404, code: "RESOURCE_NOT_FOUND" });

    const overflowRows = Array.from({ length: 5001 }, (_, i) => makeExportRow(i));
    spy.mockResolvedValueOnce({
      project: { id: PROJECT_ID, code: "PRJ-01", name: "Villa Ubud", areas: [] },
      rows: overflowRows,
    });
    await expect(
      ExpenseService.exportXlsxPeriod(ownerUser, { projectId: PROJECT_ID, period: "monthly", anchorDate: "2026-12-10" }),
    ).rejects.toMatchObject({ code: "EXPENSE_EXPORT_TOO_LARGE" });

    for (const nonOffice of [smUser, spvUser]) {
      await expect(
        ExpenseService.exportXlsxPeriod(nonOffice, { projectId: PROJECT_ID, period: "weekly", anchorDate: "2026-12-10" }),
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
    }
  });
});
