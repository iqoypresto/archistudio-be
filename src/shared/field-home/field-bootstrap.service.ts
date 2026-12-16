import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { FieldBootstrapRepository } from "./field-bootstrap.repository.js";
import type { FieldBootstrapResult } from "./field-bootstrap.type.js";

export class FieldBootstrapService {
  private static finance(areas: FieldBootstrapResult["areas"]) {
    const expenseAreas = areas.filter(item => item.area.project.status === "BERJALAN");
    return { expenseAreas, expenseProjects: [...new Map(expenseAreas.map(item =>
      [item.area.project.id, item.area.project])).values()] };
  }
  static async getForUser(userId: string, role: string): Promise<FieldBootstrapResult> {
    const today = toBusinessDateString(new Date(), BUSINESS_TIMEZONE);
    const asOf = parseDateOnlyUtc(today);
    if (role === "SUPERVISOR") {
      const assignments = await FieldBootstrapRepository.findSupervisorAreas(userId, asOf);
      const areas = assignments.map((item) => ({
        assignmentId: item.id, startsOn: item.startDate.toISOString().slice(0, 10),
        endsOn: item.endDate?.toISOString().slice(0, 10) ?? null, area: {
          id: item.area.id, code: item.area.code, name: item.area.name, project: item.area.project,
        },
      }));
      return { ...FieldBootstrapService.finance(areas), role, generatedAt: new Date().toISOString(), businessDate: today, areas };
    }
    if (role === "SITE_MANAGER") {
      const assignments = await FieldBootstrapRepository.findSiteManagerAreas(userId, asOf);
      const areas = assignments.map((item) => ({
        assignmentId: item.id, startsOn: item.startDate.toISOString().slice(0, 10),
        endsOn: item.endDate?.toISOString().slice(0, 10) ?? null, area: {
          id: item.area.id, code: item.area.code, name: item.area.name, project: item.area.project,
        },
      }));
      return { ...FieldBootstrapService.finance(areas), role, generatedAt: new Date().toISOString(), businessDate: today,
        areas: areas.map((area, index) => ({ ...area, supervisor: assignments[index]?.area.assignments[0]?.supervisor ?? null })) };
    }
    throw new ResponseError("FORBIDDEN");
  }
}
