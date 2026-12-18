import { namedFile, readableDate, sanitizeLabel } from "../../../shared/uploads/upload-file-name.helper.js";

export function reportPdfName(code: string, date: string, area?: string): string {
  return namedFile([code, area ? `Area ${area}` : "", "Laporan Harian", readableDate(date)], "pdf", "");
}
export function monthlyPdfName(code: string, month: string): string {
  return namedFile([code, "Rekap Laporan", readableDate(`${month}-01`).replace(/^1 /, "")], "pdf", "");
}
export function rangePdfName(code: string, from: string, to: string): string {
  return namedFile([code, "Laporan", `${readableDate(from)} s.d. ${readableDate(to)}`], "pdf", "");
}
export function legacyReportPdfName(reportNumber: string): string {
  return `${sanitizeLabel(`Laporan Harian - ${reportNumber}`, 150)}.pdf`;
}
