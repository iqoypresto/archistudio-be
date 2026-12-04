import { prisma } from "../../configs/prisma-client.config.js";

const noteSelect = {
  id: true,
  payeeId: true,
  ownerId: true,
  content: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class AgentOwnerNoteRepository {
  /** Mengambil catatan pribadi milik tepat 1 Owner pada 1 Agent (strict ownerId scope). */
  static async findPaginated(ownerId: string, payeeId: string, skip: number, take: number) {
    const where = { ownerId, payeeId };
    return Promise.all([
      prisma.agentOwnerNote.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: noteSelect,
      }),
      prisma.agentOwnerNote.count({ where }),
    ]);
  }

  static create(ownerId: string, payeeId: string, content: string) {
    return prisma.agentOwnerNote.create({
      data: { ownerId, payeeId, content },
      select: noteSelect,
    });
  }

  static async updateOwned(ownerId: string, payeeId: string, noteId: string, content: string) {
    const existing = await prisma.agentOwnerNote.findFirst({
      where: { id: noteId, ownerId, payeeId },
      select: { id: true },
    });
    if (!existing) return null;
    return prisma.agentOwnerNote.update({
      where: { id: existing.id },
      data: { content },
      select: noteSelect,
    });
  }

  static async deleteOwned(ownerId: string, payeeId: string, noteId: string): Promise<boolean> {
    const deleted = await prisma.agentOwnerNote.deleteMany({
      where: { id: noteId, ownerId, payeeId },
    });
    return deleted.count > 0;
  }
}
