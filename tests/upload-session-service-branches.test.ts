import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role, UploadSessionStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { UploadCleanerRepository } from "../src/shared/uploads/upload-cleaner.repository.js";
import { DriveStorageCleanupService } from "../src/shared/uploads/drive-storage-cleanup.service.js";
import { ReportRepository } from "../src/shared/reporting/report.repository.js";
import { ReportUploadSessionRepository } from "../src/shared/reporting/report-upload-session.repository.js";
import { assertReportSubmissionAllowed } from "../src/shared/reporting/report-submission.policy.js";
import { ReportUploadSessionService } from "../src/shared/reporting/report-upload-session.service.js";

vi.mock("../src/shared/uploads/upload-cleaner.repository.js", () => ({ UploadCleanerRepository: { hasPendingForSession: vi.fn() } }));
vi.mock("../src/shared/uploads/drive-storage-cleanup.service.js", () => ({ DriveStorageCleanupService: { cleanupExpiredAndPending: vi.fn() } }));
vi.mock("../src/shared/reporting/report.repository.js", () => ({ ReportRepository: { findAreaContextForSubmit: vi.fn() } }));
vi.mock("../src/shared/reporting/report-upload-session.repository.js", () => ({ ReportUploadSessionRepository: {
  create: vi.fn(), findForSign: vi.fn(), renewForSign: vi.fn(), requestCancellation: vi.fn(), markCleaned: vi.fn(),
} }));
vi.mock("../src/shared/reporting/report-submission.policy.js", () => ({ assertReportSubmissionAllowed: vi.fn() }));

const user: AuthenticatedUser = {
  id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "Supervisor", jobTitle: "Supervisor",
};
const reportDate = "2026-12-22";
const area = {
  project: { id: "project-1", code: "P-1", startDate: new Date("2026-12-01"), endDate: null,
    status: "BERJALAN", timezone: "Asia/Jakarta", routineHolidays: [] },
  assignments: [{ supervisorId: user.id, startDate: new Date("2026-12-01"), endDate: null }],
  reports: [],
};

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ReportUploadSessionService.create", () => {
  it("validates assigned area context and creates a dated 24-hour session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T10:00:00.000Z"));
    vi.mocked(ReportRepository.findAreaContextForSubmit).mockResolvedValue(area as never);
    vi.mocked(ReportUploadSessionRepository.create).mockResolvedValue({ id: "session-1" } as never);

    await expect(ReportUploadSessionService.create({ areaId: "area-1", reportDate }, user))
      .resolves.toEqual({ id: "session-1" });
    expect(ReportRepository.findAreaContextForSubmit).toHaveBeenCalledWith("area-1", reportDate, user.id);
    expect(assertReportSubmissionAllowed).toHaveBeenCalledWith(area, user.id, reportDate, expect.any(Date));
    expect(ReportUploadSessionRepository.create).toHaveBeenCalledWith({
      supervisorId: user.id, areaId: "area-1", reportDate: new Date("2026-12-22T00:00:00.000Z"),
      expiresAt: new Date("2026-12-23T10:00:00.000Z"),
    });
  });

  it("rejects missing area context and an already submitted report", async () => {
    vi.mocked(ReportRepository.findAreaContextForSubmit).mockResolvedValueOnce(null).mockResolvedValueOnce({
      ...area, reports: [{ reportDate: new Date(`${reportDate}T00:00:00.000Z`), status: "SUBMITTED" }],
    } as never);

    await expect(ReportUploadSessionService.create({ areaId: "missing", reportDate }, user))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(ReportUploadSessionService.create({ areaId: "area-1", reportDate }, user))
      .rejects.toMatchObject({ code: "REPORT_ALREADY_EXISTS" });
    expect(ReportUploadSessionRepository.create).not.toHaveBeenCalled();
  });
});

