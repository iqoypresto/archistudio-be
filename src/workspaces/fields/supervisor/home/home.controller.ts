import type { Request, Response } from "express";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { SupervisorHomeService } from "./home.service.js";

export class SupervisorHomeController {
  static async get(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    ResponseHelper.ok(res, "Beranda Supervisor berhasil diambil.", await SupervisorHomeService.get(req.user.id));
  }
}
