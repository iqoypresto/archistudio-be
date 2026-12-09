import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { UploadReservationRepository } from "../src/shared/uploads/upload-reservation.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: vi.fn() } }));
const input = { driveFolderId: "folder", purpose: "REPORT_PHOTO" as const, targetType: "REPORT_UPLOAD_SESSION" as const,
  targetId: "parent", targetQualifier: null, fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 100,
  uploadedById: "user", sessionUriCiphertext: null, expiresAt: new Date(Date.now() + 86_400_000), reportSessionId: "parent" };

function fixture(count = 14) {
  return { $queryRaw: vi.fn().mockResolvedValue([]),
    storedFile: { create: vi.fn().mockResolvedValue({ id: "file" }), findUnique: vi.fn().mockResolvedValue({ reportPhoto: { id: "attached" } }) },
    driveUploadSession: { count: vi.fn().mockResolvedValue(1), create: vi.fn().mockResolvedValue({ id: "session" }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ storedFileId: "file" }), findUnique: vi.fn() },
    reportUploadSession: { findUnique: vi.fn().mockResolvedValue({ status: "UPLOADING", expiresAt: input.expiresAt }), update: vi.fn() },
    reportUploadSessionPhoto: { count: vi.fn().mockResolvedValue(count), create: vi.fn(), findMany: vi.fn().mockResolvedValue([{ sessionId: "parent" }]) } };
}

describe("BR-16/BR-41 — reservasi slot dan pembatalan", () => {
  beforeEach(() => vi.resetAllMocks());
  it("menolak slot ke-16 sebelum record/sesi file dibuat", async () => {
    const tx = fixture(15);
    vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)) as never);
    await expect(UploadReservationRepository.reserve(input)).rejects.toMatchObject({ code: "INVALID_PHOTO_COUNT" });
    expect(tx.storedFile.create).not.toHaveBeenCalled(); expect(tx.driveUploadSession.create).not.toHaveBeenCalled();
    expect(tx.$queryRaw.mock.calls.map(([sql]) => sql.strings.join(" ")).join(" ")).toContain("FOR UPDATE");
  });
  it("reservasi ke-15 membuat file, sesi, dan slot dalam transaksi yang sama", async () => {
    const tx = fixture();
    vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)) as never);
    expect(await UploadReservationRepository.reserve(input)).toMatchObject({ storedFile: { id: "file" } });
    expect(tx.reportUploadSessionPhoto.create).toHaveBeenCalledWith({ data: { sessionId: "parent", storedFileId: "file" } });
  });
  it("referensi domain diperiksa ulang di dalam pembatalan setelah lock", async () => {
    const tx = fixture();
    vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)) as never);
    await expect(UploadSessionRepository.markCancelled("session")).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(tx.$queryRaw).toHaveBeenCalled();
  });
});
