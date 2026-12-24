import { afterEach, describe, expect, it, vi } from "vitest";
import { PayeeType, ProjectDocumentType, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ProjectReadService } from "../src/shared/projects/project-read.service.js";
import { ReportUploadSessionService } from "../src/shared/reporting/report-upload-session.service.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import type { FieldUploadBody, OfficeUploadBody, UploadInitBody } from "../src/shared/uploads/upload.type.js";
import { UploadTargetService } from "../src/shared/uploads/upload-target.service.js";
import { FieldAttachmentUploadService } from "../src/shared/uploads/upload-field-attachment.service.js";

const owner: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const supervisor: AuthenticatedUser = { id: "supervisor-1", role: Role.SUPERVISOR, username: "supervisor", name: "Supervisor", jobTitle: "Supervisor" };
const areaId = "8a33ed2e-9f4a-4cf0-ae75-20d47b57ed5d";
const projectId = "45b8dc8e-0d28-4141-b8b0-c835be68d2b9";
const reportId = "f982bf15-5a31-45e4-a7bc-58a5b609bb4b";
const payeeId = "ef4e248d-a8f9-419e-9d0a-aea57379c199";
const area = { id: areaId, projectId, code: "A1", project: { code: "P1" }, assignments: [
  { supervisorId: supervisor.id, startDate: new Date("2026-01-01T00:00:00Z"), endDate: null },
] };
const photoFile = { fileName: "photo.jpg", contentType: "image/jpeg", fileSizeBytes: 100 };
const pdfFile = { fileName: "contract.pdf", contentType: "application/pdf", fileSizeBytes: 200 };

class ExposedUploadTargetService extends UploadTargetService {
  static resolve(body: UploadInitBody, user: AuthenticatedUser) { return super.resolveTarget(body, user); }
  static target(body: OfficeUploadBody) { return super.officeTarget(body); }
  static storage(body: OfficeUploadBody) { return super.officeStorage(body); }
  static assertExists(body: OfficeUploadBody) { return super.assertOfficeTargetExists(body); }
}

afterEach(() => vi.restoreAllMocks());

