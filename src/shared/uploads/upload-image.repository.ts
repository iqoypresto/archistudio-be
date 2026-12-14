import { prisma } from "../../core/config/prisma.client.js";
import { lockUploadFiles } from "./upload-lock.repository.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

export interface ImageResult { sizeBytes: number; mimeType: string; fileName: string; contentMd5: string }

export class UploadImageRepository {
  static async find(id: string): Promise<ImageResult | null> {
    return prisma.uploadImageResult.findUnique({ where: { storedFileId: id },
      select: { sizeBytes: true, mimeType: true, fileName: true, contentMd5: true } });
  }

  static async record(id: string, result: ImageResult) {
    await prisma.uploadImageResult.upsert({ where: { storedFileId: id },
      create: { storedFileId: id, ...result }, update: result,
      select: { storedFileId: true } });
  }

  static ready(id: string, result: ImageResult) {
    return prisma.$transaction(async (tx) => {
      await lockUploadFiles(tx, [id]);
      const file = await tx.storedFile.findUniqueOrThrow({ where: { id }, include: { reportUploadSessionPhoto: { include: { session: true } } } });
      if (!file.driveFileId?.trim()) throw new ResponseError("INVALID_FILE_REFERENCE");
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
