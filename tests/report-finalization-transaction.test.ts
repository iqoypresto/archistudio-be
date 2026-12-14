import { readyReportPhotoWhere } from "../src/shared/uploads/report-photo-eligibility.js";
import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { ReportUploadSessionRepository } from "../src/shared/reporting/report-upload-session.repository.js";
import { makeReportRecord } from "./helpers/report-fixture.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  $transaction: vi.fn(), dailyReport: { findUniqueOrThrow: vi.fn() },
} }));

const record = makeReportRecord();
const leaseAt = new Date("2026-11-30T07:00:00Z");
const sessionId = record.photos[0]!.storedFile.targetId;
const input = {
  sessionId, finalizingAt: leaseAt,
  report: {
    reportNumber: record.reportNumber, areaId: record.areaId,
    supervisorId: record.supervisorId, reportDate: record.reportDate,
    data: { reportType: record.reportType },
    photos: [{ storedFileId: record.photos[0]!.storedFileId, sortOrder: 0 }],
    submittedAt: leaseAt, archivedAt: null, isLate: true,
    signedByName: "Supervisor", signedByTitle: "Supervisor Lapangan",
  },
};

function transactionFixture() {
  return {
    $queryRaw: vi.fn().mockResolvedValue([{ date: record.reportDate.toISOString().slice(0, 10), projectId: "project", id: "area" }]),
    area: { findFirst: vi.fn().mockResolvedValue({ ...record.area, reports: [] }) },
    reportUploadSession: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        status: "FINALIZING", updatedAt: leaseAt, areaId: record.areaId,
        supervisorId: record.supervisorId, reportDate: record.reportDate,
        photos: record.photos.map((photo) => ({ ...photo, status: "PENDING" })),
      }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    dailyReport: { create: vi.fn().mockResolvedValue({ id: record.id }) },
    reportUploadSessionPhoto: { findMany: vi.fn().mockResolvedValue([{ sessionId }]), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
}

describe("Report finalization transaction", () => {
  beforeEach(() => vi.resetAllMocks());

  it("commits report and attachments before loading response relations", async () => {
    const tx = transactionFixture();
    let committed = false;
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      const result = await (callback as (tx: Prisma.TransactionClient) => Promise<unknown>)(
        tx as unknown as Prisma.TransactionClient,
      );
      expect(prisma.dailyReport.findUniqueOrThrow).not.toHaveBeenCalled();
      expect(tx.reportUploadSessionPhoto.updateMany).toHaveBeenCalledWith({
        where: { sessionId, storedFileId: { in: [input.report.photos[0]!.storedFileId] }, status: "PENDING" },
        data: { status: "ATTACHED" },
      });
      expect(tx.reportUploadSession.updateMany).toHaveBeenCalledWith({
        where: { id: sessionId, status: "FINALIZING", updatedAt: leaseAt }, data: { status: "COMMITTED" },
      });
      committed = true;
      return result;
    });
    vi.mocked(prisma.dailyReport.findUniqueOrThrow).mockImplementation(() => {
      expect(committed).toBe(true);
      return Promise.resolve(record) as unknown as ReturnType<typeof prisma.dailyReport.findUniqueOrThrow>;
    });
    expect(await ReportUploadSessionRepository.finalizeAndCreateReport(input)).toEqual(record);
    expect(tx.reportUploadSession.findUniqueOrThrow).toHaveBeenCalledWith({ where: { id: sessionId }, select: {
      status: true, updatedAt: true, areaId: true, supervisorId: true, reportDate: true,
      photos: { where: { storedFileId: { in: [input.report.photos[0]!.storedFileId] }, status: "PENDING",
        storedFile: { is: readyReportPhotoWhere({ purpose: "REPORT_PHOTO", uploadedById: input.report.supervisorId,
          targetType: "REPORT_UPLOAD_SESSION", targetId: sessionId }) } }, select: { storedFileId: true } },
    } });
    expect(tx.dailyReport.create.mock.calls[0]?.[0]).toMatchObject({ select: { id: true } });
    expect(tx.dailyReport.create.mock.calls[0]?.[0]).not.toHaveProperty("include");
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "ReadCommitted", maxWait: 2_000, timeout: 10_000,
    });
  });

  it("does not return a report when attachment fails before commit", async () => {
    const tx = transactionFixture();
    const failure = new Error("attachment write failed");
    tx.reportUploadSessionPhoto.updateMany.mockRejectedValue(failure);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) =>
      (callback as (tx: Prisma.TransactionClient) => Promise<unknown>)(tx as unknown as Prisma.TransactionClient));
    await expect(ReportUploadSessionRepository.finalizeAndCreateReport(input)).rejects.toThrow(failure);
    expect(tx.reportUploadSession.updateMany).not.toHaveBeenCalled();
    expect(prisma.dailyReport.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it("does not read detail when the transaction rejects an invalid area", async () => {
    const tx = transactionFixture();
    tx.area.findFirst.mockResolvedValue(null);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) =>
      (callback as (tx: Prisma.TransactionClient) => Promise<unknown>)(tx as unknown as Prisma.TransactionClient));
    expect(await ReportUploadSessionRepository.finalizeAndCreateReport(input)).toBeNull();
    expect(tx.dailyReport.create).not.toHaveBeenCalled();
    expect(prisma.dailyReport.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});
