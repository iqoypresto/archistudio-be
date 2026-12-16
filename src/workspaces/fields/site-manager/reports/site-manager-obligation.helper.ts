import { BUSINESS_TIMEZONE } from "../../../../core/time/business-date.js";
import { addDaysToDateString, isPastCutoff, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import { buildObligationDisplay, formatDeadlineLabel, formatPeriodRange } from "../../../../shared/site-manager-reports/site-manager-report-display.helper.js";

interface ObligationAssignment {
  startDate: Date;
  endDate: Date | null;
  area: { id: string; code: string; name: string;
    project: { id: string; code: string; name: string; startDate: Date; endDate: Date | null; completedAt?: Date | null; archivedAt?: Date | null };
    siteManagerReports: { id: string; routineWeekStart: Date | null; routineWeekEnd?: Date | null; submittedAt: Date }[] };
}

/** Kalender mingguan dihitung sekali dari assignment dan tanggal kirim yang dibaca berkelompok. */
export function weeklyObligations(rows: ObligationAssignment[], currentWeek: string, now: Date) {
  const obligations = rows.flatMap((row) => {
    const start = [row.startDate, row.area.project.startDate].map((date) => date.toISOString().slice(0, 10)).sort().at(-1)!;
    const day = parseDateOnlyUtc(start).getUTCDay();
    const firstSaturday = addDaysToDateString(start, (6 - day + 7) % 7);
    const end = [addDaysToDateString(currentWeek, 5), row.endDate?.toISOString().slice(0, 10),
      row.area.project.endDate?.toISOString().slice(0, 10),
      row.area.project.completedAt ? toBusinessDateString(row.area.project.completedAt) : null,
      row.area.project.archivedAt ? toBusinessDateString(row.area.project.archivedAt) : null].filter((value): value is string => Boolean(value)).sort()[0]!;
    const reports = new Map(row.area.siteManagerReports.map(item => [item.routineWeekStart?.toISOString().slice(0, 10), item]));
    const results = [];
    for (let saturday = firstSaturday; saturday <= end; saturday = addDaysToDateString(saturday, 7)) {
      const weekStart = addDaysToDateString(saturday, -5);
      const report = reports.get(weekStart);
      if (report && weekStart !== currentWeek) continue;
      const late = isPastCutoff(report?.submittedAt ?? now, saturday, BUSINESS_TIMEZONE, 18);
      const weekEnd = report?.routineWeekEnd ? report.routineWeekEnd.toISOString().slice(0, 10) : addDaysToDateString(weekStart, 6);
      const deadlineAt = `${saturday}T18:00:00.000+07:00`;
      const timeliness = late ? "LATE" : report ? "ON_TIME" : "DUE";
      const display = buildObligationDisplay(report?.id ?? null, timeliness);
      const { id, code, name, project } = row.area;
      results.push({ area: { id, code, name, project: { id: project.id, code: project.code, name: project.name } },
        weekStart, weekEnd, periodLabel: formatPeriodRange(weekStart, weekEnd),
        deadlineAt, deadlineLabel: formatDeadlineLabel(deadlineAt),
        status: report ? (late ? "LATE" : "SUBMITTED") : late ? "LATE" : "DUE",
        submissionState: report ? "SUBMITTED" : "MISSING", timeliness, ...display,
        canCreate: !report, blockedReason: report ? "Laporan sudah terkirim" : null,
        reportId: report?.id ?? null, submittedAt: report?.submittedAt.toISOString() ?? null });
    }
    return results;
  });
  return [...new Map(obligations.map(item => [`${item.area.id}:${item.weekStart}`, item])).values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart) || a.area.code.localeCompare(b.area.code));
}
