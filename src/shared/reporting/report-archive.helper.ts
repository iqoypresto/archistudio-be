import { toBusinessDateString } from "../../core/time/business-date.js";

/** BR-25: tanggal bisnis, bukan umur 24 jam atau cutoff 17:00. */
export function archiveTimestamp(reportDate: Date, now: Date): Date | null {
  return reportDate.toISOString().slice(0, 10) < toBusinessDateString(now) ? now : null;
}
