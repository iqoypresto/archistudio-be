import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponseError } from "../src/core/errors/response-error.util.js";
import * as driveFile from "../src/core/storage/drive-file.adapter.js";
import * as imageNormalizer from "../src/core/storage/image-normalizer.js";
import { assertPdfPhotoBudget, mapPdfPhotos } from "../src/workspaces/office/pdf-export/pdf-photo.helper.js";

afterEach(() => vi.restoreAllMocks());

function jpeg(width = 2, height = 2): Buffer {
  const bytes = Buffer.alloc(14);
  bytes[0] = 0xff; bytes[1] = 0xd8; bytes[2] = 0xff; bytes[3] = 0xc0;
  bytes.writeUInt16BE(8, 4);
  bytes.writeUInt16BE(height, 7);
  bytes.writeUInt16BE(width, 9);
  return bytes;
}

function jpegWithSegments(segments: number[][]): Buffer {
  return Buffer.from([0xff, 0xd8, ...segments.flat()]);
}

function photo(id: string, sizeBytes = 4) {
  return {
    storedFile: { id, driveFileId: `drive-${id}`, mimeType: "image/png", sizeBytes },
    caption: `Caption ${id}`, sortOrder: Number(id), takenAt: new Date("2026-12-21T08:00:00.000Z"),
  };
}

describe("PDF photo helper", () => {
  it("accepts valid photo budgets and rejects too many or invalid-size files", () => {
    expect(() => assertPdfPhotoBudget([{ sizeBytes: 1 }, { sizeBytes: 5 * 1024 * 1024 }])).not.toThrow();
    expect(() => assertPdfPhotoBudget(Array.from({ length: 129 }, () => ({ sizeBytes: 1 }))))
      .toThrowError(ResponseError);
    expect(() => assertPdfPhotoBudget([{ sizeBytes: 0 }])).toThrowError(ResponseError);
    expect(() => assertPdfPhotoBudget([{ sizeBytes: 5 * 1024 * 1024 + 1 }])).toThrowError(ResponseError);
  });

  it("returns an empty list without starting workers", async () => {
    await expect(mapPdfPhotos([], 3)).resolves.toEqual([]);
  });

  it("maps photos in input order while limiting concurrent downloads to two", async () => {
    let active = 0;
    let maxActive = 0;
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockImplementation(async (id) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return Buffer.alloc(4, Number(id.slice(-1)));
    });
    vi.spyOn(imageNormalizer, "normalizeImage").mockResolvedValue(jpeg());

    const result = await mapPdfPhotos([photo("1"), photo("2"), photo("3")], 3);

    expect(maxActive).toBe(2);
    expect(result.map((item) => item.storedFileId)).toEqual(["1", "2", "3"]);
    expect(result[0]).toMatchObject({ caption: "Caption 1", sortOrder: 1, takenAt: "2026-12-21T08:00:00.000Z" });
    expect(result[0]?.dataUrl).toBe(`data:image/jpeg;base64,${jpeg().toString("base64")}`);
  });

  it("rejects missing drive IDs and downloaded-size mismatches", async () => {
    const noId = { ...photo("1"), storedFile: { ...photo("1").storedFile, driveFileId: "" } };
    await expect(mapPdfPhotos([noId])).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });

    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("xx"));
    const normalize = vi.spyOn(imageNormalizer, "normalizeImage");
    await expect(mapPdfPhotos([photo("2", 4)])).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
    expect(normalize).not.toHaveBeenCalled();
  });

  it("maps unexpected download or normalization errors to the photo error and preserves ResponseError", async () => {
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockRejectedValueOnce(new Error("drive offline"));
    await expect(mapPdfPhotos([photo("1")])).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });

    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("data"));
    vi.spyOn(imageNormalizer, "normalizeImage").mockRejectedValue(new ResponseError("STORAGE_UNAVAILABLE"));
    await expect(mapPdfPhotos([photo("2")])).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("rejects oversized normalized images and an abort that occurs during normalization", async () => {
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("data"));
    vi.spyOn(imageNormalizer, "normalizeImage").mockResolvedValue(jpeg(5000, 4000));
    await expect(mapPdfPhotos([photo("1")])).rejects.toMatchObject({ code: "PDF_EXPORT_TOO_LARGE" });

    const controller = new AbortController();
    vi.spyOn(imageNormalizer, "normalizeImage").mockImplementation(async () => {
      controller.abort();
      return jpeg();
    });
    await expect(mapPdfPhotos([photo("2")], 1, controller.signal))
      .rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
  });

  it("keeps a missing taken-at timestamp as null", async () => {
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("data"));
    vi.spyOn(imageNormalizer, "normalizeImage").mockResolvedValue(jpeg());

    const result = await mapPdfPhotos([{ ...photo("1"), takenAt: null }]);

    expect(result[0]?.takenAt).toBeNull();
  });

  it("rejects normalized content without readable JPEG dimensions", async () => {
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("data"));
    vi.spyOn(imageNormalizer, "normalizeImage").mockResolvedValue(Buffer.from("not-a-jpeg"));

    await expect(mapPdfPhotos([photo("1")])).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
  });

  it("skips non-frame JPEG segments and restart markers before reading dimensions", async () => {
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("data"));
    vi.spyOn(imageNormalizer, "normalizeImage").mockResolvedValue(jpegWithSegments([
      [0xff, 0xe0, 0x00, 0x02],
      [0xff, 0xd0],
      [0xff, 0xc0, 0x00, 0x08, 0x00, 0x02, 0x00, 0x02],
      [0x00],
    ]));

    await expect(mapPdfPhotos([photo("1")])).resolves.toHaveLength(1);
  });

  it.each([
    ["non-marker byte", jpegWithSegments([[0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]])],
    ["end marker", jpegWithSegments([[0xff, 0xd9, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]])],
    ["scan marker", jpegWithSegments([[0xff, 0xda, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]])],
    ["invalid segment length", jpegWithSegments([[0xff, 0xe0, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]])],
    ["truncated JPEG", Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x08])],
  ])("rejects a JPEG dimension header with a %s", async (_description, normalized) => {
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockResolvedValue(Buffer.from("data"));
    vi.spyOn(imageNormalizer, "normalizeImage").mockResolvedValue(normalized);

    await expect(mapPdfPhotos([photo("1")])).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
  });

  it("rejects a concurrent queue that exceeds the global photo wait limit", async () => {
    let releaseDownloads!: () => void;
    const downloadsHeld = new Promise<void>((resolve) => { releaseDownloads = resolve; });
    vi.spyOn(driveFile, "downloadDriveFileBuffer").mockImplementation(async () => {
      await downloadsHeld;
      return Buffer.from("data");
    });
    vi.spyOn(imageNormalizer, "normalizeImage").mockResolvedValue(jpeg());

    const photos = Array.from({ length: 128 }, (_, index) => photo(String(index), 4));
    const firstBatch = mapPdfPhotos(photos, 128);
    const secondBatch = mapPdfPhotos(photos, 128);
    const overflowingBatch = mapPdfPhotos(photos, 128);

    await expect(overflowingBatch).rejects.toMatchObject({ code: "PDF_EXPORT_TOO_LARGE" });
    releaseDownloads();
    await Promise.allSettled([firstBatch, secondBatch]);
  });
});
