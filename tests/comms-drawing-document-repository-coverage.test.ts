import { afterEach, describe, expect, it, vi } from "vitest";
import { CommsDirection, ProjectDocumentType, StoredFileStatus } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { CommsRepository } from "../src/shared/projects/comms.repository.js";
import { DrawingRepository } from "../src/shared/projects/drawing.repository.js";
import { ProjectDocumentRepository } from "../src/workspaces/office/projects/project-document.repository.js";

const dateFrom = new Date("2026-12-01T00:00:00Z");
const dateTo = new Date("2026-12-21T00:00:00Z");
const fileId = "45fce1e2-f200-48d8-b33f-3deca4c529f3";

function setTransaction(tx: object) {
  vi.spyOn(prisma, "$transaction").mockImplementation((async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) as never);
}

afterEach(() => vi.restoreAllMocks());

describe("Comms, Drawing, and Project Document repositories", () => {
  it("builds Comms queries with all optional filters and with no filters", async () => {
    const find = vi.spyOn(prisma.commsEntry, "findMany").mockResolvedValue([] as never);
    await CommsRepository.findManyByProject({
      projectId: "project-1", attachmentsOnly: true, direction: CommsDirection.INBOUND,
      dateFrom, dateTo, search: "quotation",
    });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        projectId: "project-1", attachmentStoredFileId: { not: null }, direction: CommsDirection.INBOUND,
        entryDate: { gte: dateFrom, lte: dateTo },
        OR: [
          { subject: { contains: "quotation", mode: "insensitive" } },
          { attachment: { fileName: { contains: "quotation", mode: "insensitive" } } },
          { note: { contains: "quotation", mode: "insensitive" } },
        ],
      }),
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
    }));
    await CommsRepository.findManyByProject({ projectId: "project-2", dateFrom });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { projectId: "project-2", entryDate: { gte: dateFrom } } }));
  });

  it("reads, creates, and updates Comms; stale attachment deletion is atomic", async () => {
    const entry = { id: "comms-1" };
    const find = vi.spyOn(prisma.commsEntry, "findUnique").mockResolvedValue(entry as never);
    const create = vi.spyOn(prisma.commsEntry, "create").mockResolvedValue(entry as never);
    const update = vi.spyOn(prisma.commsEntry, "update").mockResolvedValue(entry as never);
    await expect(CommsRepository.findByIdWithProject("comms-1")).resolves.toEqual(entry);
    const data = {
      projectId: "project-1", direction: CommsDirection.OUTBOUND, entryDate: dateFrom,
      subject: "BAST", note: null, attachmentStoredFileId: fileId, createdById: "owner-1",
    };
    await expect(CommsRepository.create(data)).resolves.toEqual(entry);
    await CommsRepository.update("comms-1", { subject: "Revised" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "comms-1" }, data: { subject: "Revised" } }));
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "comms-1" } }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data }));

    const tx = { commsEntry: { update: vi.fn().mockResolvedValue(entry) }, storedFile: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } };
    setTransaction(tx);
    await CommsRepository.update("comms-1", { note: "new note" }, fileId);
    expect(tx.storedFile.updateMany).toHaveBeenCalledWith({
      where: { id: fileId, status: StoredFileStatus.READY }, data: { status: StoredFileStatus.DELETE_PENDING },
    });
  });

  it("covers Drawing archive filters and its find/create/archive methods", async () => {
    const find = vi.spyOn(prisma.drawing, "findMany").mockResolvedValue([] as never);
    await DrawingRepository.findManyByProject({ projectId: "project-1", archiveStatus: "ARCHIVED", search: "drawing" });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: {
      projectId: "project-1", archivedAt: { not: null },
      storedFile: { fileName: { contains: "drawing", mode: "insensitive" } },
    } }));
    await DrawingRepository.findManyByProject({ projectId: "project-1", archiveStatus: "ACTIVE", includeArchived: true });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { projectId: "project-1", archivedAt: null } }));
    await DrawingRepository.findManyByProject({ projectId: "project-1", includeArchived: true });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { projectId: "project-1" } }));
    await DrawingRepository.findManyByProject({ projectId: "project-1" });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ where: { projectId: "project-1", archivedAt: null } }));

    const findById = vi.spyOn(prisma.drawing, "findUnique").mockResolvedValue({ id: "drawing-1" } as never);
    const create = vi.spyOn(prisma.drawing, "create").mockResolvedValue({ id: "drawing-1" } as never);
    const update = vi.spyOn(prisma.drawing, "update").mockResolvedValue({ id: "drawing-1" } as never);
    await DrawingRepository.findByIdWithProject("drawing-1");
    await DrawingRepository.create({ projectId: "project-1", storedFileId: fileId });
    await DrawingRepository.markArchived("drawing-1", dateTo);
    expect(findById).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "drawing-1" } }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: { projectId: "project-1", storedFileId: fileId } }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: { archivedAt: dateTo } }));
  });

  it("lists, finds, creates, and deletes project documents while queueing file status", async () => {
    const docs = vi.spyOn(prisma.projectDocument, "findMany").mockResolvedValue([] as never);
    await ProjectDocumentRepository.findManyByProject({ projectId: "project-1" });
    await ProjectDocumentRepository.findManyByProject({ projectId: "project-1", type: ProjectDocumentType.INVOICE });
    expect(docs).toHaveBeenLastCalledWith(expect.objectContaining({ where: { projectId: "project-1", type: ProjectDocumentType.INVOICE } }));
    const find = vi.spyOn(prisma.projectDocument, "findUnique").mockResolvedValue({ id: "document-1" } as never);
    const create = vi.spyOn(prisma.projectDocument, "create").mockResolvedValue({ id: "document-1" } as never);
    await ProjectDocumentRepository.findByIdWithProject("document-1");
    await ProjectDocumentRepository.create({ projectId: "project-1", type: ProjectDocumentType.QUOTATION, storedFileId: fileId });
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "document-1" } }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: { projectId: "project-1", type: ProjectDocumentType.QUOTATION, storedFileId: fileId } }));

    const tx = {
      projectDocument: { findUniqueOrThrow: vi.fn().mockResolvedValue({ storedFileId: fileId }), delete: vi.fn().mockResolvedValue({}) },
      storedFile: { update: vi.fn().mockResolvedValue({}) },
    };
    setTransaction(tx);
    await expect(ProjectDocumentRepository.deleteAndQueueFile("document-1")).resolves.toBe(fileId);
    expect(tx.projectDocument.delete).toHaveBeenCalledWith({ where: { id: "document-1" } });
    expect(tx.storedFile.update).toHaveBeenCalledWith({ where: { id: fileId }, data: { status: "DELETE_PENDING" } });
    const mark = vi.spyOn(prisma.storedFile, "update").mockResolvedValue({} as never);
    await ProjectDocumentRepository.markFileDeleted(fileId);
    expect(mark).toHaveBeenCalledWith({ where: { id: fileId }, data: { status: "DELETED" } });
  });
});
