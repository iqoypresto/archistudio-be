import { Role } from "@prisma/client";
import { z } from "zod";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import { ExpensePeriodRepository } from "./expense-period.repository.js";

export const expensePeriodQuery = z.object({ projectId: z.string().uuid(), areaId: z.string().uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(12).default(12) });
export function monday(value: string) { return addDaysToDateString(value, -((parseDateOnlyUtc(value).getUTCDay() + 6) % 7)); }
export function periodWindow(first: string, today: string, month?: string) {
  const earliest = monday(first), current = monday(today);
  let start = earliest, end = current;
  if (month) {
    const monthStart = `${month}-01`;
    const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
    start = [start, addDaysToDateString(monthStart, (8 - parseDateOnlyUtc(monthStart).getUTCDay()) % 7)].sort().at(-1)!;
    end = [end, monday(last)].sort()[0]!;
  }
  return { earliest, current, end, total: start > end ? 0 : Math.floor((parseDateOnlyUtc(end).getTime() - parseDateOnlyUtc(start).getTime()) / 604800000) + 1 };
}
export class ExpensePeriodService {
  static async list(user: AuthenticatedUser, query: z.infer<typeof expensePeriodQuery>) {
    if (user.role !== Role.SUPERVISOR) throw new ResponseError("FORBIDDEN");
    const first = await ExpensePeriodRepository.firstDate(user.id, query.projectId, query.areaId);
    const today = toBusinessDateString(new Date());
    const window = periodWindow(first?.toISOString().slice(0, 10) ?? today, today, query.month);
    const totalItems = first ? window.total : 0;
    const skip = (query.page - 1) * query.pageSize;
    const weeks = Array.from({ length: Math.max(0, Math.min(query.pageSize, totalItems - skip)) }, (_, i) => addDaysToDateString(window.end, -(skip + i) * 7));
    const totals = weeks.length ? await ExpensePeriodRepository.totals(user.id, query.projectId, query.areaId, parseDateOnlyUtc(weeks.at(-1)!), parseDateOnlyUtc(addDaysToDateString(weeks[0]!, 6))) : [];
    const data = weeks.map(weekStart => ({ weekStart, weekEnd: addDaysToDateString(weekStart, 6), totalAmount: totals.filter(row => monday(row.expenseDate.toISOString().slice(0, 10)) === weekStart).reduce((sum, row) => sum + (row._sum.amount ?? 0n), 0n).toString() }));
    return { data, earliestWeek: first ? window.earliest : null, meta: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.ceil(totalItems / query.pageSize), hasNextPage: skip + query.pageSize < totalItems, hasPreviousPage: query.page > 1 } };
  }
}
