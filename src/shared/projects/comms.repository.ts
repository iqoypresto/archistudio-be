import { StoredFileStatus, type CommsDirection, type Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { commsSelect, commsWithProjectSelect, type RawCommsEntry, type RawCommsWithProject } from "./comms.helper.js";

export class CommsRepository {
  /** Mengambil daftar catatan Comms dalam satu project dengan filter tanggal/arah (US-20, BR-35). */
  static async findManyByProject(params: {
    projectId: string;
    dateFrom?: Date;
    dateTo?: Date;
    direction?: CommsDirection;
    search?: string;
    attachmentsOnly?: boolean;
  }): Promise<RawCommsEntry[]> {
    const where: Prisma.CommsEntryWhereInput = {
      projectId: params.projectId,
      ...(params.attachmentsOnly ? { attachmentStoredFileId: { not: null } } : {}),
      ...(params.direction && { direction: params.direction }),
      ...((params.dateFrom || params.dateTo) && {
        entryDate: {
          ...(params.dateFrom && { gte: params.dateFrom }),
          ...(params.dateTo && { lte: params.dateTo }),
        },
      }),
      ...(params.search && {
        OR: [
          { subject: { contains: params.search, mode: "insensitive" } },
          { attachment: { fileName: { contains: params.search, mode: "insensitive" } } },
          { note: { contains: params.search, mode: "insensitive" } },
        ],
      }),
    };

    return prisma.commsEntry.findMany({
      where,
      select: commsSelect,
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
    });
  }

  /** Mengambil satu catatan Comms beserta status project induk. */
  static async findByIdWithProject(id: string): Promise<RawCommsWithProject | null> {
    return prisma.commsEntry.findUnique({
      where: { id },
      select: commsWithProjectSelect,
    });
  }

  /** Menyimpan catatan Comms baru beserta audit pencatat (US-20, BR-35, D-05). */
  static async create(data: {
    projectId: string;
    direction: CommsDirection;
    entryDate: Date;
    subject: string;
    note: string | null;
    attachmentStoredFileId: string | null;
    createdById: string;
  }): Promise<RawCommsEntry> {
    return prisma.commsEntry.create({ data, select: commsSelect });
  }

  /** Memperbarui catatan Comms yang ada dan menandai lampiran lama DELETE_PENDING secara atomik (US-20, BR-35). */
  static async update(
    id: string,
    data: Prisma.CommsEntryUpdateInput,
    staleAttachmentId?: string,
  ): Promise<RawCommsEntry> {
    if (!staleAttachmentId) {
      return prisma.commsEntry.update({ where: { id }, data, select: commsSelect });
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.commsEntry.update({ where: { id }, data, select: commsSelect });
      await tx.storedFile.updateMany({
        where: { id: staleAttachmentId, status: StoredFileStatus.READY },
        data: { status: StoredFileStatus.DELETE_PENDING },
      });
      return updated;
    });
  }
}
