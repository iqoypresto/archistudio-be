import type { Content, TDocumentDefinitions } from "pdfmake/interfaces.js";
interface ReportPdf { id: string; type: string; bodyText: string; submittedAt: Date; routineWeekStart: Date | null; eventDate: Date | null;
  area: { code: string; name: string; project: { code: string; name: string } }; author: { name: string }; }
export function siteManagerPdfDefinition(report: ReportPdf, photos: { image: string; caption: string }[]): TDocumentDefinitions {
  const format = (date: Date) => new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" }).format(date);
  const type = report.type === "WEEKLY" ? "Laporan Rutin Site Manager" : "Laporan Mendesak Site Manager";
  const date = report.routineWeekStart ?? report.eventDate ?? report.submittedAt;
  const content: Content[] = [
    { text: "ArchiStudio", fontSize: 12, bold: true, margin: [0, 0, 0, 8] },
    { text: type, fontSize: 19, bold: true, margin: [0, 0, 0, 16] },
    { text: `${report.area.project.code} — ${report.area.project.name}`, bold: true },
    { text: `${report.area.code} — ${report.area.name}`, margin: [0, 4, 0, 4] },
    { text: `${report.type === "WEEKLY" ? "Minggu mulai" : report.eventDate ? "Tanggal kejadian" : "Tanggal kirim"}: ${format(date)}` },
    { text: `Site Manager: ${report.author.name}`, margin: [0, 4, 0, 4] },
    { text: `Tanggal kirim: ${format(report.submittedAt)}`, margin: [0, 0, 0, 18] },
    { text: "Isi Laporan", bold: true, fontSize: 13, margin: [0, 0, 0, 8] },
    { text: report.bodyText, preserveLeadingSpaces: true, margin: [0, 0, 0, 18] },
    { text: `Foto Dokumentasi (${photos.length})`, bold: true, fontSize: 13, margin: [0, 0, 0, 12] },
    ...photos.map((photo): Content => ({ unbreakable: true, stack: [
      { image: photo.image, fit: [475, 270], alignment: "center" },
      { text: photo.caption, margin: [0, 8, 0, 18], fontSize: 10 },
    ] })),
  ];
  return { pageSize: "A4", pageMargins: [40, 40, 40, 40], info: { title: type, author: "ArchiStudio" },
    defaultStyle: { font: "Roboto", fontSize: 11, lineHeight: 1.25 }, content,
    footer: (page, total) => ({ columns: [{ text: "ArchiStudio · Site Manager" }, { text: `Halaman ${page} dari ${total}`, alignment: "right" }], margin: [40, 0, 40, 0], fontSize: 9 }) };
}
