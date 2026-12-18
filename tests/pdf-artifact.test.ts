import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedPdf, cleanupPdfArtifacts } from "../src/core/pdf/pdf-artifact.service.js";
import { PdfArtifactRepository } from "../src/core/pdf/pdf-artifact.repository.js";
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import * as driveFile from "../src/core/storage/drive-file.adapter.js";
import * as driveUpload from "../src/core/storage/drive-upload.adapter.js";
import * as crypto from "../src/core/storage/drive-session.crypto.js";
import { DriveFolderReadService } from "../src/core/storage/drive-folder-read.service.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
afterEach(() => vi.restoreAllMocks());

describe("cache PDF privat", () => {
  it("cache hit tidak mengulang renderer dan perubahan sumber menghasilkan key berbeda", async () => {
    const claim = vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease");
    vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(PdfArtifactRepository, "find").mockResolvedValue({ key: "key", driveFileId: "drive", sizeBytes: 4, sessionUriCiphertext: null, expiresAt: new Date(Date.now() + 10000) });
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("%PDF"));
    const build = vi.fn();
    expect((await cachedPdf({ reports: ["a"] }, "a.pdf", build)).buffer.toString()).toBe("%PDF");
    await cachedPdf({ reports: ["a", "b"] }, "a.pdf", build);
    expect(build).not.toHaveBeenCalled();
    expect(claim.mock.calls[0]?.[0]).not.toEqual(claim.mock.calls[1]?.[0]);
  });
  it("cache miss mencatat sesi sebelum transfer, lalu baru menerbitkan artefak lengkap", async () => {
    vi.spyOn(DriveFolderReadService, "pdfCache").mockResolvedValue("cache-folder");
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease");
    vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(PdfArtifactRepository, "find").mockResolvedValue(null);
    const reserve = vi.spyOn(PdfArtifactRepository, "reserve").mockResolvedValue(undefined);
    const complete = vi.spyOn(PdfArtifactRepository, "complete").mockResolvedValue(undefined);
    vi.spyOn(crypto, "encryptDriveSessionUri").mockReturnValue("encrypted");
    vi.spyOn(driveUpload, "createDriveUploadSession").mockResolvedValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=x");
    vi.spyOn(driveUpload, "sendDriveChunk").mockImplementation(async () => {
      expect(reserve).toHaveBeenCalledOnce(); expect(complete).not.toHaveBeenCalled();
      return { complete: true, file: { id: "drive-new" } };
    });
    await cachedPdf({ report: "a" }, "a.pdf", async () => Buffer.from("%PDF"));
    expect(complete).toHaveBeenCalledWith(expect.any(String), "drive-new");
  });
  it("cleanup memeriksa ulang expiry setelah memperoleh lease", async () => {
    const row = { key: "k", driveFileId: "d", sizeBytes: 4, sessionUriCiphertext: null, expiresAt: new Date(0) };
    vi.spyOn(PdfArtifactRepository, "expired").mockResolvedValue([row]);
    vi.spyOn(RuntimeLeaseRepository, "claim").mockResolvedValue("lease");
    vi.spyOn(RuntimeLeaseRepository, "release").mockResolvedValue(undefined);
    vi.spyOn(PdfArtifactRepository, "find").mockResolvedValue({ ...row, expiresAt: new Date(Date.now() + 10000) });
    const remove = vi.spyOn(PdfArtifactRepository, "remove").mockResolvedValue(undefined);
    await cleanupPdfArtifacts(AbortSignal.timeout(1000));
    expect(remove).not.toHaveBeenCalled();
  });
});
