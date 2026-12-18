import { ProjectStatus, UploadSessionPhotoStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

export class UploadRepository {
  static findReportFolderContext(reportId: string) {
    return prisma.dailyReport.findFirst({ where: { id: reportId, status: "SUBMITTED" },
      select: { id: true, reportDate: true, area: { select: { code: true, projectId: true, project: { select: { code: true } } } } } });
  }
  static findProjectFileContext(id: string) {
    return prisma.project.findFirst({ where: { id, deletedAt: null }, select: { id: true, code: true } });
  }
  static findPayeeForUpload(payeeId: string) {
    return prisma.externalPayee.findUnique({
      where: { id: payeeId },
      select: { id: true, type: true, name: true },
    });
  }

  static async payeeExists(payeeId: string): Promise<boolean> {
    return Boolean(await UploadRepository.findPayeeForUpload(payeeId));
  }

  static async projectAcceptsFiles(projectId: string): Promise<boolean> {
    const project = await prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!project) return false;
    if (project.status === ProjectStatus.SELESAI) {
      throw new ResponseError(
        "PROJECT_ALREADY_COMPLETED",
        "Project sudah berstatus selesai dan bersifat baca saja.",
      );
    }
    return true;
  }

  static async reportExists(reportId: string): Promise<boolean> {
    return Boolean(await prisma.dailyReport.findFirst({ where: { id: reportId, status: "SUBMITTED" }, select: { id: true } }));
  }

  static findAreaWithAssignments(areaId: string) {
    return prisma.area.findFirst({
      where: { id: areaId, deletedAt: null, project: { deletedAt: null } },
      select: {
        id: true,
        code: true,
        projectId: true,
        project: { select: { id: true, code: true } },
        assignments: { select: { supervisorId: true, startDate: true, endDate: true } },
        siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } },
      },
    });
  }

  static countReportSessionPhotos(sessionId: string) {
    return prisma.reportUploadSessionPhoto.count({
      where: { sessionId, status: { in: [UploadSessionPhotoStatus.PENDING, UploadSessionPhotoStatus.ATTACHED] } },
    });
  }
}
