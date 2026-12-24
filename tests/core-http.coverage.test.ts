import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { errorHandler } from "../src/core/http/error-handler.middleware.js";
import { RateLimitMiddleware } from "../src/core/http/rate-limit.middleware.js";
import { consumeRateLimitBucket } from "../src/core/http/rate-limit.repository.js";
import { attachmentDisposition } from "../src/core/http/content-disposition.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";

const consume = vi.mocked(consumeRateLimitBucket);

function responseStub() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
    clearCookie: vi.fn(),
  } as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    setHeader: ReturnType<typeof vi.fn>;
    clearCookie: ReturnType<typeof vi.fn>;
  };
}

function requestStub(values: Record<string, unknown> = {}) {
  return { path: "/api/v1/example", originalUrl: "/api/v1/example", socket: {}, ...values } as unknown as Request;
}

function prismaError(code: string) {
  return Object.assign(Object.create(Prisma.PrismaClientKnownRequestError.prototype), { code, message: "query failed" }) as Error & { code: string };
}

function unknownPrismaError(message: string) {
  return Object.assign(Object.create(Prisma.PrismaClientUnknownRequestError.prototype), { message }) as Error;
}

describe("global HTTP error handler", () => {
  it("returns a domain error and clears refresh cookies only for terminal refresh failures", () => {
    const res = responseStub();
    errorHandler(new ResponseError("REFRESH_TOKEN_INVALID"), requestStub({
      path: "/api/v1/auth/refresh", originalUrl: "/api/v1/auth/refresh",
    }), res, vi.fn() as NextFunction);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ success: false, error: expect.objectContaining({ code: "REFRESH_TOKEN_INVALID" }) });
    expect(res.clearCookie).toHaveBeenCalledTimes(3);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");

    const recoverable = responseStub();
    errorHandler(new ResponseError("VALIDATION_ERROR"), requestStub({ path: "/api/v1/auth/refresh" }), recoverable, vi.fn() as NextFunction);
    expect(recoverable.clearCookie).not.toHaveBeenCalled();
  });

  it("groups Zod issues by nested field and maps root issues", () => {
    const parsed = z.object({ name: z.string().min(4).regex(/^\d+$/), nested: z.object({ value: z.number() }) }).safeParse({ name: "a", nested: { value: "bad" } });
    if (parsed.success) throw new Error("fixture should be invalid");
    const res = responseStub();
    errorHandler(parsed.error, requestStub(), res, vi.fn() as NextFunction);

    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({ success: false, error: expect.objectContaining({
      code: "VALIDATION_ERROR",
      fields: expect.objectContaining({ name: expect.any(Array), "nested.value": expect.any(Array) }),
    }) });

    const root = responseStub();
    const rootIssue = z.string().safeParse(5);
    if (rootIssue.success) throw new Error("fixture should be invalid");
    errorHandler(rootIssue.error, requestStub(), root, vi.fn() as NextFunction);
    expect(root.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ fields: { root: expect.any(Array) } }) }));
  });

  it.each([["P2002", 409, "CONFLICT"], ["P2025", 404, "RESOURCE_NOT_FOUND"]])(
    "maps Prisma %s to its safe API response", (code, status, errorCode) => {
      const res = responseStub();
      errorHandler(prismaError(code), requestStub(), res, vi.fn() as NextFunction);
      expect(res.status).toHaveBeenCalledWith(status);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: errorCode }) }));
    },
  );

  it("maps stored-file guard violations and hides unknown server details", () => {
    const guarded = responseStub();
    errorHandler(unknownPrismaError('PostgresError { code: "23514", message: "File is unavailable or already attached" }'), requestStub(), guarded, vi.fn() as NextFunction);
    expect(guarded.status).toHaveBeenCalledWith(400);
    expect(guarded.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: "INVALID_FILE_REFERENCE" }) }));

    const unknown = responseStub();
    errorHandler(new Error("private database detail"), requestStub(), unknown, vi.fn() as NextFunction);
    expect(unknown.status).toHaveBeenCalledWith(500);
    expect(unknown.json).toHaveBeenCalledWith({ success: false, error: {
      code: "INTERNAL_SERVER_ERROR", message: "Terjadi kesalahan pada server.",
    } });
    const unknownKnownPrisma = responseStub();
    errorHandler(prismaError("P9999"), requestStub(), unknownKnownPrisma, vi.fn() as NextFunction);
    expect(unknownKnownPrisma.status).toHaveBeenCalledWith(500);
    errorHandler("non-error rejection", requestStub(), responseStub(), vi.fn() as NextFunction);
  });
});

