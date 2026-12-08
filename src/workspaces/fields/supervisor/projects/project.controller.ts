import type { Request, Response } from "express";
import { PROJECT_MESSAGES } from "../../../../core/http/message.constant.js";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { validate } from "../../../../core/http/validate.js";

import { ProjectReadService as ProjectService } from "../../../../shared/projects/project-read.service.js";
import { ProjectValidation } from "../../../../shared/projects/project.validation.js";

export class SupervisorProjectController {
static async getProjects(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const query = validate(ProjectValidation.QUERY.getProjects, req.query);
    const result = await ProjectService.getProjects(req.user, query);
    ResponseHelper.paginated(
      res,
      PROJECT_MESSAGES.LIST_FETCHED,
      result.projects,
      result.meta,
      result.statusCounts ? { statusCounts: result.statusCounts } : undefined,
    );
  }
static async getProjectById(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(ProjectValidation.PARAMS.id, req.params);
    const project = await ProjectService.getProjectById(req.user, params.id);
    ResponseHelper.ok(res, PROJECT_MESSAGES.DETAIL_FETCHED, project);
  }
}
