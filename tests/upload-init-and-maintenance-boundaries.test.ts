import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { env } from "../src/core/config/env.config.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import * as driveUpload from "../src/core/storage/drive-upload.adapter.js";
import * as driveSessionCrypto from "../src/core/storage/drive-session.crypto.js";
import * as folderFailure from "../src/core/storage/drive-folder-failure.service.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import { UploadReservationRepository } from "../src/shared/uploads/upload-reservation.repository.js";
import { DriveStorageCleanupService } from "../src/shared/uploads/drive-storage-cleanup.service.js";
import { OwnerMaintenanceService } from "../src/shared/uploads/owner-maintenance.service.js";
import { initializeDriveSession } from "../src/shared/uploads/upload-init.service.js";
import { authorizeUploadCleanup } from "../src/shared/uploads/upload-cleanup.middleware.js";
import { limitUploadConcurrency } from "../src/shared/uploads/upload-concurrency.middleware.js";
import { UploadCleanupController } from "../src/shared/uploads/upload-cleanup.controller.js";
import { OwnerMaintenanceController } from "../src/shared/uploads/owner-maintenance.controller.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const validToken = "cleanup-token-0123456789-abcdefghijkl";
const originalCleanupToken = env.UPLOAD_CLEANUP_TOKEN;
const user = { id: "owner-1", role: "OWNER" } as AuthenticatedUser;
const request = (userId?: string) => ({ user: userId ? { id: userId } : undefined }) as Request;
const response = () => new EventEmitter() as unknown as Response;
const next = vi.fn() as unknown as NextFunction;

function setCleanupToken(token: string | undefined): void {
  (env as unknown as { UPLOAD_CLEANUP_TOKEN?: string }).UPLOAD_CLEANUP_TOKEN = token;
}

beforeEach(() => {
  vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
});

function activeUpload(overrides: Record<string, unknown> = {}) {
  return {
    id: "session-1",
    status: "ACTIVE",
    sessionUriCiphertext: null,
    storedFile: { id: "file-1", fileName: "report.pdf", mimeType: "application/pdf", sizeBytes: 10, driveFolderId: "folder-1", status: "UPLOADING" },
    ...overrides,
  };
}

afterEach(() => {
  env.UPLOAD_CLEANUP_TOKEN = originalCleanupToken;
  vi.restoreAllMocks();
});

describe("drive upload session initialization", () => {
  it("rejects a concurrent initializer before querying the session", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue(null);
    const find = vi.spyOn(UploadSessionRepository, "findOwned");
    await expect(initializeDriveSession("session-1", "owner-1")).rejects.toMatchObject({ code: "CONFLICT" });
    expect(find).not.toHaveBeenCalled();
    expect(RuntimeLeaseRepository.release).not.toHaveBeenCalled();
  });

  it("rejects missing/ineligible sessions and releases the initialization lease", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    const find = vi.spyOn(UploadSessionRepository, "findOwned")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(activeUpload({ status: "COMPLETED" }) as never)
      .mockResolvedValueOnce(activeUpload({ storedFile: { id: "file-1", fileName: "report.pdf", mimeType: "application/pdf", sizeBytes: 10, driveFolderId: "folder-1", status: "READY" } }) as never)
      .mockResolvedValueOnce(activeUpload({ sessionUriCiphertext: "already-initialized" }) as never);
    const create = vi.spyOn(driveUpload, "createDriveUploadSession");
    await expect(initializeDriveSession("missing", "owner-1")).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    await expect(initializeDriveSession("complete", "owner-1")).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    await expect(initializeDriveSession("ready", "owner-1")).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    await expect(initializeDriveSession("initialized", "owner-1")).resolves.toBeUndefined();
    expect(find).toHaveBeenCalledTimes(4);
    expect(RuntimeLeaseRepository.release).toHaveBeenCalledTimes(4);
    expect(create).not.toHaveBeenCalled();
  });

  it("creates, encrypts, and binds a Drive session URI", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(activeUpload() as never);
    vi.spyOn(driveUpload, "createDriveUploadSession").mockResolvedValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=1");
    vi.spyOn(driveSessionCrypto, "encryptDriveSessionUri").mockReturnValue("ciphertext");
    const bind = vi.spyOn(UploadReservationRepository, "bindUri").mockResolvedValue(true);
    await expect(initializeDriveSession("session-1", "owner-1")).resolves.toBeUndefined();
    expect(driveUpload.createDriveUploadSession).toHaveBeenCalledWith(
      { fileName: "report.pdf", mimeType: "application/pdf", sizeBytes: 10, folderId: "folder-1" }, expect.any(AbortSignal),
    );
    expect(bind).toHaveBeenCalledWith("session-1", "ciphertext");
    expect(RuntimeLeaseRepository.release).toHaveBeenCalledWith("init:session-1", "lease-token");
  });

  it("cancels the newly created Drive session and marks the upload cancelled when binding fails", async () => {
    const error = { code: "INVALID_FILE_REFERENCE" };
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(activeUpload() as never);
    vi.spyOn(driveUpload, "createDriveUploadSession").mockResolvedValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=1");
    vi.spyOn(UploadReservationRepository, "bindUri").mockResolvedValue(false);
    vi.spyOn(driveUpload, "cancelDriveUploadSession").mockRejectedValue(new Error("cancel failed"));
    const mark = vi.spyOn(UploadSessionRepository, "markCancelled").mockResolvedValue(1 as never);
    const inspect = vi.spyOn(folderFailure, "inspectUploadFolderFailure").mockResolvedValue(undefined as never);
    await expect(initializeDriveSession("session-1", "owner-1")).rejects.toMatchObject(error);
    expect(driveUpload.cancelDriveUploadSession).toHaveBeenCalledWith("https://www.googleapis.com/upload/drive/v3/files?upload_id=1");
    expect(mark).toHaveBeenCalledWith("session-1");
    expect(inspect).toHaveBeenCalledWith("folder-1", expect.objectContaining({ code: "INVALID_FILE_REFERENCE" }));
    expect(RuntimeLeaseRepository.release).toHaveBeenCalledOnce();
  });

  it("marks failed Drive session creation cancelled and preserves the initiating error", async () => {
    const error = new Error("Drive unavailable");
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(activeUpload() as never);
    vi.spyOn(driveUpload, "createDriveUploadSession").mockRejectedValue(error);
    const mark = vi.spyOn(UploadSessionRepository, "markCancelled").mockResolvedValue(1 as never);
    const inspect = vi.spyOn(folderFailure, "inspectUploadFolderFailure").mockResolvedValue(undefined as never);
    await expect(initializeDriveSession("session-1", "owner-1")).rejects.toBe(error);
    expect(mark).toHaveBeenCalledWith("session-1");
    expect(inspect).toHaveBeenCalledWith("folder-1", error);
  });
});

