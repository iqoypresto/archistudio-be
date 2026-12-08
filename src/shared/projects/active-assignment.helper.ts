import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";

/** Batas tanggal penugasan aktif selalu memakai kalender WIB. */
export function activeAssignmentDates(now = new Date()) {
  const today = parseDateOnlyUtc(toBusinessDateString(now));
  return { startDate: { lte: today }, OR: [{ endDate: null }, { endDate: { gte: today } }] };
}
