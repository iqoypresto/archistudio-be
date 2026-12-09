import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { lockUploadFiles } from "./upload-lock.repository.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

export interface ImageResult { sizeBytes: number; mimeType: string; fileName: string; contentMd5: string }

export class UploadImageRepository {
  static async find(id: string): Promise<ImageResult | null> {
    const rows = await prisma.$queryRaw<ImageResult[]>(Prisma.sql`SELECT size_bytes AS "sizeBytes",
      mime_type AS "mimeType", file_name AS "fileName", content_md5 AS "contentMd5" FROM upload_image_results WHERE stored_file_id = ${id}`);
    return rows[0] ?? null;
  }

  static async record(id: string, result: ImageResult) {
    await prisma.$executeRaw(Prisma.sql`INSERT INTO upload_image_results
      (stored_file_id, size_bytes, mime_type, file_name, content_md5) VALUES (${id}, ${result.sizeBytes}, ${result.mimeType}, ${result.fileName}, ${result.contentMd5})
      ON CONFLICT (stored_file_id) DO UPDATE SET size_bytes = EXCLUDED.size_bytes,
      mime_type = EXCLUDED.mime_type, file_name = EXCLUDED.file_name, content_md5 = EXCLUDED.content_md5`);
  }

  static ready(id: string, result: ImageResult) {
    return prisma.$transaction(async (tx) => {
      await lockUploadFiles(tx, [id]);
      const file = await tx.storedFile.findUniqueOrThrow({ where: { id }, include: { reportUploadSessionPhoto: { include: { session: true } } } });
      if (file.status === "READY") return file;
      if (file.status !== "UPLOADING" || (file.reportUploadSessionPhoto && file.reportUploadSessionPhoto.session.status !== "UPLOADING")) {
        throw new ResponseError("INVALID_FILE_REFERENCE");
      }
      const ready = await tx.storedFile.update({ where: { id }, data: { fileName: result.fileName, mimeType: result.mimeType, sizeBytes: result.sizeBytes, status: "READY", uploadedAt: new Date() } });
      await tx.driveUploadSession.update({ where: { storedFileId: id }, data: { sessionUriCiphertext: null } });
      return ready;
    });
  }
}
