
import { Role } from "@prisma/client";
import { PaginationHelper } from "../../core/http/pagination.helper.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

import { ProjectRepository } from "./project.repository.js";
import type { GetProjectsQuery, ProjectDetail, ProjectAccessMeta } from "./project.type.js";

export class ProjectReadService {
static async assertCanAccessProject(
    actor: AuthenticatedUser,
    id: string,
    forbiddenMessage = "Anda hanya dapat mengakses project aktif yang ditugaskan kepada Anda.",
  ): Promise<ProjectAccessMeta> {
    if (actor.role === "SUPERVISOR" || actor.role === "SITE_MANAGER") {
      const allowed =
        actor.role === "SITE_MANAGER"
          ? await ProjectRepository.findAccessMeta(id, undefined, actor.id)
          : await ProjectRepository.findAccessMeta(id, actor.id);
      if (allowed) return allowed;
      const anyProject = await ProjectRepository.findAccessMeta(id);
      if (!anyProject) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
      throw new ResponseError("AREA_SCOPE_FORBIDDEN", forbiddenMessage);
    }

    const project = await ProjectRepository.findAccessMeta(id);
    if (!project) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    return project;
  }
static async getProjects(actor: AuthenticatedUser, query: GetProjectsQuery) {
    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const supervisorUserId = actor.role === "SUPERVISOR" ? actor.id : undefined;
    const siteManagerUserId = actor.role === "SITE_MANAGER" ? actor.id : undefined;

    const isOffice = actor.role === "OWNER" || actor.role === "ADMIN";
    const [[projects, total], statusCounts] = await Promise.all([
      ProjectRepository.findManyAndCount({
        skip,
        take,
        search: query.search,
        status: query.status,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        supervisorUserId,
        siteManagerUserId,
      }),
      isOffice ? ProjectRepository.countActiveByStatus() : Promise.resolve(undefined),
    ]);
    return {
      projects,
      meta: PaginationHelper.buildMeta(page, pageSize, total),
      ...(statusCounts ? { statusCounts } : {}),
    };
  }
static async getProjectById(actor: AuthenticatedUser, id: string): Promise<ProjectDetail> {
    const project = actor.role === "SITE_MANAGER"
      ? await ProjectRepository.findById(id, undefined, actor.id)
      : actor.role === "SUPERVISOR"
        ? await ProjectRepository.findById(id, actor.id)
        : await ProjectRepository.findById(id);
    if (project) {
      if (actor.role !== Role.OWNER && project._count && "documents" in project._count) {
        const sanitizedCount = { ...project._count };
        delete sanitizedCount.documents;
        return { ...project, _count: sanitizedCount };
      }
      return project;
    }
    if (actor.role === "SITE_MANAGER" || actor.role === "SUPERVISOR") {
      const anyProject = await ProjectRepository.findAccessMeta(id);
      if (anyProject) throw new ResponseError("AREA_SCOPE_FORBIDDEN", "Anda hanya dapat mengakses project aktif yang ditugaskan kepada Anda.");
    }
    throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
  }
}
