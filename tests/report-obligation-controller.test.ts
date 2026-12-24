import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { ReportObligationService } from "../src/workspaces/fields/supervisor/reports/report-obligation.service.js";
import { ReportController } from "../src/workspaces/fields/supervisor/reports/report.controller.js";

const user: AuthenticatedUser = {
  id: "spv-1", role: "SUPERVISOR", username: "spv", name: "Supervisor", jobTitle: "Supervisor",
};
const res = {} as Response;
const request = (authenticatedUser: AuthenticatedUser | undefined, query: Record<string, unknown> = {}) =>
  ({ user: authenticatedUser, query }) as unknown as Request;

afterEach(() => vi.restoreAllMocks());

describe("ReportController supervisor obligations", () => {
  it("returns area status and validated, paginated work items for the signed-in supervisor", async () => {
    const areas = [{ areaId: "area-1" }] as never;
    const items = [{ id: "obligation:area-1:2026-12-22" }] as never;
    const meta = { page: 2, pageSize: 5, totalItems: 6, totalPages: 2, hasNextPage: false, hasPreviousPage: true };
    const areaStatus = vi.spyOn(ReportObligationService, "getMyAreasStatus").mockResolvedValue(areas);
    const workItems = vi.spyOn(ReportObligationService, "listMyReportWorkItems").mockResolvedValue({ items, meta });
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res);
    const paginated = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(res);

    await ReportController.getMyAreasStatus(request(user), res);
    await ReportController.listMyReportWorkItems(request(user, {
      page: "2", pageSize: "5", search: "  Site A  ", status: "MISSING",
    }), res);

    expect(areaStatus).toHaveBeenCalledWith("spv-1");
    expect(workItems).toHaveBeenCalledWith("spv-1", {
      page: 2, pageSize: 5, search: "Site A", status: "MISSING", sortOrder: "desc",
    });
    expect(ok).toHaveBeenCalledWith(res, expect.any(String), areas);
    expect(paginated).toHaveBeenCalledWith(res, expect.any(String), items, meta);
  });

  it("rejects unauthenticated access and invalid obligation filters before service calls", async () => {
    const areaStatus = vi.spyOn(ReportObligationService, "getMyAreasStatus");
    const workItems = vi.spyOn(ReportObligationService, "listMyReportWorkItems");

    await expect(ReportController.getMyAreasStatus(request(undefined), res))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(ReportController.listMyReportWorkItems(request(user, { page: "0", status: "UNKNOWN" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ReportController.listMyReportWorkItems(request(user, { search: "bad\u0001value" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    expect(areaStatus).not.toHaveBeenCalled();
    expect(workItems).not.toHaveBeenCalled();
  });
});
