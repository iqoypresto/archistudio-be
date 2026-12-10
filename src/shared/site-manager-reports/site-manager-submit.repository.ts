import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { assertReadyFiles } from "../uploads/upload-lock.repository.js";
import { lockManagerSession } from "./site-manager-session.repository.js";
import { assertManagerWrite, type ManagerReportContext } from "./site-manager-write.repository.js";
import { REPORT_SELECT } from "./site-manager-report.repository.js";

interface SubmitInput extends ManagerReportContext {
  id: string; sessionId: string; blocks: Prisma.InputJsonValue;
  photos: { storedFileId: string; caption: string; position: number }[];
}
export class SiteManagerSubmitRepository {
  static create(input: SubmitInput) {
    const photos = [...input.photos].sort((a, b) => a.position - b.position);
    const hash = createHash("sha256").update(JSON.stringify({ type: input.type, areaId: input.areaId,
      weekStart: input.weekStart, eventDate: input.eventDate, blocks: input.blocks, photos })).digest("hex");
    return prisma.$transaction(async tx => {
      await assertManagerWrite(tx, input, true);
      await lockManagerSession(tx, input.id);
      const session = await tx.siteManagerReportSubmission.findFirst({ where: { id: input.sessionId, reportId: input.id, authorId: input.authorId } });
      if (!session || session.areaId !== input.areaId || session.type !== input.type ||
        session.weekStart?.getTime() !== input.weekStart?.getTime() || session.eventDate?.getTime() !== input.eventDate?.getTime()) throw new ResponseError("SM_SESSION_INVALID");
      if (session.status === "SUBMITTED") {
        if (session.payloadHash !== hash) throw new ResponseError("SM_SUBMISSION_CONFLICT");
        return tx.siteManagerReport.findUniqueOrThrow({ where: { id: input.id }, select: REPORT_SELECT });
      }
      if (session.status !== "OPEN" || session.expiresAt <= new Date()) throw new ResponseError("SM_SESSION_INVALID");
      await tx.siteManagerReportSubmission.update({ where: { id: session.id }, data: { status: "FINALIZING" } });
      const ids = photos.map(p => p.storedFileId);
      const files = await tx.storedFile.count({ where: { id: { in: ids }, purpose: "SITE_MANAGER_REPORT_PHOTO",
        targetType: "SITE_MANAGER_REPORT", targetId: input.id, targetQualifier: input.areaId, uploadedById: input.authorId } });
      if (files !== ids.length) throw new ResponseError("SITE_MANAGER_REPORT_PHOTO_INVALID");
      await assertReadyFiles(tx, ids);
      const report = await tx.siteManagerReport.create({ data: { id: input.id, areaId: input.areaId,
        authorId: input.authorId, type: input.type, routineWeekStart: input.weekStart, eventDate: input.eventDate,
        bodyBlocks: input.blocks, photos: { create: photos } }, select: REPORT_SELECT });
      await tx.siteManagerReportSubmission.update({ where: { id: session.id }, data: {
        status: "SUBMITTED", submittedReportId: report.id, payloadHash: hash,
      } });
      return report;
    });
  }
}
