import type { TableCell, TDocumentDefinitions } from "pdfmake/interfaces.js";
import {
  ARCHI_PDF_DEFAULT_STYLE,
  ARCHI_PDF_PAGE_MARGINS,
  buildArchiDailyAreaBlocks,
  buildArchiFooter,
  buildArchiHeader,
  pdfBox,
} from "../../../core/pdf/archi-pdf-layout.js";

export interface MonthlyAreaMetrics {
  areaCode: string; areaName: string; requiredDays: number;
  onTime: number; late: number; missing: number;
}

export interface PeriodReportItem {
  date: string; areaCode: string; areaName: string; reportNumber?: string;
  isLate?: boolean; reportType?: string; weather?: string | null; workerCount?: number | null;
  progressText?: string | null; obstaclesText?: string | null; tomorrowPlanText?: string | null;
  noWorkReason?: string | null; submittedAt?: string | null; signedByName?: string | null;
  photos?: { dataUrl: string | null; caption: string | null }[]; signedByTitle?: string | null;
}

interface PeriodProjectInfo {
  code: string; name: string; location?: string | null; clientName?: string | null;
}

export function monthlyReportDefinition(
  project: PeriodProjectInfo,
  month: string,
  areas: MonthlyAreaMetrics[],
): TDocumentDefinitions {
  const header = buildArchiHeader({
    title: "REKAP\nBULANAN",
    projectName: project.name,
    location: project.location,
    clientName: project.clientName,
    metaColumns: [
      { label: "KODE PROYEK", value: project.code },
      { label: "PERIODE BULAN", value: month },
      { label: "CAKUPAN", value: `${areas.length} Area` },
    ],
  });
  const body: TableCell[][] = [
    ["Kode Area", "Nama Area", "Hari Wajib Lapor", "Tepat Waktu", "Terlambat", "Belum Lapor"].map(
      (label) => ({ text: label, bold: true, fillColor: "#F4F4F5" }),
    ),
    ...areas.map((area) => [
      area.areaCode, area.areaName,
      { text: String(area.requiredDays), alignment: "right" as const },
      { text: String(area.onTime), alignment: "right" as const },
      { text: String(area.late), alignment: "right" as const },
      { text: String(area.missing), alignment: "right" as const },
    ]),
  ];
  return {
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: ARCHI_PDF_PAGE_MARGINS,
    content: [...header, pdfBox(body, [62, "*", 80, 68, 62, 68])],
    footer: buildArchiFooter(`${project.code} | ${month} | ArchiStudio`),
    defaultStyle: ARCHI_PDF_DEFAULT_STYLE,
  };
}

export function rangeReportDefinition(
  project: PeriodProjectInfo,
  fromDate: string,
  toDate: string,
  reports: PeriodReportItem[],
): TDocumentDefinitions {
  const rangeLabel = `${fromDate} – ${toDate}`;
  const header = buildArchiHeader({
    title: "LAPORAN\nRENTANG",
    projectName: project.name,
    location: project.location,
    clientName: project.clientName,
    metaColumns: [
      { label: "KODE PROYEK", value: project.code },
      { label: "RENTANG TANGGAL", value: rangeLabel },
      { label: "CAKUPAN", value: `${reports.length} Entri` },
    ],
  });
  const blocks = reports.flatMap((item, index) => buildArchiDailyAreaBlocks({
    areaCode: item.areaCode,
    areaName: item.areaName,
    datePrefix: item.date,
    hasReport: Boolean(item.reportNumber),
    reportNumber: item.reportNumber,
    reportType: item.reportType,
    weather: item.weather,
    workerCount: item.workerCount,
    progressText: item.progressText,
    obstaclesText: item.obstaclesText,
    tomorrowPlanText: item.tomorrowPlanText,
    noWorkReason: item.noWorkReason,
    isLate: item.isLate,
    submittedAt: item.submittedAt,
    signedByName: item.signedByName,
    signedByTitle: item.signedByTitle,
    photos: item.photos ?? [],
  }, index > 0));
  return {
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: ARCHI_PDF_PAGE_MARGINS,
    content: [...header, ...blocks],
    footer: buildArchiFooter(`${project.code} | ${rangeLabel} | ArchiStudio`),
    defaultStyle: ARCHI_PDF_DEFAULT_STYLE,
  };
}
