import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { AreaReadService } from "../src/shared/projects/area-read.service.js";
import { FieldAreaController as SiteManagerAreaController } from "../src/workspaces/fields/site-manager/projects/area.controller.js";
import { FieldAreaController as SupervisorAreaController } from "../src/workspaces/fields/supervisor/projects/area.controller.js";

const actor = { id: "field-1", username: "field", name: "Field User", role: "SUPERVISOR", jobTitle: "Supervisor" } as AuthenticatedUser;
const response = {} as Response;
const request = (user: AuthenticatedUser | undefined, projectId: string) => ({ user, params: { projectId } }) as unknown as Request;

afterEach(() => vi.restoreAllMocks());

describe.each([
  ["site manager", SiteManagerAreaController],
  ["supervisor", SupervisorAreaController],
])("%s project area controller", (_role, controller) => {
  it("validates the project parameter, forwards the user scope, and responds with the area list", async () => {
    const areas = [{ id: "area-1", name: "North" }];
    const read = vi.spyOn(AreaReadService, "getAreasByProject").mockResolvedValue(areas as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(response);
    await controller.getAreasByProject(request(actor, "project-1"), response);
    expect(read).toHaveBeenCalledWith(actor, "project-1");
    expect(ok).toHaveBeenCalledWith(response, expect.any(String), areas);
  });

  it("rejects unauthenticated and invalid project requests before reading areas", async () => {
    const read = vi.spyOn(AreaReadService, "getAreasByProject");
    await expect(controller.getAreasByProject(request(undefined, "project-1"), response))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(controller.getAreasByProject(request(actor, ""), response))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(read).not.toHaveBeenCalled();
  });
});
