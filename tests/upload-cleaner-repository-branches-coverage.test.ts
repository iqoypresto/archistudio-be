import { beforeEach, describe, expect, it, vi } from "vitest";
import { UploadCleanerRepository } from "../src/shared/uploads/upload-cleaner.repository.js";

const db = vi.hoisted(() => ({
  lockFiles: vi.fn(), reportUpdateMany: vi.fn(), reportDeleteMany: vi.fn(), fileFindMany: vi.fn(), fileCount: vi.fn(),
  transaction: vi.fn(), fileFindUnique: vi.fn(), fileUpdate: vi.fn(), managerFindUnique: vi.fn(), managerUpdate: vi.fn(),
  sessionUpdate: vi.fn(), photoUpdateMany: vi.fn(), driveUpdateMany: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $transaction: db.transaction,
    reportUploadSession: { updateMany: db.reportUpdateMany, deleteMany: db.reportDeleteMany, update: db.sessionUpdate },
    storedFile: { findMany: db.fileFindMany, count: db.fileCount },
  },
}));
vi.mock("../src/shared/uploads/upload-lock.repository.js", () => ({ lockUploadFiles: db.lockFiles }));

function file(values: Record<string, unknown> = {}) {
  return {
    id: "file-1", status: "UPLOADING", targetType: "REPORT_UPLOAD_SESSION", targetId: "report-1",
    uploadSession: { expiresAt: new Date("2026-12-20T00:00:00Z") }, reportUploadSessionPhoto: null,
    reportPhoto: null, siteManagerReportPhoto: null, drawing: null, projectDocument: null, commsEntry: null,
    paymentRecord: null, expensePhoto: null, expenseProof: null, agentPayment: null, ...values,
  };
}
function useTransactionRow(row: ReturnType<typeof file> | null): void {
  db.fileFindUnique.mockResolvedValue(row);
  db.transaction.mockImplementation(async (callback: unknown) => {
    if (typeof callback !== "function") throw new Error("Expected transaction callback");
    return callback({
      $queryRaw: vi.fn(), storedFile: { findUnique: db.fileFindUnique, update: db.fileUpdate },
      siteManagerReportSubmission: { findUnique: db.managerFindUnique, update: db.managerUpdate },
      reportUploadSession: { update: db.sessionUpdate },
      reportUploadSessionPhoto: { updateMany: db.photoUpdateMany },
      driveUploadSession: { updateMany: db.driveUpdateMany },
    });
  });
}

beforeEach(() => {
  for (const mock of Object.values(db)) mock.mockReset();
  db.reportUpdateMany.mockResolvedValue({ count: 1 }); db.reportDeleteMany.mockResolvedValue({ count: 2 });
  db.fileFindMany.mockResolvedValue([]); db.fileCount.mockResolvedValue(0); db.lockFiles.mockResolvedValue(undefined);
  db.fileUpdate.mockResolvedValue({}); db.managerFindUnique.mockResolvedValue(null); db.managerUpdate.mockResolvedValue({});
  db.sessionUpdate.mockResolvedValue({}); db.photoUpdateMany.mockResolvedValue({ count: 1 }); db.driveUpdateMany.mockResolvedValue({ count: 1 });
});

