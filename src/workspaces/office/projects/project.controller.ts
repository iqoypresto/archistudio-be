import type { Request, Response } from "express";
import { PROJECT_MESSAGES } from "../../../core/http/message.constant.js";
import { ResponseHelper } from "../../../core/http/response.helper.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { validate } from "../../../core/http/validate.js";
import { ProjectService } from "./project.service.js";
import { ProjectValidation } from "../../../shared/projects/project.validation.js";
import { ProjectStorageService } from "../../../shared/projects/project-storage.service.js";

export class ProjectController {
  static async getStorageStatus(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(ProjectValidation.PARAMS.id, req.params);
    const status = await ProjectStorageService.status(req.user, params.id);
    ResponseHelper.ok(res, "Status penyiapan penyimpanan project.", status);
  }
  static async ensureStorage(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(ProjectValidation.PARAMS.id, req.params);
    const status = await ProjectStorageService.ensure(req.user, params.id);
    ResponseHelper.ok(res, "Progres penyiapan penyimpanan project.", status);
  }
  /** Mengambil daftar project berpaginasi lintas 3 status untuk Office (US-04, CR-06.9). */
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

  /** Mengambil detail project berdasarkan ID (US-04). */
  static async getProjectById(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(ProjectValidation.PARAMS.id, req.params);
    const project = await ProjectService.getProjectById(req.user, params.id);
    ResponseHelper.ok(res, PROJECT_MESSAGES.DETAIL_FETCHED, project);
  }

  /** Membuat master project baru (US-04, AC-04.1). */
  static async createProject(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const body = validate(ProjectValidation.BODY.create, req.body);
    const project = await ProjectService.createProject(req.user, body);
    ResponseHelper.created(res, PROJECT_MESSAGES.CREATED, project);
  }

  /** Memperbarui master project termasuk transisi status SELESAI / reopen oleh OWNER (US-04, CR-06.9). */
  static async updateProject(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const params = validate(ProjectValidation.PARAMS.id, req.params);
    const body = validate(ProjectValidation.BODY.update, req.body);
    const project = await ProjectService.updateProject(req.user, params.id, body);
    ResponseHelper.ok(res, PROJECT_MESSAGES.UPDATED, project);
  }
}
