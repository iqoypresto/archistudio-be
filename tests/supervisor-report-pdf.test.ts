import { describe, expect, it } from "vitest";
import { ReportStatus, ReportType, Role, WeatherType } from "@prisma/client";
import { supervisorReportPdfDefinition } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report-pdf.template.js";
import { renderPdf } from "../src/core/pdf/pdf-renderer.js";

describe("SM Supervisor Report PDF uses unified ArchiStudio WIB template", () => {
  it("renders unified Kop, WIB timestamp, 2-column weather/workers without LOKASI PEKERJAAN, and valid PDF bytes", async () => {
    const sharp = (await import("sharp")).default;
    const jpeg = await sharp({ create: { width: 4, height: 4, channels: 3, background: "white" } }).jpeg().toBuffer();
    const doc = supervisorReportPdfDefinition({
      id: "rep-1",
      reportNumber: "LH/VLA01/A/20261130",
      reportDate: "2026-11-30",
      reportType: ReportType.WORK,
      status: ReportStatus.SUBMITTED,
      isLate: false,
      lateLabel: null,
      submittedAt: "2026-11-30T09:30:00.000Z",
      signedByName: "Ahmad Fauzi",
      signedByTitle: "Supervisor Lapangan",
      archivedAt: null,
      photoCount: 1,
      area: { id: "a1", code: "A", name: "Struktur Utama" },
      project: { id: "p1", code: "VLA01", name: "Villa Canggu", location: "Badung, Bali", clientName: "Ibu Clara", timezone: "Asia/Jakarta" },
      supervisor: { id: "sup-1", name: "Ahmad Fauzi", jobTitle: "Supervisor Lapangan", role: Role.SUPERVISOR },
      weather: WeatherType.CERAH,
      workerCount: 8,
      progressText: "Pengecoran balok selesai.",
      obstaclesText: null,
      tomorrowPlanText: "Bekisting kolom.",
      noWorkReason: null,
      photos: [],
    }, [{ image: `data:image/jpeg;base64,${jpeg.toString("base64")}`, caption: "Foto balok" }]);

    const serialized = JSON.stringify(doc);
    expect(serialized).toContain("A R C H I S T U D I O");
    expect(serialized).toContain("LAPORAN\\nHARIAN");
    expect(serialized).toContain("WAKTU KIRIM (WIB)");
    expect(serialized).toContain("16:30 WIB");
    expect(serialized).toContain("DOKUMENTASI LAPANGAN");
    expect(serialized).toContain("Dibuat oleh Supervisor");
    expect(serialized).not.toContain("LOKASI PEKERJAAN");
    expect(serialized).not.toContain("(UTC)");

    const bytes = await renderPdf(doc, AbortSignal.timeout(15_000));
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
