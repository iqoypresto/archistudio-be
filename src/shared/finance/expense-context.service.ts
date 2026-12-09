import { ResponseError } from "../../core/errors/response-error.util.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";
import { ExpenseContextRepository } from "./expense-context.repository.js";

export class ExpenseContextService {
  static async get(supervisorId: string, now = new Date()) {
    const [assignments, history] = await Promise.all([
      ExpenseContextRepository.active(supervisorId, parseDateOnlyUtc(toBusinessDateString(now))),
      ExpenseContextRepository.history(supervisorId),
    ]);
    if (assignments.length > 1) throw new ResponseError("CONFLICT", "Terdapat penugasan aktif ganda. Hubungi pengelola proyek.");
    const assignment = assignments[0];
    const active = assignment ? {
      area: { id: assignment.area.id, code: assignment.area.code, name: assignment.area.name },
      project: assignment.area.project, startsOn: assignment.startDate.toISOString().slice(0, 10),
      endsOn: assignment.endDate?.toISOString().slice(0, 10) ?? null,
    } : null;
    return { active, history: history.filter(item => item.area.id !== active?.area.id) };
  }

  static async resolve(supervisorId: string, expenseDate: string, expected?: { areaId?: string; projectId?: string }) {
    const today = toBusinessDateString(new Date());
    if (expenseDate > today) throw new ResponseError("REPORT_DATE_IN_FUTURE");
    const assignments = await ExpenseContextRepository.active(supervisorId, parseDateOnlyUtc(today));
    if (assignments.length > 1) throw new ResponseError("CONFLICT", "Terdapat penugasan aktif ganda. Hubungi pengelola proyek.");
    const active = assignments[0];
    if (!active || expenseDate < active.startDate.toISOString().slice(0, 10) ||
      (active.endDate && expenseDate > active.endDate.toISOString().slice(0, 10)) ||
      (expected?.areaId && expected.areaId !== active.area.id) ||
      (expected?.projectId && expected.projectId !== active.area.projectId)) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return { areaId: active.area.id, projectId: active.area.projectId };
  }
}
