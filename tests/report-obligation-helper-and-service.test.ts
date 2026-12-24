import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportStatus } from "@prisma/client";
import { evaluateAreaReportSchedule } from "../src/shared/reporting/report-obligation.helper.js";
import { ReportAreaStatusRepository } from "../src/workspaces/fields/supervisor/reports/report-area-status.repository.js";
import { ReportWorkItemRepository } from "../src/workspaces/fields/supervisor/reports/report-work-item.repository.js";
import { ReportObligationService } from "../src/workspaces/fields/supervisor/reports/report-obligation.service.js";

afterEach(() => vi.restoreAllMocks());

describe("evaluateAreaReportSchedule", () => {
  it("keeps only submitted reports and evaluates the assignment/project intersection", () => {
    const result = evaluateAreaReportSchedule({
      projectStartDate: new Date("2026-01-01T00:00:00.000Z"),
      projectEndDate: new Date("2026-01-06T00:00:00.000Z"),
      assignmentStartDate: new Date("2026-01-02T00:00:00.000Z"),
      assignmentEndDate: new Date("2026-01-06T00:00:00.000Z"),
      todayDate: "2026-01-06",
      routineHolidays: [0],
      reports: [
        { reportDate: new Date("2026-01-05T00:00:00.000Z"), status: ReportStatus.SUBMITTED },
        { reportDate: new Date("2026-01-02T00:00:00.000Z"), status: ReportStatus.SUBMITTED },
        // Exercise the helper's defensive non-submitted filter for unexpected legacy data.
        { reportDate: new Date("2026-01-03T00:00:00.000Z"), status: "NOT_SUBMITTED" as ReportStatus },
      ],
    });

    expect(result.submittedDates).toEqual(["2026-01-05", "2026-01-02"]);
    expect(result.schedule).toEqual({
      todayDate: "2026-01-06",
      pendingDates: ["2026-01-03", "2026-01-06"],
    });
  });

  it("returns an empty schedule when assignment starts after the evaluation end", () => {
    const result = evaluateAreaReportSchedule({
      projectStartDate: new Date("2026-01-01T00:00:00.000Z"),
      projectEndDate: null,
      assignmentStartDate: new Date("2026-01-07T00:00:00.000Z"),
      assignmentEndDate: null,
      todayDate: "2026-01-06",
      routineHolidays: [],
      reports: [],
    });

    expect(result).toEqual({ submittedDates: [], schedule: { todayDate: "2026-01-06", pendingDates: [] } });
  });
});

describe("ReportObligationService", () => {
  it("delegates area status and work item queries with the supplied business time", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const statusRows = [{ areaId: "area-1" }] as never;
    const workItems = { items: [{ id: "obligation:area-1:2026-12-22" }], meta: {} } as never;
    const status = vi.spyOn(ReportAreaStatusRepository, "list").mockResolvedValue(statusRows);
    const work = vi.spyOn(ReportWorkItemRepository, "list").mockResolvedValue(workItems);
    const query = { status: "ALL", page: 1, pageSize: 10 } as const;

    await expect(ReportObligationService.getMyAreasStatus("spv-1", now)).resolves.toBe(statusRows);
    await expect(ReportObligationService.listMyReportWorkItems("spv-1", query, now)).resolves.toBe(workItems);
    expect(status).toHaveBeenCalledWith("spv-1", now);
    expect(work).toHaveBeenCalledWith("spv-1", query, now);
  });

  it("preserves repository failures for both service operations", async () => {
    const failure = new Error("repository unavailable");
    vi.spyOn(ReportAreaStatusRepository, "list").mockRejectedValue(failure);
    vi.spyOn(ReportWorkItemRepository, "list").mockRejectedValue(failure);

    await expect(ReportObligationService.getMyAreasStatus("spv-1")).rejects.toBe(failure);
    await expect(ReportObligationService.listMyReportWorkItems("spv-1", {
      status: "ALL", page: 1, pageSize: 10,
    })).rejects.toBe(failure);
  });
});
