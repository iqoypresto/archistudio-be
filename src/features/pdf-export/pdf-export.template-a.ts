import type { Content, ContentTable, TableCell, TDocumentDefinitions } from "pdfmake/interfaces.js";
import logo from "../../assets/archistudio-logo.json";
import type { PdfAreaReportData, PdfDocumentData } from "./pdf-export.type.js";

const grid = {
  hLineWidth: () => 0.6, vLineWidth: () => 0.6,
  hLineColor: () => "#52525B", vLineColor: () => "#52525B",
  paddingLeft: () => 8, paddingRight: () => 8,
  paddingTop: () => 5, paddingBottom: () => 5,
};

function box(body: TableCell[][], widths: (string | number)[] = ["*"]): ContentTable {
  return { table: { widths, body }, layout: grid, margin: [0, 0, 0, 8] };
}

function field(label: string, value: string): Content {
  return { stack: [
    { text: label, fontSize: 7, color: "#52525B", margin: [0, 0, 0, 4] },
    { text: value, fontSize: 9 },
  ] };
}

function buildHeader(data: PdfDocumentData): Content[] {
  return [
    {
      columns: [
        { image: logo.dataUrl, width: 65, height: 65 },
        { width: "*", stack: [
          { text: "A R C H I S T U D I O", fontSize: 17, margin: [0, 3, 0, 3] },
          { text: "ARCHITECTURE STUDIO & CONSTRUCTION", fontSize: 7.5 },
          { text: "PERUM LARANGAN MEGA ASRI JL. BOLODEWO I / C-40\nCANDI - SIDOARJO", fontSize: 7, margin: [0, 12, 0, 0] },
        ] },
        { width: 122, table: { widths: ["*"], body: [[{
          text: "LAPORAN\nHARIAN", bold: true, fontSize: 15,
          alignment: "center", lineHeight: 1.3, margin: [0, 6, 0, 6],
        }]] }, layout: grid },
      ], columnGap: 10, margin: [0, 0, 0, 16],
    },
    box([
      [{ text: "Nama Proyek", color: "#52525B" }, { text: data.projectName, bold: true }],
      ["Lokasi", data.location], ["Klien", data.clientName],
    ], [88, "*"]),
    box([[
      field("KODE PROYEK", data.projectCode),
      field("TANGGAL LAPORAN", data.reportDate),
      field("WAKTU EXPORT (UTC)", data.generatedAt),
    ]], ["*", "*", "*"]),
  ];
}

function buildDetails(area: PdfAreaReportData): Content[] {
  if (!area.hasReport) return [box([[{ text: "Belum ada laporan harian pada tanggal ini.", italics: true }]])];
  const statusLabel = `${area.isLate ? "Terlambat (> 17:00 WIB)" : "Tepat Waktu"}${area.isRevised ? " · Direvisi" : ""}`;
  const metadata = box([[
    field("NOMOR LAPORAN", area.reportNumber ?? "-"),
    field("STATUS PENGIRIMAN", statusLabel),
  ]], ["*", 175]);
  if (area.reportType === "NO_WORK") return [metadata, box([
    [{ text: "HARI TANPA PEKERJAAN", bold: true, fillColor: "#F4F4F5" }],
    [field("ALASAN", area.noWorkReason ?? "-")],
  ])];
  return [metadata, box([[
    field("CUACA", area.weather ?? "-"), field("PEKERJA HADIR", `${area.workerCount ?? 0} orang`),
    field("LOKASI PEKERJAAN", area.locationText ?? "-"),
  ]], ["*", "*", "*"]), box([
    [field("PROGRES PEKERJAAN", area.progressText ?? "-")],
    [field("HAMBATAN / KENDALA", area.obstaclesText || "Tidak ada kendala")],
    [field("RENCANA BESOK", area.tomorrowPlanText ?? "-")],
  ])];
}

function buildPhotos(photos: PdfAreaReportData["photos"]): Content[] {
  if (!photos.length) return [];
  const body: TableCell[][] = [[{ text: "DOKUMENTASI LAPANGAN", bold: true, fillColor: "#F4F4F5" },
    { text: "CATATAN", bold: true, fillColor: "#F4F4F5" }]];
  photos.forEach((photo, index) => body.push([
    { stack: [
      photo.dataUrl ? { image: photo.dataUrl, fit: [285, 130], alignment: "center" }
        : { text: "Foto tidak tersedia", italics: true, margin: [0, 24, 0, 24] },
      { text: `Foto ${index + 1}`, fontSize: 7, color: "#52525B", margin: [0, 5, 0, 0] },
    ] },
    { text: photo.caption || "Foto dokumentasi", fontSize: 9 },
  ]));
  return [{ table: { widths: [295, "*"], headerRows: 1, dontBreakRows: true, body }, layout: grid, margin: [0, 0, 0, 8] }];
}

function buildSignature(area: PdfAreaReportData): Content[] {
  if (!area.hasReport) return [];
  return [box([[{
    unbreakable: true,
    stack: [
      { text: "Dibuat oleh Supervisor", fontSize: 8 },
      { text: "( Paraf Otomatis Sistem )", italics: true, fontSize: 8, margin: [0, 8, 0, 6] },
      { text: area.signedByName ?? "Supervisor Lapangan", bold: true },
      { text: area.signedByTitle ?? "Supervisor Lapangan", fontSize: 8 },
      { text: `Waktu Kirim (UTC): ${area.submittedAt?.slice(0, 16).replace("T", " ") ?? "-"}`, fontSize: 7, margin: [0, 4, 0, 0] },
    ], alignment: "center",
  }]])];
}

function buildArea(area: PdfAreaReportData, index: number): Content[] {
  return [
    { ...box([[{ text: `AREA ${area.areaCode}: ${area.areaName.toUpperCase()}`, bold: true, fillColor: "#E4E4E7" }]]),
      pageBreak: index > 0 ? "before" : undefined },
    ...buildDetails(area), ...buildPhotos(area.photos), ...buildSignature(area),
  ];
}

export function buildTemplateADefinition(data: PdfDocumentData): TDocumentDefinitions {
  return {
    pageSize: "A4", pageOrientation: "portrait", pageMargins: [35, 35, 35, 40],
    content: [...buildHeader(data), ...data.areas.flatMap(buildArea)],
    footer: (page, total) => ({
      columns: [
        { text: `${data.projectCode} | ${data.reportDate} | ArchiStudio`, width: "*" },
        { text: `Halaman ${page} dari ${total}`, alignment: "right", width: 100 },
      ], fontSize: 7, color: "#71717A", margin: [35, 12, 35, 0],
    }),
    defaultStyle: { font: "Roboto", fontSize: 9, color: "#18181B", lineHeight: 1.15 },
  };
}
