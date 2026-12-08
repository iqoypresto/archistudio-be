import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { ProjectRepository } from "./project.repository.js";


import { AreaRepository } from "./area.repository.js";
import type { AreaListItem } from "./area.type.js";

export class AreaReadService {
static async getAreasByProject(
    actor: AuthenticatedUser,
    projectId: string,
  ): Promise<AreaListItem[]> {
    const project = await ProjectRepository.findAccessMeta(projectId);
    if (!project) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    }
    const asOf = parseDateOnlyUtc(toBusinessDateString(new Date(), BUSINESS_TIMEZONE));

    if (actor.role === "SITE_MANAGER") {
      const ownAreas = await AreaRepository.findManyManagedBySiteManager(projectId, actor.id, asOf);
      if (ownAreas.length === 0) {
        throw new ResponseError("AREA_SCOPE_FORBIDDEN");
      }
      return ownAreas;
    }

    const supervisorUserId = actor.role === "SUPERVISOR" ? actor.id : undefined;
    const areas = await AreaRepository.findManyByProjectId(projectId, supervisorUserId, asOf);

    if (actor.role === "SUPERVISOR" && areas.length === 0) {
      throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    }
    return areas;
  }
}
