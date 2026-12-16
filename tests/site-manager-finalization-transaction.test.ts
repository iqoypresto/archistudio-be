import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { SiteManagerSubmitRepository } from "../src/shared/site-manager-reports/site-manager-submit.repository.js";
import { assertManagerWrite } from "../src/shared/site-manager-reports/site-manager-write.repository.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: vi.fn(), siteManagerReport: { findUniqueOrThrow: vi.fn() } } }));
vi.mock("../src/shared/site-manager-reports/site-manager-write.repository.js", () => ({ assertManagerWrite: vi.fn() }));
const input = { id: "report", sessionId: "report", areaId: "area", authorId: "sm", type: "WEEKLY" as const,
  weekStart: new Date("2026-12-07"), eventDate: null, blocks: [{ text: "Report", type: "paragraph" }],
  photos: Array.from({ length: 20 }, (_, position) => ({ storedFileId: `photo-${position}`, position, caption: "" })) };
function fixture() {
  return { $queryRaw: vi.fn().mockResolvedValue([]),
    siteManagerReportSubmission: { findFirst: vi.fn().mockResolvedValue({ ...input, status: "OPEN", expiresAt: new Date(Date.now() + 60000) }), update: vi.fn() },
    reportUploadSessionPhoto: { findMany: vi.fn().mockResolvedValue([]) },
    storedFile: { findMany: vi.fn().mockResolvedValue(input.photos.map(p => ({ id: p.storedFileId }))), findUnique: vi.fn(), count: vi.fn() },
    siteManagerReport: { create: vi.fn().mockResolvedValue({ id: input.id }) } };
}
function runTransaction(tx: ReturnType<typeof fixture>, afterCommit = () => {}) {
  vi.mocked(prisma.$transaction).mockImplementation(async callback => {
    const result = await (callback as (tx: Prisma.TransactionClient) => Promise<unknown>)(tx as unknown as Prisma.TransactionClient);
    expect(prisma.siteManagerReport.findUniqueOrThrow).not.toHaveBeenCalled(); afterCommit(); return result;
  });
}
describe("SM lean finalization transaction", () => {
  beforeEach(() => vi.resetAllMocks());
  it("commits 20 attachments with one batch read and loads response relations only after commit", async () => {
    const tx = fixture(); let committed = false; runTransaction(tx, () => { committed = true; });
    vi.mocked(prisma.siteManagerReport.findUniqueOrThrow).mockImplementation(() => {
      expect(committed).toBe(true); return Promise.resolve({ id: input.id }) as never;
    });
    await expect(SiteManagerSubmitRepository.create(input)).resolves.toEqual({ id: input.id });
    expect(assertManagerWrite).toHaveBeenCalledWith(tx, input, true);
    expect(tx.storedFile.findMany).toHaveBeenCalledTimes(1); expect(tx.storedFile.findUnique).not.toHaveBeenCalled(); expect(tx.storedFile.count).not.toHaveBeenCalled();
    expect(tx.siteManagerReport.create.mock.calls[0]?.[0]).toMatchObject({
      select: { id: true },
      data: { routineWeekStart: input.weekStart, routineWeekEnd: new Date("2026-12-13T00:00:00.000Z"), photos: { create: input.photos } },
    });
    expect(tx.siteManagerReportSubmission.update).toHaveBeenLastCalledWith({ where: { id: input.id }, data: { status: "SUBMITTED", submittedReportId: input.id, payloadHash: expect.any(String) } });
  });
  it("does not mark submitted or load a success response when any photo is ineligible", async () => {
    const tx = fixture(); tx.storedFile.findMany.mockResolvedValue([]); runTransaction(tx);
    await expect(SiteManagerSubmitRepository.create(input)).rejects.toMatchObject({ code: "SITE_MANAGER_REPORT_PHOTO_INVALID" });
    expect(tx.siteManagerReport.create).not.toHaveBeenCalled(); expect(prisma.siteManagerReport.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(tx.siteManagerReportSubmission.update).not.toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "SUBMITTED" }) }));
  });
  it("does not report success when the transaction rejects an attachment write", async () => {
    const tx = fixture(); tx.siteManagerReport.create.mockRejectedValue(new Error("write failed")); runTransaction(tx);
    await expect(SiteManagerSubmitRepository.create(input)).rejects.toThrow("write failed");
    expect(prisma.siteManagerReport.findUniqueOrThrow).not.toHaveBeenCalled();
  });
  it("returns the committed report without creating a duplicate on an identical retry", async () => {
    const tx = fixture();
    const payloadHash = createHash("sha256").update(JSON.stringify({ type: input.type, areaId: input.areaId,
      weekStart: input.weekStart, eventDate: input.eventDate, blocks: input.blocks, photos: input.photos })).digest("hex");
    tx.siteManagerReportSubmission.findFirst.mockResolvedValue({ ...input, status: "SUBMITTED", payloadHash, expiresAt: new Date() } as never);
    runTransaction(tx); vi.mocked(prisma.siteManagerReport.findUniqueOrThrow).mockResolvedValue({ id: input.id } as never);
    await expect(SiteManagerSubmitRepository.create(input)).resolves.toEqual({ id: input.id });
    expect(tx.siteManagerReport.create).not.toHaveBeenCalled(); expect(tx.storedFile.findMany).not.toHaveBeenCalled();
    expect(tx.siteManagerReportSubmission.update).not.toHaveBeenCalled();
  });
  it("rejects a changed payload when the same session is already submitted", async () => {
    const tx = fixture(); tx.siteManagerReportSubmission.findFirst.mockResolvedValue({ ...input, status: "SUBMITTED", expiresAt: new Date() } as never); runTransaction(tx);
    await expect(SiteManagerSubmitRepository.create(input)).rejects.toMatchObject({ code: "SM_SUBMISSION_CONFLICT" });
    expect(tx.siteManagerReport.create).not.toHaveBeenCalled(); expect(tx.storedFile.findMany).not.toHaveBeenCalled();
  });
});
