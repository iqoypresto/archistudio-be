import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ExpenseContextService } from "../src/shared/finance/expense-context.service.js";
import { SiteManagerSessionRepository } from "../src/shared/site-manager-reports/site-manager-session.repository.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import type { FieldAttachmentUploadBody } from "../src/shared/uploads/upload.type.js";
import { FieldAttachmentUploadService } from "../src/shared/uploads/upload-field-attachment.service.js";

const manager: AuthenticatedUser = { id: "manager-1", role: Role.SITE_MANAGER, username: "manager", name: "Manager", jobTitle: "Site Manager" };
const supervisor: AuthenticatedUser = { id: "supervisor-1", role: Role.SUPERVISOR, username: "supervisor", name: "Supervisor", jobTitle: "Supervisor" };
const areaId = "8a33ed2e-9f4a-4cf0-ae75-20d47b57ed5d";
const reportId = "45b8dc8e-0d28-4141-b8b0-c835be68d2b9";
const projectId = "f982bf15-5a31-45e4-a7bc-58a5b609bb4b";
const area = { id: areaId, projectId, code: "A1", project: { code: "P1" } };
const file = { fileName: "evidence.jpg", contentType: "image/jpeg", fileSizeBytes: 100 };

afterEach(() => vi.restoreAllMocks());

describe("FieldAttachmentUploadService", () => {
  it("resolves weekly and urgent report-photo targets and rejects invalid scope", async () => {
    const findArea = vi.spyOn(UploadRepository, "findAreaWithAssignments").mockResolvedValue(area as never);
    const assertUpload = vi.spyOn(SiteManagerSessionRepository, "assertUpload").mockResolvedValue({
      type: "WEEKLY", weekStart: new Date("2026-12-21T00:00:00.000Z"), eventDate: null,
    } as never);
    const weekly: FieldAttachmentUploadBody = { purpose: "site-manager-report-photo", areaId, reportId, file };

    findArea.mockResolvedValueOnce(null as never);
    await expect(FieldAttachmentUploadService.resolve(weekly, manager)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(FieldAttachmentUploadService.resolve(weekly, supervisor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    assertUpload.mockResolvedValueOnce({ type: "WEEKLY", weekStart: null, eventDate: null } as never);
    await expect(FieldAttachmentUploadService.resolve(weekly, manager)).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });

    await expect(FieldAttachmentUploadService.resolve(weekly, manager)).resolves.toMatchObject({
      purpose: "SITE_MANAGER_REPORT_PHOTO", targetType: "SITE_MANAGER_REPORT", targetId: reportId,
      targetQualifier: areaId, storage: { projectCode: "P1", areaCode: "A1", reportDate: "2026-12-21", photoOrder: 1, reportKind: "SM_WEEKLY" },
    });
    assertUpload.mockResolvedValueOnce({ type: "URGENT", weekStart: null, eventDate: new Date("2026-12-22T00:00:00Z") } as never);
    await expect(FieldAttachmentUploadService.resolve({ ...weekly, photoOrder: 4 }, manager)).resolves.toMatchObject({
      storage: { reportDate: "2026-12-22", photoOrder: 4, reportKind: "SM_URGENT" },
    });
    expect(assertUpload).toHaveBeenCalledWith(reportId, manager.id, areaId);
  });

  it("resolves expense proofs only for supervisors and matching projects", async () => {
    const findArea = vi.spyOn(UploadRepository, "findAreaWithAssignments").mockResolvedValue(area as never);
    const resolveExpense = vi.spyOn(ExpenseContextService, "resolve").mockResolvedValue({} as never);
    const expense: FieldAttachmentUploadBody = {
      purpose: "expense-proof", areaId, projectId, expenseId: "expense-1", expenseDate: "2026-12-22", file,
    };

    await expect(FieldAttachmentUploadService.resolve(expense, manager)).rejects.toMatchObject({ code: "FORBIDDEN" });
    findArea.mockResolvedValueOnce(null as never);
    await expect(FieldAttachmentUploadService.resolve(expense, supervisor)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    findArea.mockResolvedValueOnce({ ...area, projectId: "other-project" } as never);
    await expect(FieldAttachmentUploadService.resolve(expense, supervisor)).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });

    await expect(FieldAttachmentUploadService.resolve(expense, supervisor)).resolves.toMatchObject({
      purpose: "EXPENSE_PROOF", targetType: "EXPENSE", targetId: "expense-1", targetQualifier: areaId,
      storage: { projectId, projectCode: "P1", expenseDate: "2026-12-22" },
    });
    expect(resolveExpense).toHaveBeenCalledWith(supervisor.id, "2026-12-22", expense);
  });
});
