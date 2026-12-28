import { ResponseError } from "../../core/errors/response-error.util.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";
import { ExpenseContextRepository } from "./expense-context.repository.js";

export class ExpenseContextService {
  static async get(supervisorId: string, now = new Date()) {
    const today = parseDateOnlyUtc(toBusinessDateString(now));
    const [assignments, history, preparingAssignment] = await Promise.all([
      ExpenseContextRepository.active(supervisorId, today),
      ExpenseContextRepository.history(supervisorId),
      ExpenseContextRepository.preparing(supervisorId, today),
    ]);
    if (assignments.length > 1) throw new ResponseError("CONFLICT", "Terdapat penugasan aktif ganda. Hubungi pengelola proyek.");
    const assignment = assignments[0];
    const active = assignment ? {
      area: { id: assignment.area.id, code: assignment.area.code, name: assignment.area.name },
      project: assignment.area.project, startsOn: assignment.startDate.toISOString().slice(0, 10),
      endsOn: assignment.endDate?.toISOString().slice(0, 10) ?? null,
    } : null;
    const preparing = !active && preparingAssignment ? {
      area: { id: preparingAssignment.area.id, code: preparingAssignment.area.code, name: preparingAssignment.area.name },
      project: preparingAssignment.area.project,
    } : null;
    return { active, history: history.filter(item => item.area.id !== active?.area.id), preparing };
  }

  static async resolve(supervisorId: string, expenseDate: string, expected?: { areaId?: string; projectId?: string }) {
    const today = toBusinessDateString(new Date());
    if (expenseDate > today) throw new ResponseError("REPORT_DATE_IN_FUTURE");
    const todayDate = parseDateOnlyUtc(today);
    const assignments = await ExpenseContextRepository.active(supervisorId, todayDate);
    if (assignments.length > 1) throw new ResponseError("CONFLICT", "Terdapat penugasan aktif ganda. Hubungi pengelola proyek.");
    const active = assignments[0];
    if (!active) {
      const preparing = await ExpenseContextRepository.preparing(supervisorId, todayDate);
      if (preparing && (!expected?.areaId || expected.areaId === preparing.area.id) &&
        (!expected?.projectId || expected.projectId === preparing.area.project.id)) {
        throw new ResponseError("PROJECT_NOT_RUNNING");
      }
      throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    }
    if (expenseDate < active.startDate.toISOString().slice(0, 10) ||
      (active.endDate && expenseDate > active.endDate.toISOString().slice(0, 10)) ||
      (expected?.areaId && expected.areaId !== active.area.id) ||
      (expected?.projectId && expected.projectId !== active.area.projectId)) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return { areaId: active.area.id, projectId: active.area.projectId };
  }
}
