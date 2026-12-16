import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import {
  ARCHI_PDF_DEFAULT_STYLE,
  ARCHI_PDF_PAGE_MARGINS,
  buildArchiFooter,
  buildArchiHeader,
  buildArchiPhotoTable,
  buildArchiSignatureBox,
  formatPdfWibDateTime,
  pdfBox,
  pdfField,
} from "../../core/pdf/archi-pdf-layout.js";
import { formatPeriodRange, formatSingleDate } from "./site-manager-report-display.helper.js";

interface ReportPdf {
  id: string; type: string; bodyText: string; submittedAt: Date;
  routineWeekStart: Date | null; routineWeekEnd?: Date | null; eventDate: Date | null;
  periodLabel?: string | null; statusLabel?: string;
  area: { code: string; name: string; project: { code: string; name: string; location?: string | null; clientName?: string | null } };
  author: { name: string; jobTitle?: string | null };
}

function resolvePeriodText(report: ReportPdf): string {
  if (report.periodLabel) return report.periodLabel;
  if (report.type === "WEEKLY" && report.routineWeekStart) {
    return report.routineWeekEnd
      ? formatPeriodRange(report.routineWeekStart, report.routineWeekEnd)
      : formatSingleDate(report.routineWeekStart);
  }
  return formatSingleDate(report.eventDate ?? report.submittedAt);
}

export function siteManagerPdfDefinition(
  report: ReportPdf,
  photos: { image: string; caption: string }[],
): TDocumentDefinitions {
  const isWeekly = report.type === "WEEKLY";
  const periodText = resolvePeriodText(report);
  const typeLabel = isWeekly ? "Laporan Rutin" : "Laporan Mendesak";
  const statusLabel = report.statusLabel ?? (isWeekly ? "Terkirim" : "Mendesak");
  const header = buildArchiHeader({
    title: isWeekly ? "LAPORAN\nRUTIN SM" : "LAPORAN\nMENDESAK SM",
    projectName: report.area.project.name,
    location: report.area.project.location,
    clientName: report.area.project.clientName,
    metaColumns: [
      { label: "KODE PROYEK", value: report.area.project.code },
      { label: isWeekly ? "PERIODE LAPORAN" : "TANGGAL KEJADIAN", value: periodText },
      { label: "WAKTU KIRIM (WIB)", value: formatPdfWibDateTime(report.submittedAt) },
    ],
  });
  const content = [
    ...header,
    pdfBox([[{ text: `AREA ${report.area.code}: ${report.area.name.toUpperCase()}`, bold: true, fillColor: "#E4E4E7" }]]),
    pdfBox([[pdfField("JENIS LAPORAN", typeLabel), pdfField("STATUS PENGIRIMAN", statusLabel)]], ["*", 175]),
    pdfBox([[{ stack: [
      { text: "ISI LAPORAN", fontSize: 7, color: "#52525B", margin: [0, 0, 0, 4] },
      { text: report.bodyText || "-", fontSize: 9, preserveLeadingSpaces: true },
    ] }]]),
    ...buildArchiPhotoTable(photos.map((photo) => ({ dataUrl: photo.image, caption: photo.caption }))),
    buildArchiSignatureBox({
      roleHeading: "Dibuat oleh Site Manager",
      name: report.author.name,
      title: report.author.jobTitle || "Site Manager",
      submittedAt: report.submittedAt,
    }),
  ];
  return {
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: ARCHI_PDF_PAGE_MARGINS,
    info: { title: `${typeLabel} - ${report.area.project.code}`, author: "ArchiStudio" },
    content,
    footer: buildArchiFooter(`${report.area.project.code} | ${periodText} | ArchiStudio`),
    defaultStyle: ARCHI_PDF_DEFAULT_STYLE,
  };
}
