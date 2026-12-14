import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { UploadImageRepository } from "../src/shared/uploads/upload-image.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: vi.fn() } }));
vi.mock("../src/shared/uploads/upload-lock.repository.js", () => ({ lockUploadFiles: vi.fn() }));

function fixture(driveFileId: string | null) {
  const file = { id: "file", driveFileId, status: "UPLOADING", reportUploadSessionPhoto: null };
  const tx = {
    storedFile: { findUniqueOrThrow: vi.fn().mockResolvedValue(file), update: vi.fn().mockResolvedValue({ ...file, status: "READY" }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    driveUploadSession: { update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn().mockResolvedValue({ status: "COMPLETED", storedFile: file, storedFileId: "file" }),
      findUniqueOrThrow: vi.fn() },
  };
  vi.mocked(prisma.$transaction).mockImplementation((async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) as never);
  return tx;
}
describe("READY memerlukan ID file Drive", () => {
  beforeEach(() => vi.resetAllMocks());
  it.each([null, "", "   "])("gambar dengan ID %s tidak boleh difinalisasi", async id => {
    const tx = fixture(id);
    await expect(UploadImageRepository.ready("file", { fileName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 10, contentMd5: "md5" }))
      .rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(tx.storedFile.update).not.toHaveBeenCalled();
  });
  it("sesi COMPLETED tanpa ID Drive tetap tidak menjadi READY", async () => {
    const tx = fixture(null);
    await expect(UploadSessionRepository.markReady("session", new Date())).resolves.toBeNull();
    expect(tx.storedFile.updateMany).not.toHaveBeenCalled();
  });
  it("gambar dengan ID Drive valid dapat menjadi READY", async () => {
    const tx = fixture("real-drive-id");
    await expect(UploadImageRepository.ready("file", { fileName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 10, contentMd5: "md5" }))
      .resolves.toMatchObject({ status: "READY", driveFileId: "real-drive-id" });
    expect(tx.driveUploadSession.update).toHaveBeenCalled();
  });
});
