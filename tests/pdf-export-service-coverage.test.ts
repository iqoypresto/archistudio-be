import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  fetchProjectAndAreas: vi.fn(),
  findMissingReportAreas: vi.fn(),
  cachedPdf: vi.fn(),
  assertPdfPhotoBudget: vi.fn(),
  mapPdfPhotos: vi.fn(),
  buildTemplateADefinition: vi.fn(),
  renderPdf: vi.fn(),
}));

vi.mock("../src/workspaces/office/pdf-export/pdf-export.repository.js", () => ({
  fetchProjectAndAreas: dependencies.fetchProjectAndAreas,
}));
vi.mock("../src/workspaces/office/pdf-export/pdf-export.helper.js", () => ({
  findMissingReportAreas: dependencies.findMissingReportAreas,
}));
vi.mock("../src/core/pdf/pdf-artifact.service.js", () => ({ cachedPdf: dependencies.cachedPdf }));
vi.mock("../src/workspaces/office/pdf-export/pdf-photo.helper.js", () => ({
  assertPdfPhotoBudget: dependencies.assertPdfPhotoBudget,
  mapPdfPhotos: dependencies.mapPdfPhotos,
}));
vi.mock("../src/workspaces/office/pdf-export/pdf-export.template-a.js", () => ({
  buildTemplateADefinition: dependencies.buildTemplateADefinition,
}));
vi.mock("../src/core/pdf/pdf-renderer.js", () => ({ renderPdf: dependencies.renderPdf }));

import { PdfExportService } from "../src/workspaces/office/pdf-export/pdf-export.service.js";

const projectId = "9c63b00c-0c4e-4ac0-9391-71aa5cb8dce1";
const date = "2026-12-21";
const buffer = Buffer.from("%PDF-1.4");

function area(id: string, withReport = true) {
  return {
    id, code: `A-${id}`, name: `Area ${id}`,
    reports: withReport ? [{
      reportNumber: "LH-01", reportType: "WORK", weather: "CERAH", workerCount: 4,
      progressText: "Cor selesai", obstaclesText: "", tomorrowPlanText: "Lanjut",
      noWorkReason: null, isLate: false, submittedAt: new Date("2026-12-21T08:00:00.000Z"),
      signedByName: "Rani", signedByTitle: "Supervisor", photos: [{ storedFile: { id: "photo-1" } }],
    }] : [],
  };
}

function project(areas = [area("1")]) {
  return {
    id: projectId, code: "VLA01", name: "Villa Canggu", location: "Bali", clientName: "Client",
    startDate: new Date("2026-12-01T00:00:00.000Z"), endDate: new Date("2026-12-31T00:00:00.000Z"),
    routineHolidays: [0, 6], areas,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  dependencies.mapPdfPhotos.mockResolvedValue([{ dataUrl: "data:image/jpeg;base64,abc", caption: "Progres" }]);
  dependencies.buildTemplateADefinition.mockReturnValue({ content: [] });
  dependencies.renderPdf.mockResolvedValue(buffer);
  dependencies.cachedPdf.mockImplementation(async (_source, filename, build) => ({
    filename, buffer: await build(new AbortController().signal),
  }));
});
afterEach(() => vi.restoreAllMocks());

describe("PdfExportService coverage", () => {
  it("menolak project yang tidak ditemukan", async () => {
    dependencies.fetchProjectAndAreas.mockResolvedValue(null);

    await expect(PdfExportService.generateDailyReportPdf(projectId, date))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    expect(dependencies.findMissingReportAreas).not.toHaveBeenCalled();
  });

  it("menolak tanggal tanpa area wajib lapor", async () => {
    const record = project([]);
    dependencies.fetchProjectAndAreas.mockResolvedValue(record);
    dependencies.findMissingReportAreas.mockReturnValue([]);

    await expect(PdfExportService.generateDailyReportPdf(projectId, date))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("melaporkan area wajib yang belum mengirim laporan", async () => {
    const missing = area("2", false);
    dependencies.fetchProjectAndAreas.mockResolvedValue(project([area("1"), missing]));
    dependencies.findMissingReportAreas.mockReturnValue([missing]);

    await expect(PdfExportService.generateDailyReportPdf(projectId, date))
      .rejects.toMatchObject({ code: "DAILY_REPORTS_INCOMPLETE", fields: { missingAreas: ["A-2 — Area 2"] } });
  });

  it("membangun dokumen dan merender area lengkap dengan laporan serta foto", async () => {
    const record = project();
    dependencies.fetchProjectAndAreas.mockResolvedValue(record);
    dependencies.findMissingReportAreas.mockReturnValue(record.areas);

    const result = await PdfExportService.generateDailyReportPdf(projectId, date);
    const report = record.areas[0]?.reports[0];
    if (!report) throw new Error("Fixture report must be present");

    expect(result.buffer).toBe(buffer);
    expect(result.filename).toContain("VLA01");
    expect(dependencies.assertPdfPhotoBudget).toHaveBeenCalledWith([{ id: "photo-1" }]);
    expect(dependencies.mapPdfPhotos).toHaveBeenCalledWith(report.photos, 2, expect.any(AbortSignal));
    expect(dependencies.buildTemplateADefinition).toHaveBeenCalledWith(expect.objectContaining({
      projectCode: "VLA01", projectName: "Villa Canggu", scopeLabel: "1 Area", reportDate: date,
      areas: [expect.objectContaining({ hasReport: true, reportNumber: "LH-01", submittedAt: "2026-12-21T08:00:00.000Z" })],
    }));
    expect(dependencies.renderPdf).toHaveBeenCalledWith({ content: [] }, expect.any(AbortSignal));
  });

  it("menyimpan submittedAt null ketika laporan tidak memiliki waktu kirim", async () => {
    const record = project();
    const report = record.areas[0]?.reports[0];
    if (!report) throw new Error("Fixture report must be present");
    report.submittedAt = null as never;
    dependencies.fetchProjectAndAreas.mockResolvedValue(record);
    dependencies.findMissingReportAreas.mockReturnValue(record.areas);

    await PdfExportService.generateDailyReportPdf(projectId, date);

    expect(dependencies.buildTemplateADefinition).toHaveBeenCalledWith(expect.objectContaining({
      areas: [expect.objectContaining({ submittedAt: null })],
    }));
  });
});
