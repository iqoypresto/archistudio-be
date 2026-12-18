import { DriveUploadSessionStatus, Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { lockManagerSession } from "../site-manager-reports/site-manager-session.repository.js";
import { assertManagerWrite } from "../site-manager-reports/site-manager-write.repository.js";
import { lockReportUpload } from "./upload-lock.repository.js";
import type { CreateStoredUploadInput } from "./upload-session.repository.js";

export class UploadReservationRepository {
  static async findReusable(input: Pick<CreateStoredUploadInput, "requestId" | "uploadedById" | "targetId" | "purpose" | "targetType" | "targetQualifier" | "mimeType" | "sizeBytes">) {
    if (!input.requestId) return null;
    const prior = await prisma.driveUploadSession.findUnique({ where: { id: input.requestId }, include: { storedFile: true } });
    return prior ? UploadReservationRepository.reuse(prior, input) : null;
  }
  static reserve(input: CreateStoredUploadInput) {
    return prisma.$transaction(async (tx) => {
      // Serializes accounting; NO KEY UPDATE remains compatible with foreign-key KEY SHARE during submit.
      await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id = ${input.uploadedById} FOR NO KEY UPDATE`);
      if (input.requestId) {
        const prior = await tx.driveUploadSession.findUnique({ where: { id: input.requestId }, include: { storedFile: true } });
        if (prior) return UploadReservationRepository.reuse(prior, input);
      }
      const active = await tx.driveUploadSession.count({ where: {
        status: DriveUploadSessionStatus.ACTIVE, expiresAt: { gt: new Date() },
        storedFile: { uploadedById: input.uploadedById, status: "UPLOADING" },
      } });
      if (active >= 30) throw new ResponseError("RATE_LIMITED");
      if (input.targetType === "SITE_MANAGER_REPORT") await UploadReservationRepository.reserveManagerSlot(tx, input);
      if (input.reportSessionId) await UploadReservationRepository.reserveReportSlot(tx, input.reportSessionId);
      const { reportSessionId, requestId, sessionUriCiphertext, expiresAt, ...data } = input;
      const storedFile = await tx.storedFile.create({ data });
      const uploadSession = await tx.driveUploadSession.create({ data: {
        ...(requestId && { id: requestId }), storedFileId: storedFile.id, sessionUriCiphertext, expiresAt,
      } });
      if (reportSessionId) await tx.reportUploadSessionPhoto.create({ data: { sessionId: reportSessionId, storedFileId: storedFile.id } });
      return { storedFile, uploadSession };
    });
  }

  private static async reserveManagerSlot(tx: Prisma.TransactionClient, input: CreateStoredUploadInput) {
    const context = await tx.siteManagerReportSubmission.findFirst({ where: { reportId: input.targetId, authorId: input.uploadedById } });
    if (!context) throw new ResponseError("SM_SESSION_INVALID");
    await assertManagerWrite(tx, context, true);
    await lockManagerSession(tx, input.targetId);
    const session = await tx.siteManagerReportSubmission.findUnique({ where: { id: context.id } });
    if (!session || session.areaId !== input.targetQualifier || session.status !== "OPEN" || session.expiresAt <= new Date()) throw new ResponseError("SM_SESSION_INVALID");
    const count = await tx.storedFile.count({ where: { targetType: "SITE_MANAGER_REPORT", targetId: input.targetId, status: { notIn: ["DELETED", "DELETE_PENDING"] } } });
    if (count >= 20) throw new ResponseError("INVALID_PHOTO_COUNT");
    await tx.siteManagerReportSubmission.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() + 86_400_000) } });
  }

  private static reuse(prior: NonNullable<Awaited<ReturnType<typeof prisma.driveUploadSession.findUnique>>> & {
    storedFile: Prisma.StoredFileGetPayload<Record<string, never>>;
  }, input: Pick<CreateStoredUploadInput, "uploadedById" | "targetId" | "purpose" | "targetType" | "targetQualifier" | "mimeType" | "sizeBytes">) {
    const file = prior.storedFile;
    if (file.uploadedById !== input.uploadedById || file.targetId !== input.targetId ||
      file.purpose !== input.purpose || file.targetType !== input.targetType || file.targetQualifier !== input.targetQualifier ||
      file.mimeType !== input.mimeType || file.sizeBytes !== input.sizeBytes || prior.expiresAt <= new Date() ||
      prior.status !== "ACTIVE" || file.status !== "UPLOADING") throw new ResponseError("INVALID_FILE_REFERENCE");
    return { storedFile: file, uploadSession: prior };
  }

  private static async reserveReportSlot(tx: Prisma.TransactionClient, id: string) {
    await lockReportUpload(tx, id);
    const session = await tx.reportUploadSession.findUnique({ where: { id }, select: { status: true, expiresAt: true } });
    if (session?.status !== "UPLOADING" || session.expiresAt <= new Date()) throw new ResponseError("UPLOAD_SESSION_EXPIRED");
    const count = await tx.reportUploadSessionPhoto.count({ where: { sessionId: id, status: { in: ["PENDING", "ATTACHED"] } } });
    if (count >= 15) throw new ResponseError("INVALID_PHOTO_COUNT");
    await tx.reportUploadSession.update({ where: { id }, data: { expiresAt: new Date(Date.now() + 86_400_000) } });
  }

  static async bindUri(id: string, ciphertext: string) {
    const result = await prisma.driveUploadSession.updateMany({
      where: { id, status: "ACTIVE", sessionUriCiphertext: null, storedFile: { status: "UPLOADING" } },
      data: { sessionUriCiphertext: ciphertext },
    });
    return result.count === 1;
  }
}
