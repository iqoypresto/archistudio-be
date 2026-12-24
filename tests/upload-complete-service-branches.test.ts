import type { StoredFile } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import * as drive from "../src/core/storage/drive-file.adapter.js";
import * as write from "../src/core/storage/drive-write.adapter.js";
import * as normalizer from "../src/core/storage/image-normalizer.js";
import { UploadImageRepository } from "../src/shared/uploads/upload-image.repository.js";
import { UploadCompleteService } from "../src/shared/uploads/upload-complete.service.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const file = { id: "photo-1", status: "UPLOADING", driveFileId: "drive-1", driveFolderId: "folder-1",
  mimeType: "image/png", fileName: "photo.png", sizeBytes: 6 } as StoredFile;
afterEach(() => vi.restoreAllMocks());

describe("UploadCompleteService branches", () => {
  it("rejects files without a Drive ID and leases already held by another completion", async () => {
    await expect(UploadCompleteService.image({ ...file, driveFileId: null } as StoredFile)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    const claim = vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue(null);
    await expect(UploadCompleteService.image(file)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(claim).toHaveBeenCalledWith("file:photo-1", 120_000);
  });

  it("normalizes, records intent, rewrites Drive content, and ignores lease release failures", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    const release = vi.spyOn(RuntimeLeaseRepository, "release").mockRejectedValue(new Error("lease expired"));
    vi.spyOn(drive, "getDriveFileMetadata").mockResolvedValue({ id: "drive-1", name: "photo.png", mimeType: "image/png", size: "6", parents: ["folder-1"] } as never);
    const match = vi.spyOn(drive, "assertDriveFileMatchesStoredFile").mockImplementation(() => undefined);
    vi.spyOn(UploadImageRepository, "find").mockResolvedValue(null);
    vi.spyOn(drive, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("source"));
    const converted = Buffer.from("jpeg-content");
    vi.spyOn(normalizer, "normalizeImage").mockResolvedValue(converted);
    const record = vi.spyOn(UploadImageRepository, "record").mockResolvedValue(undefined as never);
    const replace = vi.spyOn(write, "replaceDriveContent").mockResolvedValue(undefined as never);
    const readyFile = { ...file, status: "READY" } as StoredFile;
    const ready = vi.spyOn(UploadImageRepository, "ready").mockResolvedValue(readyFile);

    await expect(UploadCompleteService.image(file)).resolves.toBe(readyFile);
    expect(match).toHaveBeenCalledWith(expect.objectContaining({ id: "drive-1" }), file);
    expect(normalizer.normalizeImage).toHaveBeenCalledWith(expect.any(Buffer), file.mimeType, false, expect.any(AbortSignal));
    expect(record).toHaveBeenCalledWith("photo-1", expect.objectContaining({
      mimeType: "image/jpeg", sizeBytes: converted.length, fileName: "photo.jpg",
    }));
    expect(replace).toHaveBeenCalledWith("drive-1", converted, "image/jpeg", "photo.jpg", expect.any(AbortSignal));
    expect(ready).toHaveBeenCalledWith("photo-1", expect.objectContaining({ contentMd5: expect.any(String) }));
    expect(release).toHaveBeenCalledWith("file:photo-1", "lease-token");
  });

  it("rejects downloaded data with a size different from the stored record", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease-token");
    vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(drive, "getDriveFileMetadata").mockResolvedValue({ id: "drive-1" } as never);
    vi.spyOn(drive, "assertDriveFileMatchesStoredFile").mockImplementation(() => undefined);
    vi.spyOn(UploadImageRepository, "find").mockResolvedValue(null);
    vi.spyOn(drive, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("short"));
    const normalize = vi.spyOn(normalizer, "normalizeImage");
    await expect(UploadCompleteService.image(file)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(normalize).not.toHaveBeenCalled();
  });
});
