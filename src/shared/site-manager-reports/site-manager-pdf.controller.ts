import type { Request, Response } from "express";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { validate } from "../../core/http/validate.js";
import { SiteManagerReportValidation } from "./site-manager-report.validation.js";
import { SiteManagerPdfService } from "./site-manager-pdf.service.js";
export class SiteManagerPdfController {
  static async download(req: Request, res: Response) {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { reportId } = validate(SiteManagerReportValidation.PARAMS.reportId, req.params);
    const controller = new AbortController(); const abort = () => controller.abort();
    res.once("close", abort);
    try {
      const file = await SiteManagerPdfService.generate(req.user, reportId, controller.signal);
      if (res.destroyed) return;
      res.set({ "Content-Type": "application/pdf", "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="${file.filename}"`, "Content-Length": String(file.buffer.length) });
      res.end(file.buffer);
    } finally { res.off("close", abort); }
  }
}
