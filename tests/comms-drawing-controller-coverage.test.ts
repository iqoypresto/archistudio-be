import { afterEach, describe, expect, it, vi } from "vitest";
import { CommsDirection, Role } from "@prisma/client";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { CommsService } from "../src/workspaces/office/projects/comms.service.js";
import { CommsController } from "../src/workspaces/office/projects/comms.controller.js";
import { DrawingService } from "../src/workspaces/office/projects/drawing.service.js";
import { DrawingController } from "../src/workspaces/office/projects/drawing.controller.js";

const actor: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const projectId = "project-1";
const fileId = "45fce1e2-f200-48d8-b33f-3deca4c529f3";
const res = {} as Response;
const request = (user: AuthenticatedUser | undefined, params: Record<string, unknown>, query: Record<string, unknown> = {}, body: Record<string, unknown> = {}) =>
  ({ user, params, query, body }) as unknown as Request;

afterEach(() => vi.restoreAllMocks());

describe("Comms and Drawing controllers coverage", () => {
  it("dispatches valid list, create, update, archive, and upload requests", async () => {
    const commsList = vi.spyOn(CommsService, "listEntries").mockResolvedValue([]);
    const commsCreate = vi.spyOn(CommsService, "createEntry").mockResolvedValue({ id: "comms-1" } as never);
    const commsUpdate = vi.spyOn(CommsService, "updateEntry").mockResolvedValue({ id: "comms-1" } as never);
    const drawingList = vi.spyOn(DrawingService, "listDrawings").mockResolvedValue([]);
    const drawingCreate = vi.spyOn(DrawingService, "createDrawing").mockResolvedValue({ id: "drawing-1" } as never);
    const drawingArchive = vi.spyOn(DrawingService, "archiveDrawing").mockResolvedValue({ id: "drawing-1" } as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(res);

    await CommsController.listEntries(request(actor, { projectId }, { attachmentsOnly: "true" }), res);
    await CommsController.createEntry(request(actor, { projectId }, {}, {
      entryDate: "2026-12-21", direction: CommsDirection.OUTBOUND, subject: "Koordinasi",
    }), res);
    await CommsController.updateEntry(request(actor, { id: "comms-1" }, {}, { note: "Update" }), res);
    await DrawingController.listDrawings(request(actor, { projectId }, { includeArchived: "false" }), res);
    await DrawingController.createDrawing(request(actor, { projectId }, {}, { storedFileId: fileId }), res);
    await DrawingController.archiveDrawing(request(actor, { id: "drawing-1" }), res);

    expect(commsList).toHaveBeenCalledWith(actor, projectId, expect.objectContaining({ attachmentsOnly: true }));
    expect(commsCreate).toHaveBeenCalledWith(actor, projectId, expect.objectContaining({ subject: "Koordinasi" }));
    expect(commsUpdate).toHaveBeenCalledWith(actor, "comms-1", { note: "Update" });
    expect(drawingList).toHaveBeenCalledWith(actor, projectId, expect.objectContaining({ includeArchived: false }));
    expect(drawingCreate).toHaveBeenCalledWith(actor, projectId, { storedFileId: fileId });
    expect(drawingArchive).toHaveBeenCalledWith(actor, "drawing-1");
    expect(ok).toHaveBeenCalledTimes(4);
    expect(created).toHaveBeenCalledTimes(2);
  });

  it("requires authentication for every Comms and Drawing action", async () => {
    const unauthenticated = request(undefined, { projectId, id: "entry-1" });
    const handlers = [
      () => CommsController.listEntries(unauthenticated, res),
      () => CommsController.createEntry(unauthenticated, res),
      () => CommsController.updateEntry(unauthenticated, res),
      () => DrawingController.listDrawings(unauthenticated, res),
      () => DrawingController.createDrawing(unauthenticated, res),
      () => DrawingController.archiveDrawing(unauthenticated, res),
    ];
    for (const handler of handlers) await expect(handler()).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
  });

  it("rejects invalid query and payload values before service calls", async () => {
    const list = vi.spyOn(CommsService, "listEntries");
    const create = vi.spyOn(DrawingService, "createDrawing");
    await expect(CommsController.listEntries(request(actor, { projectId }, {
      dateFrom: "2026-12-22", dateTo: "2026-12-21",
    }), res)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(DrawingController.createDrawing(request(actor, { projectId }, {}, { storedFileId: "bad" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(list).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
});