describe("ReportUploadSessionService.assertCanSign", () => {
  it("rejects an out-of-scope session and a lease that could not be renewed", async () => {
    vi.mocked(ReportUploadSessionRepository.findForSign).mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "session-1" } as never);
    vi.mocked(ReportUploadSessionRepository.renewForSign).mockResolvedValue(false);

    await expect(ReportUploadSessionService.assertCanSign({ sessionId: "session-1", areaId: "area-1", reportDate }, user))
      .rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    await expect(ReportUploadSessionService.assertCanSign({ sessionId: "session-1", areaId: "area-1", reportDate }, user))
      .rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    expect(ReportUploadSessionRepository.renewForSign).toHaveBeenCalledOnce();
  });

  it("renews an owned session before returning it", async () => {
    const session = { id: "session-1" };
    vi.mocked(ReportUploadSessionRepository.findForSign).mockResolvedValue(session as never);
    vi.mocked(ReportUploadSessionRepository.renewForSign).mockResolvedValue(true);

    await expect(ReportUploadSessionService.assertCanSign({ sessionId: "session-1", areaId: "area-1", reportDate }, user))
      .resolves.toBe(session);
    expect(ReportUploadSessionRepository.findForSign).toHaveBeenCalledWith(
      "session-1", user.id, "area-1", new Date(`${reportDate}T00:00:00.000Z`),
    );
    expect(ReportUploadSessionRepository.renewForSign).toHaveBeenCalledWith("session-1", user.id);
  });
});

describe("ReportUploadSessionService.cancel and cleanup", () => {
  it("rejects missing or committed/finalizing sessions before Drive cleanup", async () => {
    vi.mocked(ReportUploadSessionRepository.requestCancellation).mockResolvedValueOnce(null)
      .mockResolvedValueOnce(UploadSessionStatus.COMMITTED).mockResolvedValueOnce(UploadSessionStatus.FINALIZING);

    await expect(ReportUploadSessionService.cancel("session-1", user)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(ReportUploadSessionService.cancel("session-1", user)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    await expect(ReportUploadSessionService.cancel("session-1", user)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(DriveStorageCleanupService.cleanupExpiredAndPending).not.toHaveBeenCalled();
  });

  it("returns early for an already cleaned session", async () => {
    vi.mocked(ReportUploadSessionRepository.requestCancellation).mockResolvedValue(UploadSessionStatus.CLEANED);

    await expect(ReportUploadSessionService.cancel("session-1", user)).resolves.toEqual({
      cancelled: true, photosDeleted: 0, cleanupPending: false,
    });
    expect(DriveStorageCleanupService.cleanupExpiredAndPending).not.toHaveBeenCalled();
  });

  it("cleans a pending session, marks it cleaned when empty, and leaves pending files for retry", async () => {
    vi.mocked(ReportUploadSessionRepository.requestCancellation).mockResolvedValue(UploadSessionStatus.CLEANUP_PENDING);
    vi.mocked(DriveStorageCleanupService.cleanupExpiredAndPending).mockResolvedValue({ filesDeleted: 4, failures: 1 });
    vi.mocked(UploadCleanerRepository.hasPendingForSession).mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await expect(ReportUploadSessionService.cancel("session-1", user)).resolves.toEqual({
      cancelled: true, photosDeleted: 4, cleanupPending: false,
    });
    await expect(ReportUploadSessionService.cancel("session-2", user)).resolves.toEqual({
      cancelled: true, photosDeleted: 4, cleanupPending: true,
    });
    expect(DriveStorageCleanupService.cleanupExpiredAndPending).toHaveBeenCalledWith("session-1", undefined, {
      maxFiles: 15, timeoutMs: 8_000,
    });
    expect(ReportUploadSessionRepository.markCleaned).toHaveBeenCalledOnce();
    expect(ReportUploadSessionRepository.markCleaned).toHaveBeenCalledWith("session-1");
  });

  it("maps global cleanup counts into the report-session response", async () => {
    vi.mocked(DriveStorageCleanupService.cleanupExpiredAndPending).mockResolvedValue({ filesDeleted: 8, failures: 2 });

    await expect(ReportUploadSessionService.cleanupExpired()).resolves.toEqual({ sessions: 0, photosDeleted: 8, failures: 2 });
    expect(DriveStorageCleanupService.cleanupExpiredAndPending).toHaveBeenCalledWith();
  });
});
