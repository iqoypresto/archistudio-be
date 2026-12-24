import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { ReportObligationService } from "../src/workspaces/fields/supervisor/reports/report-obligation.service.js";
import { ReportDirectService } from "../src/workspaces/fields/supervisor/reports/report-direct.service.js";
import { ReportController } from "../src/workspaces/fields/supervisor/reports/report.controller.js";
import { ReportService } from "../src/shared/reporting/report.service.js";
import { ReportReadService } from "../src/shared/reporting/report-read.service.js";
import { ReportUploadSessionService } from "../src/shared/reporting/report-upload-session.service.js";
import { DriveStorageCleanupService } from "../src/shared/uploads/drive-storage-cleanup.service.js";

const actor: AuthenticatedUser = { id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "Supervisor", jobTitle: "Supervisor" };
const response = {} as Response;
const uuid = "11111111-1111-4111-8111-111111111111";
const request = (user: AuthenticatedUser | undefined, values: { query?: object; params?: object; body?: object } = {}) =>
  ({ user, query: values.query ?? {}, params: values.params ?? {}, body: values.body ?? {} }) as unknown as Request;

afterEach(() => vi.restoreAllMocks());

describe("ReportController", () => {
  it("forwards validated archive, obligation, report, detail, submit, and upload-session requests", async () => {
    const paginated = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(response);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(response);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(response);
    vi.spyOn(ReportReadService, "list").mockResolvedValue({ items: ["archive"], meta: { totalItems: 1 }, tabCounts: { active: 1 } } as never);
    vi.spyOn(ReportObligationService, "getMyAreasStatus").mockResolvedValue(["area-status"] as never);
    vi.spyOn(ReportObligationService, "listMyReportWorkItems").mockResolvedValue({ items: ["work-item"], meta: { totalItems: 1 } } as never);
    vi.spyOn(ReportService, "listReports").mockResolvedValue({ items: ["report"], meta: { totalItems: 1 } } as never);
    vi.spyOn(ReportService, "getReportById").mockResolvedValue({ id: uuid } as never);
    vi.spyOn(ReportDirectService, "submit").mockResolvedValue({ id: "created-report" } as never);
    vi.spyOn(ReportUploadSessionService, "create").mockResolvedValue({ id: uuid, expiresAt: new Date("2026-12-24T00:00:00Z") } as never);
    vi.spyOn(ReportUploadSessionService, "cancel").mockResolvedValue({ cancelled: true } as never);

    await ReportController.listArchive(request(actor), response);
    vi.mocked(ReportReadService.list).mockResolvedValueOnce({ items: ["archive-no-counts"], meta: { totalItems: 0 } } as never);
    await ReportController.listArchive(request(actor), response);
    await ReportController.getMyAreasStatus(request(actor), response);
    await ReportController.listMyReportWorkItems(request(actor), response);
    await ReportController.listReports(request(actor), response);
    vi.mocked(ReportService.listReports).mockResolvedValueOnce({ items: ["report-counts"], meta: { totalItems: 1 }, tabCounts: { late: 1 } } as never);
    await ReportController.listReports(request(actor), response);
    await ReportController.getReportById(request(actor, { params: { id: uuid } }), response);
    await ReportController.submitNew(request(actor, { body: {
      sessionId: uuid, areaId: uuid, reportDate: "2026-12-22", reportType: "WORK",
      photos: [{ storedFileId: uuid, sortOrder: 0 }],
    } }), response);
    await ReportController.createUploadSession(request(actor, { body: { areaId: uuid, reportDate: "2026-12-22" } }), response);
    await ReportController.cancelUploadSession(request(actor, { params: { sessionId: uuid } }), response);

    expect(ReportObligationService.getMyAreasStatus).toHaveBeenCalledWith(actor.id);
    expect(ReportObligationService.listMyReportWorkItems).toHaveBeenCalledWith(actor.id, expect.objectContaining({ status: "ALL" }));
    expect(ReportService.getReportById).toHaveBeenCalledWith(uuid, actor);
    expect(ReportDirectService.submit).toHaveBeenCalledWith(expect.objectContaining({ sessionId: uuid, areaId: uuid }), actor);
    expect(ReportUploadSessionService.create).toHaveBeenCalledWith({ areaId: uuid, reportDate: "2026-12-22" }, actor);
    expect(ReportUploadSessionService.cancel).toHaveBeenCalledWith(uuid, actor);
    expect(paginated).toHaveBeenCalledTimes(5);
    expect(ok).toHaveBeenCalledTimes(3);
    expect(created).toHaveBeenCalledTimes(2);
  });

  it("requires authentication, validates user inputs, and aggregates cleanup results", async () => {
    const noUser = request(undefined, { params: { id: uuid, sessionId: uuid }, body: {}, query: {} });
    for (const handler of [
      () => ReportController.listArchive(noUser, response), () => ReportController.getMyAreasStatus(noUser, response),
      () => ReportController.listMyReportWorkItems(noUser, response), () => ReportController.listReports(noUser, response),
      () => ReportController.getReportById(noUser, response), () => ReportController.submitNew(noUser, response),
      () => ReportController.createUploadSession(noUser, response), () => ReportController.cancelUploadSession(noUser, response),
    ]) await expect(handler()).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    const submit = vi.spyOn(ReportDirectService, "submit");
    await expect(ReportController.submitNew(request(actor, { body: { reportType: "WORK" } }), response))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ReportController.getReportById(request(actor, { params: { id: "bad-id" } }), response))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(submit).not.toHaveBeenCalled();

    vi.spyOn(ReportUploadSessionService, "cleanupExpired").mockResolvedValue({ sessions: 2, photosDeleted: 3, failures: 1 } as never);
    vi.spyOn(DriveStorageCleanupService, "cleanupExpiredAndPending").mockResolvedValue({ filesDeleted: 4, failures: 2 } as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(response);
    await ReportController.cleanupUploadSessions(request(undefined), response);
    expect(ok).toHaveBeenCalledWith(response, expect.any(String), { sessions: 2, photosDeleted: 3, filesDeleted: 4, failures: 3 });
  });
});
