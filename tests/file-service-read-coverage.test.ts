import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { FileRepository } from "../src/shared/files/file.repository.js";
import { FileService } from "../src/shared/files/file.service.js";
import { ProjectReadService } from "../src/shared/projects/project-read.service.js";
import { SiteManagerSessionRepository } from "../src/shared/site-manager-reports/site-manager-session.repository.js";

const drive = vi.hoisted(() => ({ full: vi.fn(), thumb: vi.fn() }));
vi.mock("../src/core/storage/drive-file.adapter.js", () => ({ streamDriveFile: drive.full, streamDriveThumbnail: drive.thumb }));

const fileId = "file-1";
const user = (id: string, role: Role): AuthenticatedUser => ({ id, role, username: id, name: id, jobTitle: role });
const fileRecord = (values: Record<string, unknown> = {}) => ({
  id: fileId, status: "READY", driveFileId: "drive-1", fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 123,
  purpose: "REPORT_PHOTO", targetType: "REPORT_UPLOAD_SESSION", targetId: "session-1", targetQualifier: null, uploadedById: "user-1",
  reportPhoto: null, paymentRecord: null, agentPayment: null, drawing: null, projectDocument: null, commsEntry: null,
  siteManagerReportPhoto: null, expensePhoto: null, expenseProof: null, ...values,
}) as never;
const reportArea = {
  assignments: [{ supervisorId: "spv-1", startDate: new Date("2026-01-01"), endDate: null }],
  siteManagerAssignments: [{ siteManagerId: "sm-1", startDate: new Date("2020-01-01"), endDate: null }],
};

beforeEach(() => {
  vi.restoreAllMocks();
  drive.full.mockReset().mockResolvedValue({ body: Readable.from(["full-body"]) });
  drive.thumb.mockReset().mockResolvedValue({ body: Readable.from(["thumb-body"]), mimeType: "image/webp", sizeBytes: 9 });
  vi.spyOn(FileRepository, "findById").mockResolvedValue(fileRecord() as never);
  vi.spyOn(FileRepository, "isDrawingArchived").mockResolvedValue(false);
  vi.spyOn(ProjectReadService, "assertCanAccessProject").mockResolvedValue({ id: "project-1" } as never);
  vi.spyOn(SiteManagerSessionRepository, "assertUpload").mockResolvedValue({
    reportId: "submission-1", areaId: "area-1", status: "OPEN", expiresAt: new Date(Date.now() + 60_000),
  } as never);
});

