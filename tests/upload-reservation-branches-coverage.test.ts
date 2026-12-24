import { beforeEach, describe, expect, it, vi } from "vitest";
import { UploadReservationRepository } from "../src/shared/uploads/upload-reservation.repository.js";
import type { CreateStoredUploadInput } from "../src/shared/uploads/upload-session.repository.js";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), queryRaw: vi.fn(), sessionFindUnique: vi.fn(), sessionCount: vi.fn(), sessionCreate: vi.fn(), sessionUpdateMany: vi.fn(),
  storedCreate: vi.fn(), storedCount: vi.fn(), managerFindFirst: vi.fn(), managerFindUnique: vi.fn(), managerUpdate: vi.fn(),
  reportFindUnique: vi.fn(), reportPhotoCount: vi.fn(), reportPhotoCreate: vi.fn(), reportUpdate: vi.fn(), lockManager: vi.fn(),
  assertManagerWrite: vi.fn(), lockReport: vi.fn(),
}));

vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $transaction: mocks.transaction,
    driveUploadSession: { findUnique: mocks.sessionFindUnique, updateMany: mocks.sessionUpdateMany },
  },
}));
vi.mock("../src/shared/site-manager-reports/site-manager-session.repository.js", () => ({ lockManagerSession: mocks.lockManager }));
vi.mock("../src/shared/site-manager-reports/site-manager-write.repository.js", () => ({ assertManagerWrite: mocks.assertManagerWrite }));
vi.mock("../src/shared/uploads/upload-lock.repository.js", () => ({ lockReportUpload: mocks.lockReport }));

const input: CreateStoredUploadInput = {
  driveFolderId: "folder-1", purpose: "REPORT_PHOTO", targetType: "REPORT_UPLOAD_SESSION", targetId: "report-1",
  targetQualifier: null, fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: "user-1",
  sessionUriCiphertext: "encrypted-uri", requestId: "request-1", expiresAt: new Date(Date.now() + 86_400_000),
  reportSessionId: "report-session-1",
};
const file = {
  id: "file-1", uploadedById: "user-1", targetId: "report-1", purpose: "REPORT_PHOTO", targetType: "REPORT_UPLOAD_SESSION",
  targetQualifier: null, mimeType: "image/jpeg", sizeBytes: 100, status: "UPLOADING",
};
const prior = { id: "request-1", status: "ACTIVE", expiresAt: new Date(Date.now() + 60_000), storedFile: file };

function txFixture() {
  return {
    $queryRaw: mocks.queryRaw,
    driveUploadSession: { findUnique: mocks.sessionFindUnique, count: mocks.sessionCount, create: mocks.sessionCreate },
    storedFile: { create: mocks.storedCreate, count: mocks.storedCount },
    siteManagerReportSubmission: { findFirst: mocks.managerFindFirst, findUnique: mocks.managerFindUnique, update: mocks.managerUpdate },
    reportUploadSession: { findUnique: mocks.reportFindUnique, update: mocks.reportUpdate },
    reportUploadSessionPhoto: { count: mocks.reportPhotoCount, create: mocks.reportPhotoCreate },
  };
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.queryRaw.mockResolvedValue([]);
  mocks.sessionFindUnique.mockResolvedValue(null);
  mocks.sessionCount.mockResolvedValue(0);
  mocks.sessionCreate.mockResolvedValue({ id: "session-1" });
  mocks.sessionUpdateMany.mockResolvedValue({ count: 1 });
  mocks.storedCreate.mockResolvedValue({ id: "file-new" });
  mocks.storedCount.mockResolvedValue(0);
  mocks.managerFindFirst.mockResolvedValue({ id: "manager-row", authorId: "user-1", areaId: "area-1", type: "URGENT", eventDate: new Date("2026-01-01"), weekStart: null });
  mocks.managerFindUnique.mockResolvedValue({ id: "manager-row", areaId: "area-1", status: "OPEN", expiresAt: new Date(Date.now() + 60_000) });
  mocks.managerUpdate.mockResolvedValue({});
  mocks.reportFindUnique.mockResolvedValue({ status: "UPLOADING", expiresAt: new Date(Date.now() + 60_000) });
  mocks.reportPhotoCount.mockResolvedValue(0);
  mocks.reportUpdate.mockResolvedValue({});
  mocks.transaction.mockImplementation(async (callback: unknown) => {
    if (typeof callback !== "function") throw new Error("Expected transaction callback");
    return callback(txFixture());
  });
});

