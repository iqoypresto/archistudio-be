import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { renderPdf } from "../../../../core/pdf/pdf-renderer.js";
import { cachedPdf } from "../../../../core/pdf/pdf-artifact.service.js";
import { downloadDriveFileBuffer } from "../../../../core/storage/drive-file.adapter.js";
import { normalizeImage } from "../../../../core/storage/image-normalizer.js";
import { ReportService } from "../../../../shared/reporting/report.service.js";
import { FileService } from "../../../../shared/files/file.service.js";
import { supervisorReportPdfDefinition } from "./supervisor-report-pdf.template.js";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export class SupervisorReportPdfService {
  static async generate(user: AuthenticatedUser, reportId: string, requestSignal: AbortSignal) {
    // Apply the same historical assignment scope as the SM detail view before reading files.
    const report = await ReportService.getReportById(reportId, user);
    if (report.photos.length > 20 || report.photos.some(photo => photo.fileSizeBytes > MAX_PHOTO_BYTES)
      || report.photos.reduce((total, photo) => total + photo.fileSizeBytes, 0) > 40 * 1024 * 1024) throw new ResponseError("PDF_EXPORT_TOO_LARGE");
    const filename = `laporan-spv-${report.id.replace(/[^a-zA-Z0-9-]/g, "")}.pdf`;
    return cachedPdf({ report, template: "sm-supervisor-report-v1" }, filename, async cacheSignal => {
    const signal = AbortSignal.any([requestSignal, cacheSignal]);
    const photos: { image: string; caption: string | null }[] = [];
    for (const photo of report.photos) {
      signal.throwIfAborted();
      const file = await FileService.authorizedMetadata(photo.storedFileId, user);
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimeType) || file.sizeBytes > MAX_PHOTO_BYTES) throw new ResponseError("PDF_PHOTO_UNAVAILABLE");
      const source = await downloadDriveFileBuffer(file.driveFileId, MAX_PHOTO_BYTES, signal);
      const jpeg = await normalizeImage(source, file.mimeType, true, signal);
      photos.push({ image: `data:image/jpeg;base64,${jpeg.toString("base64")}`, caption: photo.caption });
    }
    return renderPdf(supervisorReportPdfDefinition(report, photos), signal);
    });
  }
}