describe("rate-limit middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consume.mockResolvedValue({ hits: 1, resetAt: new Date(Date.now() + 60_000) });
  });

  it("limits login by IP and optional short identifier, with fallback IPs", async () => {
    const next = vi.fn();
    await RateLimitMiddleware.login(requestStub({ ip: "", body: { identifier: "  user" }, socket: { remoteAddress: "10.0.0.1" } }) as Request, responseStub(), next);
    expect(consume).toHaveBeenNthCalledWith(1, "login-ip", "10.0.0.1", expect.any(Date), 15 * 60_000);
    expect(consume).toHaveBeenNthCalledWith(2, "login-identifier", "  user", expect.any(Date), 15 * 60_000);
    expect(next).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    await RateLimitMiddleware.login(requestStub({ ip: "", body: { identifier: "x".repeat(129) }, socket: {} }), responseStub(), vi.fn());
    expect(consume).toHaveBeenCalledOnce();
    expect(consume).toHaveBeenCalledWith("login-ip", "unknown", expect.any(Date), 15 * 60_000);
  });

  it.each([
    ["uploadChunk", "upload-chunk", 600],
    ["uploadSession", "upload-session", 80],
    ["pdfExport", "pdf-export", 30],
  ] as const)("skips anonymous %s requests and limits authenticated actors", async (key, scope, limit) => {
    const middleware = RateLimitMiddleware[key];
    const next = vi.fn();
    await middleware(requestStub(), responseStub(), next);
    expect(consume).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();

    await middleware(requestStub({ user: { id: "actor-1" } } as Partial<Request>), responseStub(), vi.fn());
    expect(consume).toHaveBeenCalledWith(scope, "actor-1", expect.any(Date), 60 * 60_000);

    consume.mockResolvedValueOnce({ hits: limit + 1, resetAt: new Date(Date.now() + 5_000) });
    const limitedNext = vi.fn();
    await middleware(requestStub({ user: { id: "actor-1" } } as Partial<Request>), responseStub(), limitedNext);
    expect(limitedNext.mock.calls[0]?.[0]).toMatchObject({ code: "RATE_LIMITED" });
  });

  it("passes a rate-limit error with a minimum retry delay and forwards storage failures", async () => {
    const res = responseStub();
    const next = vi.fn();
    consume.mockResolvedValueOnce({ hits: 1, resetAt: new Date(Date.now() + 60_000) })
      .mockResolvedValueOnce({ hits: 13, resetAt: new Date(Date.now() - 5_000) });
    await RateLimitMiddleware.login(requestStub({ ip: "ip", body: { identifier: "user" } }), res, next);
    expect(res.setHeader).toHaveBeenCalledWith("Retry-After", "1");
    expect(next.mock.calls[0]?.[0]).toMatchObject({ code: "RATE_LIMITED" });

    const failure = new Error("bucket unavailable");
    consume.mockRejectedValueOnce(failure);
    const failedNext = vi.fn();
    await RateLimitMiddleware.login(requestStub({ ip: "ip" }), responseStub(), failedNext);
    expect(failedNext).toHaveBeenCalledWith(failure);
  });
});

describe("small HTTP helpers", () => {
  it("encodes RFC 5987 filenames and sanitizes the ASCII fallback", () => {
    expect(attachmentDisposition("report '*(final).pdf")).toBe(
      "attachment; filename=\"report ___final_.pdf\"; filename*=UTF-8''report%20%27%2A%28final%29.pdf",
    );
  });
});
