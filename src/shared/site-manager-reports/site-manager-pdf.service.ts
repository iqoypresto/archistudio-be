import { siteManagerReportText } from "./site-manager-report-text.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { renderPdf } from "../../core/pdf/pdf-renderer.js";
import { downloadDriveFileBuffer } from "../../core/storage/drive-file.adapter.js";
import { normalizeImage } from "../../core/storage/image-normalizer.js";
import { FileService } from "../files/file.service.js";
import { SiteManagerReportReadService } from "./site-manager-report-read.service.js";
import { siteManagerPdfDefinition } from "./site-manager-pdf.template.js";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export class SiteManagerPdfService {
  static async generate(user: AuthenticatedUser, reportId: string, requestSignal?: AbortSignal) {
    // Scope is enforced before downloading any photograph or starting PDF rendering.
    const report = await SiteManagerReportReadService.detail(user, reportId);
    if (report.photos.length > 20 || report.photos.some(p => p.storedFile.sizeBytes > MAX_PHOTO_BYTES)) throw new ResponseError("PDF_EXPORT_TOO_LARGE");
    const signal = AbortSignal.any([AbortSignal.timeout(45_000), ...(requestSignal ? [requestSignal] : [])]);
    const photos: { image: string; caption: string }[] = [];
    for (const photo of report.photos) {
      signal.throwIfAborted();
      const file = await FileService.authorizedMetadata(photo.storedFileId, user);
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimeType) || file.sizeBytes > MAX_PHOTO_BYTES) throw new ResponseError("PDF_PHOTO_UNAVAILABLE");
      const source = await downloadDriveFileBuffer(file.driveFileId, MAX_PHOTO_BYTES, signal);
      const jpeg = await normalizeImage(source, file.mimeType, true, signal);
      photos.push({ image: `data:image/jpeg;base64,${jpeg.toString("base64")}`, caption: photo.caption });
    }
    const buffer = await renderPdf(siteManagerPdfDefinition({ ...report, bodyText: siteManagerReportText(report.bodyBlocks) }, photos), signal);
    return { filename: `laporan-sm-${report.type === "WEEKLY" ? "rutin" : "mendesak"}-${report.id.replace(/[^a-zA-Z0-9-]/g, "")}.pdf`, buffer };
  }
}
