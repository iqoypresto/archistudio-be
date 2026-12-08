import type { DashboardAreaStatusItem, DashboardKpiMetrics, DashboardStatusFilter, SupervisorLatenessItem } from "./dashboard.type.js";
const priority = { BELUM_LAPOR: 1, TERLAMBAT: 2, BELUM_DITUGASKAN: 3, TERKIRIM: 4, LIBUR_RUTIN: 5, DI_LUAR_JADWAL: 6 };
export function selectDashboardAreas(items: DashboardAreaStatusItem[], status: DashboardStatusFilter, search = "") {
  const q = search.trim().toLowerCase();
  return items.filter(a => (status !== "UNREPORTED" || a.status === "BELUM_LAPOR") &&
    (status !== "LATE" || a.status === "TERLAMBAT") && (!q ||
    `${a.areaCode} ${a.areaName} ${a.projectCode} ${a.projectName} ${a.supervisor?.name ?? ""}`.toLowerCase().includes(q)))
    .sort((a, b) => priority[a.status] - priority[b.status] || a.areaName.localeCompare(b.areaName));
}
export function dashboardMetrics(totalProjects: number, items: DashboardAreaStatusItem[]): DashboardKpiMetrics {
  const count = (status: DashboardAreaStatusItem["status"]) => items.filter(a => a.status === status).length;
  const onTimeCount = count("TERKIRIM"), lateReports = count("TERLAMBAT"), unreportedCount = count("BELUM_LAPOR");
  const requiredToday = onTimeCount + lateReports + unreportedCount;
  return { totalProjects, activeAreas: items.length, reportsSubmittedToday: onTimeCount + lateReports, lateReports,
    onTimeCount, unreportedCount, holidayCount: count("LIBUR_RUTIN"), unassignedCount: count("BELUM_DITUGASKAN"),
    requiredToday, progressPct: requiredToday ? Math.round((onTimeCount + lateReports) / requiredToday * 100) : 0 };
}
export function selectLateness(items: SupervisorLatenessItem[], tier = "ALL") {
  return items.map(item => ({ ...item, disciplineTier: item.onTimePercentage >= 80 ? "GOOD" as const :
    item.onTimePercentage >= 60 ? "FAIR" as const : "LOW" as const }))
    .filter(item => tier === "ALL" || item.disciplineTier === tier)
    .sort((a, b) => a.onTimePercentage - b.onTimePercentage || a.supervisorName.localeCompare(b.supervisorName));
}

export function latenessSummary(items: SupervisorLatenessItem[]) {
  return { totalSubmitted: items.reduce((sum, i) => sum + i.totalReports, 0),
    avgRate: items.length ? Math.round(items.reduce((sum, i) => sum + i.onTimePercentage, 0) / items.length) : 0,
    needsAttentionCount: items.filter(i => i.onTimePercentage < 60).length };
}
