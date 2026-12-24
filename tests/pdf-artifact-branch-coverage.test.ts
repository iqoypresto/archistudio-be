import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../src/core/config/logger.config.js";
import { PdfArtifactRepository } from "../src/core/pdf/pdf-artifact.repository.js";
import { cachedPdf, cleanupPdfArtifacts } from "../src/core/pdf/pdf-artifact.service.js";
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import { DriveFolderReadService } from "../src/core/storage/drive-folder-read.service.js";
import * as driveFile from "../src/core/storage/drive-file.adapter.js";
import * as driveUpload from "../src/core/storage/drive-upload.adapter.js";
import * as driveCleanup from "../src/core/storage/drive-cleanup.adapter.js";
import * as crypto from "../src/core/storage/drive-session.crypto.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
afterEach(() => vi.restoreAllMocks());

const artifact = {
  key: "artifact-key", driveFileId: "drive-old", sizeBytes: 4,
  sessionUriCiphertext: "encrypted-uri", expiresAt: new Date(0),
};

describe("PDF artifact recovery branches", () => {
  it("rejects a competing render when the lease cannot be acquired", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue(null);
    const release = vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    const build = vi.fn(async () => Buffer.from("%PDF"));

    await expect(cachedPdf({ source: "x" }, "report.pdf", build))
      .rejects.toMatchObject({ code: "CONFLICT" });
    expect(build).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });

  it("deletes an expired cache entry, builds a PDF, and serves it when cache persistence fails", async () => {
    const buffer = Buffer.from("%PDF");
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease");
    const release = vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(PdfArtifactRepository, "find").mockResolvedValue(artifact as never);
    const remove = vi.spyOn(PdfArtifactRepository, "remove").mockResolvedValue(undefined);
    vi.spyOn(crypto, "decryptDriveSessionUri").mockReturnValue("https://drive/upload/session");
    const cleanup = vi.spyOn(driveCleanup, "cancelAndDeleteDriveUpload").mockResolvedValue(undefined);
    vi.spyOn(DriveFolderReadService, "pdfCache").mockResolvedValue("cache-folder");
    vi.spyOn(driveUpload, "createDriveUploadSession").mockResolvedValue("https://drive/upload/new");
    vi.spyOn(PdfArtifactRepository, "reserve").mockResolvedValue(undefined);
    vi.spyOn(driveUpload, "sendDriveChunk").mockResolvedValue({ complete: false, nextOffsetBytes: buffer.length });
    const warn = vi.spyOn(logger, "warn").mockReturnValue(logger);
    const build = vi.fn(async () => buffer);

    const result = await cachedPdf({ source: "fresh" }, "report.pdf", build);

    expect(result.buffer).toBe(buffer);
    expect(build).toHaveBeenCalledOnce();
    expect(crypto.decryptDriveSessionUri).toHaveBeenCalledWith("encrypted-uri");
    expect(cleanup).toHaveBeenCalledWith(expect.objectContaining({
      driveFileId: "drive-old", sessionUri: "https://drive/upload/session",
    }));
    expect(remove).toHaveBeenCalledWith("artifact-key");
    expect(warn).toHaveBeenCalledWith("PDF cache write deferred", expect.any(Object));
    expect(release).toHaveBeenCalledOnce();
  });

  it("rejects a cached file whose downloaded size does not match metadata", async () => {
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease");
    const release = vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(PdfArtifactRepository, "find").mockResolvedValue({
      ...artifact, expiresAt: new Date(Date.now() + 10_000),
    } as never);
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("bad"));

    await expect(cachedPdf({ source: "x" }, "report.pdf", async () => Buffer.alloc(0)))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(release).toHaveBeenCalledOnce();
  });

  it("stops cleanup immediately for an aborted signal", async () => {
    const expired = vi.spyOn(PdfArtifactRepository, "expired").mockResolvedValue([artifact] as never);
    const claim = vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease");

    await cleanupPdfArtifacts(AbortSignal.abort());

    expect(expired).toHaveBeenCalledOnce();
    expect(claim).not.toHaveBeenCalled();
  });

  it("continues past an unclaimed artifact and skips one refreshed before cleanup", async () => {
    vi.spyOn(PdfArtifactRepository, "expired").mockResolvedValue([artifact, { ...artifact, key: "active" }] as never);
    const claim = vi.spyOn(RuntimeLeaseRepository, "claim")
      .mockResolvedValueOnce(null).mockResolvedValueOnce("lease");
    vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(PdfArtifactRepository, "find").mockResolvedValue({
      ...artifact, expiresAt: new Date(Date.now() + 10_000),
    } as never);
    const remove = vi.spyOn(PdfArtifactRepository, "remove").mockResolvedValue(undefined);

    await cleanupPdfArtifacts(new AbortController().signal);

    expect(claim).toHaveBeenCalledTimes(2);
    expect(remove).not.toHaveBeenCalled();
  });
});
