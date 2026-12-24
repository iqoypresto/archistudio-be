import { afterEach, describe, expect, it, vi } from "vitest";
import * as driveApi from "../src/core/storage/drive-api.client.js";
import * as driveErrors from "../src/core/storage/drive-error.js";
import {
  createDriveApplicationFolder,
  cancelDriveUploadSession,
  createDriveUploadSession,
  getDriveUploadOffset,
  sendDriveChunk,
} from "../src/core/storage/drive-upload.adapter.js";
import { replaceDriveContent } from "../src/core/storage/drive-write.adapter.js";

const mockedEnv = vi.hoisted(() => ({ GOOGLE_DRIVE_FOLDER_ID: "configured-folder" as string | undefined }));
vi.mock("../src/core/config/env.config.js", () => ({ env: mockedEnv }));

const sessionUri = "https://www.googleapis.com/upload/drive/v3/files?upload_id=1";
const bytes = Buffer.from("payload");
const jsonResponse = (status: number, body: unknown, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });

afterEach(() => {
  vi.restoreAllMocks();
  mockedEnv.GOOGLE_DRIVE_FOLDER_ID = "configured-folder";
});

describe("Drive upload and write adapters", () => {
  it("creates an application folder with an optional parent", async () => {
    const request = vi.spyOn(driveApi, "driveRequest").mockResolvedValue(jsonResponse(200, {
      id: "folder-id", mimeType: "application/vnd.google-apps.folder",
    }));
    expect(await createDriveApplicationFolder("Reports", "parent-id")).toBe("folder-id");
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
      name: "Reports", mimeType: "application/vnd.google-apps.folder", parents: ["parent-id"],
    });
  });

  it("rejects invalid folder responses and transport failures", async () => {
    vi.spyOn(driveApi, "driveRequest").mockResolvedValueOnce(jsonResponse(200, { mimeType: "wrong" }));
    await expect(createDriveApplicationFolder()).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    vi.restoreAllMocks();
    vi.spyOn(driveApi, "driveRequest").mockResolvedValue(jsonResponse(503, {}));
    await expect(createDriveApplicationFolder()).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("creates a resumable session from either an explicit or configured folder", async () => {
    const request = vi.spyOn(driveApi, "driveRequest").mockResolvedValue(new Response(null, {
      status: 200, headers: { location: sessionUri },
    }));
    const input = { fileName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 7 };
    expect(await createDriveUploadSession({ ...input, folderId: "explicit" })).toBe(sessionUri);
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toMatchObject({ parents: ["explicit"] });
    expect(await createDriveUploadSession(input)).toBe(sessionUri);
    expect(JSON.parse(String(request.mock.calls[1]?.[1]?.body))).toMatchObject({ parents: ["configured-folder"] });
  });

  it("rejects a missing configured folder, bad session URI, and Drive errors", async () => {
    mockedEnv.GOOGLE_DRIVE_FOLDER_ID = undefined;
    const request = vi.spyOn(driveApi, "driveRequest");
    await expect(createDriveUploadSession({ fileName: "a", mimeType: "x", sizeBytes: 1 }))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(request).not.toHaveBeenCalled();

    mockedEnv.GOOGLE_DRIVE_FOLDER_ID = "folder";
    request.mockResolvedValueOnce(new Response(null, { status: 200, headers: { location: "http://evil.test/upload" } }));
    await expect(createDriveUploadSession({ fileName: "a", mimeType: "x", sizeBytes: 1 }))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(jsonResponse(403, { error: { errors: [{ reason: "no access" }] } }));
    await expect(createDriveUploadSession({ fileName: "a", mimeType: "x", sizeBytes: 1 }))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("sends chunks and parses complete, partial, missing-range, and expired responses", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    request.mockResolvedValueOnce(new Response(null, { status: 308, headers: { range: "bytes=0-9" } }));
    await expect(sendDriveChunk({ sessionUri, bytes, start: 10, end: 16, total: 17 }))
      .resolves.toEqual({ complete: false, nextOffsetBytes: 10 });
    request.mockResolvedValueOnce(new Response(null, { status: 308 }));
    await expect(getDriveUploadOffset(sessionUri, 17)).resolves.toEqual({ complete: false, nextOffsetBytes: 0 });
    request.mockResolvedValueOnce(jsonResponse(200, { id: "done-id" }));
    await expect(getDriveUploadOffset(sessionUri, 17)).resolves.toEqual({ complete: true, file: { id: "done-id" } });
    request.mockResolvedValueOnce(jsonResponse(201, { id: "drive-id" }));
    await expect(sendDriveChunk({ sessionUri, bytes, start: 0, end: 6, total: 7 }))
      .resolves.toEqual({ complete: true, file: { id: "drive-id" } });
    request.mockResolvedValueOnce(new Response(null, { status: 410 }));
    await expect(getDriveUploadOffset(sessionUri, 7)).rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });
    request.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(getDriveUploadOffset(sessionUri, 7)).rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });
    request.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(getDriveUploadOffset(sessionUri, 7)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(sendDriveChunk({ sessionUri, bytes, start: 0, end: 6, total: 7 }))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(sendDriveChunk({ sessionUri, bytes, start: 0, end: 6, total: 7 }))
      .rejects.toMatchObject({ code: "UPLOAD_SESSION_EXPIRED" });
  });

  it("rejects invalid session hosts and cancels valid, expired, and invalid sessions safely", async () => {
    const request = vi.spyOn(driveApi, "driveRequest").mockResolvedValue(new Response(null, { status: 200 }));
    for (const uri of ["not-a-url", "http://www.googleapis.com/upload/drive/v3/files", "https://evil.test/x",
      "https://u:p@www.googleapis.com/upload/drive/v3/files", "https://www.googleapis.com:444/upload/drive/v3/files",
      "https://www.googleapis.com/other"]) {
      await expect(sendDriveChunk({ sessionUri: uri, bytes, start: 0, end: 6, total: 7 }))
        .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
      await expect(getDriveUploadOffset(uri, 7)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
      await expect(cancelDriveUploadSession(uri)).resolves.toBeUndefined();
    }
    expect(request).not.toHaveBeenCalled();
    await expect(cancelDriveUploadSession(sessionUri)).resolves.toBeUndefined();
    request.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(cancelDriveUploadSession(sessionUri)).resolves.toBeUndefined();
    request.mockResolvedValueOnce(new Response(null, { status: 410 }));
    await expect(cancelDriveUploadSession(sessionUri)).resolves.toBeUndefined();
    request.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(cancelDriveUploadSession(sessionUri)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("replaces Drive content using multipart metadata and rejects failed writes", async () => {
    const request = vi.spyOn(driveApi, "driveRequest").mockResolvedValue(new Response("ok", { status: 200 }));
    await replaceDriveContent("drive/id", bytes, "image/jpeg", "new.jpg");
    const [url, init] = request.mock.calls[0]!;
    expect(url).toContain("files/drive%2Fid?uploadType=multipart");
    expect(init?.method).toBe("PATCH");
    expect(new TextDecoder().decode(init?.body as Uint8Array)).toContain('"name":"new.jpg","mimeType":"image/jpeg"');
    vi.restoreAllMocks();
    vi.spyOn(driveApi, "driveRequest").mockResolvedValue(new Response(null, { status: 500 }));
    await expect(replaceDriveContent("id", bytes, "image/jpeg", "new.jpg"))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("rejects a false response after Drive assertions return", async () => {
    vi.spyOn(driveApi, "driveRequest").mockResolvedValue(new Response(null, { status: 503 }));
    vi.spyOn(driveErrors, "assertDriveResponse").mockResolvedValue(undefined);
    await expect(createDriveUploadSession({ fileName: "a", mimeType: "x", sizeBytes: 1, folderId: "f" }))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });
});
