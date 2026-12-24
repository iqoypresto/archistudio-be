import { afterEach, describe, expect, it, vi } from "vitest";
import * as driveApi from "../src/core/storage/drive-api.client.js";
import {
  assertDriveFileMatchesStoredFile,
  deleteDriveFile,
  downloadDriveFileBuffer,
  getDriveFileMetadata,
  resizeDriveThumbnailLink,
  streamDriveFile,
  streamDriveThumbnail,
} from "../src/core/storage/drive-file.adapter.js";
import type { DriveFileMetadata } from "../src/core/storage/drive-upload.adapter.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const jsonResponse = (status: number, body: unknown, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });

async function readStream(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

describe("Drive file adapter boundaries", () => {
  it("loads metadata, encodes file IDs, and validates stored file identity", async () => {
    const metadata: DriveFileMetadata = {
      id: "drive-id",
      name: "photo.jpg",
      mimeType: "image/jpeg",
      size: "3",
      parents: ["canonical-parent"],
      trashed: false,
    };
    const request = vi.spyOn(driveApi, "driveRequest").mockResolvedValue(jsonResponse(200, metadata));
    await expect(getDriveFileMetadata("id/with space")).resolves.toEqual(metadata);
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining("files/id%2Fwith%20space?fields=id,name,mimeType,size,parents,md5Checksum,trashed"),
      { signal: undefined },
    );

    const expected = { driveFolderId: "root", fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 3 };
    expect(() => assertDriveFileMatchesStoredFile(metadata, expected)).not.toThrow();
    expect(() => assertDriveFileMatchesStoredFile({ ...metadata, parents: ["parent-a", "parent-b"] }, expected))
      .toThrow(expect.objectContaining({ code: "INVALID_FILE_REFERENCE" }));
    expect(() => assertDriveFileMatchesStoredFile({ ...metadata, parents: ["parent-a", "parent-b"] }, { ...expected, driveFolderId: "parent-b" })).not.toThrow();
    for (const invalid of [
      { ...metadata, trashed: true },
      { ...metadata, id: undefined },
      { ...metadata, name: "other.jpg" },
      { ...metadata, mimeType: "image/png" },
      { ...metadata, size: "4" },
      { ...metadata, parents: ["other"] },
    ]) {
      expect(() => assertDriveFileMatchesStoredFile(invalid, { ...expected, driveFolderId: "canonical-parent" }))
        .toThrow(expect.objectContaining({ code: "INVALID_FILE_REFERENCE" }));
    }
    vi.mocked(driveApi.driveRequest).mockResolvedValueOnce(jsonResponse(404, { error: { message: "missing" } }));
    await expect(getDriveFileMetadata("missing")).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("streams file content and rejects missing or failed media responses", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    request.mockResolvedValueOnce(new Response("content", { status: 200, headers: { "content-type": "application/pdf" } }));
    const file = await streamDriveFile("id with spaces");
    expect(file.mimeType).toBe("application/pdf");
    expect((await readStream(file.body)).toString()).toBe("content");
    request.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(streamDriveFile("empty")).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    await expect(streamDriveFile("broken")).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("resizes thumbnails and rejects missing, malformed, untrusted, or non-image thumbnail data", async () => {
    expect(resizeDriveThumbnailLink("https://lh3.googleusercontent.com/a=s64", 240))
      .toBe("https://lh3.googleusercontent.com/a=s240");
    expect(resizeDriveThumbnailLink("https://lh3.googleusercontent.com/a")).toBe("https://lh3.googleusercontent.com/a");

    const request = vi.spyOn(driveApi, "driveRequest");
    request.mockRejectedValueOnce(new Error("network down"));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    request.mockResolvedValueOnce(new Response("bad", { status: 403 }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    request.mockResolvedValueOnce(new Response("invalid JSON", { status: 200 }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    request.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: 7 }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: "http://lh3.googleusercontent.com/a=s64" }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: "https://evil.example/a=s64" }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: "not a url" }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();

    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("image service unavailable"));
    vi.stubGlobal("fetch", fetchMock);
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: "https://lh3.googleusercontent.com/a=s64" }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("https://lh3.googleusercontent.com/a=s800", expect.objectContaining({ redirect: "follow" }));
    fetchMock.mockResolvedValueOnce(new Response("html", { status: 200, headers: { "content-type": "text/html" } }));
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: "https://lh3.googleusercontent.com/a=s64" }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200, headers: { "content-type": "image/png" } }));
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: "https://sub.googleusercontent.com/a=s64" }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(new Response("denied", { status: 403, headers: { "content-type": "image/png" } }));
    request.mockResolvedValueOnce(jsonResponse(200, { thumbnailLink: "https://lh3.googleusercontent.com/a=s64" }));
    await expect(streamDriveThumbnail("a")).resolves.toBeNull();
  });

  it("streams trusted thumbnails with a valid content length or an unknown length", async () => {
    const request = vi.spyOn(driveApi, "driveRequest").mockImplementation(async () =>
      jsonResponse(200, { thumbnailLink: "https://lh3.googleusercontent.com/a=s64" }),
    );
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("image-data", { status: 200, headers: { "content-type": "image/webp; charset=binary", "content-length": "10" } }))
      .mockResolvedValueOnce(new Response("image", { status: 200, headers: { "content-type": "image/png", "content-length": "0" } }))
      .mockResolvedValueOnce(new Response("image", { status: 200, headers: { "content-type": "image/png", "content-length": "1.5" } }));
    vi.stubGlobal("fetch", fetchMock);

    const thumb = await streamDriveThumbnail("file", 320);
    expect(thumb).toMatchObject({ mimeType: "image/webp", sizeBytes: 10 });
    expect((await readStream(thumb!.body)).toString()).toBe("image-data");
    expect(fetchMock).toHaveBeenNthCalledWith(1, "https://lh3.googleusercontent.com/a=s320", expect.objectContaining({ redirect: "follow" }));
    expect((await streamDriveThumbnail("file"))?.sizeBytes).toBeNull();
    expect((await streamDriveThumbnail("file"))?.sizeBytes).toBeNull();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("downloads media with header and streamed size enforcement, and handles missing/error bodies", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    request.mockResolvedValueOnce(new Response("small", { status: 200, headers: { "content-length": "5" } }));
    await expect(downloadDriveFileBuffer("f", 5)).resolves.toEqual(Buffer.from("small"));

    request.mockResolvedValueOnce(new Response("too long", { status: 200, headers: { "content-length": "8" } }));
    await expect(downloadDriveFileBuffer("f", 5)).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });
    request.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(downloadDriveFileBuffer("f", 5)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(new Response("no", { status: 503 }));
    await expect(downloadDriveFileBuffer("f", 5)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(new Response("six!", { status: 200, headers: { "content-length": "not-a-number" } }));
    await expect(downloadDriveFileBuffer("f", 3)).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });
    request.mockResolvedValueOnce(new Response("four", { status: 200, headers: { "content-length": "-1" } }));
    await expect(downloadDriveFileBuffer("f", 4)).resolves.toEqual(Buffer.from("four"));
  });

  it("deletes files and treats Drive 404 as already deleted", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    request.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(deleteDriveFile("a/b")).resolves.toBeUndefined();
    expect(request.mock.calls[0]?.[0]).toContain("files/a%2Fb?");
    request.mockResolvedValueOnce(new Response("missing", { status: 404 }));
    await expect(deleteDriveFile("gone")).resolves.toBeUndefined();
    request.mockResolvedValueOnce(new Response("failed", { status: 500 }));
    await expect(deleteDriveFile("broken")).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });
});
