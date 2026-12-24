import { Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "../src/core/security/express.js";

vi.mock("../src/shared/uploads/drive-storage-cleanup.service.js", () => ({
  DriveStorageCleanupService: { cleanupExpiredAndPending: vi.fn() },
}));
vi.mock("../src/shared/uploads/upload-cleaner.repository.js", () => ({
  UploadCleanerRepository: { hasPendingForManagerReport: vi.fn() },
}));
vi.mock("../src/shared/site-manager-reports/site-manager-write.repository.js", () => ({
  SiteManagerWriteRepository: { context: vi.fn(), existingWeekly: vi.fn() },
}));
vi.mock("../src/shared/site-manager-reports/site-manager-session.repository.js", () => ({
  SiteManagerSessionRepository: { initialize: vi.fn(), owned: vi.fn(), files: vi.fn(), cancel: vi.fn() },
}));

import { DriveStorageCleanupService } from "../src/shared/uploads/drive-storage-cleanup.service.js";
import { UploadCleanerRepository } from "../src/shared/uploads/upload-cleaner.repository.js";
import { SiteManagerWriteRepository } from "../src/shared/site-manager-reports/site-manager-write.repository.js";
import { SiteManagerSessionRepository } from "../src/shared/site-manager-reports/site-manager-session.repository.js";
import { ManagerContextService } from "../src/workspaces/fields/site-manager/reports/site-manager-context.service.js";

const manager: AuthenticatedUser = { id: "sm-1", role: Role.SITE_MANAGER, name: "Budi", username: "budi", jobTitle: "SM" };
const owner: AuthenticatedUser = { ...manager, id: "owner", role: Role.OWNER };
const area = { id: "area-1", name: "Struktur", project: { id: "project-1", name: "Villa" } };
const sessionId = "session-1";

beforeEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.mocked(SiteManagerWriteRepository.context).mockResolvedValue(area as never);
});

describe("ManagerContextService coverage", () => {
  it("returns weekly form context and marks an existing report as blocked", async () => {
    vi.mocked(SiteManagerWriteRepository.existingWeekly).mockResolvedValue({ id: "report-1" } as never);
    const result = await ManagerContextService.form(manager, { areaId: "area-1", type: "WEEKLY", weekStart: "2026-12-07" });
    expect(result).toMatchObject({ weekEnd: "2026-12-13", area, canCreate: false, reportId: "report-1", blockedReason: expect.any(String) });
    expect(SiteManagerWriteRepository.context).toHaveBeenCalledWith(expect.objectContaining({ authorId: manager.id, weekStart: new Date("2026-12-07T00:00:00.000Z") }));
  });

  it("returns urgent period context without checking weekly duplicates", async () => {
    const result = await ManagerContextService.form(manager, { areaId: "area-1", type: "URGENT", eventDate: "2026-12-09" });
    expect(result).toMatchObject({ weekEnd: undefined, canCreate: true, reportId: null, blockedReason: null });
    expect(result.periodLabel).toContain("Tanggal kejadian");
    expect(SiteManagerWriteRepository.existingWeekly).not.toHaveBeenCalled();
  });

  it("leaves period label empty when an urgent service call has no optional event date", async () => {
    const result = await ManagerContextService.form(manager, { areaId: "area-1", type: "URGENT" });
    expect(result.periodLabel).toBeNull();
    expect(SiteManagerWriteRepository.existingWeekly).not.toHaveBeenCalled();
  });

  it("rejects non-Site-Manager form requests before checking repository scope", async () => {
    await expect(ManagerContextService.form(owner, { areaId: "area-1", type: "URGENT", eventDate: "2026-12-09" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(SiteManagerWriteRepository.context).not.toHaveBeenCalled();
  });

  it("initializes a weekly session and returns its derived period", async () => {
    const expiresAt = new Date("2026-12-22T00:00:00.000Z");
    vi.mocked(SiteManagerSessionRepository.initialize).mockResolvedValue({
      id: sessionId, reportId: "report-1", expiresAt, status: "OPEN", area, type: "WEEKLY",
    } as never);
    const result = await ManagerContextService.initialize(manager, {
      reportId: "report-1", areaId: "area-1", type: "WEEKLY", weekStart: "2026-12-07",
    });
    expect(SiteManagerSessionRepository.initialize).toHaveBeenCalledWith("report-1", expect.objectContaining({ authorId: manager.id }));
    expect(result).toMatchObject({ sessionId, status: "OPEN", context: { weekEnd: "2026-12-13", area } });
  });

  it("rejects non-Site-Manager status requests and reports missing owned sessions", async () => {
    await expect(ManagerContextService.status(owner, sessionId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.mocked(SiteManagerSessionRepository.owned).mockResolvedValue(null);
    await expect(ManagerContextService.status(manager, sessionId)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    expect(SiteManagerSessionRepository.files).not.toHaveBeenCalled();
  });

  it("expires stale OPEN sessions, lists files for active sessions, and omits files after submission", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T00:00:00.000Z"));
    vi.mocked(SiteManagerSessionRepository.owned).mockResolvedValue({
      reportId: "report-1", status: "OPEN", expiresAt: new Date("2026-12-20T00:00:00.000Z"), submittedReportId: null,
    } as never);
    const expired = await ManagerContextService.status(manager, sessionId);
    expect(expired).toMatchObject({ status: "EXPIRED", files: [] });

    vi.mocked(SiteManagerSessionRepository.owned).mockResolvedValue({
      reportId: "report-1", status: "OPEN", expiresAt: new Date("2026-12-22T00:00:00.000Z"), submittedReportId: null,
    } as never);
    vi.mocked(SiteManagerSessionRepository.files).mockResolvedValue([{ id: "file-1" }] as never);
    expect(await ManagerContextService.status(manager, sessionId)).toMatchObject({ status: "OPEN", files: [{ id: "file-1" }] });

    vi.mocked(SiteManagerSessionRepository.owned).mockResolvedValue({
      reportId: "report-1", status: "SUBMITTED", expiresAt: new Date("2026-12-20T00:00:00.000Z"), submittedReportId: "report-1",
    } as never);
    expect(await ManagerContextService.status(manager, sessionId)).toMatchObject({ status: "SUBMITTED", files: [] });
  });

  it("cancels a session, cleans pending drive files, and reports cleanup status", async () => {
    await expect(ManagerContextService.cancel(owner, sessionId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(SiteManagerSessionRepository.cancel).not.toHaveBeenCalled();
    vi.mocked(DriveStorageCleanupService.cleanupExpiredAndPending).mockResolvedValue({ filesDeleted: 3 } as never);
    vi.mocked(UploadCleanerRepository.hasPendingForManagerReport).mockResolvedValue(true);
    const result = await ManagerContextService.cancel(manager, sessionId);
    expect(SiteManagerSessionRepository.cancel).toHaveBeenCalledWith(sessionId, manager.id);
    expect(DriveStorageCleanupService.cleanupExpiredAndPending).toHaveBeenCalledWith(undefined, sessionId, { maxFiles: 20, timeoutMs: 8000 });
    expect(result).toEqual({ status: "CANCELLED", cancelled: true, photosDeleted: 3, cleanupPending: true });
  });
});
