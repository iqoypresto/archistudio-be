import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { UploadService } from "../src/shared/uploads/upload.service.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import { UploadReservationRepository } from "../src/shared/uploads/upload-reservation.repository.js";
import { DriveFolderReadService } from "../src/core/storage/drive-folder-read.service.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";
import * as drive from "../src/core/storage/drive-file.adapter.js";
import * as init from "../src/shared/uploads/upload-init.service.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const user = { id: "owner", role: Role.OWNER } as AuthenticatedUser;
const body = { purpose: "payment-proof" as const, payeeId: "payee", file: {
  fileName: "client.png", contentType: "image/png", fileSizeBytes: 100, requestId: "request" } };
const stored = { storedFile: { id: "file", fileName: "existing.jpg", driveFolderId: "legacy-root" },
  uploadSession: { id: "request", expiresAt: new Date(Date.now() + 60_000), sessionUriCiphertext: "cipher" } };
beforeEach(() => {
  vi.spyOn(UploadRepository, "findPayeeForUpload").mockResolvedValue({ id: "payee", type: "AGENT", name: "Budi" });
});
afterEach(() => vi.restoreAllMocks());
describe("Storage upload integration contracts", () => {
  it("reuses stored naming/folder before any readiness lookup", async () => {
    vi.spyOn(UploadReservationRepository, "findReusable").mockResolvedValue(stored as never);
    const folders = vi.spyOn(DriveFolderReadService, "upload");
    const reserve = vi.spyOn(UploadSessionRepository, "create");
    expect(await UploadService.createSession(body, user)).toMatchObject({ storedFileId: "file", fileName: "existing.jpg" });
    expect(folders).not.toHaveBeenCalled(); expect(reserve).not.toHaveBeenCalled();
  });
  it("rejects new uploads before reserving when provisioning is incomplete", async () => {
    vi.spyOn(UploadReservationRepository, "findReusable").mockResolvedValue(null);
    vi.spyOn(DriveFolderReadService, "upload").mockRejectedValue(new ResponseError("CONFLICT"));
    const reserve = vi.spyOn(UploadSessionRepository, "create");
    const initialize = vi.spyOn(init, "initializeDriveSession");
    await expect(UploadService.createSession(body, user)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(reserve).not.toHaveBeenCalled(); expect(initialize).not.toHaveBeenCalled();
  });
  it("reserves new uploads with a registry folder and server payee label", async () => {
    vi.spyOn(UploadReservationRepository, "findReusable").mockResolvedValue(null);
    vi.spyOn(DriveFolderReadService, "upload").mockResolvedValue("agent-folder");
    const reserve = vi.spyOn(UploadSessionRepository, "create").mockImplementation(async input => ({ ...stored,
      storedFile: { ...stored.storedFile, fileName: input.fileName } }) as never);
    await UploadService.createSession(body, user);
    expect(reserve).toHaveBeenCalledWith(expect.objectContaining({ driveFolderId: "agent-folder", purpose: "PAYMENT_PROOF",
      fileName: expect.stringMatching(/^Bukti Bayar - Agent - Budi - Unggah /) }));
  });
  it("READY non-image complete returns persisted receipt without parent validation or deletion", async () => {
    const uploadedAt = new Date("2026-12-18T03:00:00Z");
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue({ storedFileId: "file", status: "COMPLETED",
      expiresAt: new Date(Date.now() + 60_000), storedFile: { id: "file", status: "READY", uploadedAt,
        fileName: "Dokumen.pdf", mimeType: "application/pdf", sizeBytes: 100, driveFileId: "drive" } } as never);
    const metadata = vi.spyOn(drive, "getDriveFileMetadata"), remove = vi.spyOn(drive, "deleteDriveFile");
    expect(await UploadService.complete("session", user)).toMatchObject({ uploadedAt: uploadedAt.toISOString(), fileName: "Dokumen.pdf" });
    expect(metadata).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled();
  });
});
