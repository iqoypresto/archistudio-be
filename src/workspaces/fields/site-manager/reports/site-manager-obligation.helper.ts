import { BUSINESS_TIMEZONE } from "../../../../core/time/business-date.js";
import { addDaysToDateString, isPastCutoff, parseDateOnlyUtc } from "../../../../core/time/business-date.js";

interface ObligationAssignment {
  startDate: Date;
  endDate: Date | null;
  area: { id: string; code: string; name: string;
    project: { id: string; code: string; name: string; startDate: Date; endDate: Date | null };
    siteManagerReports: { id: string; routineWeekStart: Date | null; submittedAt: Date }[] };
}

/** Kalender mingguan dihitung sekali dari assignment dan tanggal kirim yang dibaca berkelompok. */
export function weeklyObligations(rows: ObligationAssignment[], currentWeek: string, now: Date) {
  return rows.flatMap((row) => {
    const start = [row.startDate, row.area.project.startDate].map((date) => date.toISOString().slice(0, 10)).sort().at(-1)!;
    const day = parseDateOnlyUtc(start).getUTCDay();
    const firstSaturday = addDaysToDateString(start, (6 - day + 7) % 7);
    const end = [addDaysToDateString(currentWeek, 5), row.endDate?.toISOString().slice(0, 10),
      row.area.project.endDate?.toISOString().slice(0, 10)].filter((value): value is string => Boolean(value)).sort()[0]!;
    const results = [];
    for (let saturday = firstSaturday; saturday <= end; saturday = addDaysToDateString(saturday, 7)) {
      const weekStart = addDaysToDateString(saturday, -5);
      const report = row.area.siteManagerReports.find((item) => item.routineWeekStart?.toISOString().slice(0, 10) === weekStart);
      if (report && weekStart !== currentWeek) continue;
      const late = isPastCutoff(report?.submittedAt ?? now, saturday, BUSINESS_TIMEZONE, 18);
      const { id, code, name, project } = row.area;
      results.push({ area: { id, code, name, project: { id: project.id, code: project.code, name: project.name } },
        weekStart, deadlineAt: `${saturday}T18:00:00.000+07:00`, status: report ? (late ? "LATE" : "SUBMITTED") : late ? "LATE" : "DUE",
        reportId: report?.id ?? null, submittedAt: report?.submittedAt.toISOString() ?? null });
    }
    return results;
  }).sort((a, b) => a.weekStart.localeCompare(b.weekStart) || a.area.code.localeCompare(b.area.code));
}
