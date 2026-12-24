import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { PdfExportController } from "../src/workspaces/office/pdf-export/pdf-export.controller.js";
import { PdfExportService } from "../src/workspaces/office/pdf-export/pdf-export.service.js";
import { PdfExportPeriodService } from "../src/workspaces/office/pdf-export/pdf-export-period.service.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";

const projectId = "9c63b00c-0c4e-4ac0-9391-71aa5cb8dce1";
const pdf = { filename: "Laporan Harian.pdf", buffer: Buffer.from("%PDF-1.4") };

function request(query: Record<string, unknown>): Request {
  return { query } as unknown as Request;
}

function response(): Response & { setHeader: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> } {
  return {
    setHeader: vi.fn(),
    end: vi.fn(),
  } as unknown as Response & { setHeader: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> };
}

afterEach(() => vi.restoreAllMocks());

describe("PdfExportController", () => {
  it("mengirim PDF laporan harian dan header attachment", async () => {
    vi.spyOn(PdfExportService, "generateDailyReportPdf").mockResolvedValue(pdf);
    const res = response();

    await PdfExportController.exportDailyReportPdf(
      request({ projectId, date: "2026-12-21" }), res,
    );

    expect(PdfExportService.generateDailyReportPdf).toHaveBeenCalledWith(projectId, "2026-12-21");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/pdf");
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Length", pdf.buffer.length);
    expect(res.end).toHaveBeenCalledWith(pdf.buffer);
  });

  it("menolak query laporan harian invalid sebelum memanggil service", async () => {
    const generate = vi.spyOn(PdfExportService, "generateDailyReportPdf");

    await expect(PdfExportController.exportDailyReportPdf(
      request({ projectId: "bad-id", date: "21-12-2026" }), response(),
    )).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(generate).not.toHaveBeenCalled();
  });

  it("menolak laporan bulanan yang tidak tersedia", async () => {
    vi.spyOn(PdfExportPeriodService, "monthly").mockResolvedValue(null);

    await expect(PdfExportController.exportMonthlyReportPdf(
      request({ projectId, month: "2026-12" }), response(),
    )).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  });

  it("mengembalikan ringkasan bulanan yang ditemukan", async () => {
    const summary = {
      project: { id: projectId, code: "VLA01", name: "Villa Canggu" },
      month: "2026-12",
      areas: [{ areaCode: "A", areaName: "Struktur", requiredDays: 5, onTime: 4, late: 1, missing: 0 }],
    };
    vi.spyOn(PdfExportPeriodService, "monthlySummary").mockResolvedValue(summary);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(response());
    const res = response();

    await PdfExportController.getMonthlyReportSummary(
      request({ projectId, month: "2026-12" }), res,
    );

    expect(ok).toHaveBeenCalledWith(res, "Data berhasil diambil.", summary);
  });

  it("menolak ringkasan bulanan yang tidak ditemukan", async () => {
    vi.spyOn(PdfExportPeriodService, "monthlySummary").mockResolvedValue(null);

    await expect(PdfExportController.getMonthlyReportSummary(
      request({ projectId, month: "2026-12" }), response(),
    )).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  });

  it("mengirim PDF untuk rentang tanggal valid", async () => {
    vi.spyOn(PdfExportPeriodService, "dailyRange").mockResolvedValue(pdf);
    const res = response();

    await PdfExportController.exportDailyReportRangePdf(
      request({ projectId, fromDate: "2026-12-01", toDate: "2026-12-07" }), res,
    );

    expect(PdfExportPeriodService.dailyRange).toHaveBeenCalledWith(
      projectId, "2026-12-01", "2026-12-07",
    );
    expect(res.end).toHaveBeenCalledWith(pdf.buffer);
  });
});
