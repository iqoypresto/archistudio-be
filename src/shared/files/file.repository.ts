import { prisma } from "../../core/config/prisma.client.js";

export class FileRepository {
  static findById(id: string) {
    return prisma.storedFile.findUnique({
      where: { id },
      include: {
        reportPhoto: { select: { report: { select: {
          supervisorId: true,
          reportDate: true,
          area: { select: { deletedAt: true, project: { select: { deletedAt: true } },
            assignments: { select: { supervisorId: true, startDate: true, endDate: true } },
            siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } },
          } },
        } } } },
        paymentRecord: { select: { id: true } },
        agentPayment: { select: { id: true } },
        drawing: { select: { projectId: true } },
        projectDocument: { select: { id: true } },
        commsEntry: { select: { projectId: true } },
        siteManagerReportPhoto: { select: { report: { select: {
          authorId: true,
          type: true,
          routineWeekStart: true,
          eventDate: true,
          submittedAt: true,
          area: { select: { deletedAt: true, project: { select: { deletedAt: true } }, siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } } } },
        } } } },
        expensePhoto: { select: { expense: { select: {
          supervisorId: true, expenseDate: true,
          area: { select: { deletedAt: true, project: { select: { deletedAt: true } }, siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } } } },
        } } } },
        expenseProof: { select: {
          supervisorId: true, expenseDate: true,
          area: { select: { deletedAt: true, project: { select: { deletedAt: true } }, siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } } } },
        } },
      },
    });
  }
}
