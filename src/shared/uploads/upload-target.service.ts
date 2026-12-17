import { FieldAttachmentUploadService } from "./upload-field-attachment.service.js";
import { Role, StoragePurpose, StorageTargetType, type PayeeType } from "@prisma/client";

import { isCommsMutationAllowedRole } from "../guards/role-policy.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

import { ProjectReadService as ProjectService } from "../projects/project-read.service.js";
import { ReportUploadSessionService } from "../reporting/report-upload-session.service.js";
import { UploadRepository } from "./upload.repository.js";

import type { FieldAttachmentUploadBody, FieldUploadBody, OfficeUploadBody, UploadInitBody } from "./upload.type.js";

interface OfficeUploadTarget {
  purpose: StoragePurpose;
  targetType: StorageTargetType;
  targetId: string;
  targetQualifier: string | null;
  paymentProofName?: {
    payeeType: PayeeType;
    payeeName: string;
    contentType: string;
  };
}
function assertSupervisorScope(area: Awaited<ReturnType<typeof UploadRepository.findAreaWithAssignments>>, userId: string, reportDate: string): asserts area is NonNullable<typeof area> {
  if (!area) throw new ResponseError("RESOURCE_NOT_FOUND");
  const assignments = area.assignments.filter((item) => item.supervisorId === userId);
  const assigned = assignments.some((item) => reportDate >= item.startDate.toISOString().slice(0, 10) &&
    (!item.endDate || reportDate <= item.endDate.toISOString().slice(0, 10)));
  if (!assigned) throw new ResponseError(assignments.length ? "ASSIGNMENT_ENDED" : "AREA_SCOPE_FORBIDDEN");
}
export class UploadTargetService {
protected static async resolveTarget(body: UploadInitBody, user: AuthenticatedUser) {
    if ("reportSessionId" in body) return UploadTargetService.resolveReportTarget(body, user);
    if ("areaId" in body) return FieldAttachmentUploadService.resolve(body as FieldAttachmentUploadBody, user);
    return UploadTargetService.resolveOfficeTarget(body, user);
  }
protected static async resolveReportTarget(body: FieldUploadBody, user: AuthenticatedUser) {
    if (user.role !== Role.SUPERVISOR) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const area = await UploadRepository.findAreaWithAssignments(body.areaId);
    assertSupervisorScope(area, user.id, body.reportDate);
    await ReportUploadSessionService.assertCanSign({ sessionId: body.reportSessionId, areaId: body.areaId, reportDate: body.reportDate }, user);
    if (await UploadRepository.countReportSessionPhotos(body.reportSessionId) >= 15) throw new ResponseError("INVALID_PHOTO_COUNT");
    return {
      purpose: StoragePurpose.REPORT_PHOTO,
      targetType: StorageTargetType.REPORT_UPLOAD_SESSION,
      targetId: body.reportSessionId,
      targetQualifier: null,
      reportSessionId: body.reportSessionId,
      reportDate: body.reportDate,
      photoOrder: body.photoOrder,
      projectCode: area.project.code,
      areaCode: area.code,
    };
  }
protected static async resolveOfficeTarget(body: OfficeUploadBody, user: AuthenticatedUser): Promise<OfficeUploadTarget> {
    const target = UploadTargetService.officeTarget(body);
    if (body.purpose === "comms-attachment") {
      if (!isCommsMutationAllowedRole(user.role)) throw new ResponseError("FORBIDDEN");
      await ProjectService.assertCanAccessProject(user, body.projectId);
    } else if (user.role !== Role.OWNER) throw new ResponseError("FORBIDDEN");
    if (body.purpose === "payment-proof") {
      const payee = await UploadRepository.findPayeeForUpload(body.payeeId);
      if (!payee) throw new ResponseError("RESOURCE_NOT_FOUND");
      return {
        ...target,
        paymentProofName: {
          payeeType: payee.type,
          payeeName: payee.name,
          contentType: body.file.contentType,
        },
      };
    }
    await UploadTargetService.assertOfficeTargetExists(body);
    return target;
  }
protected static officeTarget(body: OfficeUploadBody): OfficeUploadTarget {
    if (body.purpose === "report-photo") return { purpose: StoragePurpose.REPORT_PHOTO, targetType: StorageTargetType.REPORT, targetId: body.reportId, targetQualifier: null };
    if (body.purpose === "payment-proof") return { purpose: StoragePurpose.PAYMENT_PROOF, targetType: StorageTargetType.PAYEE, targetId: body.payeeId, targetQualifier: null };
    if (body.purpose === "drawing") return { purpose: StoragePurpose.DRAWING, targetType: StorageTargetType.PROJECT, targetId: body.projectId, targetQualifier: null };
    if (body.purpose === "project-document") return { purpose: StoragePurpose.PROJECT_DOCUMENT, targetType: StorageTargetType.PROJECT, targetId: body.projectId, targetQualifier: body.type };
    return { purpose: StoragePurpose.COMMS_ATTACHMENT, targetType: StorageTargetType.PROJECT, targetId: body.projectId, targetQualifier: null };
  }
protected static async assertOfficeTargetExists(body: OfficeUploadBody): Promise<void> {
    const exists = body.purpose === "report-photo"
      ? await UploadRepository.reportExists(body.reportId)
      : body.purpose === "payment-proof"
        ? await UploadRepository.payeeExists(body.payeeId)
        : await UploadRepository.projectAcceptsFiles(body.projectId);
    if (!exists) throw new ResponseError("RESOURCE_NOT_FOUND");
  }
}
