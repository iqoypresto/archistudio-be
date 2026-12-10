import type { Request, Response } from "express";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { validate } from "../../../../core/http/validate.js";
import { SiteManagerReportService } from "./site-manager-report.service.js";
import { SiteManagerReportValidation } from "../../../../shared/site-manager-reports/site-manager-report.validation.js";

function actor(req: Request) {
  if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
  return req.user;
}

export class SiteManagerReportController {
  static async obligations(req: Request, res: Response): Promise<void> {
    const result = await SiteManagerReportService.obligations(actor(req), validate(SiteManagerReportValidation.QUERY.obligations, req.query));
    ResponseHelper.ok(res, "Kewajiban laporan mingguan berhasil diambil.", result);
  }

  static async list(req: Request, res: Response): Promise<void> {
    const query = validate(SiteManagerReportValidation.QUERY.list, req.query);
    const result = await SiteManagerReportService.list(actor(req), query.page, query.pageSize, query);
    ResponseHelper.paginated(res, "Riwayat laporan Site Manager berhasil diambil.", result.data, result.meta);
  }

  static async createWeekly(req: Request, res: Response): Promise<void> {
    const body = validate(SiteManagerReportValidation.BODY.weekly, req.body);
    const result = await SiteManagerReportService.createWeekly(actor(req), body);
    ResponseHelper.created(res, "Laporan mingguan berhasil dikirim.", result);
  }

  static async createUrgent(req: Request, res: Response): Promise<void> {
    const body = validate(SiteManagerReportValidation.BODY.urgent, req.body);
    const result = await SiteManagerReportService.createUrgent(actor(req), body);
    ResponseHelper.created(res, "Laporan mendesak berhasil dikirim.", result);
  }

  static async detail(req: Request, res: Response): Promise<void> {
    const params = validate(SiteManagerReportValidation.PARAMS.reportId, req.params);
    const result = await SiteManagerReportService.detail(actor(req), params.reportId);
    ResponseHelper.ok(res, "Detail laporan Site Manager berhasil diambil.", result);
  }
}
