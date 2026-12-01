import { parseDateOnlyUtc, toBusinessDateString } from "../../helpers/date.helper.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { FieldBootstrapRepository } from "./field-bootstrap.repository.js";
import type { FieldBootstrapResult } from "./field-bootstrap.type.js";

export class FieldBootstrapService {
  static async getForUser(userId: string, role: string): Promise<FieldBootstrapResult> {
    const today = toBusinessDateString(new Date(), "Asia/Jakarta");
    const asOf = parseDateOnlyUtc(today);
    if (role === "SUPERVISOR") {
      const assignments = await FieldBootstrapRepository.findSupervisorAreas(userId, asOf);
      return { role, generatedAt: new Date().toISOString(), areas: assignments.map((item) => ({
        assignmentId: item.id, startsOn: item.startDate.toISOString().slice(0, 10),
        endsOn: item.endDate?.toISOString().slice(0, 10) ?? null, area: item.area,
      })) };
    }
    if (role === "SITE_MANAGER") {
      const assignments = await FieldBootstrapRepository.findSiteManagerAreas(userId, asOf);
      return { role, generatedAt: new Date().toISOString(), areas: assignments.map((item) => ({
        assignmentId: item.id, startsOn: item.startDate.toISOString().slice(0, 10),
        endsOn: item.endDate?.toISOString().slice(0, 10) ?? null, area: item.area,
        supervisor: item.area.assignments[0]?.supervisor ?? null,
      })) };
    }
    throw new ResponseError("FORBIDDEN");
  }
}
