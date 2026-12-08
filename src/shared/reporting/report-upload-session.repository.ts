import { ReportFinalizeRepository } from "./report-finalize.repository.js";
import { DriveUploadSessionStatus, StoredFileStatus, UploadSessionPhotoStatus, UploadSessionStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";




export class ReportUploadSessionRepository extends ReportFinalizeRepository {
  static create(input: { supervisorId: string; areaId: string; reportDate: Date; expiresAt: Date }) {
    return prisma.reportUploadSession.create({ data: input });
  }

  static findForSign(id: string, supervisorId: string, areaId: string, reportDate: Date) {
    return prisma.reportUploadSession.findFirst({ where: {
      id, supervisorId, areaId, reportDate, status: UploadSessionStatus.UPLOADING,
      expiresAt: { gt: new Date() },
    } });
  }

  static async renewForSign(id: string, supervisorId: string): Promise<boolean> {
    const result = await prisma.reportUploadSession.updateMany({
      where: { id, supervisorId, status: UploadSessionStatus.UPLOADING, expiresAt: { gt: new Date() } },
      data: { expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });
    return result.count === 1;
  }

  static async requestCancellation(id: string, supervisorId: string): Promise<UploadSessionStatus | null> {
    return prisma.$transaction(async (tx) => {
      const session = await tx.reportUploadSession.findFirst({ where: { id, supervisorId }, select: { status: true } });
      if (!session) return null;
      if (session.status !== UploadSessionStatus.UPLOADING) return session.status;
      const claimed = await tx.reportUploadSession.updateMany({
        where: { id, supervisorId, status: UploadSessionStatus.UPLOADING },
        data: { status: UploadSessionStatus.CLEANUP_PENDING, expiresAt: new Date() },
      });
      if (claimed.count) return UploadSessionStatus.CLEANUP_PENDING;
      const current = await tx.reportUploadSession.findFirst({ where: { id, supervisorId }, select: { status: true } });
      return current?.status ?? null;
    });
  }

  static findPendingPhotos(sessionId: string) {
    return prisma.reportUploadSessionPhoto.findMany({
      where: { sessionId, status: UploadSessionPhotoStatus.PENDING },
      include: { storedFile: { include: { uploadSession: true } } },
    });
  }

  static async claimForFinalizing(
    id: string,
    supervisorId: string,
    now: Date,
  ): Promise<Date | null> {
    const staleBefore = new Date(now.getTime() - 10 * 60 * 1000);
    const result = await prisma.reportUploadSession.updateManyAndReturn({
      where: {
        id,
        supervisorId,
        expiresAt: { gt: now },
        OR: [
          { status: UploadSessionStatus.UPLOADING },
          { status: UploadSessionStatus.FINALIZING, updatedAt: { lte: staleBefore } },
        ],
      },
      data: {
        status: UploadSessionStatus.FINALIZING,
        expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      },
      select: { updatedAt: true },
    });
    return result[0]?.updatedAt ?? null;
  }

  /** Releases only the finalization lease acquired by this request. */
  static async releaseFinalizing(id: string, supervisorId: string, leaseAt: Date) {
    return prisma.reportUploadSession.updateMany({
      where: {
        id,
        supervisorId,
        status: UploadSessionStatus.FINALIZING,
        updatedAt: leaseAt,
      },
      data: { status: UploadSessionStatus.UPLOADING },
    });
  }

  static findOwned(id: string, supervisorId: string) {
    return prisma.reportUploadSession.findFirst({ where: { id, supervisorId }, include: { photos: { include: { storedFile: true } } } });
  }

  static async cleanupBatch(now: Date, limit: number) {
    const candidates = await prisma.reportUploadSession.findMany({
      where: { expiresAt: { lte: now }, OR: [
        { status: { in: [UploadSessionStatus.UPLOADING, UploadSessionStatus.FINALIZING] } },
        { status: UploadSessionStatus.COMMITTED, photos: { some: { status: UploadSessionPhotoStatus.PENDING } } },
        { status: UploadSessionStatus.CLEANUP_PENDING },
      ] },
      take: limit, orderBy: { expiresAt: "asc" },
      include: { photos: { where: { status: UploadSessionPhotoStatus.PENDING }, include: { storedFile: { include: { uploadSession: true } } } } },
    });
    type Candidate = (typeof candidates)[number];
    const results: Array<{ sessionId: string; sessionStatus: UploadSessionStatus; photos: Candidate["photos"] }> = [];
    for (const session of candidates) {
      if (session.status !== UploadSessionStatus.COMMITTED && session.status !== UploadSessionStatus.CLEANUP_PENDING) {
        const claimed = await prisma.reportUploadSession.updateMany({
          where: { id: session.id, status: session.status, expiresAt: { lte: now } },
          data: { status: UploadSessionStatus.CLEANUP_PENDING },
        });
        if (!claimed.count) continue;
      }
      results.push({ sessionId: session.id, sessionStatus: session.status, photos: session.photos });
    }
    return results;
  }

  static async markPhotoDeleted(photoId: string, storedFileId: string) {
    return prisma.$transaction([
      prisma.reportUploadSessionPhoto.update({ where: { id: photoId }, data: { status: UploadSessionPhotoStatus.DELETED } }),
      prisma.storedFile.update({ where: { id: storedFileId }, data: { status: StoredFileStatus.DELETE_PENDING } }),
      prisma.driveUploadSession.updateMany({ where: { storedFileId }, data: { status: DriveUploadSessionStatus.CANCELLED } }),
    ]);
  }

  static markFileDeletePending(storedFileId: string) {
    return prisma.storedFile.updateMany({ where: { id: storedFileId }, data: { status: StoredFileStatus.DELETE_PENDING } });
  }

  static markCleaned(id: string) {
    return prisma.reportUploadSession.updateMany({
      where: { id, status: UploadSessionStatus.CLEANUP_PENDING },
      data: { status: UploadSessionStatus.CLEANED },
    });
  }

  static purgeOldCompleted(cutoff: Date) {
    return prisma.reportUploadSession.deleteMany({
      where: { status: { in: [UploadSessionStatus.CLEANED, UploadSessionStatus.COMMITTED] }, expiresAt: { lte: cutoff } },
    });
  }
}
