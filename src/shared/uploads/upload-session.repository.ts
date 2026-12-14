import { ResponseError } from "../../core/errors/response-error.util.js";
import { UploadReservationRepository } from "./upload-reservation.repository.js";
import { assertUnlinkedFile, lockUploadFiles } from "./upload-lock.repository.js";
import { DriveUploadSessionStatus, StoredFileStatus, UploadSessionPhotoStatus, UploadSessionStatus, type StoragePurpose, type StorageTargetType } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";

export interface CreateStoredUploadInput {
  driveFolderId: string;
  purpose: StoragePurpose;
  targetType: StorageTargetType;
  targetId: string;
  targetQualifier: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedById: string;
  sessionUriCiphertext: string | null;
  requestId?: string;
  expiresAt: Date;
  reportSessionId?: string;
}

export class UploadSessionRepository {
  static markStoredFileDeleted(storedFileId: string) {
    return prisma.$transaction([
      prisma.storedFile.updateMany({ where: { id: storedFileId, status: StoredFileStatus.DELETE_PENDING }, data: { status: StoredFileStatus.DELETED } }),
      prisma.driveUploadSession.updateMany({
        where: { storedFileId, status: { in: [DriveUploadSessionStatus.CANCELLED, DriveUploadSessionStatus.EXPIRED, DriveUploadSessionStatus.FAILED] } },
        data: { sessionUriCiphertext: null },
      }),
    ]);
  }

  static create(input: CreateStoredUploadInput) {
    return UploadReservationRepository.reserve(input);
  }

  static findOwned(id: string, userId: string) {
    return prisma.driveUploadSession.findFirst({
      where: { id, storedFile: { uploadedById: userId } },
      include: { storedFile: { include: { reportUploadSessionPhoto: { include: { session: { select: { status: true } } } } } } },
    });
  }

  static updateProgress(input: { id: string; expectedOffset: number; nextOffset: number; driveFileId?: string }) {
    return prisma.$transaction(async (tx) => {
      const result = await tx.driveUploadSession.updateMany({
        where: { id: input.id, status: DriveUploadSessionStatus.ACTIVE, nextOffsetBytes: input.expectedOffset },
        data: {
          nextOffsetBytes: input.nextOffset,
          ...(input.driveFileId && { status: DriveUploadSessionStatus.COMPLETED }),
        },
      });
      if (result.count && input.driveFileId) {
        const session = await tx.driveUploadSession.findUniqueOrThrow({ where: { id: input.id } });
        await tx.storedFile.update({ where: { id: session.storedFileId }, data: { driveFileId: input.driveFileId } });
      }
      return result.count === 1;
    });
  }

  static markDeleted(storedFileId: string) {
    return prisma.$transaction([
      prisma.storedFile.update({ where: { id: storedFileId }, data: { status: StoredFileStatus.DELETED } }),
      prisma.driveUploadSession.updateMany({ where: { storedFileId }, data: { sessionUriCiphertext: null } }),
    ]);
  }

  static markReady(id: string, uploadedAt: Date) {
    return prisma.$transaction(async (tx) => {
      const session = await tx.driveUploadSession.findUnique({
        where: { id },
        include: { storedFile: { include: { reportUploadSessionPhoto: { include: { session: { select: { status: true } } } } } } },
      });
      if (!session) return null;
      if (!session.storedFile.driveFileId?.trim()) return null;
      await lockUploadFiles(tx, [session.storedFileId]);
      const parentStatus = session.storedFile.reportUploadSessionPhoto?.session.status;
      if (parentStatus && parentStatus !== UploadSessionStatus.UPLOADING) return null;
      if (session.status !== DriveUploadSessionStatus.COMPLETED) return null;
      if (session.storedFile.status !== StoredFileStatus.READY) {
        const updated = await tx.storedFile.updateMany({
          where: {
            id: session.storedFileId,
            status: StoredFileStatus.UPLOADING,
            OR: [
              { reportUploadSessionPhoto: null },
              {
                reportUploadSessionPhoto: {
                  is: {
                    status: UploadSessionPhotoStatus.PENDING,
                    session: { is: { status: UploadSessionStatus.UPLOADING } },
                  },
                },
              },
            ],
          },
          data: { status: StoredFileStatus.READY, uploadedAt },
        });
        if (!updated.count) return null;
      }
      const uriCleared = await tx.driveUploadSession.updateMany({
        where: { id, status: DriveUploadSessionStatus.COMPLETED },
        data: { sessionUriCiphertext: null },
      });
      if (!uriCleared.count) return null;
      return tx.driveUploadSession.findUniqueOrThrow({ where: { id } });
    });
  }

  static async markLateCompletedFileCancelled(id: string, driveFileId: string): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const session = await tx.driveUploadSession.findFirst({ where: { id, status: DriveUploadSessionStatus.CANCELLED } });
      if (!session) return false;
      await tx.storedFile.update({
        where: { id: session.storedFileId },
        data: { driveFileId, status: StoredFileStatus.DELETE_PENDING },
      });
      return true;
    });
  }

  static markCancelled(id: string) {
    return prisma.$transaction(async (tx) => {
      const session = await tx.driveUploadSession.findUniqueOrThrow({ where: { id } });
      await lockUploadFiles(tx, [session.storedFileId]);
      await assertUnlinkedFile(tx, session.storedFileId);
      const parent = await tx.reportUploadSessionPhoto.findUnique({ where: { storedFileId: session.storedFileId }, select: { session: { select: { status: true } } } });
      if (parent && parent.session.status !== "UPLOADING" && parent.session.status !== "CLEANUP_PENDING" && parent.session.status !== "COMMITTED") throw new ResponseError("INVALID_FILE_REFERENCE");
      await tx.storedFile.update({ where: { id: session.storedFileId }, data: { status: StoredFileStatus.DELETE_PENDING } });
      await tx.reportUploadSessionPhoto.updateMany({
        where: { storedFileId: session.storedFileId, status: UploadSessionPhotoStatus.PENDING },
        data: { status: UploadSessionPhotoStatus.DELETED },
      });
      return tx.driveUploadSession.update({ where: { id }, data: { status: DriveUploadSessionStatus.CANCELLED } });
    });
  }
}