describe("UploadReservationRepository", () => {
  it("finds reusable request IDs, returns null without a prior row, and enforces exact identity/state", async () => {
    await expect(UploadReservationRepository.findReusable({ ...input, requestId: undefined })).resolves.toBeNull();
    await expect(UploadReservationRepository.findReusable(input)).resolves.toBeNull();
    mocks.sessionFindUnique.mockResolvedValueOnce(prior);
    await expect(UploadReservationRepository.findReusable(input)).resolves.toEqual({ storedFile: file, uploadSession: prior });
    for (const [key, value] of Object.entries({ uploadedById: "other", targetId: "other", purpose: "EXPENSE_PROOF", targetType: "PROJECT", targetQualifier: "x", mimeType: "application/pdf", sizeBytes: 101 })) {
      mocks.sessionFindUnique.mockResolvedValueOnce(prior);
      await expect(UploadReservationRepository.findReusable({ ...input, [key]: value } as CreateStoredUploadInput))
        .rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    }
    for (const invalid of [{ ...prior, status: "CANCELLED" }, { ...prior, expiresAt: new Date(0) }, { ...prior, storedFile: { ...file, status: "READY" } }]) {
      mocks.sessionFindUnique.mockResolvedValueOnce(invalid);
      await expect(UploadReservationRepository.findReusable(input)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    }
  });

  it("reserves normal uploads, reuses matching requests, and enforces active upload caps", async () => {
    await expect(UploadReservationRepository.reserve(input)).resolves.toMatchObject({ storedFile: { id: "file-new" }, uploadSession: { id: "session-1" } });
    expect(mocks.queryRaw).toHaveBeenCalledOnce();
    expect(mocks.reportPhotoCreate).toHaveBeenCalledWith({ data: { sessionId: input.reportSessionId, storedFileId: "file-new" } });
    mocks.sessionFindUnique.mockResolvedValueOnce(prior);
    await expect(UploadReservationRepository.reserve(input)).resolves.toEqual({ storedFile: file, uploadSession: prior });
    expect(mocks.sessionCount).toHaveBeenCalledOnce();
    mocks.sessionCount.mockResolvedValueOnce(30);
    await expect(UploadReservationRepository.reserve({ ...input, requestId: undefined })).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("reserves manager and report slots, extends valid sessions, and rejects missing, expired, or full parents", async () => {
    const managerInput = { ...input, requestId: undefined, reportSessionId: undefined, targetType: "SITE_MANAGER_REPORT" as const, targetId: "manager-report", targetQualifier: "area-1" };
    await expect(UploadReservationRepository.reserve(managerInput)).resolves.toMatchObject({ storedFile: { id: "file-new" } });
    expect(mocks.assertManagerWrite).toHaveBeenCalledOnce();
    expect(mocks.lockManager).toHaveBeenCalledWith(expect.anything(), "manager-report");
    expect(mocks.managerUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { expiresAt: expect.any(Date) } }));
    mocks.managerFindFirst.mockResolvedValueOnce(null);
    await expect(UploadReservationRepository.reserve(managerInput)).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    mocks.managerFindUnique.mockResolvedValueOnce({ id: "manager-row", areaId: "area-1", status: "SUBMITTED", expiresAt: new Date(Date.now() + 60_000) });
    await expect(UploadReservationRepository.reserve(managerInput)).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    mocks.storedCount.mockResolvedValueOnce(20);
    await expect(UploadReservationRepository.reserve(managerInput)).rejects.toMatchObject({ code: "INVALID_PHOTO_COUNT" });

    const reportInput = { ...input, requestId: undefined };
    await expect(UploadReservationRepository.reserve(reportInput)).resolves.toMatchObject({ storedFile: { id: "file-new" } });
    expect(mocks.lockReport).toHaveBeenCalledWith(expect.anything(), input.reportSessionId);
    expect(mocks.reportUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { expiresAt: expect.any(Date) } }));
    mocks.reportFindUnique.mockResolvedValueOnce({ status: "SUBMITTED", expiresAt: new Date(Date.now() + 60_000) });
    await expect(UploadReservationRepository.reserve(reportInput)).rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });
    mocks.reportPhotoCount.mockResolvedValueOnce(15);
    await expect(UploadReservationRepository.reserve(reportInput)).rejects.toMatchObject({ code: "INVALID_PHOTO_COUNT" });
  });

  it("binds the Drive URI only when exactly one active reservation changes", async () => {
    await expect(UploadReservationRepository.bindUri("session-1", "encrypted")).resolves.toBe(true);
    mocks.sessionUpdateMany.mockResolvedValueOnce({ count: 0 });
    await expect(UploadReservationRepository.bindUri("session-1", "encrypted")).resolves.toBe(false);
    expect(mocks.sessionUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "session-1", status: "ACTIVE" }) }));
  });
});
