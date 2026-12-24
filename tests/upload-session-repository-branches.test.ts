import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UploadSessionStatus } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { ReportUploadSessionRepository } from "../src/shared/reporting/report-upload-session.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  $transaction: vi.fn(),
  reportUploadSession: {
    findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), updateMany: vi.fn(), updateManyAndReturn: vi.fn(),
  },
  reportUploadSessionPhoto: { findMany: vi.fn() },
} }));

const sessionDelegate = prisma.reportUploadSession;
const photoDelegate = prisma.reportUploadSessionPhoto;
const createInput = {
  supervisorId: "spv-1", areaId: "area-1",
  reportDate: new Date("2026-12-22T00:00:00.000Z"), expiresAt: new Date("2026-12-23T00:00:00.000Z"),
};

function transactionFixture() {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    reportUploadSession: {
      findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), updateMany: vi.fn(),
    },
  };
}

function runInTransaction(tx: ReturnType<typeof transactionFixture>) {
  vi.mocked(prisma.$transaction).mockImplementation((async (callback: (client: unknown) => Promise<unknown>) =>
    callback(tx)) as never);
}

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ReportUploadSessionRepository.create", () => {
  it("locks the supervisor and reuses a still-uploading session", async () => {
    const tx = transactionFixture();
    const prior = { id: "session-prior" };
    tx.reportUploadSession.findFirst.mockResolvedValue(prior);
    runInTransaction(tx);

    await expect(ReportUploadSessionRepository.create(createInput)).resolves.toBe(prior);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.reportUploadSession.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ supervisorId: "spv-1", status: "UPLOADING", expiresAt: { gt: expect.any(Date) } }),
    }));
    expect(tx.reportUploadSession.count).not.toHaveBeenCalled();
    expect(tx.reportUploadSession.create).not.toHaveBeenCalled();
  });

  it("creates a new session below the active-session cap", async () => {
    const tx = transactionFixture();
    const created = { id: "session-new" };
    tx.reportUploadSession.findFirst.mockResolvedValue(null);
    tx.reportUploadSession.count.mockResolvedValue(2);
    tx.reportUploadSession.create.mockResolvedValue(created);
    runInTransaction(tx);

    await expect(ReportUploadSessionRepository.create(createInput)).resolves.toBe(created);
    expect(tx.reportUploadSession.count).toHaveBeenCalledWith({ where: expect.objectContaining({
      supervisorId: "spv-1", status: { in: ["UPLOADING", "FINALIZING"] }, expiresAt: { gt: expect.any(Date) },
    }) });
    expect(tx.reportUploadSession.create).toHaveBeenCalledWith({ data: createInput });
  });

  it("rejects creation when the supervisor already has three active sessions", async () => {
    const tx = transactionFixture();
    tx.reportUploadSession.findFirst.mockResolvedValue(null);
    tx.reportUploadSession.count.mockResolvedValue(3);
    runInTransaction(tx);

    await expect(ReportUploadSessionRepository.create(createInput)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(tx.reportUploadSession.create).not.toHaveBeenCalled();
  });
});

