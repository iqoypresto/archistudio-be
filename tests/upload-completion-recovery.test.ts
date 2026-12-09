import type { StoredFile } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UploadCompleteService } from "../src/shared/uploads/upload-complete.service.js";
import { UploadImageRepository } from "../src/shared/uploads/upload-image.repository.js";
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import * as drive from "../src/core/storage/drive-file.adapter.js";
import * as write from "../src/core/storage/drive-write.adapter.js";
import * as normalizer from "../src/core/storage/image-normalizer.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
afterEach(() => vi.restoreAllMocks());
const file = { id: "f", status: "UPLOADING", driveFileId: "drive", driveFolderId: "folder",
  mimeType: "image/png", fileName: "photo.png", sizeBytes: 100 } as StoredFile;

describe("pemulihan penyelesaian foto", () => {
  it("READY idempoten tanpa akses Drive atau decoder", async () => {
    const metadata = vi.spyOn(drive, "getDriveFileMetadata");
    const normalize = vi.spyOn(normalizer, "normalizeImage");
    const ready = { ...file, status: "READY" as const };
    expect(await UploadCompleteService.image(ready)).toBe(ready);
    expect(metadata).not.toHaveBeenCalled(); expect(normalize).not.toHaveBeenCalled();
  });

  it("memulihkan hasil Drive yang sudah sesuai intent tanpa mengonversi ulang", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("token");
    const release = vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    const result = { fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 80, contentMd5: "digest" };
    vi.spyOn(UploadImageRepository, "find").mockResolvedValue(result);
    vi.spyOn(drive, "getDriveFileMetadata").mockResolvedValue({ id: "drive", name: "photo.jpg",
      mimeType: "image/jpeg", size: "80", parents: ["folder"], md5Checksum: "digest" });
    const download = vi.spyOn(drive, "downloadDriveFileBuffer");
    const replace = vi.spyOn(write, "replaceDriveContent");
    const ready = vi.spyOn(UploadImageRepository, "ready").mockResolvedValue({ ...file, status: "READY" });
    await UploadCompleteService.image(file);
    expect(ready).toHaveBeenCalledWith("f", result);
    expect(download).not.toHaveBeenCalled(); expect(replace).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith("file:f", "token");
  });

  it("checksum berbeda tidak dianggap selesai dan metadata asing ditolak", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("token");
    const release = vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(UploadImageRepository, "find").mockResolvedValue({ fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 80, contentMd5: "expected" });
    vi.spyOn(drive, "getDriveFileMetadata").mockResolvedValue({ id: "drive", name: "photo.jpg",
      mimeType: "image/jpeg", size: "80", parents: ["folder"], md5Checksum: "different" });
    const ready = vi.spyOn(UploadImageRepository, "ready");
    await expect(UploadCompleteService.image(file)).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE" });
    expect(ready).not.toHaveBeenCalled(); expect(release).toHaveBeenCalledOnce();
  });
});
