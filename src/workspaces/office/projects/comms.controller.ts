import type { Request, Response } from "express";
import { ResponseHelper } from "../../../core/http/response.helper.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { validate } from "../../../core/http/validate.js";
import { COMMS_MESSAGES } from "../../../shared/projects/comms.helper.js";
import { CommsService } from "./comms.service.js";
import { CommsValidation } from "../../../shared/projects/comms.validation.js";

export class CommsController {
  /** Mengambil daftar catatan Comms dalam project (US-20, BR-35). */
  static async listEntries(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(CommsValidation.PARAMS.projectId, req.params);
    const query = validate(CommsValidation.QUERY.list, req.query);
    const entries = await CommsService.listEntries(req.user, params.projectId, query);
    ResponseHelper.ok(res, COMMS_MESSAGES.LIST_FETCHED, entries);
  }

  /** Membuat catatan Comms baru oleh OWNER atau ADMIN. */
  static async createEntry(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(CommsValidation.PARAMS.projectId, req.params);
    const body = validate(CommsValidation.BODY.create, req.body);
    const entry = await CommsService.createEntry(req.user, params.projectId, body);
    ResponseHelper.created(res, COMMS_MESSAGES.CREATED, entry);
  }

  /** Memperbarui catatan Comms oleh OWNER atau ADMIN. */
  static async updateEntry(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(CommsValidation.PARAMS.commsId, req.params);
    const body = validate(CommsValidation.BODY.update, req.body);
    const entry = await CommsService.updateEntry(req.user, params.id, body);
    ResponseHelper.ok(res, COMMS_MESSAGES.UPDATED, entry);
  }
}
