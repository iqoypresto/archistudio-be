import { ExpenseCategory } from "@prisma/client";
import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import { ManagerExpenseRepository } from "./manager-expense.repository.js";
import { summarizeManagerExpenses } from "./manager-expense-summary.js";
function assertManager(user: AuthenticatedUser) { if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN"); }
function assertMonday(value: string) { if (parseDateOnlyUtc(value).getUTCDay() !== 1) throw new ResponseError("INVALID_WEEK_START"); }
export class ManagerExpenseService {
  static async context(user: AuthenticatedUser, weekStart?: string) {
    assertManager(user);
    if (weekStart) assertMonday(weekStart);
    const from = parseDateOnlyUtc(weekStart ?? toBusinessDateString(new Date()));
    const to = weekStart ? parseDateOnlyUtc(addDaysToDateString(weekStart, 6)) : undefined;
    const areas = await ManagerExpenseRepository.context(user.id, from, to);
    return { projects: [...new Map(areas.map(a => [a.projectId, { id: a.projectId, code: a.projectCode, name: a.projectName }])).values()],
      areas: areas.map(({ projectCode: _code, projectName: _name, ...a }) => a) };
  }
  static async summary(user: AuthenticatedUser, projectId: string, weekStart: string, areaId?: string, category?: ExpenseCategory) {
    assertManager(user); assertMonday(weekStart);
    const weekEnd = addDaysToDateString(weekStart, 6);
    const from = parseDateOnlyUtc(weekStart); const to = parseDateOnlyUtc(weekEnd);
    const context = await ManagerExpenseRepository.context(user.id, from, to);
    const areas = context.filter(a => a.projectId === projectId && (!areaId || a.id === areaId));
    if (!areas.length) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const rows = await ManagerExpenseRepository.aggregate({ managerId: user.id, projectId, areaId, category, dateFrom: from, dateTo: to });
    return { projectId, weekStart, weekEnd, ...summarizeManagerExpenses(rows, areas) };
  }
}