describe("UploadCleanerRepository", () => {
  it("retires old empty sessions and builds candidate filters for optional scopes", async () => {
    await UploadCleanerRepository.retireSessions();
    expect(db.reportUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: "CLEANUP_PENDING" }), data: { status: "CLEANED" } }));
    expect(db.reportDeleteMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: { in: ["CLEANED", "COMMITTED"] } }) }));
    await UploadCleanerRepository.candidates(new Date("2026-12-23"), 25);
    expect(db.fileFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ take: 25, where: expect.objectContaining({ status: { in: ["UPLOADING", "READY", "DELETE_PENDING"] } }) }));
    await UploadCleanerRepository.candidates(new Date("2026-12-23"), 10, "session-1", "submission-1", []);
    expect(db.fileFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({
      AND: [{ reportUploadSessionPhoto: { is: { sessionId: "session-1" } } }],
      targetType: "SITE_MANAGER_REPORT", targetId: "submission-1",
    }) }));
    await UploadCleanerRepository.candidates(new Date(), 5, undefined, undefined, ["exclude-1"]);
    expect(db.fileFindMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { notIn: ["exclude-1"] } }) }));
  });

  it("reports pending rows for either session scope", async () => {
    db.fileCount.mockResolvedValueOnce(1).mockResolvedValueOnce(0).mockResolvedValueOnce(2).mockResolvedValueOnce(0);
    await expect(UploadCleanerRepository.hasPendingForSession("session-1")).resolves.toBe(true);
    await expect(UploadCleanerRepository.hasPendingForSession("session-1")).resolves.toBe(false);
    await expect(UploadCleanerRepository.hasPendingForManagerReport("report-1")).resolves.toBe(true);
    await expect(UploadCleanerRepository.hasPendingForManagerReport("report-1")).resolves.toBe(false);
  });

  it("locks before claim and declines missing, linked, or already deleted files", async () => {
    useTransactionRow(null);
    await expect(UploadCleanerRepository.claim("missing", new Date())).resolves.toBeNull();
    expect(db.lockFiles).toHaveBeenCalledWith(expect.anything(), ["missing"]);
    useTransactionRow(file({ expenseProof: { id: "linked" } }));
    await expect(UploadCleanerRepository.claim("linked", new Date())).resolves.toBeNull();
    useTransactionRow(file({ status: "DELETED" }));
    await expect(UploadCleanerRepository.claim("deleted", new Date())).resolves.toBeNull();
  });

  it("expires stale manager sessions and skips submitted, finalizing, or still-open ones", async () => {
    const now = new Date("2026-12-23T00:00:00Z");
    for (const status of ["SUBMITTED", "FINALIZING", "OPEN"]) {
      useTransactionRow(file({ targetType: "SITE_MANAGER_REPORT", uploadSession: null }));
      db.managerFindUnique.mockResolvedValueOnce({ id: "manager-1", status, expiresAt: new Date("2026-12-24T00:00:00Z") });
      await expect(UploadCleanerRepository.claim("manager-file", now)).resolves.toBeNull();
    }
    useTransactionRow(file({ targetType: "SITE_MANAGER_REPORT", status: "DELETE_PENDING", uploadSession: null }));
    db.managerFindUnique.mockResolvedValueOnce({ id: "manager-1", status: "OPEN", expiresAt: new Date("2026-12-22T00:00:00Z") });
    await expect(UploadCleanerRepository.claim("manager-file", now)).resolves.toMatchObject({ id: "file-1" });
    expect(db.managerUpdate).toHaveBeenCalledWith({ where: { id: "manager-1" }, data: { status: "EXPIRED" } });
    useTransactionRow(file({ targetType: "SITE_MANAGER_REPORT", status: "DELETE_PENDING", uploadSession: null }));
    await expect(UploadCleanerRepository.claim("manager-without-session", now)).resolves.toMatchObject({ id: "file-1" });
  });

  it("protects attached and active-finalizing photos, then marks expired parent uploads for cleanup", async () => {
    const now = new Date("2026-12-23T00:00:00Z");
    useTransactionRow(file({ reportUploadSessionPhoto: { status: "ATTACHED", sessionId: "parent", session: { status: "UPLOADING", expiresAt: new Date(0) } } }));
    await expect(UploadCleanerRepository.claim("attached", now)).resolves.toBeNull();
    useTransactionRow(file({ reportUploadSessionPhoto: { status: "PENDING", sessionId: "parent", session: { status: "FINALIZING", expiresAt: new Date("2026-12-24") } } }));
    await expect(UploadCleanerRepository.claim("finalizing", now)).resolves.toBeNull();
    useTransactionRow(file({ uploadSession: null }));
    await expect(UploadCleanerRepository.claim("without-upload-session", now)).resolves.toBeNull();
    const expiredParent = { status: "UPLOADING", sessionId: "parent", session: { status: "UPLOADING", expiresAt: new Date("2026-12-22") } };
    useTransactionRow(file({ reportUploadSessionPhoto: expiredParent }));
    await expect(UploadCleanerRepository.claim("expired-parent", now)).resolves.toMatchObject({ id: "file-1" });
    expect(db.sessionUpdate).toHaveBeenCalledWith({ where: { id: "parent" }, data: { status: "CLEANUP_PENDING" } });
    expect(db.fileUpdate).toHaveBeenCalledWith({ where: { id: "expired-parent" }, data: { status: "DELETE_PENDING" } });
    expect(db.photoUpdateMany).toHaveBeenCalledWith({ where: { storedFileId: "expired-parent", status: "PENDING" }, data: { status: "DELETED" } });
    expect(db.driveUpdateMany).toHaveBeenCalledWith({ where: { storedFileId: "expired-parent" }, data: { status: "CANCELLED" } });
    useTransactionRow(file({ status: "READY", uploadSession: { expiresAt: new Date("2026-12-24") } }));
    await expect(UploadCleanerRepository.claim("still-active", now)).resolves.toBeNull();
    const cleanupUpdates = db.sessionUpdate.mock.calls.length;
    useTransactionRow(file({ reportUploadSessionPhoto: {
      status: "PENDING", sessionId: "parent", session: { status: "EXPIRED", expiresAt: new Date("2026-12-22") },
    } }));
    await expect(UploadCleanerRepository.claim("expired-parent-other-status", now)).resolves.toMatchObject({ id: "file-1" });
    expect(db.sessionUpdate).toHaveBeenCalledTimes(cleanupUpdates);
  });
});
