import type { Request, Response } from "express";
import { AREA_MESSAGES } from "../../../../core/http/message.constant.js";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { validate } from "../../../../core/http/validate.js";
import { AreaReadService as AreaService } from "../../../../shared/projects/area-read.service.js";
import { AreaValidation } from "../../../../shared/projects/area.validation.js";


export class FieldAreaController {
static async getAreasByProject(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(AreaValidation.PARAMS.projectId, req.params);
    const areas = await AreaService.getAreasByProject(req.user, params.projectId);
    ResponseHelper.ok(res, AREA_MESSAGES.LIST_FETCHED, areas);
  }
}