describe("upload cleanup token and concurrency middleware", () => {
  it("rejects invalid configured, missing, and mismatched cleanup tokens and accepts the exact token", () => {
    const req = { header: vi.fn().mockReturnValue(validToken) } as unknown as Request;
    const res = {} as Response;
    const callback = vi.fn() as unknown as NextFunction;
    for (const configured of [undefined, "short-token"]) {
      setCleanupToken(configured);
      expect(() => authorizeUploadCleanup(req, res, callback)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    }
    setCleanupToken(validToken);
    req.header = vi.fn().mockReturnValue(undefined);
    expect(() => authorizeUploadCleanup(req, res, callback)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    req.header = vi.fn().mockReturnValue(`${validToken.slice(0, -1)}x`);
    expect(() => authorizeUploadCleanup(req, res, callback)).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    req.header = vi.fn().mockReturnValue(validToken);
    expect(() => authorizeUploadCleanup(req, res, callback)).not.toThrow();
    expect(callback).toHaveBeenCalledOnce();
  });

  it("limits per-user and total live upload chunks and releases one slot only once", () => {
    const active: EventEmitter[] = [];
    const enter = (id: string) => {
      const res = response() as unknown as EventEmitter;
      active.push(res);
      limitUploadConcurrency(request(id), res as unknown as Response, next);
    };
    expect(() => limitUploadConcurrency(request(), response(), next)).toThrow(expect.objectContaining({ code: "AUTHENTICATION_REQUIRED" }));
    try {
      enter("busy-user"); enter("busy-user"); enter("busy-user");
      expect(() => enter("busy-user")).toThrow(expect.objectContaining({ code: "RATE_LIMITED" }));
      for (let i = 0; i < 13; i++) enter(`user-${i}`);
      expect(() => enter("overflow-user")).toThrow(expect.objectContaining({ code: "RATE_LIMITED" }));
      active[0]!.emit("finish");
      active[0]!.emit("close");
      expect(() => enter("released-user")).not.toThrow();
    } finally {
      for (const res of active) { res.emit("finish"); res.emit("close"); }
    }
  });
});

describe("upload cleanup controllers", () => {
  it("returns cleanup results and propagates cleanup service failures", async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as unknown as Response;
    const result = { filesDeleted: 3, failures: 1 };
    vi.spyOn(DriveStorageCleanupService, "cleanupExpiredAndPending").mockResolvedValue(result as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res as never);
    await expect(UploadCleanupController.cleanupUploadSessions({} as Request, res)).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledWith(res, "Data berhasil diperbarui.", result);
    vi.spyOn(DriveStorageCleanupService, "cleanupExpiredAndPending").mockRejectedValueOnce(new Error("cleanup failed"));
    await expect(UploadCleanupController.cleanupUploadSessions({} as Request, res)).rejects.toThrow("cleanup failed");
  });

  it("requires an authenticated owner and returns owner maintenance results", async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as unknown as Response;
    await expect(OwnerMaintenanceController.cleanup({} as Request, res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    const req = { user } as Request;
    const result = { skipped: false, filesDeleted: 2, failures: 0 };
    vi.spyOn(OwnerMaintenanceService, "cleanup").mockResolvedValue(result as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res as never);
    await expect(OwnerMaintenanceController.cleanup(req, res)).resolves.toBeUndefined();
    expect(OwnerMaintenanceService.cleanup).toHaveBeenCalledWith(user);
    expect(ok).toHaveBeenCalledWith(res, "Pemeliharaan penyimpanan selesai.", result);
    vi.spyOn(OwnerMaintenanceService, "cleanup").mockRejectedValueOnce(new Error("owner cleanup failed"));
    await expect(OwnerMaintenanceController.cleanup(req, res)).rejects.toThrow("owner cleanup failed");
  });
});
