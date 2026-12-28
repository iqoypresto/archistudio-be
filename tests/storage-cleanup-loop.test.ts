import { CommsDirection, PayeeType, PaymentStatus, ProjectStatus, Role, UploadSessionStatus } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import * as pdfArtifactService from "../src/core/pdf/pdf-artifact.service.js";
import * as driveCleanup from "../src/core/storage/drive-cleanup.adapter.js";
import * as driveSessionCrypto from "../src/core/storage/drive-session.crypto.js";
import * as driveFileAdapter from "../src/core/storage/drive-file.adapter.js";
import { StoredFileService } from "../src/shared/files/stored-file.service.js";
import { CommsRepository } from "../src/shared/projects/comms.repository.js";
import { ProjectReadService } from "../src/shared/projects/project-read.service.js";
import { ReportUploadSessionRepository } from "../src/shared/reporting/report-upload-session.repository.js";
import { ReportUploadSessionService } from "../src/shared/reporting/report-upload-session.service.js";
import { DriveStorageCleanupService } from "../src/shared/uploads/drive-storage-cleanup.service.js";
import { UploadCleanerRepository } from "../src/shared/uploads/upload-cleaner.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import { PaymentRepository } from "../src/workspaces/office/freelance-payments/payment.repository.js";
import { PaymentService } from "../src/workspaces/office/freelance-payments/payment.service.js";
import { CommsService } from "../src/workspaces/office/projects/comms.service.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: vi.fn() } }));

const ownerUser: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const spvUser: AuthenticatedUser = { id: "spv-1", role: Role.SUPERVISOR, username: "spv", name: "SPV", jobTitle: "Supervisor" };

function mockCandidatePool(allIds: string[]) {
  const deleted = new Set<string>();
  const candidatesSpy = vi.spyOn(UploadCleanerRepository, "candidates").mockImplementation(
    (async (_now: Date, limit: number, _sessionId?: string, _managerReportId?: string, excludeIds?: string[]) => {
      const excluded = new Set(excludeIds ?? []);
      return allIds.filter((id) => !deleted.has(id) && !excluded.has(id)).slice(0, limit).map((id) => ({ id }));
    }) as never,
  );
  vi.spyOn(UploadCleanerRepository, "claim").mockImplementation(async (id) => ({
    id,
    driveFileId: `drive-${id}`,
    sizeBytes: 1024,
    uploadSession: null,
  }) as never);
  const markDeletedSpy = vi.spyOn(UploadSessionRepository, "markStoredFileDeleted").mockImplementation(async (id) => {
    deleted.add(id);
    return [{ count: 1 }, { count: 1 }] as never;
  });
  return { deleted, candidatesSpy, markDeletedSpy };
}