describe("UploadTargetService", () => {
  it("validates supervisor assignment scopes and creates report-upload targets", async () => {
    const reportBody: FieldUploadBody = {
      reportSessionId: reportId, areaId, reportDate: "2026-12-22", photoOrder: 3, file: photoFile,
    };
    const findArea = vi.spyOn(UploadRepository, "findAreaWithAssignments").mockResolvedValue(area as never);
    const assertCanSign = vi.spyOn(ReportUploadSessionService, "assertCanSign").mockResolvedValue(undefined as never);

    await expect(ExposedUploadTargetService.resolve(reportBody, owner)).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    findArea.mockResolvedValueOnce(null as never);
    await expect(ExposedUploadTargetService.resolve(reportBody, supervisor)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    findArea.mockResolvedValueOnce({ ...area, assignments: [] } as never);
    await expect(ExposedUploadTargetService.resolve(reportBody, supervisor)).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    findArea.mockResolvedValueOnce({ ...area, assignments: [{ supervisorId: supervisor.id, startDate: new Date("2026-01-01T00:00:00Z"), endDate: new Date("2026-12-01T00:00:00Z") }] } as never);
    await expect(ExposedUploadTargetService.resolve(reportBody, supervisor)).rejects.toMatchObject({ code: "ASSIGNMENT_ENDED" });

    await expect(ExposedUploadTargetService.resolve(reportBody, supervisor)).resolves.toMatchObject({
      purpose: "REPORT_PHOTO", targetType: "REPORT_UPLOAD_SESSION", targetId: reportId, targetQualifier: null,
      reportSessionId: reportId, storage: { projectId, projectCode: "P1", areaCode: "A1", reportDate: "2026-12-22", photoOrder: 3, reportKind: "SPV" },
    });
    expect(assertCanSign).toHaveBeenCalledWith({ sessionId: reportId, areaId, reportDate: "2026-12-22" }, supervisor);
  });

  it("delegates field attachments to their dedicated resolver", async () => {
    const fieldResolve = vi.spyOn(FieldAttachmentUploadService, "resolve").mockResolvedValue({ purpose: "EXPENSE_PROOF" } as never);
    const body: UploadInitBody = { purpose: "expense-proof", areaId, projectId, expenseId: "expense-1", expenseDate: "2026-12-22", file: photoFile };
    await expect(ExposedUploadTargetService.resolve(body, supervisor)).resolves.toMatchObject({ purpose: "EXPENSE_PROOF" });
    expect(fieldResolve).toHaveBeenCalledWith(body, supervisor);
  });

  it("resolves office target variants, enforces role access, and handles missing contexts", async () => {
    const report: OfficeUploadBody = { purpose: "report-photo", reportId, file: photoFile };
    const payment: OfficeUploadBody = { purpose: "payment-proof", payeeId, file: photoFile };
    const drawing: OfficeUploadBody = { purpose: "drawing", projectId, file: photoFile };
    const document: OfficeUploadBody = { purpose: "project-document", projectId, type: ProjectDocumentType.QUOTATION, file: pdfFile };
    const comms: OfficeUploadBody = { purpose: "comms-attachment", projectId, file: pdfFile };
    const reportExists = vi.spyOn(UploadRepository, "reportExists").mockResolvedValue(true);
    const reportContext = vi.spyOn(UploadRepository, "findReportFolderContext").mockResolvedValue({
      reportDate: new Date("2026-12-22T00:00:00Z"), area: { projectId, code: "A1", project: { code: "P1" } },
    } as never);
    const payee = vi.spyOn(UploadRepository, "findPayeeForUpload").mockResolvedValue({ id: payeeId, type: PayeeType.AGENT, name: "Ayu" } as never);
    const payeeExists = vi.spyOn(UploadRepository, "payeeExists").mockResolvedValue(true);
    const projectAccepts = vi.spyOn(UploadRepository, "projectAcceptsFiles").mockResolvedValue(true);
    const projectContext = vi.spyOn(UploadRepository, "findProjectFileContext").mockResolvedValue({ id: projectId, code: "P1" } as never);
    const projectAccess = vi.spyOn(ProjectReadService, "assertCanAccessProject").mockResolvedValue({ id: projectId } as never);

    await expect(ExposedUploadTargetService.resolve(payment, supervisor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(ExposedUploadTargetService.resolve(comms, supervisor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(ExposedUploadTargetService.resolve(report, owner)).resolves.toMatchObject({
      purpose: "REPORT_PHOTO", targetType: "REPORT", targetId: reportId, storage: { reportDate: "2026-12-22", reportKind: "SPV" },
    });
    await expect(ExposedUploadTargetService.resolve(payment, owner)).resolves.toMatchObject({
      purpose: "PAYMENT_PROOF", targetType: "PAYEE", targetId: payeeId, storage: { payeeType: PayeeType.AGENT, payeeName: "Ayu" },
    });
    await expect(ExposedUploadTargetService.resolve(drawing, owner)).resolves.toMatchObject({
      purpose: "DRAWING", targetType: "PROJECT", targetId: projectId, storage: { projectId, projectCode: "P1" },
    });
    await expect(ExposedUploadTargetService.resolve(document, owner)).resolves.toMatchObject({
      purpose: "PROJECT_DOCUMENT", targetQualifier: ProjectDocumentType.QUOTATION,
      storage: { projectId, projectCode: "P1", documentType: ProjectDocumentType.QUOTATION },
    });
    await expect(ExposedUploadTargetService.resolve(comms, owner)).resolves.toMatchObject({
      purpose: "COMMS_ATTACHMENT", targetType: "PROJECT", targetId: projectId,
    });
    expect(projectAccess).toHaveBeenCalledWith(owner, projectId);

    reportExists.mockResolvedValueOnce(false);
    await expect(ExposedUploadTargetService.resolve(report, owner)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    reportContext.mockResolvedValueOnce(null as never);
    await expect(ExposedUploadTargetService.resolve(report, owner)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    payee.mockResolvedValueOnce(null as never);
    await expect(ExposedUploadTargetService.resolve(payment, owner)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    projectAccepts.mockResolvedValueOnce(false);
    await expect(ExposedUploadTargetService.resolve(drawing, owner)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    projectContext.mockResolvedValueOnce(null as never);
    await expect(ExposedUploadTargetService.resolve(drawing, owner)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    expect(payeeExists).not.toHaveBeenCalled();
  });

  it("covers the remaining payment target and payment-storage guards", async () => {
    const payment: OfficeUploadBody = { purpose: "payment-proof", payeeId, file: photoFile };
    const report: OfficeUploadBody = { purpose: "report-photo", reportId, file: photoFile };
    const drawing: OfficeUploadBody = { purpose: "drawing", projectId, file: photoFile };
    const payeeExists = vi.spyOn(UploadRepository, "payeeExists").mockResolvedValue(true);
    const reportExists = vi.spyOn(UploadRepository, "reportExists").mockResolvedValue(true);
    const projectAccepts = vi.spyOn(UploadRepository, "projectAcceptsFiles").mockResolvedValue(true);

    await expect(ExposedUploadTargetService.assertExists(payment)).resolves.toBeUndefined();
    await expect(ExposedUploadTargetService.assertExists(report)).resolves.toBeUndefined();
    await expect(ExposedUploadTargetService.assertExists(drawing)).resolves.toBeUndefined();
    payeeExists.mockResolvedValueOnce(false);
    await expect(ExposedUploadTargetService.assertExists(payment)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(ExposedUploadTargetService.storage(payment)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(payeeExists).toHaveBeenCalledWith(payeeId);
    expect(reportExists).toHaveBeenCalledWith(reportId);
    expect(projectAccepts).toHaveBeenCalledWith(projectId);
  });
});
