import { afterEach, describe, expect, it, vi } from "vitest";
import { OwnerMaintenanceService } from "../src/shared/uploads/owner-maintenance.service.js";
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import { DriveStorageCleanupService } from "../src/shared/uploads/drive-storage-cleanup.service.js";
import { UploadCleanerRepository } from "../src/shared/uploads/upload-cleaner.repository.js";
import { prisma } from "../src/core/config/prisma.client.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: vi.fn() } }));
afterEach(() => vi.restoreAllMocks());

describe("maintenance tanpa cron", () => {
  it("menolak non-Owner sebelum klaim maintenance", async () => {
    const claim = vi.spyOn(RuntimeLeaseRepository, "claim");
    await expect(OwnerMaintenanceService.cleanup({ role: "ADMIN" } as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(claim).not.toHaveBeenCalled();
  });
  it("cooldown global melewati pekerjaan tanpa menyentuh Drive", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue(null);
    const clean = vi.spyOn(DriveStorageCleanupService, "cleanupExpiredAndPending");
    expect(await OwnerMaintenanceService.cleanup({ role: "OWNER" } as never)).toMatchObject({ skipped: true });
    expect(clean).not.toHaveBeenCalled();
  });
  it("referensi bisnis yang muncul setelah pemilihan kandidat melindungi file", async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValue([]), reportUploadSessionPhoto: { findMany: vi.fn().mockResolvedValue([]) },
      storedFile: { findUnique: vi.fn().mockResolvedValue({ id: "f", status: "READY", commsEntry: { id: "linked" } }), update: vi.fn() } };
    vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)) as never);
    expect(await UploadCleanerRepository.claim("f", new Date())).toBeNull();
    expect(tx.storedFile.update).not.toHaveBeenCalled();
  });
});
