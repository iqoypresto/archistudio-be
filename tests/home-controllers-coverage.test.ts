import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { FieldBootstrapService } from "../src/shared/field-home/field-bootstrap.service.js";
import { ReportSummaryRepository } from "../src/shared/reporting/report-summary.repository.js";
import { ReportObligationService } from "../src/workspaces/fields/supervisor/reports/report-obligation.service.js";
import { ManagerHomeService } from "../src/workspaces/fields/site-manager/home/manager-home.service.js";
import { ManagerHomeController } from "../src/workspaces/fields/site-manager/home/manager-home.controller.js";
import { SupervisorHomeService } from "../src/workspaces/fields/supervisor/home/home.service.js";
import { SupervisorHomeController } from "../src/workspaces/fields/supervisor/home/home.controller.js";

const manager: AuthenticatedUser = {
  id: "sm-1", role: Role.SITE_MANAGER, username: "sm", name: "Manager", jobTitle: "Site Manager",
};
const supervisor: AuthenticatedUser = {
  id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "Supervisor", jobTitle: "Supervisor",
};
const res = {} as Response;
const request = (user: AuthenticatedUser | undefined, query: Record<string, unknown> = {}, params: Record<string, unknown> = {}) =>
  ({ user, query, params }) as unknown as Request;

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ManagerHomeController", () => {
  it("returns home, managed-project pagination, and project summary responses", async () => {
    const home = { projects: [], summary: { projectCount: 0 } };
    const page = { data: [{ id: "p1" }], meta: { page: 2, pageSize: 5 } };
    const project = { id: "11111111-1111-4111-8111-111111111111", areaCount: 2 };
    const get = vi.spyOn(ManagerHomeService, "get").mockResolvedValue(home as never);
    const list = vi.spyOn(ManagerHomeService, "list").mockResolvedValue(page as never);
    const getProject = vi.spyOn(ManagerHomeService, "project").mockResolvedValue(project as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res);
    const paginated = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(res);

    await ManagerHomeController.get(request(manager), res);
    await ManagerHomeController.managed(request(manager, { page: "2", pageSize: "5" }), res);
    await ManagerHomeController.project(request(manager, {}, { id: project.id }), res);
    expect(get).toHaveBeenCalledWith(manager);
    expect(list).toHaveBeenCalledWith(manager, { page: 2, pageSize: 5 });
    expect(getProject).toHaveBeenCalledWith(manager, project.id);
    expect(ok).toHaveBeenNthCalledWith(1, res, "Beranda SM.", home);
    expect(ok).toHaveBeenNthCalledWith(2, res, "Ringkasan project.", project);
    expect(paginated).toHaveBeenCalledWith(res, "Project kelolaan.", page.data, page.meta);
  });

  it("rejects missing authentication and malformed page/project inputs", async () => {
    const list = vi.spyOn(ManagerHomeService, "list");
    const project = vi.spyOn(ManagerHomeService, "project");

    await expect(ManagerHomeController.get(request(undefined), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(ManagerHomeController.managed(request(undefined, { page: "1" }), res))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(ManagerHomeController.managed(request(manager, { page: "0" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ManagerHomeController.project(request(manager, {}, { id: "bad" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(list).not.toHaveBeenCalled();
    expect(project).not.toHaveBeenCalled();
  });
});

describe("SupervisorHomeService and SupervisorHomeController", () => {
  it("uses one generated timestamp and combines bootstrap, report tasks, and assignment counts", async () => {
    vi.useFakeTimers();
    const now = new Date("2026-12-22T10:30:00.000Z");
    vi.setSystemTime(now);
    const bootstrap = { role: "SUPERVISOR", generatedAt: "old", areas: [{ id: "area-1" }] };
    const tasks = [{ areaId: "area-1", pendingDates: ["2026-12-22"] }];
    const counts = { onTime: 7, late: 2, missing: 1 };
    const getBootstrap = vi.spyOn(FieldBootstrapService, "getForUser").mockResolvedValue(bootstrap as never);
    const getTasks = vi.spyOn(ReportObligationService, "getMyAreasStatus").mockResolvedValue(tasks as never);
    const getCounts = vi.spyOn(ReportSummaryRepository, "assignmentCounts").mockResolvedValue(counts);

    await expect(SupervisorHomeService.get(supervisor.id)).resolves.toEqual({
      ...bootstrap, generatedAt: now.toISOString(), reportTasks: tasks, assignmentSummary: counts,
    });
    expect(getBootstrap).toHaveBeenCalledWith(supervisor.id, "SUPERVISOR");
    expect(getTasks).toHaveBeenCalledWith(supervisor.id, now);
    expect(getCounts).toHaveBeenCalledWith(supervisor.id, now);
  });

  it("propagates an aggregation failure and returns the controller success envelope", async () => {
    const failure = new Error("summary unavailable");
    vi.spyOn(FieldBootstrapService, "getForUser").mockResolvedValue({} as never);
    vi.spyOn(ReportObligationService, "getMyAreasStatus").mockResolvedValue([]);
    vi.spyOn(ReportSummaryRepository, "assignmentCounts").mockRejectedValueOnce(failure);
    await expect(SupervisorHomeService.get(supervisor.id)).rejects.toBe(failure);

    const summary = { reportTasks: [], assignmentSummary: { onTime: 0, late: 0, missing: 0 } };
    const get = vi.spyOn(SupervisorHomeService, "get").mockResolvedValue(summary as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res);
    await SupervisorHomeController.get(request(supervisor), res);
    expect(get).toHaveBeenCalledWith(supervisor.id);
    expect(ok).toHaveBeenCalledWith(res, "Beranda Supervisor berhasil diambil.", summary);

    await expect(SupervisorHomeController.get(request(undefined), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
  });
});
