import { prisma } from "../../core/config/prisma.client.js";
import { drawingSelect, drawingWithProjectSelect, type RawDrawingRecord, type RawDrawingWithProject } from "./drawing.helper.js";

export class DrawingRepository {
  /** Mengambil daftar Drawing pada satu project (US-18, BR-32). */
  static async findManyByProject(params: {
    projectId: string;
    includeArchived?: boolean;
    search?: string;
    archiveStatus?: "ACTIVE" | "ARCHIVED";
  }): Promise<RawDrawingRecord[]> {
    return prisma.drawing.findMany({
      where: {
        projectId: params.projectId,
        ...(params.archiveStatus === "ARCHIVED" ? { archivedAt: { not: null } } :
          params.archiveStatus === "ACTIVE" || !params.includeArchived ? { archivedAt: null } : {}),
        ...(params.search ? { storedFile: { fileName: { contains: params.search, mode: "insensitive" } } } : {}),
      },
      select: drawingSelect,
      orderBy: { storedFile: { uploadedAt: "desc" } },
    });
  }

  /** Mengambil satu Drawing beserta status project induk. */
  static async findByIdWithProject(id: string): Promise<RawDrawingWithProject | null> {
    return prisma.drawing.findUnique({
      where: { id },
      select: drawingWithProjectSelect,
    });
  }

  /** Menautkan file berstatus READY ke Drawing (US-18, BR-32, BR-33). */
  static async create(data: {
    projectId: string;
    storedFileId: string;
  }): Promise<RawDrawingRecord> {
    return prisma.drawing.create({
      data,
      select: drawingSelect,
    });
  }

  /** Mengarsipkan Drawing (menetapkan archivedAt tanpa menghapus riwayat) (US-18, BR-32). */
  static async markArchived(id: string, archivedAt: Date): Promise<RawDrawingRecord> {
    return prisma.drawing.update({
      where: { id },
      data: { archivedAt },
      select: drawingSelect,
    });
  }
}
