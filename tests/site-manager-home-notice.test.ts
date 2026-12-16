import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ManagerHomeService } from "../src/workspaces/fields/site-manager/home/manager-home.service.js";
import { SiteManagerReportService } from "../src/workspaces/fields/site-manager/reports/site-manager-report.service.js";
const actor: AuthenticatedUser = { id: "sm", role: "SITE_MANAGER", username: "sm", name: "SM", jobTitle: "SM" };
afterEach(() => vi.restoreAllMocks());
describe("SM Home exposes a pending-report notice without notification counts", () => {
  it.each([[0, 0, false], [4, 0, true], [0, 15, true], [4, 15, true]] as const)("current=%s backlog=%s yields pending=%s", async (currentWeekMissing, overdueMissing, expected) => {
    vi.spyOn(ManagerHomeService, "managed").mockResolvedValue({ role: "SITE_MANAGER", generatedAt: "2026-12-12T00:00:00Z", areas: [], projects: [], expenseAreas: [], expenseProjects: [] });
    vi.spyOn(SiteManagerReportService, "obligations").mockResolvedValue({ items: [], projects: [], summary: { currentWeekMissing, overdueMissing, totalMissing: currentWeekMissing + overdueMissing }, meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false } });
    const result = await ManagerHomeService.get(actor);
    expect(result.summary).toEqual({ projectCount: 0, areaCount: 0, hasPendingReports: expected });
    expect(result.summary).not.toHaveProperty("currentWeekMissing"); expect(result.summary).not.toHaveProperty("overdueMissing");
  });
});
