import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ $queryRaw: vi.fn(), $executeRaw: vi.fn() }));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: database }));

import { PdfArtifactRepository } from "../src/core/pdf/pdf-artifact.repository.js";

const row = {
  key: "pdf-key", driveFileId: "drive-file", sizeBytes: 12,
  sessionUriCiphertext: null, expiresAt: new Date("2026-12-31T00:00:00.000Z"),
};

beforeEach(() => vi.clearAllMocks());

describe("PdfArtifactRepository", () => {
  it("returns the first matching artifact or null when the query is empty", async () => {
    database.$queryRaw.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);

    await expect(PdfArtifactRepository.find("pdf-key")).resolves.toEqual(row);
    await expect(PdfArtifactRepository.find("missing")).resolves.toBeNull();
  });

  it("executes reserve, complete, and remove statements", async () => {
    database.$executeRaw.mockResolvedValue({ count: 1 });

    await PdfArtifactRepository.reserve("pdf-key", 12, "encrypted-uri");
    await PdfArtifactRepository.complete("pdf-key", "drive-file");
    await PdfArtifactRepository.remove("pdf-key");

    expect(database.$executeRaw).toHaveBeenCalledTimes(3);
    expect(database.$executeRaw.mock.calls[0]?.[0]).toBeDefined();
  });

  it("queries expired artifacts with the requested limit", async () => {
    database.$queryRaw.mockResolvedValue([row]);

    await expect(PdfArtifactRepository.expired(5)).resolves.toEqual([row]);
    expect(database.$queryRaw).toHaveBeenCalledOnce();
  });
});
