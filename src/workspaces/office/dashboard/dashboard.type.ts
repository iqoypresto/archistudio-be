import type { Role } from "@prisma/client";

export type DashboardStatusFilter = "ALL" | "UNREPORTED" | "LATE";

export type AreaDailyStatusType =
  | "TERKIRIM"
  | "TERLAMBAT"
  | "BELUM_LAPOR"
  | "LIBUR_RUTIN"
  | "BELUM_DITUGASKAN"
  | "DI_LUAR_JADWAL";

interface DashboardSupervisorInfo {
  id: string;
  name: string;
  jobTitle: string;
  role?: Role;
  isActive?: boolean;
}

export interface DashboardAreaStatusItem {
  areaId: string;
  areaCode: string;
  areaName: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectTimezone: string;
  supervisor: DashboardSupervisorInfo | null;
  status: AreaDailyStatusType;
  reportId: string | null;
  reportNumber: string | null;
  submittedAt: string | null;
  isLate: boolean;
}

export interface DashboardKpiMetrics {
  totalProjects: number;
  activeAreas: number;
  reportsSubmittedToday: number;
  lateReports: number;
  onTimeCount?: number;
  unreportedCount?: number;
  holidayCount?: number;
  unassignedCount?: number;
  requiredToday?: number;
  progressPct?: number;
}

interface DashboardProjectOverview {
  running: number;
  preparing: number;
  completed: number;
  archivedManual: number;
  areasWithoutSiteManager: number;
}

interface DashboardTeamOverview {
  totalActive: number;
  inactiveCount: number;
  ownerCount: number;
  adminCount: number;
  siteManagerCount: number;
  supervisorCount: number;
  unassignedAreasCount: number;
  areasWithInactiveSupervisorCount: number;
}

interface DashboardRecentActivityOverview {
  days: number;
  commsInCount: number;
  commsOutCount: number;
  drawingsCount: number;
  documentsCount: number | null;
}

interface DashboardPaymentOverview {
  unpaidCount: number;
  totalUnpaidAmount: number;
  overdueUnpaidCount: number;
  freelanceUnpaidCount: number;
  agentUnpaidCount: number;
}

export interface DashboardSystemOverview {
  projects: DashboardProjectOverview;
  team: DashboardTeamOverview;
  recentActivity: DashboardRecentActivityOverview;
  payments: DashboardPaymentOverview | null;
}

export interface DashboardSummaryResponse {
  metrics: DashboardKpiMetrics;
  targetDate: string;
  areas: DashboardAreaStatusItem[];
  systemOverview?: DashboardSystemOverview;
}

export interface SupervisorLatenessItem {
  disciplineTier?: "GOOD" | "FAIR" | "LOW";
  supervisorId: string;
  supervisorName: string;
  supervisorUsername: string;
  supervisorRole?: Role;
  supervisorJobTitle?: string;
  totalReports: number;
  onTimeCount: number;
  lateCount: number;
  onTimePercentage: number;
}
