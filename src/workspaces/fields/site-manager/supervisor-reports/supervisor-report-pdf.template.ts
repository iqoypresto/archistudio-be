import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import {
  ARCHI_PDF_DEFAULT_STYLE,
  ARCHI_PDF_PAGE_MARGINS,
  buildArchiDailyAreaBlocks,
  buildArchiFooter,
  buildArchiHeader,
  formatPdfWibDateTime,
} from "../../../../core/pdf/archi-pdf-layout.js";
import type { DailyReportDetail } from "../../../../shared/reporting/report.type.js";

export function supervisorReportPdfDefinition(
  report: DailyReportDetail,
  photos: { image: string; caption: string | null }[],
): TDocumentDefinitions {
  const header = buildArchiHeader({
    title: "LAPORAN\nHARIAN",
    projectName: report.project.name,
    location: report.project.location,
    clientName: report.project.clientName,
    metaColumns: [
      { label: "KODE PROYEK", value: report.project.code },
      { label: "TANGGAL LAPORAN", value: report.reportDate },
      { label: "WAKTU KIRIM (WIB)", value: formatPdfWibDateTime(report.submittedAt) },
    ],
  });
  const areaBlocks = buildArchiDailyAreaBlocks({
    areaCode: report.area.code,
    areaName: report.area.name,
    hasReport: true,
    reportNumber: report.reportNumber,
    reportType: report.reportType,
    weather: report.weather,
    workerCount: report.workerCount,
    progressText: report.progressText,
    obstaclesText: report.obstaclesText,
    tomorrowPlanText: report.tomorrowPlanText,
    noWorkReason: report.noWorkReason,
    isLate: report.isLate,
    submittedAt: report.submittedAt,
    signedByName: report.signedByName ?? report.supervisor.name,
    signedByTitle: report.signedByTitle ?? report.supervisor.jobTitle,
    photos: photos.map((photo) => ({ dataUrl: photo.image, caption: photo.caption })),
  });
  return {
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: ARCHI_PDF_PAGE_MARGINS,
    info: { title: report.reportNumber, author: "ArchiStudio" },
    content: [...header, ...areaBlocks],
    footer: buildArchiFooter(`${report.project.code} | ${report.reportDate} | ArchiStudio`),
    defaultStyle: ARCHI_PDF_DEFAULT_STYLE,
  };
}
