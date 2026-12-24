import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectDocumentType, ProjectStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import * as driveFile from "../src/core/storage/drive-file.adapter.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { StoredFileService } from "../src/shared/files/stored-file.service.js";
import { ProjectDocumentRepository } from "../src/workspaces/office/projects/project-document.repository.js";
import type { CreateProjectDocumentDTO } from "../src/workspaces/office/projects/project-document.type.js";
import { ProjectDocumentService } from "../src/workspaces/office/projects/project-document.service.js";

const owner: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const admin: AuthenticatedUser = { id: "admin-1", role: Role.ADMIN, username: "admin", name: "Admin", jobTitle: "Admin" };
const projectId = "project-1";
const activeProject = { id: projectId, status: ProjectStatus.BERJALAN, deletedAt: null };
const record = (type: ProjectDocumentType = ProjectDocumentType.QUOTATION) => ({
  id: `doc-${type}`, projectId, type, storedFileId: `file-${type}`,
  storedFile: { fileName: `${type}.pdf`, mimeType: "application/pdf", sizeBytes: 100, uploadedAt: new Date("2026-12-22T00:00:00Z") },
});

afterEach(() => vi.restoreAllMocks());

describe("ProjectDocumentService", () => {
  it("lists formatted documents, enforces Owner scope, and computes view counts", async () => {
    const access = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(activeProject as never);
    const findMany = vi.spyOn(ProjectDocumentRepository, "findManyByProject").mockResolvedValue([
      record(ProjectDocumentType.QUOTATION), record(ProjectDocumentType.BAST), record(ProjectDocumentType.INVOICE),
    ] as never);
    await expect(ProjectDocumentService.listDocuments(admin, projectId, {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    access.mockResolvedValueOnce(null as never);
    await expect(ProjectDocumentService.listDocuments(owner, projectId, {})).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    const documents = await ProjectDocumentService.listDocuments(owner, projectId, { type: ProjectDocumentType.BAST });
    expect(documents).toHaveLength(3);
    expect(documents[0]).toMatchObject({ type: ProjectDocumentType.QUOTATION, contentPath: "/files/file-QUOTATION/content" });

    const view = await ProjectDocumentService.listView(owner, projectId, { type: ProjectDocumentType.BAST });
    expect(view.data.map(item => item.type)).toEqual([ProjectDocumentType.BAST]);
    expect(view.countsByType).toEqual({ QUOTATION: 1, BAST: 1, INVOICE: 1 });
    await expect(ProjectDocumentService.listView(owner, projectId, {})).resolves.toMatchObject({ data: documents });
    expect(findMany).toHaveBeenCalledWith({ projectId, type: ProjectDocumentType.BAST });
  });

  it("validates create access and project state before attaching and persisting a file", async () => {
    const access = vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(activeProject as never);
    const attach = vi.spyOn(StoredFileService, "assertAttachable").mockResolvedValue(undefined);
    const create = vi.spyOn(ProjectDocumentRepository, "create").mockResolvedValue(record() as never);
    const dto: CreateProjectDocumentDTO = { storedFileId: "file-1", type: ProjectDocumentType.QUOTATION };

    await expect(ProjectDocumentService.createDocument(admin, projectId, dto)).rejects.toMatchObject({ code: "FORBIDDEN" });
    access.mockResolvedValueOnce(null as never);
    await expect(ProjectDocumentService.createDocument(owner, projectId, dto)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    access.mockResolvedValueOnce({ ...activeProject, status: ProjectStatus.SELESAI } as never);
    await expect(ProjectDocumentService.createDocument(owner, projectId, dto)).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });

    await expect(ProjectDocumentService.createDocument(owner, projectId, dto)).resolves.toMatchObject({
      id: "doc-QUOTATION", storedFileId: "file-QUOTATION", contentPath: "/files/file-QUOTATION/content",
    });
    expect(attach).toHaveBeenCalledWith({
      storedFileId: dto.storedFileId, purpose: "PROJECT_DOCUMENT", targetType: "PROJECT", targetId: projectId,
      targetQualifier: ProjectDocumentType.QUOTATION, uploadedById: owner.id,
    });
    expect(create).toHaveBeenCalledWith({ projectId, type: dto.type, storedFileId: dto.storedFileId });
  });

  it("deletes records and queues Drive cleanup while returning success on cleanup failure", async () => {
    const find = vi.spyOn(ProjectDocumentRepository, "findByIdWithProject").mockResolvedValue({
      id: "doc-1", projectId, type: ProjectDocumentType.BAST, storedFileId: "file-1", storedFile: { driveFileId: "drive-1" }, project: activeProject,
    } as never);
    const queue = vi.spyOn(ProjectDocumentRepository, "deleteAndQueueFile").mockResolvedValue("file-1");
    const mark = vi.spyOn(ProjectDocumentRepository, "markFileDeleted").mockResolvedValue({} as never);
    const deleteDrive = vi.spyOn(driveFile, "deleteDriveFile").mockResolvedValue(undefined);

    await expect(ProjectDocumentService.deleteDocument(admin, "doc-1")).rejects.toMatchObject({ code: "FORBIDDEN" });
    find.mockResolvedValueOnce(null as never);
    await expect(ProjectDocumentService.deleteDocument(owner, "missing")).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce({ project: { ...activeProject, deletedAt: new Date() } } as never);
    await expect(ProjectDocumentService.deleteDocument(owner, "deleted-project-doc")).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce({ project: { ...activeProject, status: ProjectStatus.SELESAI } } as never);
    await expect(ProjectDocumentService.deleteDocument(owner, "completed-project-doc")).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });

    await expect(ProjectDocumentService.deleteDocument(owner, "doc-1")).resolves.toEqual({ id: "doc-1", deleted: true });
    expect(queue).toHaveBeenCalledWith("doc-1");
    expect(deleteDrive).toHaveBeenCalledWith("drive-1");
    expect(mark).toHaveBeenCalledWith("file-1");

    find.mockResolvedValueOnce({ project: activeProject, storedFile: { driveFileId: null } } as never);
    await expect(ProjectDocumentService.deleteDocument(owner, "doc-2")).resolves.toEqual({ id: "doc-2", deleted: true });
    expect(deleteDrive).toHaveBeenCalledTimes(1);

    deleteDrive.mockRejectedValueOnce(new Error("Drive unavailable"));
    await expect(ProjectDocumentService.deleteDocument(owner, "doc-3")).resolves.toEqual({ id: "doc-3", deleted: true });
    expect(mark).toHaveBeenCalledTimes(2);
  });
});
