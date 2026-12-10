import type { Request, Response } from "express";
import { z } from "zod";
import { validate } from "../../../../core/http/validate.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ManagerHomeService } from "./manager-home.service.js";
function actor(req: Request) { if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED"); return req.user; }
export class ManagerHomeController {
  static async get(req: Request, res: Response) { ResponseHelper.ok(res, "Beranda SM.", await ManagerHomeService.get(actor(req))); }
  static async managed(req: Request, res: Response) {
    const q = validate(z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }), req.query);
    const result = await ManagerHomeService.list(actor(req), q);
    ResponseHelper.paginated(res, "Project kelolaan.", result.data, result.meta);
  }
  static async project(req: Request, res: Response) {
    const { id } = validate(z.object({ id: z.string().uuid() }), req.params);
    ResponseHelper.ok(res, "Ringkasan project.", await ManagerHomeService.project(actor(req), id));
  }
}