function makeCommsEntry(attachmentStoredFileId: string) {
  return {
    id: "comms-1",
    projectId: "proj-1",
    direction: CommsDirection.INBOUND,
    entryDate: new Date("2026-12-01"),
    subject: "Awal",
    note: null,
    attachmentStoredFileId,
    attachment: null,
    createdById: ownerUser.id,
    updatedById: null,
    createdBy: { id: ownerUser.id, name: "Owner", role: Role.OWNER },
    updatedBy: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("Loop cleanup storage, batal sesi SPV/SM, dan immediate cleanup Comms/Payment", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(UploadCleanerRepository, "retireSessions").mockResolvedValue(undefined);
    vi.spyOn(pdfArtifactService, "cleanupPdfArtifacts").mockResolvedValue(undefined);
    vi.spyOn(driveSessionCrypto, "decryptDriveSessionUri").mockReturnValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=x");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("batal laporan Supervisor berisi 12 foto menghapus semua 12 foto dan menandai sesi CLEANED", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `spv-file-${i + 1}`);
    const { deleted } = mockCandidatePool(ids);
    vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockResolvedValue(undefined);
    vi.spyOn(ReportUploadSessionRepository, "requestCancellation").mockResolvedValue(UploadSessionStatus.CLEANUP_PENDING);
    vi.spyOn(UploadCleanerRepository, "hasPendingForSession").mockImplementation(async () => deleted.size < ids.length);
    const markCleaned = vi.spyOn(ReportUploadSessionRepository, "markCleaned").mockResolvedValue({ count: 1 } as never);

    const result = await ReportUploadSessionService.cancel("session-12", spvUser);
    expect(result).toEqual({ cancelled: true, photosDeleted: 12, cleanupPending: false });
    expect(deleted.size).toBe(12);
    expect(markCleaned).toHaveBeenCalledWith("session-12");
  });

  it("cleanup laporan Site Manager berisi 20 foto menghapus semua 20 foto dalam batch kecil", async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `sm-file-${i + 1}`);
    const { deleted, candidatesSpy } = mockCandidatePool(ids);
    vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockResolvedValue(undefined);

    const result = await DriveStorageCleanupService.cleanupExpiredAndPending(undefined, "sm-report-20", { maxFiles: 20 });
    expect(result).toEqual({ filesDeleted: 20, failures: 0 });
    expect(deleted.size).toBe(20);
    expect(candidatesSpy.mock.calls.every((call) => call[1] <= 3 && call[3] === "sm-report-20")).toBe(true);
  });

  it("satu file gagal dihapus di Drive tetap melanjutkan file lain dan membiarkan yang gagal tetap DELETE_PENDING", async () => {
    const ids = ["ok-1", "fail-2", "ok-3", "ok-4", "ok-5"];
    const { deleted, markDeletedSpy } = mockCandidatePool(ids);
    vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockImplementation(async (input) => {
      if (input.driveFileId === "drive-fail-2") throw new Error("Drive 503");
    });

    const result = await DriveStorageCleanupService.cleanupExpiredAndPending();
    expect(result).toEqual({ filesDeleted: 4, failures: 1 });
    expect(deleted).toEqual(new Set(["ok-1", "ok-3", "ok-4", "ok-5"]));
    expect(markDeletedSpy).not.toHaveBeenCalledWith("fail-2");
  });

  it("file sudah tidak ada di Drive (HTTP 404/410) dianggap berhasil dan ditandai DELETED", async () => {
    vi.spyOn(await import("../src/core/storage/drive-api.client.js"), "driveRequest").mockResolvedValue(new Response(null, { status: 404 }));
    await expect(driveFileAdapter.deleteDriveFile("missing-drive-id")).resolves.toBeUndefined();

    const { deleted } = mockCandidatePool(["gone-1"]);
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(UploadCleanerRepository, "retireSessions").mockResolvedValue(undefined);
    vi.spyOn(pdfArtifactService, "cleanupPdfArtifacts").mockResolvedValue(undefined);
    vi.spyOn(driveFileAdapter, "deleteDriveFile").mockResolvedValue(undefined);

    const result = await DriveStorageCleanupService.cleanupExpiredAndPending();
    expect(result).toEqual({ filesDeleted: 1, failures: 0 });
    expect(deleted.has("gone-1")).toBe(true);
  });

  it("berhenti di batas atas maxFiles dan menyisakan kandidat untuk panggilan berikutnya", async () => {
    const ids = Array.from({ length: 8 }, (_, i) => `cap-${i + 1}`);
    const { deleted } = mockCandidatePool(ids);
    vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockResolvedValue(undefined);

    const firstRun = await DriveStorageCleanupService.cleanupExpiredAndPending(undefined, undefined, { maxFiles: 5, batchSize: 3 });
    expect(firstRun).toEqual({ filesDeleted: 5, failures: 0 });
    expect(deleted.size).toBe(5);

    const secondRun = await DriveStorageCleanupService.cleanupExpiredAndPending(undefined, undefined, { maxFiles: 5, batchSize: 3 });
    expect(secondRun).toEqual({ filesDeleted: 3, failures: 0 });
    expect(deleted.size).toBe(8);
  });

  it("ganti lampiran Comms tetap sukses walaupun cleanup Drive gagal (file lama tetap DELETE_PENDING)", async () => {
    const oldFileId = "11111111-1111-4111-8111-111111111111";
    const newFileId = "22222222-2222-4222-8222-222222222222";
    vi.spyOn(ProjectReadService, "assertCanAccessProject").mockResolvedValue({ status: ProjectStatus.BERJALAN } as never);
    vi.spyOn(StoredFileService, "assertAttachable").mockResolvedValue(undefined);
    vi.spyOn(CommsRepository, "findByIdWithProject").mockResolvedValue({
      ...makeCommsEntry(oldFileId),
      project: { status: ProjectStatus.BERJALAN, deletedAt: null },
    });
    const updateSpy = vi.spyOn(CommsRepository, "update").mockResolvedValue(makeCommsEntry(newFileId));
    vi.spyOn(UploadCleanerRepository, "claim").mockResolvedValue({
      id: oldFileId,
      driveFileId: "drive-old",
      sizeBytes: 500,
      uploadSession: null,
    } as never);
    vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockRejectedValue(new Error("Drive unavailable"));
    const markDeletedSpy = vi.spyOn(UploadSessionRepository, "markStoredFileDeleted");

    const updated = await CommsService.updateEntry(ownerUser, "comms-1", { attachment: { storedFileId: newFileId } });
    expect(updated.attachmentStoredFileId).toBe(newFileId);
    expect(updateSpy).toHaveBeenCalledWith("comms-1", expect.any(Object), oldFileId);
    expect(markDeletedSpy).not.toHaveBeenCalled();
  });

  it("ganti lampiran Comms dengan ID yang SAMA tidak menandai DELETE_PENDING dan tidak memicu cleanup", async () => {
    const sameFileId = "11111111-1111-4111-8111-111111111111";
    vi.spyOn(ProjectReadService, "assertCanAccessProject").mockResolvedValue({ status: ProjectStatus.BERJALAN } as never);
    const assertSpy = vi.spyOn(StoredFileService, "assertAttachable");
    vi.spyOn(CommsRepository, "findByIdWithProject").mockResolvedValue({
      ...makeCommsEntry(sameFileId),
      project: { status: ProjectStatus.BERJALAN, deletedAt: null },
    });
    const updateSpy = vi.spyOn(CommsRepository, "update").mockResolvedValue(makeCommsEntry(sameFileId));
    const cleanupSpy = vi.spyOn(DriveStorageCleanupService, "cleanupStoredFile");

    const updated = await CommsService.updateEntry(ownerUser, "comms-1", { attachment: { storedFileId: sameFileId } });
    expect(updated.attachmentStoredFileId).toBe(sameFileId);
    expect(assertSpy).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy.mock.calls[0]?.length).toBe(2);
    expect(cleanupSpy).not.toHaveBeenCalled();
  });

  it("ganti bukti bayar Freelance memicu cleanup file lama dengan timeout pendek dan tidak gagal jika Drive error", async () => {
    const oldProofId = "33333333-3333-4333-8333-333333333333";
    const newProofId = "44444444-4444-4444-8444-444444444444";
    vi.spyOn(PaymentRepository, "findRecordById").mockResolvedValue({
      id: "rec-1",
      payeeId: "payee-1",
      status: PaymentStatus.PAID,
      amount: 100_000 as never,
      recordDate: new Date("2026-12-01"),
      dueDate: null,
      proofStoredFileId: oldProofId,
      proofFile: null,
      createdById: ownerUser.id,
      createdAt: new Date(),
      updatedAt: new Date(),
      payee: { type: PayeeType.FREELANCE },
    });
    vi.spyOn(StoredFileService, "assertAttachable").mockResolvedValue(undefined);
    const updateSpy = vi.spyOn(PaymentRepository, "updateRecord").mockResolvedValue({
      id: "rec-1",
      payeeId: "payee-1",
      status: PaymentStatus.PAID,
      amount: 100_000 as never,
      recordDate: new Date("2026-12-01"),
      dueDate: null,
      proofStoredFileId: newProofId,
      proofFile: null,
      createdById: ownerUser.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const cleanupSpy = vi.spyOn(DriveStorageCleanupService, "cleanupStoredFile").mockRejectedValue(new Error("Network error"));

    const res = await PaymentService.updateRecord(ownerUser, "rec-1", { proof: { storedFileId: newProofId } });
    expect(res.proofContentPath).toBe(`/files/${newProofId}/content`);
    expect(updateSpy).toHaveBeenCalledWith("rec-1", expect.any(Object), oldProofId);
    expect(cleanupSpy).toHaveBeenCalledWith(oldProofId, { timeoutMs: 5_000 });
  });

  it("file DELETE_PENDING dengan sesi induk BELUM kedaluwarsa tetap dibersihkan oleh cleanupStoredFile", async () => {
    const fileId = "pending-not-expired";
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      reportUploadSessionPhoto: { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      storedFile: {
        findUnique: vi.fn().mockResolvedValue({
          id: fileId,
          status: "DELETE_PENDING",
          targetType: "PROJECT",
          targetId: "proj-1",
          driveFileId: "drive-pending",
          sizeBytes: 256,
          uploadSession: { expiresAt: new Date(Date.now() + 86_400_000), sessionUriCiphertext: null },
          reportUploadSessionPhoto: null,
        }),
        update: vi.fn().mockResolvedValue({ id: fileId }),
      },
      driveUploadSession: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    vi.mocked(prisma.$transaction).mockImplementation((async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) as never);
    const deleteDriveSpy = vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockResolvedValue(undefined);
    const markDeletedSpy = vi.spyOn(UploadSessionRepository, "markStoredFileDeleted").mockResolvedValue([{ count: 1 }, { count: 1 }] as never);

    const ok = await DriveStorageCleanupService.cleanupStoredFile(fileId, { timeoutMs: 5_000 });
    expect(ok).toBe(true);
    expect(deleteDriveSpy).toHaveBeenCalledWith(expect.objectContaining({ driveFileId: "drive-pending" }));
    expect(markDeletedSpy).toHaveBeenCalledWith(fileId);
  });

  it("foto bukti pengeluaran ke-2 sampai ke-10 yang sah tidak ikut terhapus oleh loop cleanup", async () => {
    const expenseProof2 = "expense-proof-2";
    const orphanFile = "orphan-1";
    const deleted = new Set<string>();
    vi.spyOn(UploadCleanerRepository, "candidates").mockImplementation(
      (async (_now: Date, limit: number, _s?: string, _m?: string, excludeIds?: string[]) => {
        const excluded = new Set(excludeIds ?? []);
        return [expenseProof2, orphanFile]
          .filter((id) => !deleted.has(id) && !excluded.has(id))
          .slice(0, limit)
          .map((id) => ({ id }));
      }) as never,
    );
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      reportUploadSessionPhoto: { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      storedFile: {
        findUnique: vi.fn().mockImplementation(async ({ where }: { where: { id: string } }) =>
          where.id === expenseProof2
            ? { id: expenseProof2, status: "READY", expensePhoto: { id: "ep-2" }, uploadSession: { expiresAt: new Date(0) } }
            : { id: orphanFile, status: "DELETE_PENDING", driveFileId: "drive-orphan", sizeBytes: 128, uploadSession: null, reportUploadSessionPhoto: null },
        ),
        update: vi.fn().mockResolvedValue({ id: orphanFile }),
      },
      driveUploadSession: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    vi.mocked(prisma.$transaction).mockImplementation((async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) as never);
    const deleteDriveSpy = vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockResolvedValue(undefined);
    const markDeletedSpy = vi.spyOn(UploadSessionRepository, "markStoredFileDeleted").mockImplementation(async (id) => {
      deleted.add(id);
      return [{ count: 1 }, { count: 1 }] as never;
    });

    const result = await DriveStorageCleanupService.cleanupExpiredAndPending();
    expect(result).toEqual({ filesDeleted: 1, failures: 0 });
    expect(deleteDriveSpy).toHaveBeenCalledTimes(1);
    expect(deleteDriveSpy).toHaveBeenCalledWith(expect.objectContaining({ driveFileId: "drive-orphan" }));
    expect(markDeletedSpy).not.toHaveBeenCalledWith(expenseProof2);
  });

  it("default cleanup memakai batch 2, maks 6 file, dan lease per file 30 detik", async () => {
    const ids = Array.from({ length: 8 }, (_, i) => `hobby-${i + 1}`);
    const { deleted, candidatesSpy } = mockCandidatePool(ids);
    const leaseSpy = vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockResolvedValue(undefined);

    const result = await DriveStorageCleanupService.cleanupExpiredAndPending();
    expect(result).toEqual({ filesDeleted: 6, failures: 0 });
    expect(deleted.size).toBe(6);
    expect(candidatesSpy.mock.calls.every((call) => call[1] <= 2)).toBe(true);
    expect(leaseSpy).toHaveBeenCalledWith(expect.stringMatching(/^file:hobby-/), 30_000);
  });
});
