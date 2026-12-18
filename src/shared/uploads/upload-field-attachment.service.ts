import { SiteManagerSessionRepository } from "../site-manager-reports/site-manager-session.repository.js";
import { Role, StoragePurpose, StorageTargetType } from "@prisma/client";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { ExpenseContextService } from "../finance/expense-context.service.js";
import { UploadRepository } from "./upload.repository.js";
import type { FieldAttachmentUploadBody } from "./upload.type.js";

export class FieldAttachmentUploadService {
  static async resolve(body: FieldAttachmentUploadBody, user: AuthenticatedUser) {
    const area = await UploadRepository.findAreaWithAssignments(body.areaId);
    if (!area) throw new ResponseError("RESOURCE_NOT_FOUND");
    if (body.purpose === "site-manager-report-photo") {
      if (user.role !== Role.SITE_MANAGER) throw new ResponseError("FORBIDDEN");
      const session = await SiteManagerSessionRepository.assertUpload(body.reportId, user.id, body.areaId);
      const reportDate = session.type === "WEEKLY" ? session.weekStart : session.eventDate;
      if (!reportDate) throw new ResponseError("SM_SESSION_INVALID");
      return { purpose: StoragePurpose.SITE_MANAGER_REPORT_PHOTO, targetType: StorageTargetType.SITE_MANAGER_REPORT, targetId: body.reportId, targetQualifier: area.id,
        storage: { projectId: area.projectId, projectCode: area.project.code, areaCode: area.code,
          reportDate: reportDate.toISOString().slice(0, 10), photoOrder: body.photoOrder ?? 1,
          reportKind: session.type === "WEEKLY" ? "SM_WEEKLY" as const : "SM_URGENT" as const } };
    }
    if (user.role !== Role.SUPERVISOR) throw new ResponseError("FORBIDDEN");
    await ExpenseContextService.resolve(user.id, body.expenseDate, body);
    if (area.projectId !== body.projectId) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return { purpose: StoragePurpose.EXPENSE_PROOF, targetType: StorageTargetType.EXPENSE, targetId: body.expenseId, targetQualifier: area.id,
      storage: { projectId: area.projectId, projectCode: area.project.code, expenseDate: body.expenseDate } };
  }

}
