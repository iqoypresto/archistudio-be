import { afterEach, describe, expect, it, vi } from "vitest";
import { DriveUploadSessionStatus, StoredFileStatus, UploadSessionStatus } from "@prisma/client";
import { UploadService } from "../src/shared/uploads/upload.service.js";
import * as drive from "../src/core/storage/drive-upload.adapter.js";
import * as sessionCrypto from "../src/core/storage/drive-session.crypto.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const user = { id: "user-1", role: "SUPERVISOR" } as never;
type TestSession = {
  id: string; status: DriveUploadSessionStatus; nextOffsetBytes: number; expiresAt: Date;
  sessionUriCiphertext: string | null; storedFileId: string;
  storedFile: {
    id: string; status: StoredFileStatus; sizeBytes: number; mimeType: string; fileName: string;
    driveFileId: string | null;
    reportUploadSessionPhoto: { session: { status: UploadSessionStatus } } | null;
  };
};
type SessionOverrides = Partial<Omit<TestSession, "storedFile">> & { storedFile?: Partial<TestSession["storedFile"]> };
function makeSession(overrides: SessionOverrides = {}): TestSession {
  const file = {
    id: "file-1", status: StoredFileStatus.UPLOADING, sizeBytes: 10,
    mimeType: "application/pdf", fileName: "report.pdf", driveFileId: "drive-1",
    reportUploadSessionPhoto: null,
  };
  const storedFile = { ...file, ...overrides.storedFile } as TestSession["storedFile"];
  return {
    id: "session-1", status: DriveUploadSessionStatus.ACTIVE, nextOffsetBytes: 0,
    expiresAt: new Date(Date.now() + 60_000), sessionUriCiphertext: "encrypted",
    storedFileId: "file-1", ...overrides, storedFile,
  };
}
const repoSession = (overrides: SessionOverrides = {}) => makeSession(overrides) as never;

afterEach(() => vi.restoreAllMocks());

describe("upload status ownership and expiry", () => {
  it("rejects missing, closed report, expired, and invalid stored-file sessions", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValueOnce(null);
    await expect(UploadService.getStatus("id", user)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValueOnce(repoSession({
      storedFile: { ...makeSession().storedFile, reportUploadSessionPhoto: { session: { status: UploadSessionStatus.COMMITTED } } },
    }));
    await expect(UploadService.getStatus("id", user)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValueOnce(repoSession({ expiresAt: new Date(0) }));
    await expect(UploadService.getStatus("id", user)).rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValueOnce(repoSession({
      status: DriveUploadSessionStatus.EXPIRED,
    }));
    await expect(UploadService.getStatus("id", user)).rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });

    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValueOnce(repoSession({
      storedFile: { ...makeSession().storedFile, status: StoredFileStatus.DELETED },
    }));
    await expect(UploadService.getStatus("id", user)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
  });

  it("returns a completed session directly without checking Drive", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(repoSession({
      status: DriveUploadSessionStatus.COMPLETED, nextOffsetBytes: 10,
    }));
    const offset = vi.spyOn(drive, "getDriveUploadOffset");
    await expect(UploadService.getStatus("id", user)).resolves.toEqual({
      status: DriveUploadSessionStatus.COMPLETED, nextOffsetBytes: 10,
      totalBytes: 10, expiresAt: expect.any(String),
    });
    expect(offset).not.toHaveBeenCalled();
  });

  it("reconciles the Drive offset and distinguishes successful updates from a race", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(repoSession());
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=1");
    vi.spyOn(drive, "getDriveUploadOffset").mockResolvedValueOnce({ complete: false, nextOffsetBytes: 4 });
    const update = vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(true);
    await expect(UploadService.getStatus("id", user)).resolves.toEqual({
      status: DriveUploadSessionStatus.ACTIVE, nextOffsetBytes: 4, totalBytes: 10, expiresAt: expect.any(String),
    });
    expect(update).toHaveBeenCalledWith({ id: "id", expectedOffset: 0, nextOffset: 4 });

    vi.restoreAllMocks();
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(repoSession());
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=1");
    vi.spyOn(drive, "getDriveUploadOffset").mockResolvedValue({ complete: true, file: { id: "drive-final" } });
    vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(false);
    await expect(UploadService.getStatus("id", user)).rejects.toMatchObject({ code: "UPLOAD_OFFSET_CONFLICT" });
  });

  it("keeps the active response when an unchanged offset loses the update race", async () => {
    vi.spyOn(UploadSessionRepository, "findOwned").mockResolvedValue(repoSession());
    vi.spyOn(sessionCrypto, "decryptDriveSessionUri").mockReturnValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=1");
    vi.spyOn(drive, "getDriveUploadOffset").mockResolvedValue({ complete: false, nextOffsetBytes: 0 });
    vi.spyOn(UploadSessionRepository, "updateProgress").mockResolvedValue(false);
    await expect(UploadService.getStatus("id", user)).resolves.toMatchObject({
      status: DriveUploadSessionStatus.ACTIVE, nextOffsetBytes: 0, totalBytes: 10,
    });
  });
});