describe("FileService content delivery and authorization", () => {
  it("hides missing, non-ready, unlocated, and unlinked files", async () => {
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(null);
    await expect(FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER))).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ status: "UPLOADING" }));
    await expect(FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER))).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ driveFileId: null }));
    await expect(FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER))).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER))).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  });

  it("streams full or thumbnail content and honors weak, list, and wildcard ETags", async () => {
    vi.mocked(FileRepository.findById).mockResolvedValue(fileRecord({ paymentRecord: { id: "payment-1" } }));
    const thumb = await FileService.openContent(fileId, user("owner-1", Role.OWNER), { variant: "thumb" });
    expect(thumb).toMatchObject({ notModified: false, etag: '"file-1-thumb"', mimeType: "image/webp", sizeBytes: 9 });
    expect(drive.thumb).toHaveBeenCalledWith("drive-1");
    await expect(FileService.openContent(fileId, user("owner-1", Role.OWNER), { variant: "thumb", ifNoneMatch: '"other", W/"file-1-thumb"' }))
      .resolves.toEqual({ notModified: true, etag: '"file-1-thumb"' });
    await expect(FileService.openContent(fileId, user("owner-1", Role.OWNER), { ifNoneMatch: "*" }))
      .resolves.toEqual({ notModified: true, etag: '"file-1-full"' });
    vi.mocked(drive.thumb).mockResolvedValueOnce(null);
    const fallback = await FileService.openContent(fileId, user("owner-1", Role.OWNER), { variant: "thumb" });
    expect(fallback).toMatchObject({ notModified: false, etag: '"file-1-full"', mimeType: "image/jpeg", sizeBytes: 123 });
    expect(drive.full).toHaveBeenCalledWith("drive-1");
    vi.mocked(FileRepository.findById).mockResolvedValue(fileRecord({ mimeType: "application/pdf", paymentRecord: { id: "payment-1" } }));
    await FileService.openContent(fileId, user("owner-1", Role.OWNER), { variant: "thumb" });
    expect(drive.thumb).toHaveBeenCalledTimes(2);
  });

  it("enforces owner, drawing, communication, and open-session access rules", async () => {
    for (const link of [{ paymentRecord: {} }, { agentPayment: {} }, { projectDocument: {} }]) {
      vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord(link));
      await FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER));
      vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord(link));
      await expect(FileService.authorizedMetadata(fileId, user("admin-1", Role.ADMIN))).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ drawing: { id: "drawing-1", projectId: "project-1" } }));
    await FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER));
    expect(FileRepository.isDrawingArchived).not.toHaveBeenCalled();
    vi.mocked(FileRepository.isDrawingArchived).mockResolvedValueOnce(true);
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ drawing: { id: "drawing-1", projectId: "project-1" } }));
    await expect(FileService.authorizedMetadata(fileId, user("admin-1", Role.ADMIN))).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ drawing: { id: "drawing-1", projectId: "project-1" } }));
    await FileService.authorizedMetadata(fileId, user("spv-1", Role.SUPERVISOR));
    expect(ProjectReadService.assertCanAccessProject).toHaveBeenCalledWith(expect.objectContaining({ id: "spv-1" }), "project-1");

    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ commsEntry: { projectId: "project-2" } }));
    await expect(FileService.authorizedMetadata(fileId, { ...user("x", Role.OWNER), role: "GUEST" as Role })).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ commsEntry: { projectId: "project-2" } }));
    await FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER));
    expect(ProjectReadService.assertCanAccessProject).toHaveBeenCalledWith(expect.objectContaining({ id: "sm-1" }), "project-2");

    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ purpose: "SITE_MANAGER_REPORT_PHOTO", targetType: "SITE_MANAGER_REPORT", targetId: "submission-1", targetQualifier: "area-1", uploadedById: "sm-1" }));
    await FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER));
    expect(SiteManagerSessionRepository.assertUpload).toHaveBeenCalledWith("submission-1", "sm-1", "area-1");
  });

  it("checks report, manager-report, and expense history and dates for scoped users", async () => {
    const report = { supervisorId: "spv-1", reportDate: new Date("2026-12-20"), area: reportArea };
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report } }));
    await FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER));
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report: { ...report, supervisorId: "other" } } }));
    await expect(FileService.authorizedMetadata(fileId, user("spv-1", Role.SUPERVISOR))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report } }));
    await FileService.authorizedMetadata(fileId, user("spv-1", Role.SUPERVISOR));
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report: {
      ...report, supervisorId: "sm-1", area: { ...reportArea, assignments: [{ supervisorId: "other", startDate: new Date("2020-01-01"), endDate: null },
        { siteManagerId: "sm-1", startDate: new Date("2020-01-01"), endDate: new Date("2026-12-31") } as never] },
    } } }));
    await FileService.authorizedMetadata(fileId, user("sm-1", Role.SUPERVISOR));
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report: { ...report, area: { ...reportArea, assignments: [] } } } }));
    await expect(FileService.authorizedMetadata(fileId, user("spv-1", Role.SUPERVISOR))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report } }));
    await FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER));
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report: {
      ...report, area: { ...reportArea, siteManagerAssignments: [] },
    } } }));
    await expect(FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report: {
      ...report, area: { ...reportArea, siteManagerAssignments: [{ siteManagerId: "sm-1", startDate: new Date("2020-01-01"), endDate: new Date("2020-01-02") }] },
    } } }));
    await expect(FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ reportPhoto: { report: {
      ...report, area: { ...reportArea, deletedAt: new Date() },
    } } }));
    await expect(FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER))).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    const managerReport = (values: Record<string, unknown> = {}) => ({ authorId: "sm-1", routineWeekStart: null, submittedAt: new Date("2026-12-20"), area: reportArea, ...values });
    for (const values of [
      { routineWeekEnd: new Date("2026-12-20") }, { routineWeekStart: new Date("2026-12-14") },
      { eventDate: new Date("2026-12-20") }, {},
    ]) {
      vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ siteManagerReportPhoto: { report: managerReport(values) } }));
      await FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER));
    }
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ siteManagerReportPhoto: { report: managerReport() } }));
    await FileService.authorizedMetadata(fileId, user("owner-1", Role.OWNER));
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ siteManagerReportPhoto: { report: managerReport() } }));
    await expect(FileService.authorizedMetadata(fileId, user("spv-1", Role.SUPERVISOR))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ siteManagerReportPhoto: { report: managerReport({ area: { siteManagerAssignments: [] } }) } }));
    await expect(FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ siteManagerReportPhoto: { report: managerReport({
      area: { siteManagerAssignments: [{ siteManagerId: "sm-1", startDate: new Date("2020-01-01"), endDate: new Date("2026-12-19") }] },
    }) } }));
    await expect(FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });

    const expense = { supervisorId: "spv-1", expenseDate: new Date("2026-12-20"), area: reportArea };
    for (const actor of [user("owner-1", Role.OWNER), user("admin-1", Role.ADMIN), user("spv-1", Role.SUPERVISOR), user("sm-1", Role.SITE_MANAGER)]) {
      vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ expensePhoto: { expense } }));
      await FileService.authorizedMetadata(fileId, actor);
    }
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ expenseProof: expense }));
    await FileService.authorizedMetadata(fileId, user("spv-1", Role.SUPERVISOR));
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ expenseProof: { ...expense, supervisorId: "other", area: { siteManagerAssignments: [] } } }));
    await expect(FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ expensePhoto: { expense: { ...expense, supervisorId: "other", area: { siteManagerAssignments: [] } } } }));
    await expect(FileService.authorizedMetadata(fileId, user("spv-1", Role.SUPERVISOR))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    vi.mocked(FileRepository.findById).mockResolvedValueOnce(fileRecord({ expensePhoto: { expense: { ...expense,
      area: { siteManagerAssignments: [{ siteManagerId: "sm-1", startDate: new Date("2020-01-01"), endDate: new Date("2026-12-19") }] },
    } } }));
    await expect(FileService.authorizedMetadata(fileId, user("sm-1", Role.SITE_MANAGER))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
  });
});
