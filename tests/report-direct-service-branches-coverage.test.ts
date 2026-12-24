import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, ReportStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import type { SubmitNewBody } from "../src/shared/reporting/report.type.js";
import { ReportDirectService } from "../src/workspaces/fields/supervisor/reports/report-direct.service.js";

const mocks = vi.hoisted(() => ({
  area: vi.fn(), detail: vi.fn(), claim: vi.fn(), findOwned: vi.fn(), finalize: vi.fn(), release: vi.fn(),
  assertAllowed: vi.fn(), assertComplete: vi.fn(), enrich: vi.fn(), buildNumber: vi.fn(), extract: vi.fn(), hydrate: vi.fn(),
  archive: vi.fn(), loggerError: vi.fn(),
}));
vi.mock("../src/shared/reporting/report.repository.js", () => ({ ReportRepository: { findAreaContextForSubmit: mocks.area, findReportDetailById: mocks.detail } }));
vi.mock("../src/shared/reporting/report-upload-session.repository.js", () => ({
  ReportUploadSessionRepository: { claimForFinalizing: mocks.claim, findOwned: mocks.findOwned, finalizeAndCreateReport: mocks.finalize, releaseFinalizing: mocks.release },
}));
vi.mock("../src/shared/reporting/report.guard.js", () => ({ extractMutationFields: mocks.extract, hydrateReportDetail: mocks.hydrate }));
vi.mock("../src/shared/reporting/report.helper.js", () => ({
  assertSubmitCompleteness: mocks.assertComplete, buildReportNumber: mocks.buildNumber, toIsoDateOnly: (date: Date) => date.toISOString().slice(0, 10),
}));
vi.mock("../src/shared/reporting/report-submission.policy.js", () => ({ assertReportSubmissionAllowed: mocks.assertAllowed }));
vi.mock("../src/shared/reporting/report.metadata.js", () => ({ enrichReportPhotoMetadata: mocks.enrich }));
vi.mock("../src/shared/reporting/report-archive.helper.js", () => ({ archiveTimestamp: mocks.archive }));
vi.mock("../src/core/config/logger.config.js", () => ({ logger: { error: mocks.loggerError } }));

const actor: AuthenticatedUser = { id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "Supervisor", jobTitle: "Supervisor" };
const body = { sessionId: "session-1", areaId: "area-1", reportDate: "2026-12-22", reportType: "WORK", photos: [{ storedFileId: "photo-1", sortOrder: 0 }] } as SubmitNewBody;
const finalizingAt = new Date("2026-12-22T10:00:00Z");
const area = { id: "area-1", code: "A1", project: { code: "P1", timezone: "Asia/Jakarta" }, reports: [] };
const session = {
  id: "session-1", areaId: "area-1", reportDate: new Date("2026-12-22T00:00:00Z"), updatedAt: finalizingAt,
  photos: [{ status: "PENDING", storedFileId: "photo-1", storedFile: {
    status: "READY", uploadedById: actor.id, purpose: "REPORT_PHOTO", targetType: "REPORT_UPLOAD_SESSION", targetId: "session-1",
  } }],
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.area.mockResolvedValue(area); mocks.detail.mockResolvedValue(null); mocks.claim.mockResolvedValue(finalizingAt);
  mocks.findOwned.mockResolvedValue(session); mocks.finalize.mockResolvedValue({ id: "report-1" }); mocks.release.mockResolvedValue(undefined);
  mocks.assertAllowed.mockReturnValue(undefined); mocks.assertComplete.mockReturnValue(undefined); mocks.enrich.mockResolvedValue([]);
  mocks.buildNumber.mockReturnValue("LH/P1/A1/20261222"); mocks.extract.mockReturnValue({ progressText: "done" });
  mocks.hydrate.mockImplementation((value: unknown) => value); mocks.archive.mockReturnValue(new Date("2026-12-23T00:00:00Z"));
});

describe("ReportDirectService", () => {
  it("returns prior submitted content, rejects missing areas and conflicting prior reports", async () => {
    mocks.area.mockResolvedValueOnce(null);
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    const prior = { id: "prior-report", status: ReportStatus.SUBMITTED, supervisorId: actor.id, reportDate: new Date("2026-12-22T00:00:00Z") };
    mocks.area.mockResolvedValueOnce({ ...area, reports: [prior] });
    mocks.detail.mockResolvedValueOnce({ id: "prior-report", photos: [] });
    await expect(ReportDirectService.submit(body, actor)).resolves.toMatchObject({ id: "prior-report" });
    mocks.area.mockResolvedValueOnce({ ...area, reports: [{ ...prior, supervisorId: "other" }] });
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "REPORT_ALREADY_EXISTS" });
    mocks.area.mockResolvedValueOnce({ ...area, reports: [prior] });
    mocks.detail.mockResolvedValueOnce(null);
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "REPORT_ALREADY_EXISTS" });
  });

  it("claims and validates the upload session before building a report", async () => {
    mocks.claim.mockResolvedValueOnce(null);
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "UPLOAD_SESSION_FINALIZING" });
    mocks.findOwned.mockResolvedValueOnce(null);
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    mocks.findOwned.mockResolvedValueOnce({ ...session, areaId: "other-area" });
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    mocks.findOwned.mockResolvedValueOnce({ ...session, photos: [{ ...session.photos[0], storedFile: { ...session.photos[0]!.storedFile, uploadedById: "other" } }] });
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    mocks.finalize.mockResolvedValueOnce(null);
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    mocks.enrich.mockResolvedValueOnce(null);
    mocks.finalize.mockResolvedValueOnce({ id: "created-report" });
    await expect(ReportDirectService.submit(body, actor)).resolves.toMatchObject({ id: "created-report" });
    expect(mocks.finalize).toHaveBeenLastCalledWith(expect.objectContaining({
      report: expect.objectContaining({ photos: [] }),
    }));
    expect(mocks.release).toHaveBeenCalledTimes(4);
  });

  it("maps unique and serialization conflicts and preserves unrelated errors after lease release", async () => {
    const known = (code: string) => new Prisma.PrismaClientKnownRequestError("write failed", { code, clientVersion: "test" });
    mocks.finalize.mockRejectedValueOnce(known("P2002"));
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "REPORT_ALREADY_EXISTS" });
    mocks.finalize.mockRejectedValueOnce(known("P2034"));
    await expect(ReportDirectService.submit(body, actor)).rejects.toMatchObject({ code: "CONFLICT" });
    mocks.finalize.mockRejectedValueOnce(new Error("db offline"));
    mocks.release.mockRejectedValueOnce(new Error("release offline"));
    await expect(ReportDirectService.submit(body, actor)).rejects.toThrow("db offline");
    expect(mocks.release).toHaveBeenCalledTimes(3);
    expect(mocks.loggerError).toHaveBeenCalledWith("Failed to release report finalization lease", { sessionId: body.sessionId });
  });
});
