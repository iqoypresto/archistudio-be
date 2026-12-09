import { afterEach, describe, expect, it, vi } from "vitest";
import { SupervisorHomeService } from "../src/workspaces/fields/supervisor/home/home.service.js";
import { ReportSummaryRepository } from "../src/shared/reporting/report-summary.repository.js";
import { FieldBootstrapService } from "../src/shared/field-home/field-bootstrap.service.js";
import { ReportObligationService } from "../src/workspaces/fields/supervisor/reports/report-obligation.service.js";

describe("US-28 — Home selama penugasan aktif", () => {
  afterEach(() => vi.restoreAllMocks());
  it("mengembalikan ringkasan BE tanpa membatasi kewajiban ke minggu berjalan", async () => {
    vi.spyOn(FieldBootstrapService, "getForUser").mockResolvedValue({ role: "SUPERVISOR", generatedAt: "", areas: [], expenseAreas: [], expenseProjects: [] });
    vi.spyOn(ReportObligationService, "getMyAreasStatus").mockResolvedValue([]);
    const summary = vi.spyOn(ReportSummaryRepository, "assignmentCounts").mockResolvedValue({ onTime: 17, late: 3, missing: 5 });
    const now = new Date("2026-12-09T02:00:00Z");
    const result = await SupervisorHomeService.get("spv", now);
    expect(summary).toHaveBeenCalledWith("spv", now);
    expect(result.assignmentSummary).toEqual({ onTime: 17, late: 3, missing: 5 });
    expect(result).not.toHaveProperty("weeklySummary");
  });
});
