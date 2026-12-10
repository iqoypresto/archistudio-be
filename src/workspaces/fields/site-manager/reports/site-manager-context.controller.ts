import type { Request, Response } from "express";
import { validate } from "../../../../core/http/validate.js";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { ManagerContextService } from "./site-manager-context.service.js";
import { managerContextSchema, managerSessionSchema, managerSessionParams } from "./site-manager-context.validation.js";
function actor(req: Request) { if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED"); return req.user; }
export class ManagerContextController {
  static async form(req: Request, res: Response) {
    ResponseHelper.ok(res, "Konteks laporan.", await ManagerContextService.form(actor(req), validate(managerContextSchema, req.query)));
  }
  static async initialize(req: Request, res: Response) {
    ResponseHelper.created(res, "Sesi laporan siap.", await ManagerContextService.initialize(actor(req), validate(managerSessionSchema, req.body)));
  }
  static async status(req: Request, res: Response) {
    const { sessionId } = validate(managerSessionParams, req.params);
    ResponseHelper.ok(res, "Status laporan.", await ManagerContextService.status(actor(req), sessionId));
  }
  static async cancel(req: Request, res: Response) {
    const { sessionId } = validate(managerSessionParams, req.params);
    ResponseHelper.ok(res, "Sesi dibatalkan.", await ManagerContextService.cancel(actor(req), sessionId));
  }
}
