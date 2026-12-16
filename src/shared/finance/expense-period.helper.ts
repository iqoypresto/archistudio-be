import { ResponseError } from "../../core/errors/response-error.util.js";
import { addDaysToDateString, isValidDateOnly, parseDateOnlyUtc } from "../../core/time/business-date.js";

export type ExpensePeriod = "daily" | "weekly" | "monthly";

export interface ResolvedExpensePeriod {
  period: ExpensePeriod;
  anchorDate: string;
  dateFrom: string;
  dateTo: string;
}

/** Menghitung rentang tanggal kalender (YYYY-MM-DD) untuk periode harian, mingguan (Senin–Minggu UTC), atau bulanan. */
export function resolveExpensePeriodRange(period: ExpensePeriod, anchorDate: string): ResolvedExpensePeriod {
  if (!isValidDateOnly(anchorDate)) {
    throw new ResponseError("VALIDATION_ERROR");
  }
  if (period === "daily") {
    return { period, anchorDate, dateFrom: anchorDate, dateTo: anchorDate };
  }
  const parsed = parseDateOnlyUtc(anchorDate);
  if (period === "weekly") {
    const dayOfWeek = parsed.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const dateFrom = addDaysToDateString(anchorDate, diffToMonday);
    const dateTo = addDaysToDateString(dateFrom, 6);
    return { period, anchorDate, dateFrom, dateTo };
  }
  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth() + 1;
  const dateFrom = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
  const dateTo = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { period, anchorDate, dateFrom, dateTo };
}
