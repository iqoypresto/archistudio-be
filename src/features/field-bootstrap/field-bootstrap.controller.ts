import type { Request, Response } from "express";
import { ResponseHelper } from "../../helpers/response.helper.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { FieldBootstrapService } from "./field-bootstrap.service.js";

export class FieldBootstrapController {
  static async get(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const result = await FieldBootstrapService.getForUser(req.user.id, req.user.role);
    ResponseHelper.ok(res, "Data lapangan berhasil diambil.", result);
  }
}
