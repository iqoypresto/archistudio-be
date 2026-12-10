import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { assertManagerWrite, type ManagerReportContext } from "./site-manager-write.repository.js";

export async function lockManagerSession(tx: Prisma.TransactionClient, reportId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM site_manager_report_submissions WHERE report_id=${reportId} FOR UPDATE`);
}

export class SiteManagerSessionRepository {
  static files(reportId: string, authorId: string) {
    return prisma.storedFile.findMany({ where: { targetId: reportId, targetType: "SITE_MANAGER_REPORT",
      uploadedById: authorId, status: "READY" }, select: { id: true } });
  }
  static owned(id: string, authorId: string) {
    return prisma.siteManagerReportSubmission.findFirst({ where: { id, authorId } });
  }
  static async initialize(reportId: string, input: ManagerReportContext) {
    return prisma.$transaction(async tx => {
      const area = await assertManagerWrite(tx, input, true);
      const prior = await tx.siteManagerReportSubmission.findUnique({ where: { reportId } });
      if (prior) {
        if (prior.authorId !== input.authorId || prior.areaId !== input.areaId || prior.type !== input.type ||
          prior.weekStart?.getTime() !== input.weekStart?.getTime() || prior.eventDate?.getTime() !== input.eventDate?.getTime()) throw new ResponseError("SM_SUBMISSION_CONFLICT");
        if (prior.status !== "SUBMITTED" && (prior.status !== "OPEN" || prior.expiresAt <= new Date())) throw new ResponseError("SM_SESSION_INVALID");
        return { ...prior, area };
      }
      const existingReport = await tx.siteManagerReport.findUnique({ where: { id: reportId }, select: { id: true } });
      if (existingReport) throw new ResponseError("SM_SUBMISSION_CONFLICT");
      if (input.type === "WEEKLY" && await tx.siteManagerReport.findFirst({ where: {
        areaId: input.areaId, type: "WEEKLY", routineWeekStart: input.weekStart,
      }, select: { id: true } })) throw new ResponseError("SITE_MANAGER_WEEKLY_REPORT_EXISTS");
      const session = await tx.siteManagerReportSubmission.create({ data: {
        id: reportId, reportId, ...input, expiresAt: new Date(Date.now() + 86_400_000),
      } });
      return { ...session, area };
    });
  }
  static async assertUpload(reportId: string, authorId: string, areaId: string) {
    const session = await SiteManagerSessionRepository.owned(reportId, authorId);
    if (!session || session.reportId !== reportId || session.areaId !== areaId || session.status !== "OPEN" || session.expiresAt <= new Date()) throw new ResponseError("SM_SESSION_INVALID");
    await prisma.$transaction(tx => assertManagerWrite(tx, session));
    return session;
  }
  static async cancel(id: string, authorId: string) {
    return prisma.$transaction(async tx => {
      await lockManagerSession(tx, id);
      const session = await tx.siteManagerReportSubmission.findFirst({ where: { id, authorId } });
      if (!session) throw new ResponseError("RESOURCE_NOT_FOUND");
      if (session.status === "SUBMITTED" || session.status === "FINALIZING") throw new ResponseError("SM_SESSION_INVALID");
      await tx.siteManagerReportSubmission.update({ where: { id }, data: { status: "CANCELLED" } });
      const files = await tx.storedFile.findMany({ where: { targetType: "SITE_MANAGER_REPORT", targetId: session.reportId,
        uploadedById: authorId, siteManagerReportPhoto: null, status: { in: ["UPLOADING", "READY"] } }, select: { id: true } });
      await tx.storedFile.updateMany({ where: { id: { in: files.map(f => f.id) } }, data: { status: "DELETE_PENDING" } });
      await tx.driveUploadSession.updateMany({ where: { storedFileId: { in: files.map(f => f.id) } }, data: { status: "CANCELLED" } });
      return { status: "CANCELLED" as const };
    });
  }
}
