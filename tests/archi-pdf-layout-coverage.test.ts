import { describe, expect, it } from "vitest";
import {
  ARCHI_PDF_DEFAULT_STYLE,
  ARCHI_PDF_PAGE_MARGINS,
  buildArchiDailyAreaBlocks,
  buildArchiFooter,
  buildArchiHeader,
  buildArchiPhotoTable,
  buildArchiSignatureBox,
  formatPdfWibDateTime,
  pdfBox,
  pdfField,
} from "../src/core/pdf/archi-pdf-layout.js";

describe("shared Archi PDF layout", () => {
  it("formats WIB times and applies the shared table grid", () => {
    expect(ARCHI_PDF_PAGE_MARGINS).toEqual([35, 35, 35, 40]);
    expect(ARCHI_PDF_DEFAULT_STYLE).toMatchObject({ font: "Roboto", fontSize: 9, lineHeight: 1.15 });
    expect(formatPdfWibDateTime()).toBe("-");
    expect(formatPdfWibDateTime(null)).toBe("-");
    expect(formatPdfWibDateTime("")).toBe("-");
    expect(formatPdfWibDateTime("not a date")).toBe("-");
    expect(formatPdfWibDateTime(new Date("2026-12-22T03:04:00.000Z"))).toContain("WIB");
    expect(formatPdfWibDateTime("2026-12-22T03:04:00.000Z")).toContain("· 10:04 WIB");

    const boxed = pdfBox([[{ text: "Cell" }]]);
    expect(boxed.table.widths).toEqual(["*"]);
    expect(pdfBox([[{ text: "Cell" }]], [30, "*"]).table.widths).toEqual([30, "*"]);
    const grid = boxed.layout as unknown as Record<string, () => string | number>;
    expect(grid.hLineWidth?.()).toBe(0.6);
    expect(grid.vLineWidth?.()).toBe(0.6);
    expect(grid.hLineColor?.()).toBe("#52525B");
    expect(grid.vLineColor?.()).toBe("#52525B");
    expect(grid.paddingLeft?.()).toBe(8);
    expect(grid.paddingRight?.()).toBe(8);
    expect(grid.paddingTop?.()).toBe(5);
    expect(grid.paddingBottom?.()).toBe(5);
    expect(pdfField("Label", "Value")).toMatchObject({ stack: [{ text: "Label" }, { text: "Value" }] });
  });

  it("builds headers, photos, signature blocks, and page footers", () => {
    const header = buildArchiHeader({ title: "Daily report", projectName: "Project", metaColumns: [{ label: "Date", value: "22 Dec" }] });
    expect(header).toHaveLength(3);
    expect(JSON.stringify(header[1])).toContain("\"Lokasi\",\"-\"");
    expect(JSON.stringify(header[1])).toContain("\"Klien\",\"-\"");
    expect(JSON.stringify(buildArchiHeader({ title: "T", projectName: "P", location: "", clientName: null, metaColumns: [] }))).toContain("Nama Proyek");

    expect(buildArchiPhotoTable([])).toEqual([]);
    const photos = buildArchiPhotoTable([
      { dataUrl: "data:image/jpeg;base64,AA==", caption: "Caption" },
      { dataUrl: null, caption: "" },
    ]);
    expect(photos).toHaveLength(1);
    expect(JSON.stringify(photos)).toContain("Foto tidak tersedia");
    expect(JSON.stringify(photos)).toContain("Foto dokumentasi");

    expect(JSON.stringify(buildArchiSignatureBox({ roleHeading: "Supervisor", name: "Budi", title: "SPV", submittedAt: null }))).toContain("Waktu Kirim (WIB): -");
    const footer = buildArchiFooter("Confidential")(2, 4);
    expect(footer).toMatchObject({ columns: [{ text: "Confidential" }, { text: "Halaman 2 dari 4" }] });
  });

  it("renders missing-work, no-work, and ordinary report blocks with optional fields", () => {
    const missing = buildArchiDailyAreaBlocks({ areaCode: "A1", areaName: "North", hasReport: false, photos: [] });
    expect(missing).toHaveLength(2);
    expect(JSON.stringify(missing)).toContain("Belum lapor pada tanggal ini.");

    const noWork = buildArchiDailyAreaBlocks({
      areaCode: "A1", areaName: "North", hasReport: true, reportType: "NO_WORK", reportNumber: null,
      noWorkReason: null, isLate: false, signedByName: null, signedByTitle: null, submittedAt: null, photos: [],
    }, true);
    expect(noWork[0]).toMatchObject({ pageBreak: "before" });
    expect(JSON.stringify(noWork)).toContain("HARI TANPA PEKERJAAN");
    expect(JSON.stringify(noWork)).toContain("Supervisor Lapangan");
    expect(JSON.stringify(noWork)).toContain("Tepat Waktu");

    const regular = buildArchiDailyAreaBlocks({
      areaCode: "B2", areaName: "South", datePrefix: "22 Desember", hasReport: true, reportType: "DAILY",
      reportNumber: "R-1", weather: "Cerah", workerCount: 4, progressText: "Fondasi", obstaclesText: "Tidak ada",
      tomorrowPlanText: "Lanjut", isLate: true, signedByName: "Sari", signedByTitle: "Supervisor",
      submittedAt: "2026-12-22T03:04:00.000Z", photos: [{ dataUrl: null, caption: null }],
    });
    expect(regular).toHaveLength(6);
    expect(JSON.stringify(regular)).toContain("Terlambat (> 17:00 WIB)");
    expect(JSON.stringify(regular)).toContain("22 Desember · AREA B2: SOUTH");

    const sparseRegular = buildArchiDailyAreaBlocks({
      areaCode: "C3", areaName: "West", hasReport: true, reportNumber: undefined, reportType: "DAILY",
      weather: null, workerCount: null, progressText: null, obstaclesText: "", tomorrowPlanText: null, photos: [],
    });
    expect(JSON.stringify(sparseRegular)).toContain("Tidak ada kendala");
    expect(JSON.stringify(sparseRegular)).toContain("0 orang");
  });
});
