import type { Request, Response } from "express";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { ResponseHelper } from "../../core/http/response.helper.js";
import { OwnerMaintenanceService } from "./owner-maintenance.service.js";

export class OwnerMaintenanceController {
  static async cleanup(req: Request, res: Response) {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    ResponseHelper.ok(res, "Pemeliharaan penyimpanan selesai.", await OwnerMaintenanceService.cleanup(req.user));
  }
}
