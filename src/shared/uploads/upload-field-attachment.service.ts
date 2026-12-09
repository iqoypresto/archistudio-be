import { BUSINESS_TIMEZONE } from "../../core/time/business-date.js";
import { Role, StoragePurpose, StorageTargetType } from "@prisma/client";
import { toBusinessDateString } from "../../core/time/business-date.js";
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
      FieldAttachmentUploadService.assertManagerAssignment(area, user);
      return { purpose: StoragePurpose.SITE_MANAGER_REPORT_PHOTO, targetType: StorageTargetType.SITE_MANAGER_REPORT, targetId: body.reportId, targetQualifier: area.id };
    }
    if (user.role !== Role.SUPERVISOR) throw new ResponseError("FORBIDDEN");
    await ExpenseContextService.resolve(user.id, body.expenseDate, body);
    if (area.projectId !== body.projectId) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return { purpose: StoragePurpose.EXPENSE_PROOF, targetType: StorageTargetType.EXPENSE, targetId: body.expenseId, targetQualifier: area.id };
  }

  private static assertManagerAssignment(area: NonNullable<Awaited<ReturnType<typeof UploadRepository.findAreaWithAssignments>>>, user: AuthenticatedUser): void {
    if (user.role !== Role.SITE_MANAGER) throw new ResponseError("FORBIDDEN");
    const today = toBusinessDateString(new Date(), BUSINESS_TIMEZONE);
    const allowed = area.siteManagerAssignments.some((item) => item.siteManagerId === user.id &&
      today >= item.startDate.toISOString().slice(0, 10) && (!item.endDate || today <= item.endDate.toISOString().slice(0, 10)));
    if (!allowed) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  }

}
