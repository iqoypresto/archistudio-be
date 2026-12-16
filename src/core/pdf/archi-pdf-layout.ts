import type { Content, ContentTable, TableCell } from "pdfmake/interfaces.js";
import logo from "./archistudio-logo.json";
import { BUSINESS_TIMEZONE } from "../time/business-date.js";

export const ARCHI_PDF_PAGE_MARGINS: [number, number, number, number] = [35, 35, 35, 40];
export const ARCHI_PDF_DEFAULT_STYLE = { font: "Roboto", fontSize: 9, color: "#18181B", lineHeight: 1.15 };

const grid = {
  hLineWidth: () => 0.6, vLineWidth: () => 0.6,
  hLineColor: () => "#52525B", vLineColor: () => "#52525B",
  paddingLeft: () => 8, paddingRight: () => 8, paddingTop: () => 5, paddingBottom: () => 5,
};

const wibDateFmt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: BUSINESS_TIMEZONE });
const wibTimeFmt = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: BUSINESS_TIMEZONE });

export function formatPdfWibDateTime(value?: Date | string | null): string {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${wibDateFmt.format(date)} · ${wibTimeFmt.format(date).replace(".", ":")} WIB`;
}

export function pdfBox(body: TableCell[][], widths: (string | number)[] = ["*"]): ContentTable {
  return { table: { widths, body }, layout: grid, margin: [0, 0, 0, 8] };
}

export function pdfField(label: string, value: string): Content {
  return { stack: [{ text: label, fontSize: 7, color: "#52525B", margin: [0, 0, 0, 4] }, { text: value, fontSize: 9 }] };
}

export function buildArchiHeader(options: {
  title: string; projectName: string; location?: string | null; clientName?: string | null;
  metaColumns: Array<{ label: string; value: string }>;
}): Content[] {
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
          text: options.title, bold: true, fontSize: 14, alignment: "center", lineHeight: 1.3, margin: [0, 6, 0, 6],
        }]] }, layout: grid },
      ], columnGap: 10, margin: [0, 0, 0, 16],
    },
    pdfBox([
      [{ text: "Nama Proyek", color: "#52525B" }, { text: options.projectName, bold: true }],
      ["Lokasi", options.location || "-"], ["Klien", options.clientName || "-"],
    ], [88, "*"]),
    pdfBox([options.metaColumns.map((col) => pdfField(col.label, col.value))], options.metaColumns.map(() => "*")),
  ];
}

export function buildArchiPhotoTable(photos: Array<{ dataUrl?: string | null; caption?: string | null }>): Content[] {
  if (!photos.length) return [];
  const body: TableCell[][] = [[
    { text: "DOKUMENTASI LAPANGAN", bold: true, fillColor: "#F4F4F5" },
    { text: "CATATAN", bold: true, fillColor: "#F4F4F5" },
  ]];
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

export function buildArchiSignatureBox(options: {
  roleHeading: string; name: string; title: string; submittedAt?: Date | string | null;
}): Content {
  return pdfBox([[{
    unbreakable: true,
    stack: [
      { text: options.roleHeading, fontSize: 8 },
      { text: "( Paraf Otomatis Sistem )", italics: true, fontSize: 8, margin: [0, 8, 0, 6] },
      { text: options.name, bold: true },
      { text: options.title, fontSize: 8 },
      { text: `Waktu Kirim (WIB): ${formatPdfWibDateTime(options.submittedAt)}`, fontSize: 7, margin: [0, 4, 0, 0] },
    ], alignment: "center",
  }]]);
}

export function buildArchiFooter(leftText: string) {
  return (page: number, total: number) => ({
    columns: [
      { text: leftText, width: "*" },
      { text: `Halaman ${page} dari ${total}`, alignment: "right" as const, width: 100 },
    ], fontSize: 7, color: "#71717A", margin: [35, 12, 35, 0] as [number, number, number, number],
  });
}

export interface DailyPdfAreaInput {
  areaCode: string; areaName: string; hasReport: boolean; datePrefix?: string;
  reportNumber?: string | null; reportType?: string | null; weather?: string | null;
  workerCount?: number | null; progressText?: string | null; obstaclesText?: string | null;
  tomorrowPlanText?: string | null; noWorkReason?: string | null; isLate?: boolean;
  submittedAt?: Date | string | null; signedByName?: string | null; signedByTitle?: string | null;
  photos: Array<{ dataUrl?: string | null; caption?: string | null }>;
}

export function buildArchiDailyAreaBlocks(area: DailyPdfAreaInput, pageBreakBefore = false): Content[] {
  const heading = area.datePrefix
    ? `${area.datePrefix} · AREA ${area.areaCode}: ${area.areaName.toUpperCase()}`
    : `AREA ${area.areaCode}: ${area.areaName.toUpperCase()}`;
  const banner = { ...pdfBox([[{ text: heading, bold: true, fillColor: "#E4E4E7" }]]), pageBreak: pageBreakBefore ? ("before" as const) : undefined };
  if (!area.hasReport) return [banner, pdfBox([[{ text: "Belum lapor pada tanggal ini.", italics: true }]])];
  const statusLabel = area.isLate ? "Terlambat (> 17:00 WIB)" : "Tepat Waktu";
  const metadata = pdfBox([[pdfField("NOMOR LAPORAN", area.reportNumber ?? "-"), pdfField("STATUS PENGIRIMAN", statusLabel)]], ["*", 175]);
  const details: Content[] = area.reportType === "NO_WORK"
    ? [metadata, pdfBox([[{ text: "HARI TANPA PEKERJAAN", bold: true, fillColor: "#F4F4F5" }], [pdfField("ALASAN", area.noWorkReason ?? "-")]])]
    : [metadata, pdfBox([[pdfField("CUACA", area.weather ?? "-"), pdfField("PEKERJA HADIR", `${area.workerCount ?? 0} orang`)]], ["*", "*"]),
      pdfBox([[pdfField("PROGRES PEKERJAAN", area.progressText ?? "-")], [pdfField("HAMBATAN / KENDALA", area.obstaclesText || "Tidak ada kendala")], [pdfField("RENCANA BESOK", area.tomorrowPlanText ?? "-")]])];
  return [
    banner, ...details, ...buildArchiPhotoTable(area.photos),
    buildArchiSignatureBox({ roleHeading: "Dibuat oleh Supervisor", name: area.signedByName ?? "Supervisor Lapangan", title: area.signedByTitle ?? "Supervisor Lapangan", submittedAt: area.submittedAt }),
  ];
}
