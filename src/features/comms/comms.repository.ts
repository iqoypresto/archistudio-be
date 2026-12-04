import type { CommsDirection, Prisma } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";
import {
  commsSelect,
  commsWithProjectSelect,
  type RawCommsEntry,
  type RawCommsWithProject,
} from "./comms.helper.js";
import type { CommsFindFilter } from "./comms.type.js";

export function buildCommsWhere(params: CommsFindFilter): Prisma.CommsEntryWhereInput {
  return {
    projectId: params.projectId,
    ...(params.direction && { direction: params.direction }),
    ...((params.dateFrom || params.dateTo) && {
      entryDate: {
        ...(params.dateFrom && { gte: params.dateFrom }),
        ...(params.dateTo && { lte: params.dateTo }),
      },
    }),
    ...(params.hasAttachment === true && { attachmentStoredFileId: { not: null } }),
    ...(params.hasAttachment === false && { attachmentStoredFileId: null }),
    ...(params.search && {
      OR: [
        { subject: { contains: params.search, mode: "insensitive" } },
        { note: { contains: params.search, mode: "insensitive" } },
      ],
    }),
  };
}

export function buildCommsOrderBy(
  sortOrder: "asc" | "desc" = "desc",
): Prisma.CommsEntryOrderByWithRelationInput[] {
  return [{ entryDate: sortOrder }, { createdAt: sortOrder }, { id: sortOrder }];
}

export class CommsRepository {
  /** Mengambil daftar catatan Comms utuh dalam satu project (mode non-paginasi, kompatibel /field/*). */
  static async findManyByProject(params: CommsFindFilter): Promise<RawCommsEntry[]> {
    return prisma.commsEntry.findMany({
      where: buildCommsWhere(params),
      select: commsSelect,
      orderBy: buildCommsOrderBy(params.sortOrder),
    });
  }

  /** Mengambil daftar catatan Comms berpaginasi dalam satu project (CR-01 Office). */
  static async findPaginatedByProject(
    params: CommsFindFilter & { skip: number; take: number },
  ): Promise<readonly [RawCommsEntry[], number]> {
    const where = buildCommsWhere(params);
    return Promise.all([
      prisma.commsEntry.findMany({
        where,
        select: commsSelect,
        orderBy: buildCommsOrderBy(params.sortOrder),
        skip: params.skip,
        take: params.take,
      }),
      prisma.commsEntry.count({ where }),
    ]);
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

  /** Memperbarui catatan Comms yang ada (US-20, BR-35). */
  static async update(id: string, data: Prisma.CommsEntryUpdateInput): Promise<RawCommsEntry> {
    return prisma.commsEntry.update({ where: { id }, data, select: commsSelect });
  }
}
