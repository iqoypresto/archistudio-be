import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { cachedPdf } from "../../../core/pdf/pdf-artifact.service.js";
import { renderPdf } from "../../../core/pdf/pdf-renderer.js";
import { OfficeReportRepository } from "../reports/office-report.repository.js";
import { toIsoDateOnly } from "../../../shared/reporting/report.helper.js";
import { buildTemplateADefinition } from "./pdf-export.template-a.js";
import type { PdfAreaReportData, PdfDocumentData } from "./pdf-export.type.js";
import { assertPdfPhotoBudget, mapPdfPhotos } from "./pdf-photo.helper.js";

export function sanitizeReportPdfFilename(reportNumber: string): string {
  const normalized = reportNumber
    .replaceAll("/", "-")
    .replace(/[^A-Za-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${normalized || "laporan-harian"}.pdf`;
}

export class SingleReportPdfService {
  /** Menghasilkan PDF khusus satu laporan harian Office berdasarkan reportId (E2E-12). */
  static async generateByReportId(
    reportId: string,
    actor: AuthenticatedUser,
  ): Promise<{ filename: string; buffer: Buffer }> {
    if (actor.role !== Role.OWNER && actor.role !== Role.ADMIN) {
      throw new ResponseError("FORBIDDEN");
    }
    const record = await OfficeReportRepository.findDetailById(reportId);
    if (!record) throw new ResponseError("RESOURCE_NOT_FOUND");

    return cachedPdf(record, sanitizeReportPdfFilename(record.reportNumber), async (signal) => {
    assertPdfPhotoBudget(record.photos.map((photo) => photo.storedFile));
    const photos = await mapPdfPhotos(record.photos, 2, signal);

    const areaData: PdfAreaReportData = {
      areaCode: record.area.code,
      areaName: record.area.name,
      hasReport: true,
      reportNumber: record.reportNumber,
      reportType: record.reportType,
      weather: record.weather,
      workerCount: record.workerCount,
      progressText: record.progressText,
      obstaclesText: record.obstaclesText,
      tomorrowPlanText: record.tomorrowPlanText,
      noWorkReason: record.noWorkReason,
      locationText: record.locationText,
      isLate: record.isLate,
      submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
      signedByName: record.signedByName,
      signedByTitle: record.signedByTitle,
      photos,
    };

    const docData: PdfDocumentData = {
      projectCode: record.area.project.code,
      projectName: record.area.project.name,
      location: record.area.project.location,
      clientName: record.area.project.clientName,
      reportDate: toIsoDateOnly(record.reportDate),
      generatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      areas: [areaData],
    };

    const docDef = buildTemplateADefinition(docData);
    return renderPdf(docDef, signal);
    });
  }
}
