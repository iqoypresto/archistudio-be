import { prisma } from "../../core/config/prisma.client.js";
import { lockUploadFiles } from "./upload-lock.repository.js";
import { hasAnyDomainReference, DOMAIN_REFERENCE_SELECT } from "./upload-session.helper.js";

export class UploadCleanerRepository {
  static async retireSessions() {
    await prisma.reportUploadSession.updateMany({ where: { status: "CLEANUP_PENDING", photos: { none: { storedFile: { status: { not: "DELETED" } } } } }, data: { status: "CLEANED" } });
    await prisma.reportUploadSession.deleteMany({ where: {
      status: { in: ["CLEANED", "COMMITTED"] }, expiresAt: { lt: new Date(Date.now() - 30 * 86_400_000) },
      photos: { none: { status: "PENDING" } },
    } });
  }

  static candidates(now: Date, limit: number, sessionId?: string, managerReportId?: string, excludeIds?: string[]) {
    return prisma.storedFile.findMany({ where: {
      status: { in: ["UPLOADING", "READY", "DELETE_PENDING"] },
      ...(excludeIds?.length && { id: { notIn: excludeIds } }),
      ...(sessionId && { AND: [{ reportUploadSessionPhoto: { is: { sessionId } } }] }),
      ...(managerReportId && { targetType: "SITE_MANAGER_REPORT", targetId: managerReportId }),
      OR: [
        { status: "DELETE_PENDING" },
        { uploadSession: { is: { expiresAt: { lte: now } } }, reportUploadSessionPhoto: null },
        { reportUploadSessionPhoto: { is: { status: "PENDING", session: { is: { expiresAt: { lte: now } } } } } },
      ],
      reportPhoto: null, siteManagerReportPhoto: null, drawing: null, projectDocument: null,
      commsEntry: null, paymentRecord: null, expensePhoto: null, expenseProof: null, agentPayment: null,
    }, select: { id: true }, take: limit, orderBy: { updatedAt: "asc" } });
  }

  static async hasPendingForSession(sessionId: string) {
    return await prisma.storedFile.count({ where: { reportUploadSessionPhoto: { is: { sessionId } }, status: { not: "DELETED" } } }) > 0;
  }
  static async hasPendingForManagerReport(reportId: string) {
    return await prisma.storedFile.count({ where: { targetType: "SITE_MANAGER_REPORT", targetId: reportId, siteManagerReportPhoto: null, status: { not: "DELETED" } } }) > 0;
  }

  static claim(id: string, now: Date) {
    return prisma.$transaction(async (tx) => {
      await lockUploadFiles(tx, [id]);
      const file = await tx.storedFile.findUnique({ where: { id }, include: {
        ...DOMAIN_REFERENCE_SELECT, uploadSession: true, reportUploadSessionPhoto: { include: { session: true } },
      } });
      if (!file || hasAnyDomainReference(file) || file.status === "DELETED") return null;
      if (file.targetType === "SITE_MANAGER_REPORT") {
        const session = await tx.siteManagerReportSubmission.findUnique({ where: { reportId: file.targetId } });
        if (session && (session.status === "SUBMITTED" || session.status === "FINALIZING" ||
          (session.status === "OPEN" && session.expiresAt > now))) return null;
        if (session?.status === "OPEN") await tx.siteManagerReportSubmission.update({ where: { id: session.id }, data: { status: "EXPIRED" } });
      }
      const parent = file.reportUploadSessionPhoto;
      if (parent?.status === "ATTACHED") return null;
      if (parent?.session.status === "FINALIZING" && parent.session.expiresAt > now) return null;
      const expired = parent ? parent.session.expiresAt <= now : file.uploadSession && file.uploadSession.expiresAt <= now;
      if (file.status !== "DELETE_PENDING" && !expired) return null;
      if (parent && (parent.session.status === "UPLOADING" || parent.session.status === "FINALIZING")) {
        await tx.reportUploadSession.update({ where: { id: parent.sessionId }, data: { status: "CLEANUP_PENDING" } });
      }
      await tx.storedFile.update({ where: { id }, data: { status: "DELETE_PENDING" } });
      await tx.reportUploadSessionPhoto.updateMany({ where: { storedFileId: id, status: "PENDING" }, data: { status: "DELETED" } });
      await tx.driveUploadSession.updateMany({ where: { storedFileId: id }, data: { status: "CANCELLED" } });
      return file;
    });
  }
}
