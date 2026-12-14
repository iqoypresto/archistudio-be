import type { Request, Response } from "express";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { validate } from "../../../../core/http/validate.js";
import { ReportValidation } from "../../../../shared/reporting/report.validation.js";
import { SupervisorReportPdfService } from "./supervisor-report-pdf.service.js";

export class SupervisorReportPdfController {
  static async download(req: Request, res: Response) {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { id } = validate(ReportValidation.PARAMS.id, req.params);
    const controller = new AbortController();
    const abort = () => controller.abort();
    res.once("close", abort);
    try {
      const file = await SupervisorReportPdfService.generate(req.user, id, controller.signal);
      if (res.destroyed) return;
      res.set({ "Content-Type": "application/pdf", "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="${file.filename}"`, "Content-Length": String(file.buffer.length) });
      res.end(file.buffer);
    } finally { res.off("close", abort); }
  }
}
