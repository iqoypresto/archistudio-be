import { FieldAttachmentUploadService } from "./upload-field-attachment.service.js";
import { Role, StoragePurpose, StorageTargetType } from "@prisma/client";
import type { UploadStorageContext } from "./upload-file-name.helper.js";
import { assertFileAllowed } from "./upload-file.policy.js";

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
  storage: UploadStorageContext;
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
    return {
      purpose: StoragePurpose.REPORT_PHOTO,
      targetType: StorageTargetType.REPORT_UPLOAD_SESSION,
      targetId: body.reportSessionId,
      targetQualifier: null,
      reportSessionId: body.reportSessionId,
      storage: { projectId: area.projectId, projectCode: area.project.code, areaCode: area.code,
        reportDate: body.reportDate, photoOrder: body.photoOrder, reportKind: "SPV" as const },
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
        storage: { payeeType: payee.type, payeeName: payee.name },
      };
    }
    await UploadTargetService.assertOfficeTargetExists(body);
    assertFileAllowed(body.file, target.purpose);
    return { ...target, storage: await UploadTargetService.officeStorage(body) };
  }
protected static officeTarget(body: OfficeUploadBody): Omit<OfficeUploadTarget, "storage"> {
    if (body.purpose === "report-photo") return { purpose: StoragePurpose.REPORT_PHOTO, targetType: StorageTargetType.REPORT, targetId: body.reportId, targetQualifier: null };
    if (body.purpose === "payment-proof") return { purpose: StoragePurpose.PAYMENT_PROOF, targetType: StorageTargetType.PAYEE, targetId: body.payeeId, targetQualifier: null };
    if (body.purpose === "drawing") return { purpose: StoragePurpose.DRAWING, targetType: StorageTargetType.PROJECT, targetId: body.projectId, targetQualifier: null };
    if (body.purpose === "project-document") return { purpose: StoragePurpose.PROJECT_DOCUMENT, targetType: StorageTargetType.PROJECT, targetId: body.projectId, targetQualifier: body.type };
    return { purpose: StoragePurpose.COMMS_ATTACHMENT, targetType: StorageTargetType.PROJECT, targetId: body.projectId, targetQualifier: null };
  }
protected static async officeStorage(body: OfficeUploadBody): Promise<UploadStorageContext> {
    if (body.purpose === "report-photo") {
      const report = await UploadRepository.findReportFolderContext(body.reportId);
      if (!report) throw new ResponseError("RESOURCE_NOT_FOUND");
      return { projectId: report.area.projectId, projectCode: report.area.project.code, areaCode: report.area.code,
        reportDate: report.reportDate.toISOString().slice(0, 10), reportKind: "SPV" };
    }
    if (body.purpose === "payment-proof") throw new ResponseError("INVALID_FILE_REFERENCE");
    const project = await UploadRepository.findProjectFileContext(body.projectId);
    if (!project) throw new ResponseError("RESOURCE_NOT_FOUND");
    return { projectId: project.id, projectCode: project.code, ...(body.purpose === "project-document" && { documentType: body.type }) };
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
