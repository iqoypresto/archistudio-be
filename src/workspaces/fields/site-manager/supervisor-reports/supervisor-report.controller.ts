import type { Request, Response } from "express";
import { COMMON_MESSAGES } from "../../../../core/http/message.constant.js";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { validate } from "../../../../core/http/validate.js";

import { ReportService } from "../../../../shared/reporting/report.service.js";





import { ReportValidation } from "../../../../shared/reporting/report.validation.js";

import { ManagerSupervisorReader } from "./supervisor-reader.service.js";
export class SupervisorReportReaderController {
static async listReports(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const query = validate(ReportValidation.QUERY.list, req.query);
    const { items, meta, tabCounts } = await ManagerSupervisorReader.list(query, req.user);
    ResponseHelper.paginated(res, COMMON_MESSAGES.FETCHED, items, meta, tabCounts ? { tabCounts } : undefined);
  }
static async getReportById(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { id } = validate(ReportValidation.PARAMS.id, req.params);
    const result = await ReportService.getReportById(id, req.user);
    ResponseHelper.ok(res, COMMON_MESSAGES.FETCHED, result);
  }
}
