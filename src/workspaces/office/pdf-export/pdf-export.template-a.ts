import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import {
  ARCHI_PDF_DEFAULT_STYLE,
  ARCHI_PDF_PAGE_MARGINS,
  buildArchiDailyAreaBlocks,
  buildArchiFooter,
  buildArchiHeader,
  formatPdfWibDateTime,
} from "../../../core/pdf/archi-pdf-layout.js";
import type { PdfDocumentData } from "./pdf-export.type.js";

export function buildTemplateADefinition(data: PdfDocumentData): TDocumentDefinitions {
  const thirdCol = data.submittedAt !== undefined
    ? { label: "WAKTU KIRIM (WIB)", value: formatPdfWibDateTime(data.submittedAt) }
    : { label: "CAKUPAN", value: data.scopeLabel ?? `${data.areas.length} Area` };
  const header = buildArchiHeader({
    title: "LAPORAN\nHARIAN",
    projectName: data.projectName,
    location: data.location,
    clientName: data.clientName,
    metaColumns: [
      { label: "KODE PROYEK", value: data.projectCode },
      { label: "TANGGAL LAPORAN", value: data.reportDate },
      thirdCol,
    ],
  });
  return {
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: ARCHI_PDF_PAGE_MARGINS,
    content: [...header, ...data.areas.flatMap((area, index) => buildArchiDailyAreaBlocks(area, index > 0))],
    footer: buildArchiFooter(`${data.projectCode} | ${data.reportDate} | ArchiStudio`),
    defaultStyle: ARCHI_PDF_DEFAULT_STYLE,
  };
}
