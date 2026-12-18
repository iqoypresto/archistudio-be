import { Prisma, type StoredFile } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";

const area = { include: { project: true } } as const;
const INCLUDE = Prisma.validator<Prisma.StoredFileInclude>()({
  reportPhoto: { include: { report: { include: { area } } } },
  reportUploadSessionPhoto: { include: { session: { include: { area } } } },
  siteManagerReportPhoto: { include: { report: { include: { area } } } },
  expensePhoto: { include: { expense: { include: { area } } } },
  expenseProof: { include: { area } }, drawing: { include: { project: true } },
  projectDocument: { include: { project: true } }, commsEntry: { include: { project: true } },
  paymentRecord: { include: { payee: true } }, agentPayment: { include: { contract: { include: { payee: true } } } },
});
export type MigrationFile = Prisma.StoredFileGetPayload<{ include: typeof INCLUDE }>;

export class DriveMigrationRepository {
  static page(after?: string) {
    return prisma.storedFile.findMany({ where: { status: "READY", driveFileId: { not: null }, ...(after && { id: { gt: after } }) },
      include: INCLUDE, take: 100, orderBy: { id: "asc" } });
  }
  static file(id: string) { return prisma.storedFile.findUnique({ where: { id }, include: INCLUDE }); }
  static syncFolder(file: StoredFile, target: string) {
    return prisma.storedFile.updateMany({ where: { id: file.id, status: "READY", driveFileId: file.driveFileId,
      driveFolderId: file.driveFolderId }, data: { driveFolderId: target } });
  }
  static syncName(file: StoredFile, target: string) {
    return prisma.$transaction(async tx => {
      const result = await tx.storedFile.updateMany({ where: { id: file.id, status: "READY", driveFileId: file.driveFileId,
        fileName: file.fileName }, data: { fileName: target } });
      if (result.count) await tx.uploadImageResult.updateMany({ where: { storedFileId: file.id }, data: { fileName: target } });
      return result;
    });
  }
  static project(id: string) { return prisma.project.findUnique({ where: { id } }); }
  static area(id: string) { return prisma.area.findUnique({ where: { id }, include: { project: true } }); }
  static report(id: string) { return prisma.dailyReport.findUnique({ where: { id }, include: { area } }); }
  static reportSession(id: string) { return prisma.reportUploadSession.findUnique({ where: { id }, include: { area } }); }
  static managerSession(reportId: string) { return prisma.siteManagerReportSubmission.findUnique({ where: { reportId }, include: { area } }); }
  static payee(id: string) { return prisma.externalPayee.findUnique({ where: { id } }); }
  static projects(after?: string) {
    return prisma.project.findMany({ where: { ...(after && { id: { gt: after } }), deletedAt: null },
      select: { id: true, name: true, code: true }, orderBy: { id: "asc" }, take: 100 });
  }
}
