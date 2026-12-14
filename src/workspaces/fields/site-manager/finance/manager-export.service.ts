import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import { ManagerExpenseRepository } from "./manager-expense.repository.js";
import { buildManagerExpenseWorkbook } from "./export/manager-expense-workbook.js";
import type { ExpenseCategory } from "@prisma/client";
export class ManagerExportService {
  static async export(user: AuthenticatedUser, query: { projectId: string; weekStart: string; areaId?: string; category?: ExpenseCategory }) {
    if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN");
    if (parseDateOnlyUtc(query.weekStart).getUTCDay() !== 1) throw new ResponseError("INVALID_WEEK_START");
    const weekEnd = addDaysToDateString(query.weekStart, 6); const generatedDate = toBusinessDateString(new Date());
    const context = await ManagerExpenseRepository.context(user.id, parseDateOnlyUtc(query.weekStart), parseDateOnlyUtc(weekEnd));
    const project = context.find(a => a.projectId === query.projectId);
    if (!project || (query.areaId && !context.some(a => a.projectId === query.projectId && a.id === query.areaId))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const rows = await ManagerExpenseRepository.snapshot({ ...query, managerId: user.id, dateFrom: parseDateOnlyUtc(query.weekStart), dateTo: parseDateOnlyUtc(weekEnd) });
    if (rows.length > 5000) throw new ResponseError("EXPENSE_EXPORT_TOO_LARGE");
    return buildManagerExpenseWorkbook(rows, { ...query, weekEnd, generatedDate, projectCode: project.projectCode,
      projectName: project.projectName, managerName: user.name, areas: context.filter(a => a.projectId === query.projectId) });
  }
}
