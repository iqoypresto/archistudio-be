import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectDocumentType, ProjectStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { ProjectDocumentService } from "../src/workspaces/office/projects/project-document.service.js";
import { ProjectDocumentController } from "../src/workspaces/office/projects/project-document.controller.js";
import { ProjectService } from "../src/workspaces/office/projects/project.service.js";
import { ProjectStorageService } from "../src/shared/projects/project-storage.service.js";
import { ProjectController } from "../src/workspaces/office/projects/project.controller.js";

const actor: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const id = "8a33ed2e-9f4a-4cf0-ae75-20d47b57ed5d";
const res = {} as Response;
const request = (input: { user?: AuthenticatedUser; params?: Record<string, string>; query?: Record<string, string>; body?: unknown }): Request => ({
  user: input.user, params: input.params ?? {}, query: input.query ?? {}, body: input.body,
} as unknown as Request);

afterEach(() => vi.restoreAllMocks());

describe("ProjectController", () => {
  it("requires authentication for each endpoint before validation or service calls", async () => {
    for (const handler of [
      ProjectController.getStorageStatus, ProjectController.getProjects, ProjectController.getProjectById,
      ProjectController.createProject, ProjectController.updateProject,
    ]) {
      await expect(handler(request({}), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    }
  });

  it("forwards storage status, project reads and writes, and both pagination shapes", async () => {
    const storage = vi.spyOn(ProjectStorageService, "status").mockResolvedValue({ status: "READY" } as never);
    const list = vi.spyOn(ProjectService, "getProjects").mockResolvedValue({ projects: [], meta: { page: 1 } } as never);
    const detail = vi.spyOn(ProjectService, "getProjectById").mockResolvedValue({ id } as never);
    const create = vi.spyOn(ProjectService, "createProject").mockResolvedValue({ id } as never);
    const update = vi.spyOn(ProjectService, "updateProject").mockResolvedValue({ id } as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(undefined as never);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(undefined as never);
    const paginated = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(undefined as never);

    await ProjectController.getStorageStatus(request({ user: actor, params: { id } }), res);
    await ProjectController.getProjects(request({ user: actor }), res);
    list.mockResolvedValueOnce({ projects: [], meta: { page: 1 }, statusCounts: { all: 0, PERSIAPAN: 0, BERJALAN: 0, SELESAI: 0 } } as never);
    await ProjectController.getProjects(request({ user: actor, query: { page: "2", status: ProjectStatus.BERJALAN } }), res);
    await ProjectController.getProjectById(request({ user: actor, params: { id } }), res);
    await ProjectController.createProject(request({ user: actor, body: {
      code: "P1", name: "Project", location: "Ubud", clientName: "Client", startDate: "2026-01-01",
      status: ProjectStatus.BERJALAN, timezone: "Asia/Jakarta", routineHolidays: [0, 6],
    } }), res);
    await ProjectController.updateProject(request({ user: actor, params: { id }, body: { name: "Renamed" } }), res);

    expect(storage).toHaveBeenCalledWith(actor, id);
    expect(list).toHaveBeenCalledTimes(2);
    expect(detail).toHaveBeenCalledWith(actor, id);
    expect(create).toHaveBeenCalledWith(actor, expect.objectContaining({ code: "P1" }));
    expect(update).toHaveBeenCalledWith(actor, id, { name: "Renamed" });
    expect(ok).toHaveBeenCalledTimes(3);
    expect(created).toHaveBeenCalledOnce();
    expect(paginated).toHaveBeenCalledTimes(2);
    expect(paginated).toHaveBeenLastCalledWith(res, expect.any(String), [], expect.anything(), { statusCounts: expect.anything() });
  });
});

describe("ProjectDocumentController", () => {
  it("requires authentication for list, create, and delete", async () => {
    for (const handler of [
      ProjectDocumentController.listDocuments, ProjectDocumentController.createDocument, ProjectDocumentController.deleteDocument,
    ]) {
      await expect(handler(request({}), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    }
  });

  it("validates parameters and forwards document operations with response envelopes", async () => {
    const list = vi.spyOn(ProjectDocumentService, "listView").mockResolvedValue({ data: [], countsByType: { QUOTATION: 0, BAST: 0, INVOICE: 0 } } as never);
    const create = vi.spyOn(ProjectDocumentService, "createDocument").mockResolvedValue({ id } as never);
    const remove = vi.spyOn(ProjectDocumentService, "deleteDocument").mockResolvedValue({ id, deleted: true });
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(undefined as never);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(undefined as never);

    await ProjectDocumentController.listDocuments(request({ user: actor, params: { projectId: id }, query: { type: ProjectDocumentType.BAST } }), res);
    await ProjectDocumentController.createDocument(request({ user: actor, params: { projectId: id }, body: {
      type: ProjectDocumentType.QUOTATION, storedFileId: id,
    } }), res);
    await ProjectDocumentController.deleteDocument(request({ user: actor, params: { id } }), res);

    expect(list).toHaveBeenCalledWith(actor, id, { type: ProjectDocumentType.BAST });
    expect(create).toHaveBeenCalledWith(actor, id, { type: ProjectDocumentType.QUOTATION, storedFileId: id });
    expect(remove).toHaveBeenCalledWith(actor, id);
    expect(ok).toHaveBeenCalledTimes(2);
    expect(created).toHaveBeenCalledOnce();
  });
});
