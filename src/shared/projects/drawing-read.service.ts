
import type { AuthenticatedUser } from "../../core/security/express.js";


import { ProjectReadService as ProjectService } from "./project-read.service.js";

import { formatDrawingItem } from "./drawing.helper.js";
import { DrawingRepository } from "./drawing.repository.js";
import type { DrawingItem, ListDrawingsQuery } from "./drawing.type.js";

export class DrawingReadService {
static async listDrawings(
    actor: AuthenticatedUser,
    projectId: string,
    query: ListDrawingsQuery,
  ): Promise<DrawingItem[]> {
    await ProjectService.assertCanAccessProject(
      actor,
      projectId,
      "Anda hanya dapat melihat Drawing pada project yang ditugaskan kepada Anda.",
    );
    const includeArchived = actor.role === "OWNER" && Boolean(query.includeArchived);
    const records = await DrawingRepository.findManyByProject({
      projectId,
      includeArchived,
      search: query.search,
      archiveStatus: actor.role === "OWNER" ? query.archiveStatus : "ACTIVE",
    });
    return records.map(formatDrawingItem);
  }
}
