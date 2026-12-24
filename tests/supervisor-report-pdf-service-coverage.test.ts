import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { renderPdf } from "../src/core/pdf/pdf-renderer.js";
import { cachedPdf } from "../src/core/pdf/pdf-artifact.service.js";
import { downloadDriveFileBuffer } from "../src/core/storage/drive-file.adapter.js";
import { normalizeImage } from "../src/core/storage/image-normalizer.js";
import { FileService } from "../src/shared/files/file.service.js";
import { ReportService } from "../src/shared/reporting/report.service.js";
import { supervisorReportPdfDefinition } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report-pdf.template.js";
import { SupervisorReportPdfService } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report-pdf.service.js";

vi.mock("../src/core/pdf/pdf-renderer.js", () => ({ renderPdf: vi.fn() }));
vi.mock("../src/core/pdf/pdf-artifact.service.js", () => ({ cachedPdf: vi.fn() }));
vi.mock("../src/core/storage/drive-file.adapter.js", () => ({ downloadDriveFileBuffer: vi.fn() }));
vi.mock("../src/core/storage/image-normalizer.js", () => ({ normalizeImage: vi.fn() }));
vi.mock("../src/shared/files/file.service.js", () => ({ FileService: { authorizedMetadata: vi.fn() } }));
vi.mock("../src/shared/reporting/report.service.js", () => ({ ReportService: { getReportById: vi.fn() } }));
vi.mock("../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report-pdf.template.js", () => ({
  supervisorReportPdfDefinition: vi.fn(),
}));

const user: AuthenticatedUser = {
  id: "sm-1", role: Role.SITE_MANAGER, username: "sm", name: "Manager", jobTitle: "Site Manager",
};
const photo = (storedFileId = "file-1", fileSizeBytes = 100) => ({ storedFileId, caption: "Foto", fileSizeBytes });
const reportWith = (photos: ReturnType<typeof photo>[]) => ({ id: "rep 1/2", photos }) as never;

function cacheGeneratedPdf() {
  vi.mocked(cachedPdf).mockImplementation(async (_source, filename, build) => ({
    filename,
    buffer: await build(new AbortController().signal),
  }));
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("SupervisorReportPdfService.generate", () => {
  it("authorizes and normalizes each photo before rendering a cached PDF", async () => {
    const report = reportWith([photo()]);
    const source = Buffer.from("source");
    const normalized = Buffer.from("jpeg-bytes");
    const pdf = Buffer.from("%PDF-test");
    const definition = { content: [] };
    vi.mocked(ReportService.getReportById).mockResolvedValue(report);
    vi.mocked(FileService.authorizedMetadata).mockResolvedValue({
      id: "file-1", driveFileId: "drive-1", mimeType: "image/jpeg", sizeBytes: 100,
    } as never);
    vi.mocked(downloadDriveFileBuffer).mockResolvedValue(source);
    vi.mocked(normalizeImage).mockResolvedValue(normalized);
    vi.mocked(supervisorReportPdfDefinition).mockReturnValue(definition as never);
    vi.mocked(renderPdf).mockResolvedValue(pdf);
    cacheGeneratedPdf();

    await expect(SupervisorReportPdfService.generate(user, "report-1", new AbortController().signal))
      .resolves.toEqual({ filename: "laporan-spv-rep12.pdf", buffer: pdf });
    expect(ReportService.getReportById).toHaveBeenCalledWith("report-1", user);
    expect(cachedPdf).toHaveBeenCalledWith({ report, template: "sm-supervisor-report-v2" }, "laporan-spv-rep12.pdf", expect.any(Function));
    expect(FileService.authorizedMetadata).toHaveBeenCalledWith("file-1", user);
    expect(downloadDriveFileBuffer).toHaveBeenCalledWith("drive-1", 5 * 1024 * 1024, expect.any(AbortSignal));
    expect(normalizeImage).toHaveBeenCalledWith(source, "image/jpeg", true, expect.any(AbortSignal));
    expect(supervisorReportPdfDefinition).toHaveBeenCalledWith(report, [{
      image: `data:image/jpeg;base64,${normalized.toString("base64")}`, caption: "Foto",
    }]);
    expect(renderPdf).toHaveBeenCalledWith(definition, expect.any(AbortSignal));
  });

  it("rejects reports above photo-count, per-photo, and aggregate-size limits before caching", async () => {
    const tooMany = Array.from({ length: 21 }, (_, i) => photo(`f-${i}`, 100));
    const oneTooLarge = [photo("large", 5 * 1024 * 1024 + 1)];
    const overAggregate = Array.from({ length: 20 }, (_, i) => photo(`sum-${i}`, 2_200_000));

    for (const photos of [tooMany, oneTooLarge, overAggregate]) {
      vi.mocked(ReportService.getReportById).mockResolvedValueOnce(reportWith(photos));
      await expect(SupervisorReportPdfService.generate(user, "report-1", new AbortController().signal))
        .rejects.toMatchObject({ code: "PDF_EXPORT_TOO_LARGE" });
    }
    expect(cachedPdf).not.toHaveBeenCalled();
  });

  it("rejects unavailable photo metadata and stops before downloading unsupported files", async () => {
    vi.mocked(ReportService.getReportById).mockResolvedValue(reportWith([photo()]));
    vi.mocked(FileService.authorizedMetadata).mockResolvedValueOnce({
      id: "file-1", driveFileId: "drive-1", mimeType: "application/pdf", sizeBytes: 100,
    } as never).mockResolvedValueOnce({
      id: "file-1", driveFileId: "drive-1", mimeType: "image/png", sizeBytes: 5 * 1024 * 1024 + 1,
    } as never);
    cacheGeneratedPdf();

    await expect(SupervisorReportPdfService.generate(user, "report-1", new AbortController().signal))
      .rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
    await expect(SupervisorReportPdfService.generate(user, "report-1", new AbortController().signal))
      .rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
    expect(downloadDriveFileBuffer).not.toHaveBeenCalled();
  });

  it("checks cancellation before photo reads and renders reports without photos", async () => {
    vi.mocked(ReportService.getReportById).mockResolvedValue(reportWith([photo()]));
    cacheGeneratedPdf();
    const controller = new AbortController();
    controller.abort();
    await expect(SupervisorReportPdfService.generate(user, "report-1", controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(FileService.authorizedMetadata).not.toHaveBeenCalled();

    vi.mocked(ReportService.getReportById).mockResolvedValue(reportWith([]));
    const pdf = Buffer.from("%PDF-empty");
    const definition = { content: [] };
    vi.mocked(supervisorReportPdfDefinition).mockReturnValue(definition as never);
    vi.mocked(renderPdf).mockResolvedValue(pdf);
    await expect(SupervisorReportPdfService.generate(user, "report-empty", new AbortController().signal))
      .resolves.toEqual({ filename: "laporan-spv-rep12.pdf", buffer: pdf });
    expect(supervisorReportPdfDefinition).toHaveBeenCalledWith(expect.any(Object), []);
  });
});
