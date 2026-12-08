import type { Request, Response } from "express";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { validate } from "../../../../core/http/validate.js";
import { DRAWING_MESSAGES } from "../../../../shared/projects/drawing.helper.js";
import { DrawingReadService as DrawingService } from "../../../../shared/projects/drawing-read.service.js";
import { DrawingValidation } from "../../../../shared/projects/drawing.validation.js";

export class FieldDrawingController {
static async listDrawings(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(DrawingValidation.PARAMS.projectId, req.params);
    const query = validate(DrawingValidation.QUERY.list, req.query);
    const drawings = await DrawingService.listDrawings(req.user, params.projectId, query);
    ResponseHelper.ok(res, DRAWING_MESSAGES.LIST_FETCHED, drawings);
  }
}
