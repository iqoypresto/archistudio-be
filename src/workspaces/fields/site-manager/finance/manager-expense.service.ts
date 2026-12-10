import { ExpenseCategory } from "@prisma/client";
import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import { ManagerExpenseRepository } from "./manager-expense.repository.js";
function assertManager(user: AuthenticatedUser) { if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN"); }
export class ManagerExpenseService {
  static async context(user: AuthenticatedUser) {
    assertManager(user);
    const areas = await ManagerExpenseRepository.context(user.id, parseDateOnlyUtc(toBusinessDateString(new Date())));
    return { projects: [...new Map(areas.map(a => [a.projectId, { id: a.projectId, code: a.projectCode, name: a.projectName }])).values()],
      areas: areas.map(({ projectCode: _code, projectName: _name, ...a }) => a) };
  }
  static async summary(user: AuthenticatedUser, projectId: string, weekStart: string, areaId?: string, category?: ExpenseCategory) {
    assertManager(user);
    if (parseDateOnlyUtc(weekStart).getUTCDay() !== 1) throw new ResponseError("INVALID_WEEK_START");
    const weekEnd = addDaysToDateString(weekStart, 6);
    const context = await ManagerExpenseRepository.context(user.id, parseDateOnlyUtc(toBusinessDateString(new Date())));
    if (!context.some(a => a.projectId === projectId && (!areaId || a.id === areaId))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const rows = await ManagerExpenseRepository.aggregate({ managerId: user.id, projectId, areaId, category, dateFrom: parseDateOnlyUtc(weekStart), dateTo: parseDateOnlyUtc(weekEnd) });
    const total = rows.reduce((sum, r) => sum + r.amount, 0n);
    const categories = Object.values(ExpenseCategory).map(category => {
      const filtered = rows.filter(r => r.category === category);
      const amount = filtered.reduce((sum, r) => sum + r.amount, 0n);
      return { category, amount: amount.toString(), count: filtered.reduce((sum, r) => sum + Number(r.count), 0),
        percentage: total ? Number(amount * 10000n / total) / 100 : 0 };
    });
    const areas = [...new Set(rows.map(r => r.areaId))].map(id => {
      const matching = rows.filter(r => r.areaId === id); const area = matching[0]!;
      return { areaId: id, code: area.areaCode, name: area.areaName, amount: matching.reduce((sum, r) => sum + r.amount, 0n).toString(),
        transactionCount: matching.reduce((sum, r) => sum + Number(r.count), 0), proofPhotoCount: matching.reduce((sum, r) => sum + Number(r.photos), 0) };
    });
    return { projectId, weekStart, weekEnd, totalAmount: total.toString(), categories, areaBreakdown: areas,
      transactionCount: categories.reduce((sum, c) => sum + c.count, 0), proofPhotoCount: rows.reduce((sum, r) => sum + Number(r.photos), 0) };
  }
}
