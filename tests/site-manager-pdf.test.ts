import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";
vi.mock("../src/shared/site-manager-reports/site-manager-report.repository.js", () => ({ SiteManagerReportRepository: { findById: vi.fn() } }));
vi.mock("../src/shared/files/file.service.js", () => ({ FileService: { authorizedMetadata: vi.fn() } }));
vi.mock("../src/core/storage/drive-file.adapter.js", () => ({ downloadDriveFileBuffer: vi.fn() }));
vi.mock("../src/core/storage/image-normalizer.js", () => ({ normalizeImage: vi.fn() }));
vi.mock("../src/core/pdf/pdf-renderer.js", () => ({ renderPdf: vi.fn() }));
import { SiteManagerReportRepository as reports } from "../src/shared/site-manager-reports/site-manager-report.repository.js";
import { FileService } from "../src/shared/files/file.service.js";
import { downloadDriveFileBuffer } from "../src/core/storage/drive-file.adapter.js";
import { normalizeImage } from "../src/core/storage/image-normalizer.js";
import { renderPdf } from "../src/core/pdf/pdf-renderer.js";
import { SiteManagerPdfService } from "../src/shared/site-manager-reports/site-manager-pdf.service.js";
import { siteManagerPdfDefinition } from "../src/shared/site-manager-reports/site-manager-pdf.template.js";
const user: AuthenticatedUser = { id: "sm", role: "SITE_MANAGER", name: "Manager", username: "sm", jobTitle: "SM" };
const report = { id: "report", type: "WEEKLY" as const, bodyBlocks: "Paragraf\n\n- Bukti <literal>\n1. Poin", submittedAt: new Date("2026-12-11T09:30:00.000Z"), routineWeekStart: new Date("2026-12-07"), routineWeekEnd: new Date("2026-12-13"), eventDate: null,
  area: { id: "area", code: "A1", name: "Lobby", project: { id: "project", code: "P1", name: "Project", location: "Bali", clientName: "Ibu Clara" } }, author: { id: "sm", name: "Manager", jobTitle: "Site Manager" },
  photos: [{ storedFileId: "photo", caption: "Bukti\nBaris kedua", position: 0, storedFile: { fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 100 } }] };
beforeEach(() => {
  vi.resetAllMocks(); vi.mocked(reports.findById).mockResolvedValue(report);
  vi.mocked(FileService.authorizedMetadata).mockResolvedValue({ id: "photo", driveFileId: "private-drive-id", fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 100 });
  vi.mocked(downloadDriveFileBuffer).mockResolvedValue(Buffer.from("source")); vi.mocked(normalizeImage).mockResolvedValue(Buffer.from("jpeg"));
  vi.mocked(renderPdf).mockResolvedValue(Buffer.from("%PDF-mock"));
});
describe("SM PDF scope and content", () => {
  it.each(["WEEKLY", "URGENT"] as const)("exports %s with literal text, newlines, captions and no Drive identifier", async type => {
    vi.mocked(reports.findById).mockResolvedValue({ ...report, type, eventDate: type === "URGENT" ? new Date("2026-12-11") : null, routineWeekStart: type === "WEEKLY" ? report.routineWeekStart : null, routineWeekEnd: type === "WEEKLY" ? report.routineWeekEnd : null });
    const result = await SiteManagerPdfService.generate(user, "report");
    expect(reports.findById).toHaveBeenCalledWith("report", "sm"); expect(result.filename).toMatch(/\.pdf$/);
    const call = vi.mocked(renderPdf).mock.calls[0]; expect(call).toBeDefined();
    if (!call) throw new Error("PDF renderer was not invoked");
    const definition = call[0]; const serialized = JSON.stringify(definition);
    expect(serialized).toContain("Paragraf\\n\\n- Bukti <literal>\\n1. Poin"); expect(serialized).toContain("Baris kedua"); expect(serialized).not.toContain("private-drive-id");
    expect(serialized).toContain("A R C H I S T U D I O");
    expect(serialized).toContain("DOKUMENTASI LAPANGAN");
    expect(serialized).toContain("WAKTU KIRIM (WIB)");
    expect(serialized).toContain("16:30 WIB");
    expect(serialized).toContain("Dibuat oleh Site Manager");
    if (type === "WEEKLY") expect(serialized).toMatch(/07 Des.*13 Des 2026/);
    expect(FileService.authorizedMetadata).toHaveBeenCalledWith("photo", user);
  });
  it("denies Supervisor and out-of-scope reports before fetching files", async () => {
    await expect(SiteManagerPdfService.generate({ ...user, role: "SUPERVISOR" }, "report")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(reports.findById).not.toHaveBeenCalled();
    vi.mocked(reports.findById).mockResolvedValue(null);
    await expect(SiteManagerPdfService.generate(user, "other")).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    expect(FileService.authorizedMetadata).not.toHaveBeenCalled(); expect(downloadDriveFileBuffer).not.toHaveBeenCalled();
  });
  it("rechecks file access before requesting any Drive bytes", async () => {
    vi.mocked(FileService.authorizedMetadata).mockRejectedValue(new ResponseError("FORBIDDEN"));
    await expect(SiteManagerPdfService.generate(user, "report")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(downloadDriveFileBuffer).not.toHaveBeenCalled(); expect(renderPdf).not.toHaveBeenCalled();
  });
  it("renders a real valid PDF using the restricted worker", async () => {
    const actual = await vi.importActual<typeof import("../src/core/pdf/pdf-renderer.js")>("../src/core/pdf/pdf-renderer.js");
    const sharp = (await import("sharp")).default;
    const jpeg = await sharp({ create: { width: 4, height: 4, channels: 3, background: "white" } }).jpeg().toBuffer();
    const definition = siteManagerPdfDefinition({ ...report, bodyText: report.bodyBlocks }, [{ image: `data:image/jpeg;base64,${jpeg.toString("base64")}`, caption: "Bukti" }]);
    const bytes = await actual.renderPdf(definition, AbortSignal.timeout(15000));
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-"); expect(bytes.length).toBeGreaterThan(2000);
  });
});
