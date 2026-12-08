import type { AuthenticatedUser } from "../../../core/security/express.js";
import type { GetArchiveQuery, ArchivedProjectItem } from "../../../shared/projects/project.type.js";
import { ProjectService } from "./project.service.js";
export class ProjectArchiveViewService {
  static async get(actor: AuthenticatedUser, query: GetArchiveQuery) {
    const all = await ProjectService.getArchivedProjects(actor, { search: query.search });
    const groups = new Map<number, ArchivedProjectItem[]>();
    const data = all.filter(p => (!query.year || p.archiveYear === query.year) &&
      (!query.archiveType || query.archiveType === "ALL" || p.archiveType === query.archiveType));
    for (const p of data) groups.set(p.archiveYear, [...(groups.get(p.archiveYear) ?? []), p]);
    const counts = new Map<number, number>();
    for (const p of all) counts.set(p.archiveYear, (counts.get(p.archiveYear) ?? 0) + 1);
    return { data, archiveView: {
      groups: [...groups.entries()].sort(([a], [b]) => b - a).map(([year, projects]) => ({ year, projects })),
      years: [...counts.entries()].sort(([a], [b]) => b - a).map(([year, count]) => ({ year, count })),
      total: all.length, completed: all.filter(p => p.archiveType === "COMPLETED").length,
      manual: all.filter(p => p.archiveType === "MANUAL").length,
    } };
  }
}
