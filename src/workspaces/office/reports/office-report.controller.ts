import { attachmentDisposition } from "../../../core/http/content-disposition.js";
import type { Request, Response } from "express";
import { COMMON_MESSAGES } from "../../../core/http/message.constant.js";
import { ResponseHelper } from "../../../core/http/response.helper.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { validate } from "../../../core/http/validate.js";
import { SingleReportPdfService } from "../pdf-export/single-report-pdf.service.js";
import { OfficeReportService } from "./office-report.service.js";
import { OfficeReportValidation } from "./office-report.validation.js";

export class OfficeReportController {
  /** Daftar tunggal seluruh riwayat laporan harian Office (E2E-11). */
  static async list(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const query = validate(OfficeReportValidation.QUERY.list, req.query);
    const { items, meta } = await OfficeReportService.list(query, req.user);
    ResponseHelper.paginated(res, COMMON_MESSAGES.FETCHED, items, meta);
  }

  /** Alias kompatibilitas endpoint /archive lama (read-only, deprecated). */
  static async listArchiveLegacy(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    res.setHeader("Deprecation", "true");
    const query = validate(OfficeReportValidation.QUERY.list, req.query);
    const { items, meta } = await OfficeReportService.list(query, req.user);
    ResponseHelper.paginated(res, COMMON_MESSAGES.FETCHED, items, meta);
  }

  /** Detail satu laporan harian Office tanpa mutasi arsip. */
  static async detail(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { id } = validate(OfficeReportValidation.PARAMS.id, req.params);
    const result = await OfficeReportService.detail(id, req.user);
    ResponseHelper.ok(res, COMMON_MESSAGES.FETCHED, result);
  }

  /** Export PDF satu laporan harian Office berdasarkan reportId (E2E-12). */
  static async exportPdf(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { id } = validate(OfficeReportValidation.PARAMS.id, req.params);
    const file = await SingleReportPdfService.generateByReportId(id, req.user);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Disposition", attachmentDisposition(file.filename));
    res.setHeader("Content-Length", file.buffer.length);
    res.end(file.buffer);
  }
}
