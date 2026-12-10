import { prisma } from "../../../../core/config/prisma.client.js";
export class ManagerProjectRepository {
  static async counts(projectId: string) {
    const [drawingCount, commsCount] = await Promise.all([
      prisma.drawing.count({ where: { projectId, archivedAt: null, storedFile: { status: "READY" } } }),
      prisma.commsEntry.count({ where: { projectId, attachmentStoredFileId: { not: null }, attachment: { status: "READY" } } }),
    ]);
    return { drawingCount, commsCount };
  }
}
