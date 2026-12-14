import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { assertReadyFiles } from "../src/shared/uploads/upload-lock.repository.js";
import { readyReportPhotoWhere, hasExactReportPhotos } from "../src/shared/uploads/report-photo-eligibility.js";
function fixture(ids: string[]) {
  return { $queryRaw: vi.fn().mockResolvedValue([]), reportUploadSessionPhoto: { findMany: vi.fn().mockResolvedValue([]) },
    storedFile: { findMany: vi.fn().mockResolvedValue(ids.map(id => ({ id }))), findUnique: vi.fn() } };
}
describe("Shared SM/SPV photo eligibility", () => {
  it.each([1, 15, 20])("validates %i files with one scalar batch read after locking", async count => {
    const ids = Array.from({ length: count }, (_, i) => `photo-${i}`); const tx = fixture(ids);
    const scope = { uploadedById: "author", targetId: "session", purpose: "SITE_MANAGER_REPORT_PHOTO" as const };
    await assertReadyFiles(tx as unknown as Prisma.TransactionClient, ids, scope);
    expect(tx.storedFile.findMany).toHaveBeenCalledTimes(1); expect(tx.storedFile.findUnique).not.toHaveBeenCalled();
    expect(tx.storedFile.findMany).toHaveBeenCalledWith({ where: readyReportPhotoWhere({ AND: [{ id: { in: ids } }, scope] }), select: { id: true } });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw.mock.invocationCallOrder.at(-1)).toBeLessThan(tx.storedFile.findMany.mock.invocationCallOrder[0]!);
  });
  it("keeps every domain reference excluded in SQL and cannot override READY with a caller scope", () => {
    expect(readyReportPhotoWhere({ status: "UPLOADING" })).toEqual({ AND: [{ status: "UPLOADING" }, {
      status: "READY", reportPhoto: null, paymentRecord: null, drawing: null, projectDocument: null, commsEntry: null,
      siteManagerReportPhoto: null, expensePhoto: null, expenseProof: null, agentPayment: null,
    }] });
  });
  it.each([[], ["one", "one"], ["one", "missing"]].map(ids => [ids]))("rejects missing, duplicate or empty file sets %j", async ids => {
    const tx = fixture(["one"]);
    await expect(assertReadyFiles(tx as unknown as Prisma.TransactionClient, ids)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
  });
  it("preserves the SM-specific failure code when the scoped eligible set is incomplete", async () => {
    const tx = fixture([]);
    await expect(assertReadyFiles(tx as unknown as Prisma.TransactionClient, ["foreign"], {}, "SITE_MANAGER_REPORT_PHOTO_INVALID"))
      .rejects.toMatchObject({ code: "SITE_MANAGER_REPORT_PHOTO_INVALID" });
  });
  it("keeps separate SM and SPV photo limits and rejects a different same-size result set", () => {
    const files = Array.from({ length: 20 }, (_, i) => ({ id: String(i) })); const ids = files.map(file => file.id);
    expect(hasExactReportPhotos(ids, files, 20)).toBe(true); expect(hasExactReportPhotos(ids, files, 15)).toBe(false);
    expect(hasExactReportPhotos(["one"], [{ id: "other" }], 20)).toBe(false);
  });
});
