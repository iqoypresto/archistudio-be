import type { Request, Response } from "express";
import { ResponseHelper } from "../../../core/http/response.helper.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { validate } from "../../../core/http/validate.js";
import { SiteManagerReportReadService as SiteManagerReportService } from "../../../shared/site-manager-reports/site-manager-report-read.service.js";
import { SiteManagerReportValidation } from "../../../shared/site-manager-reports/site-manager-report.validation.js";
function actor(req: Request) {
  if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
  return req.user;
}
export class OfficeSmReportController {
  static async list(req: Request, res: Response): Promise<void> {
    const query = validate(SiteManagerReportValidation.QUERY.list, req.query);
    const result = await SiteManagerReportService.list(actor(req), query.page, query.pageSize, {
      projectId: query.projectId,
      areaId: query.areaId,
      type: query.type,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
    });
    ResponseHelper.paginated(res, "Riwayat laporan Site Manager berhasil diambil.", result.data, result.meta);
  }
static async detail(req: Request, res: Response): Promise<void> {
    const params = validate(SiteManagerReportValidation.PARAMS.reportId, req.params);
    const result = await SiteManagerReportService.detail(actor(req), params.reportId);
    ResponseHelper.ok(res, "Detail laporan Site Manager berhasil diambil.", result);
  }
}
