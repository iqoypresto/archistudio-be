import type { Request, Response } from "express";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { validate } from "../../../../core/http/validate.js";
import { COMMS_MESSAGES } from "../../../../shared/projects/comms.helper.js";
import { CommsReadService as CommsService } from "../../../../shared/projects/comms-read.service.js";
import { CommsValidation } from "../../../../shared/projects/comms.validation.js";

export class FieldCommsController {
static async listEntries(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(CommsValidation.PARAMS.projectId, req.params);
    const query = validate(CommsValidation.QUERY.list, req.query);
    const entries = await CommsService.listEntries(req.user, params.projectId, query);
    ResponseHelper.ok(res, COMMS_MESSAGES.LIST_FETCHED, entries);
  }
}
