import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { ReportService } from "../../../../shared/reporting/report.service.js";
import type { ListReportsQuery } from "../../../../shared/reporting/report.type.js";
import { SupervisorPreviewRepository } from "./supervisor-preview.repository.js";
export class ManagerSupervisorReader {
  static async list(query: ListReportsQuery, user: AuthenticatedUser) {
    if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN");
    const result = await ReportService.listReports(query, user);
    const previews = await SupervisorPreviewRepository.forReports(result.items.map(r => r.id), user.id);
    const map = new Map(previews.map(p => [p.id, p.preview]));
    return { ...result, items: result.items.map(item => ({ ...item, preview: map.get(item.id) ?? "" })) };
  }
}
