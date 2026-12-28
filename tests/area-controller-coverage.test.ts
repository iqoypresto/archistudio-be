import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { AreaService } from "../src/workspaces/office/projects/area.service.js";
import { AreaSiteManagerService } from "../src/workspaces/office/projects/area-site-manager.service.js";
import { AreaController } from "../src/workspaces/office/projects/area.controller.js";

const owner: AuthenticatedUser = { id: "owner-1", role: "OWNER", username: "owner", name: "Owner", jobTitle: "Owner" };
const projectId = "project-1";
const areaId = "area-1";
const res = {} as Response;
const request = (user: AuthenticatedUser | undefined, params: Record<string, unknown>, body: Record<string, unknown> = {}) =>
  ({ user, params, body }) as unknown as Request;

afterEach(() => vi.restoreAllMocks());

describe("AreaController coverage", () => {
  it("validates and dispatches each area action to its service", async () => {
    const list = vi.spyOn(AreaService, "getAreasByProject").mockResolvedValue([]);
    const create = vi.spyOn(AreaService, "createArea").mockResolvedValue({ id: areaId } as never);
    const update = vi.spyOn(AreaService, "updateArea").mockResolvedValue({ id: areaId } as never);
    const supervisor = vi.spyOn(AreaService, "assignSupervisor").mockResolvedValue({ id: "assignment-1" } as never);
    const manager = vi.spyOn(AreaSiteManagerService, "assign").mockResolvedValue({ id: "manager-assignment-1" } as never);
    const history = vi.spyOn(AreaService, "getAssignmentHistory").mockResolvedValue([]);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(res);

    await AreaController.getAreasByProject(request(owner, { projectId }), res);
    await AreaController.createArea(request(owner, { projectId }, {
      code: " a-1 ", name: " Area A ", initialSiteManagerId: "sm-1", initialSupervisorId: "spv-1", startDate: "2026-12-01",
    }), res);
    await AreaController.updateArea(request(owner, { areaId }, { name: " Area B " }), res);
    await AreaController.assignSupervisor(request(owner, { areaId }, { supervisorId: "spv-1", effectiveStartDate: "2026-12-01" }), res);
    await AreaController.assignSiteManager(request(owner, { areaId }, { siteManagerId: "sm-1", effectiveStartDate: "2026-12-01" }), res);
    await AreaController.getAssignmentHistory(request(owner, { areaId }), res);

    expect(list).toHaveBeenCalledWith(owner, projectId);
    expect(create).toHaveBeenCalledWith(owner, projectId, expect.objectContaining({ code: "A-1", name: "Area A" }));
    expect(update).toHaveBeenCalledWith(owner, areaId, { name: "Area B" });
    expect(supervisor).toHaveBeenCalledWith(owner, areaId, { supervisorId: "spv-1", effectiveStartDate: "2026-12-01" });
    expect(manager).toHaveBeenCalledWith(owner, areaId, { siteManagerId: "sm-1", effectiveStartDate: "2026-12-01" });
    expect(history).toHaveBeenCalledWith(owner, areaId);
    expect(ok).toHaveBeenCalledTimes(5);
    expect(created).toHaveBeenCalledTimes(1);
  });

  it("requires an authenticated user for every area action", async () => {
    const unauthenticated = request(undefined, { projectId, areaId }, {});
    const handlers = [
      () => AreaController.getAreasByProject(unauthenticated, res),
      () => AreaController.createArea(unauthenticated, res),
      () => AreaController.updateArea(unauthenticated, res),
      () => AreaController.assignSupervisor(unauthenticated, res),
      () => AreaController.assignSiteManager(unauthenticated, res),
      () => AreaController.getAssignmentHistory(unauthenticated, res),
    ];
    for (const handler of handlers) await expect(handler()).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
  });

  it("rejects invalid area parameters or bodies before calling services", async () => {
    const update = vi.spyOn(AreaService, "updateArea");
    await expect(AreaController.updateArea(request(owner, { areaId: "" }, { name: "Area" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(AreaController.assignSiteManager(request(owner, { areaId }, { siteManagerId: "", effectiveStartDate: "bad" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(update).not.toHaveBeenCalled();
  });
});
