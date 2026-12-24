import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encryptDriveSessionUri,
  decryptDriveSessionUri,
} from "../src/core/storage/drive-session.crypto.js";
import {
  hasExpectedFileSignature,
  requiresFullContentSignatureCheck,
} from "../src/core/storage/file-signature.helper.js";
import { withImageCapacity } from "../src/core/storage/image-capacity.js";
import { assertDriveResponse, DriveError, DriveFolderBlockedError } from "../src/core/storage/drive-error.js";

const mockedEnv = vi.hoisted(() => ({ FILE_SESSION_ENCRYPTION_KEY: "a".repeat(64) as string | undefined }));
vi.mock("../src/core/config/env.config.js", () => ({ env: mockedEnv }));

afterEach(() => {
  mockedEnv.FILE_SESSION_ENCRYPTION_KEY = "a".repeat(64);
});

describe("Drive session URI encryption", () => {
  it("encrypts to an authenticated opaque value and decrypts it", () => {
    const uri = "https://www.googleapis.com/upload/drive/v3/files?upload_id=secret";
    const encrypted = encryptDriveSessionUri(uri);
    expect(encrypted).not.toContain("secret");
    expect(decryptDriveSessionUri(encrypted)).toBe(uri);
  });

  it("rejects invalid keys, malformed payloads, and authentication failures", () => {
    mockedEnv.FILE_SESSION_ENCRYPTION_KEY = "short";
    expect(() => encryptDriveSessionUri("uri")).toThrowError(expect.objectContaining({ code: "STORAGE_UNAVAILABLE" }));
    mockedEnv.FILE_SESSION_ENCRYPTION_KEY = undefined;
    expect(() => encryptDriveSessionUri("uri")).toThrowError(expect.objectContaining({ code: "STORAGE_UNAVAILABLE" }));
    mockedEnv.FILE_SESSION_ENCRYPTION_KEY = "a".repeat(64);
    for (const malformed of ["only-one-part", ".tag.cipher", "iv..cipher", "iv.tag."]) {
      expect(() => decryptDriveSessionUri(malformed)).toThrowError(expect.objectContaining({ code: "STORAGE_UNAVAILABLE" }));
    }
    const encrypted = encryptDriveSessionUri("uri");
    const [iv, , ciphertext] = encrypted.split(".");
    expect(() => decryptDriveSessionUri(`${iv}.${Buffer.alloc(16).toString("base64url")}.${ciphertext}`))
      .toThrowError(expect.objectContaining({ code: "STORAGE_UNAVAILABLE" }));
  });
});

