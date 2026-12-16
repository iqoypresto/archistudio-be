import type { SiteManagerReportType } from "@prisma/client";
import { addDaysToDateString, BUSINESS_TIMEZONE, parseDateOnlyUtc } from "../../core/time/business-date.js";

const shortDateFmt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", timeZone: BUSINESS_TIMEZONE });
const singleDateFmt = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: BUSINESS_TIMEZONE });
const deadlineDayFmt = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "2-digit", month: "short", year: "numeric", timeZone: BUSINESS_TIMEZONE });
const timeFmt = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: BUSINESS_TIMEZONE });

function toUtcDate(value: Date | string): Date {
  return value instanceof Date ? value : parseDateOnlyUtc(value.slice(0, 10));
}

export function weekEndFromStart(weekStart: Date): Date {
  return parseDateOnlyUtc(addDaysToDateString(weekStart.toISOString().slice(0, 10), 6));
}

export function formatPeriodRange(startValue: Date | string, endValue: Date | string): string {
  const start = toUtcDate(startValue);
  const end = toUtcDate(endValue);
  const firstYear = start.getUTCFullYear() === end.getUTCFullYear() ? "" : ` ${start.getUTCFullYear()}`;
  return `${shortDateFmt.format(start)}${firstYear} – ${shortDateFmt.format(end)} ${end.getUTCFullYear()}`;
}

export function formatSingleDate(value: Date | string): string {
  return singleDateFmt.format(toUtcDate(value));
}

export function formatDeadlineLabel(deadlineAtIso: string): string {
  const date = new Date(deadlineAtIso);
  return `${deadlineDayFmt.format(date)} · ${timeFmt.format(date)} WIB`;
}

export function formatSubmittedAtLabel(submittedAt: Date | string): string {
  const date = submittedAt instanceof Date ? submittedAt : new Date(submittedAt);
  return `${singleDateFmt.format(date)} · ${timeFmt.format(date)} WIB`;
}

export function buildReportDisplay(report: {
  type: SiteManagerReportType;
  routineWeekStart: Date | null;
  routineWeekEnd?: Date | null;
  eventDate: Date | null;
  submittedAt: Date;
}, late: boolean) {
  const end = report.routineWeekEnd ?? (report.routineWeekStart ? weekEndFromStart(report.routineWeekStart) : null);
  const periodLabel = report.type === "WEEKLY"
    ? (report.routineWeekStart && end ? formatPeriodRange(report.routineWeekStart, end) : null)
    : (report.eventDate ? formatSingleDate(report.eventDate) : null);
  const typeLabel = report.type === "URGENT" ? "Laporan Mendesak" : "Laporan Rutin";
  const statusLabel = report.type === "URGENT" ? "Mendesak" : late ? "Terlambat" : "Tepat Waktu";
  const statusTone = report.type === "URGENT" ? ("urgent" as const) : late ? ("late" as const) : ("on-time" as const);
  return { periodLabel, submittedAtLabel: formatSubmittedAtLabel(report.submittedAt), typeLabel, statusLabel, statusTone };
}

export function buildObligationDisplay(reportId: string | null, timeliness: "DUE" | "LATE" | "ON_TIME") {
  if (reportId) {
    return { statusTone: "submitted" as const, statusLabel: timeliness === "LATE" ? "Terkirim terlambat" : "Terkirim tepat waktu", actionLabel: "Lihat Laporan" };
  }
  return timeliness === "LATE"
    ? { statusTone: "late" as const, statusLabel: "Terlambat - belum dikirim", actionLabel: "Buat Susulan" }
    : { statusTone: "due" as const, statusLabel: "Wajib dibuat", actionLabel: "Buat Laporan" };
}
