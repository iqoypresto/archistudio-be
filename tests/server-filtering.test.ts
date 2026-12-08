import { describe, expect, it, vi, afterEach } from "vitest";
import { dashboardMetrics, selectDashboardAreas, selectLateness } from "../src/workspaces/office/dashboard/dashboard-presentation.policy.js";
import type { DashboardAreaStatusItem } from "../src/workspaces/office/dashboard/dashboard.type.js";
import { ProjectService } from "../src/workspaces/office/projects/project.service.js";
import { ProjectArchiveViewService } from "../src/workspaces/office/projects/project-archive-view.service.js";
import type { ArchivedProjectItem } from "../src/shared/projects/project.type.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const area = (id: string, status: DashboardAreaStatusItem["status"], name = id): DashboardAreaStatusItem => ({
  areaId: id, areaCode: id, areaName: name, projectId: "p", projectName: "Villa", projectCode: "V",
  projectTimezone: "Asia/Makassar", supervisor: null, status, reportId: null, reportNumber: null, submittedAt: null, isLate: false,
});
afterEach(() => vi.restoreAllMocks());
describe("Backend owns filtering, ordering and summary", () => {
  it("filters status and case-insensitive search, and orders areas by business priority", () => {
    const rows = [area("a", "TERKIRIM"), area("b", "BELUM_LAPOR"), area("c", "TERLAMBAT")];
    expect(selectDashboardAreas(rows, "ALL").map(a => a.areaId)).toEqual(["b", "c", "a"]);
    expect(selectDashboardAreas(rows, "LATE", "VILLA").map(a => a.areaId)).toEqual(["c"]);
    expect(selectDashboardAreas(rows, "LATE", "unknown")).toEqual([]);
  });
  it("counts only required dates in reporting progress, before list filters", () => {
    expect(dashboardMetrics(1, [area("a", "TERKIRIM"), area("b", "BELUM_LAPOR"), area("c", "LIBUR_RUTIN")]))
      .toMatchObject({ requiredToday: 2, progressPct: 50, activeAreas: 3, holidayCount: 1 });
  });
  it("applies discipline boundaries and tier filtering on the server", () => {
    const rows = [59, 60, 79, 80].map(n => ({ supervisorId: String(n), supervisorName: String(n),
      supervisorUsername: String(n), totalReports: 100, onTimeCount: n, lateCount: 100 - n, onTimePercentage: n }));
    expect(selectLateness(rows, "GOOD").map(i => i.supervisorId)).toEqual(["80"]);
    expect(selectLateness(rows, "LOW").map(i => i.supervisorId)).toEqual(["59"]);
    expect(selectLateness(rows, "FAIR").map(i => i.supervisorId)).toEqual(["60", "79"]);
  });
  it("filters archive view while preserving counts for tabs", async () => {
    vi.spyOn(ProjectService, "getArchivedProjects").mockResolvedValue([
      { id: "a", archiveYear: 2026, archiveType: "COMPLETED" },
      { id: "b", archiveYear: 2025, archiveType: "MANUAL" },
    ] as ArchivedProjectItem[]);
    const result = await ProjectArchiveViewService.get({ id: "o", role: "OWNER", name: "O", username: "o", jobTitle: "Owner" },
      { year: 2025, archiveType: "MANUAL" });
    expect(result.data.map(i => i.id)).toEqual(["b"]);
    expect(result.archiveView).toMatchObject({ total: 2, completed: 1, manual: 1, groups: [{ year: 2025 }] });
  });
});
