import { parseDateOnlyUtc } from "../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../core/security/express.js";

import { ProjectReadService as ProjectService } from "./project-read.service.js";



import { assertCommsRoleAccess, formatCommsEntry } from "./comms.helper.js";
import { CommsRepository } from "./comms.repository.js";
import type { CommsEntryItem, ListCommsQuery } from "./comms.type.js";

export class CommsReadService {
static async listEntries(
    actor: AuthenticatedUser,
    projectId: string,
    query: ListCommsQuery,
  ): Promise<CommsEntryItem[]> {
    assertCommsRoleAccess(actor);
    await ProjectService.assertCanAccessProject(
      actor,
      projectId,
      "Anda hanya dapat mengakses Comms pada project yang ditugaskan kepada Anda.",
    );

    const records = await CommsRepository.findManyByProject({
      projectId,
      dateFrom: query.dateFrom ? parseDateOnlyUtc(query.dateFrom) : undefined,
      dateTo: query.dateTo ? parseDateOnlyUtc(query.dateTo) : undefined,
      direction: query.direction,
      search: query.search,
      attachmentsOnly: query.attachmentsOnly,
    });
    return records.map(formatCommsEntry);
  }
}
