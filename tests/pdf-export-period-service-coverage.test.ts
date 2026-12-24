import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  fetchProjectPeriod: vi.fn(),
  fetchProjectPeriodSummary: vi.fn(),
  findMissingReportAreas: vi.fn(),
  cachedPdf: vi.fn(),
  assertPdfPhotoBudget: vi.fn(),
  mapPdfPhotos: vi.fn(),
  monthlyReportDefinition: vi.fn(),
  rangeReportDefinition: vi.fn(),
  renderPdf: vi.fn(),
}));

vi.mock("../src/workspaces/office/pdf-export/pdf-export.repository.js", () => ({
  fetchProjectPeriod: dependencies.fetchProjectPeriod,
  fetchProjectPeriodSummary: dependencies.fetchProjectPeriodSummary,
}));
vi.mock("../src/workspaces/office/pdf-export/pdf-export.helper.js", () => ({
  findMissingReportAreas: dependencies.findMissingReportAreas,
}));
vi.mock("../src/core/pdf/pdf-artifact.service.js", () => ({ cachedPdf: dependencies.cachedPdf }));
vi.mock("../src/workspaces/office/pdf-export/pdf-photo.helper.js", () => ({
  assertPdfPhotoBudget: dependencies.assertPdfPhotoBudget,
  mapPdfPhotos: dependencies.mapPdfPhotos,
}));
vi.mock("../src/workspaces/office/pdf-export/pdf-export-period.template.js", () => ({
  monthlyReportDefinition: dependencies.monthlyReportDefinition,
  rangeReportDefinition: dependencies.rangeReportDefinition,
}));
vi.mock("../src/core/pdf/pdf-renderer.js", () => ({ renderPdf: dependencies.renderPdf }));

import { PdfExportPeriodService } from "../src/workspaces/office/pdf-export/pdf-export-period.service.js";
import type { PeriodProject } from "../src/workspaces/office/pdf-export/pdf-export-period.helper.js";

const projectId = "9c63b00c-0c4e-4ac0-9391-71aa5cb8dce1";
const from = "2026-12-01";
const to = "2026-12-02";
const pdf = Buffer.from("%PDF");

function periodProject(): PeriodProject & { id: string } {
  const startDate = new Date(`${from}T00:00:00.000Z`);
  return {
    id: projectId, code: "VLA01", name: "Villa Canggu", startDate,
    endDate: new Date("2026-12-31T00:00:00.000Z"), routineHolidays: [0, 6],
    areas: [{
      id: "area-1", code: "A-1", name: "Struktur",
      assignments: [{ startDate, endDate: null }],
      reports: [{
        reportDate: startDate, reportNumber: "LH-01", reportType: "WORK", isLate: false,
        weather: "CERAH", workerCount: 4, progressText: "Cor", obstaclesText: null,
        tomorrowPlanText: "Lanjut", noWorkReason: null, submittedAt: null,
        signedByName: "Rani", signedByTitle: "Supervisor",
        photos: [{ storedFile: { id: "photo-1" }, caption: "Cor", takenAt: null }],
      }],
    }],
  } as unknown as PeriodProject & { id: string };
}

beforeEach(() => {
  vi.clearAllMocks();
  dependencies.monthlyReportDefinition.mockReturnValue({ content: ["monthly"] });
  dependencies.rangeReportDefinition.mockReturnValue({ content: ["range"] });
  dependencies.mapPdfPhotos.mockResolvedValue([{ dataUrl: "data:image/jpeg;base64,abc", caption: "Cor" }]);
  dependencies.findMissingReportAreas.mockReturnValue([]);
  dependencies.renderPdf.mockResolvedValue(pdf);
  dependencies.cachedPdf.mockImplementation(async (
    _source: unknown, filename: string, build: (signal: AbortSignal) => Promise<Buffer>,
  ) => ({ filename, buffer: await build(new AbortController().signal) }));
});
afterEach(() => vi.restoreAllMocks());

describe("PdfExportPeriodService coverage", () => {
  it("returns null when the monthly summary project does not exist", async () => {
    dependencies.fetchProjectPeriodSummary.mockResolvedValue(null);
    await expect(PdfExportPeriodService.monthlySummary(projectId, "2026-12")).resolves.toBeNull();
  });

  it("maps the monthly summary project and metrics", async () => {
    const record = periodProject();
    dependencies.fetchProjectPeriodSummary.mockResolvedValue(record);

    const result = await PdfExportPeriodService.monthlySummary(projectId, "2026-12");

    expect(result).toMatchObject({ project: { id: projectId, code: "VLA01", name: "Villa Canggu" }, month: "2026-12" });
    expect(result?.areas).toHaveLength(1);
    expect(dependencies.fetchProjectPeriodSummary).toHaveBeenCalledWith(
      projectId, new Date("2026-12-01T00:00:00.000Z"), new Date("2026-12-31T00:00:00.000Z"),
    );
  });

  it("returns null from monthly export when project data is missing", async () => {
    dependencies.fetchProjectPeriodSummary.mockResolvedValue(null);
    await expect(PdfExportPeriodService.monthly(projectId, "2026-12")).resolves.toBeNull();
  });

  it("renders a monthly PDF through the cached build callback", async () => {
    const record = periodProject();
    dependencies.fetchProjectPeriodSummary.mockResolvedValue(record);

    const result = await PdfExportPeriodService.monthly(projectId, "2026-12");

    expect(result?.buffer).toBe(pdf);
    expect(dependencies.monthlyReportDefinition).toHaveBeenCalledWith(record, "2026-12", expect.any(Array));
    expect(dependencies.renderPdf).toHaveBeenCalledWith({ content: ["monthly"] }, expect.any(AbortSignal));
  });

  it("rejects a daily range longer than seven days before querying storage", async () => {
    await expect(PdfExportPeriodService.dailyRange(projectId, from, "2026-12-08"))
      .rejects.toMatchObject({ code: "DATE_RANGE_TOO_LONG" });
    expect(dependencies.fetchProjectPeriod).not.toHaveBeenCalled();
  });

  it("returns null from daily range when the project is missing", async () => {
    dependencies.fetchProjectPeriod.mockResolvedValue(null);
    await expect(PdfExportPeriodService.dailyRange(projectId, from, to)).resolves.toBeNull();
  });

  it("renders existing reports and a no-report placeholder while skipping detached required areas", async () => {
    const record = periodProject();
    dependencies.fetchProjectPeriod.mockResolvedValue(record);
    dependencies.findMissingReportAreas.mockImplementation(({ areas }: { areas: PeriodProject["areas"] }) => [
      areas[0], { id: "detached", code: "X", name: "Detached" },
    ]);

    const result = await PdfExportPeriodService.dailyRange(projectId, from, to);

    expect(result?.buffer).toBe(pdf);
    expect(dependencies.assertPdfPhotoBudget).toHaveBeenCalledWith([{ id: "photo-1" }]);
    expect(dependencies.mapPdfPhotos).toHaveBeenCalledOnce();
    expect(dependencies.rangeReportDefinition).toHaveBeenCalledWith(record, from, to, [
      expect.objectContaining({ reportNumber: "LH-01", submittedAt: null, photos: [{ dataUrl: "data:image/jpeg;base64,abc", caption: "Cor" }] }),
      { date: to, areaCode: "A-1", areaName: "Struktur" },
    ]);
  });
});