describe("uploaded file signature checks", () => {
  it("validates JPEG, PNG, WebP, PDF, HEIF, and legacy Office signatures", () => {
    expect(hasExpectedFileSignature("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe(true);
    expect(hasExpectedFileSignature("image/jpeg", Buffer.from([0xff, 0xd8]))).toBe(false);
    expect(hasExpectedFileSignature("image/png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    expect(hasExpectedFileSignature("image/png", Buffer.from("not png"))).toBe(false);
    expect(hasExpectedFileSignature("image/webp", Buffer.from("RIFFxxxxWEBP"))).toBe(true);
    expect(hasExpectedFileSignature("image/webp", Buffer.from("RIFFxxxxJPEG"))).toBe(false);
    expect(hasExpectedFileSignature("application/pdf", Buffer.from("%PDF-1.7"))).toBe(true);
    expect(hasExpectedFileSignature("application/pdf", Buffer.from("not pdf"))).toBe(false);
    const heif = Buffer.from("0000ftypmif1xxxx");
    expect(hasExpectedFileSignature("image/heic", heif)).toBe(true);
    expect(hasExpectedFileSignature("image/heif", Buffer.from("0000ftypxxxxxxx"))).toBe(false);
    const ole = Buffer.from([208, 207, 17, 224, 161, 177, 26, 225, 0]);
    expect(hasExpectedFileSignature("application/msword", ole)).toBe(true);
    expect(hasExpectedFileSignature("application/vnd.ms-excel", ole)).toBe(true);
  });

  it("checks full OpenXML content and rejects unknown or incomplete signatures", () => {
    const docx = Buffer.from("PK\u0003\u0004 [Content_Types].xml word/document.xml");
    const xlsx = Buffer.from("PK\u0003\u0004 [Content_Types].xml xl/workbook.xml");
    const incomplete = Buffer.from("PK\u0003\u0004 [Content_Types].xml document.xml");
    expect(hasExpectedFileSignature("application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx)).toBe(true);
    expect(hasExpectedFileSignature("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsx)).toBe(true);
    expect(hasExpectedFileSignature("application/vnd.openxmlformats-officedocument.wordprocessingml.document", incomplete)).toBe(false);
    expect(hasExpectedFileSignature("application/x-unknown", docx)).toBe(false);
    expect(requiresFullContentSignatureCheck("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true);
    expect(requiresFullContentSignatureCheck("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBe(true);
    expect(requiresFullContentSignatureCheck("application/pdf")).toBe(false);
  });
});

describe("Drive error classification", () => {
  it("classifies rate limits and server failures as retryable", () => {
    expect(new DriveError(429, "other").retryable).toBe(true);
    expect(new DriveError(503, "other").retryable).toBe(true);
    expect(new DriveError(403, "rateLimitExceeded").retryable).toBe(true);
    expect(new DriveError(403, "userRateLimitExceeded").retryable).toBe(true);
    expect(new DriveError(400, "badRequest").retryable).toBe(false);
    expect(new DriveFolderBlockedError("invalidParent")).toMatchObject({
      code: "STORAGE_UNAVAILABLE", reason: "invalidParent",
    });
  });

  it("accepts success and safely normalizes malformed or unsafe Google errors", async () => {
    await expect(assertDriveResponse(new Response(null, { status: 204 }))).resolves.toBeUndefined();
    await expect(assertDriveResponse(new Response("invalid", { status: 502 })))
      .rejects.toMatchObject({ httpStatus: 502, reason: "requestFailed" });
    await expect(assertDriveResponse(new Response(JSON.stringify({ error: { errors: [] } }), { status: 400 })))
      .rejects.toMatchObject({ httpStatus: 400, reason: "requestFailed" });
    const rawReason = `${"a".repeat(85)} !`;
    await expect(assertDriveResponse(new Response(JSON.stringify({ error: { errors: [{ reason: rawReason }] } }), { status: 403 })))
      .rejects.toMatchObject({ httpStatus: 403, reason: "a".repeat(80) });
  });
});

describe("bounded image decoder capacity", () => {
  const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => { resolve = done; });
    return { promise, resolve };
  };

  it("serializes queued operations and rejects callers beyond the queue limit", async () => {
    const active = deferred();
    const order: string[] = [];
    const first = withImageCapacity(async () => { order.push("first"); await active.promise; return "done"; });
    const queued = Array.from({ length: 8 }, (_, index) =>
      withImageCapacity(async () => { order.push(`queued-${index}`); return index; }));
    await expect(withImageCapacity(async () => "overflow")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    active.resolve();
    await expect(first).resolves.toBe("done");
    await expect(Promise.all(queued)).resolves.toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(order).toEqual(["first", ...Array.from({ length: 8 }, (_, index) => `queued-${index}`)]);
  });

  it("removes an aborted waiter and releases capacity after operation errors", async () => {
    const active = deferred();
    const first = withImageCapacity(async () => active.promise);
    const controller = new AbortController();
    const canceled = withImageCapacity(async () => "should not run", controller.signal);
    controller.abort();
    await expect(canceled).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    active.resolve();
    await first;
    await expect(withImageCapacity(async () => { throw new Error("decoder failed"); })).rejects.toThrow("decoder failed");
    await expect(withImageCapacity(async () => "available")).resolves.toBe("available");
  });

  it("honors a signal that was already aborted before acquiring capacity", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(withImageCapacity(async () => "should not run", controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
  });
});