describe("ReportUploadSessionRepository session reads and leases", () => {
  it("finds only an unexpired UPLOADING session for the full owner and report scope", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T10:00:00.000Z"));
    const session = { id: "session-1" };
    vi.mocked(sessionDelegate.findFirst).mockResolvedValue(session as never);

    await expect(ReportUploadSessionRepository.findForSign("session-1", "spv-1", "area-1", createInput.reportDate))
      .resolves.toBe(session);
    expect(sessionDelegate.findFirst).toHaveBeenCalledWith({ where: {
      id: "session-1", supervisorId: "spv-1", areaId: "area-1", reportDate: createInput.reportDate,
      status: UploadSessionStatus.UPLOADING, expiresAt: { gt: new Date("2026-12-22T10:00:00.000Z") },
    } });
  });

  it("reports whether renewing an upload lease updated exactly one session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T10:00:00.000Z"));
    vi.mocked(sessionDelegate.updateMany).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });

    await expect(ReportUploadSessionRepository.renewForSign("session-1", "spv-1")).resolves.toBe(true);
    await expect(ReportUploadSessionRepository.renewForSign("session-1", "spv-1")).resolves.toBe(false);
    expect(sessionDelegate.updateMany).toHaveBeenCalledWith({ where: {
      id: "session-1", supervisorId: "spv-1", status: UploadSessionStatus.UPLOADING,
      expiresAt: { gt: new Date("2026-12-22T10:00:00.000Z") },
    }, data: { expiresAt: new Date("2026-12-23T10:00:00.000Z") } });
  });

  it("returns an acquired finalization lease or null and uses a ten-minute stale cutoff", async () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const leaseAt = new Date("2026-12-22T10:00:00.000Z");
    vi.mocked(sessionDelegate.updateManyAndReturn).mockResolvedValueOnce([{ updatedAt: leaseAt }] as never)
      .mockResolvedValueOnce([] as never);

    await expect(ReportUploadSessionRepository.claimForFinalizing("session-1", "spv-1", now)).resolves.toBe(leaseAt);
    await expect(ReportUploadSessionRepository.claimForFinalizing("session-1", "spv-1", now)).resolves.toBeNull();
    expect(sessionDelegate.updateManyAndReturn).toHaveBeenCalledWith({ where: {
      id: "session-1", supervisorId: "spv-1", expiresAt: { gt: now },
      OR: [
        { status: UploadSessionStatus.UPLOADING },
        { status: UploadSessionStatus.FINALIZING, updatedAt: { lte: new Date("2026-12-22T09:50:00.000Z") } },
      ],
    }, data: { status: UploadSessionStatus.FINALIZING, expiresAt: new Date("2026-12-23T10:00:00.000Z") }, select: { updatedAt: true } });
  });

  it("queries pending photos, releases only the matching lease, and marks cleanup complete", async () => {
    vi.mocked(photoDelegate.findMany).mockResolvedValue([{ id: "photo-1" }] as never);
    vi.mocked(sessionDelegate.updateMany).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 1 });
    const leaseAt = new Date("2026-12-22T10:00:00.000Z");

    await expect(ReportUploadSessionRepository.findPendingPhotos("session-1")).resolves.toEqual([{ id: "photo-1" }]);
    await ReportUploadSessionRepository.releaseFinalizing("session-1", "spv-1", leaseAt);
    await ReportUploadSessionRepository.markCleaned("session-1");
    expect(photoDelegate.findMany).toHaveBeenCalledWith({
      where: { sessionId: "session-1", status: "PENDING" }, include: { storedFile: { include: { uploadSession: true } } },
    });
    expect(sessionDelegate.updateMany).toHaveBeenNthCalledWith(1, { where: {
      id: "session-1", supervisorId: "spv-1", status: UploadSessionStatus.FINALIZING, updatedAt: leaseAt,
    }, data: { status: UploadSessionStatus.UPLOADING } });
    expect(sessionDelegate.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: "session-1", status: UploadSessionStatus.CLEANUP_PENDING }, data: { status: UploadSessionStatus.CLEANED },
    });
  });

  it("loads an owned session with photos and stored file details", async () => {
    const session = { id: "session-1", photos: [] };
    vi.mocked(sessionDelegate.findFirst).mockResolvedValue(session as never);

    await expect(ReportUploadSessionRepository.findOwned("session-1", "spv-1")).resolves.toBe(session);
    expect(sessionDelegate.findFirst).toHaveBeenCalledWith({ where: { id: "session-1", supervisorId: "spv-1" },
      include: { photos: { include: { storedFile: true } } } });
  });
});

describe("ReportUploadSessionRepository.requestCancellation", () => {
  it("returns null for missing sessions and preserves non-uploading statuses", async () => {
    const missingTx = transactionFixture();
    missingTx.reportUploadSession.findFirst.mockResolvedValue(null);
    runInTransaction(missingTx);
    await expect(ReportUploadSessionRepository.requestCancellation("missing", "spv-1")).resolves.toBeNull();

    const committedTx = transactionFixture();
    committedTx.reportUploadSession.findFirst.mockResolvedValue({ status: UploadSessionStatus.COMMITTED });
    runInTransaction(committedTx);
    await expect(ReportUploadSessionRepository.requestCancellation("session-1", "spv-1"))
      .resolves.toBe(UploadSessionStatus.COMMITTED);
    expect(committedTx.reportUploadSession.updateMany).not.toHaveBeenCalled();
  });

  it("claims cleanup for uploading sessions and rereads the result when the claim races", async () => {
    const claimedTx = transactionFixture();
    claimedTx.reportUploadSession.findFirst.mockResolvedValue({ status: UploadSessionStatus.UPLOADING });
    claimedTx.reportUploadSession.updateMany.mockResolvedValue({ count: 1 });
    runInTransaction(claimedTx);
    await expect(ReportUploadSessionRepository.requestCancellation("session-1", "spv-1"))
      .resolves.toBe(UploadSessionStatus.CLEANUP_PENDING);
    expect(claimedTx.reportUploadSession.updateMany).toHaveBeenCalledWith({ where: {
      id: "session-1", supervisorId: "spv-1", status: UploadSessionStatus.UPLOADING,
    }, data: { status: UploadSessionStatus.CLEANUP_PENDING, expiresAt: expect.any(Date) } });

    const racedTx = transactionFixture();
    racedTx.reportUploadSession.findFirst.mockResolvedValueOnce({ status: UploadSessionStatus.UPLOADING })
      .mockResolvedValueOnce({ status: UploadSessionStatus.FINALIZING });
    racedTx.reportUploadSession.updateMany.mockResolvedValue({ count: 0 });
    runInTransaction(racedTx);
    await expect(ReportUploadSessionRepository.requestCancellation("session-1", "spv-1"))
      .resolves.toBe(UploadSessionStatus.FINALIZING);
    expect(racedTx.reportUploadSession.findFirst).toHaveBeenCalledTimes(2);
  });

  it("returns null if a lost cancellation race has no remaining session", async () => {
    const tx = transactionFixture();
    tx.reportUploadSession.findFirst.mockResolvedValueOnce({ status: UploadSessionStatus.UPLOADING }).mockResolvedValueOnce(null);
    tx.reportUploadSession.updateMany.mockResolvedValue({ count: 0 });
    runInTransaction(tx);

    await expect(ReportUploadSessionRepository.requestCancellation("session-1", "spv-1")).resolves.toBeNull();
  });
});
