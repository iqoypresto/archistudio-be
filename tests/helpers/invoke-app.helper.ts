import { IncomingMessage, ServerResponse } from "node:http";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Socket } from "node:net";
import { Duplex } from "node:stream";
import type { Response } from "express";
import { AUTH_COOKIES, issueCsrfToken } from "../../src/core/security/cookie.util.js";
import { env } from "../../src/core/config/env.config.js";
import type { Express } from "express";
import { vi } from "vitest";
import { AuthService } from "../../src/shared/auth/auth.service.js";
import { verifyAccessToken, type AccessTokenPayload } from "../../src/core/security/jwt.util.js";
import { ResponseError } from "../../src/core/errors/response-error.util.js";

const authContext = new AsyncLocalStorage<AccessTokenPayload | null>();

function testAccessPayload(headers?: Record<string, string>): AccessTokenPayload | null {
  const authorization = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === "authorization")?.[1];
  const cookie = headers?.Cookie ?? headers?.cookie ?? "";
  const access = authorization?.startsWith("Bearer ") ? authorization.slice(7)
    : cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${AUTH_COOKIES.access}=`))?.slice(AUTH_COOKIES.access.length + 1);
  if (!access) return null;
  try {
    return verifyAccessToken(access);
  } catch {
    return null;
  }
}

class MemorySocket extends Duplex {
  remoteAddress = "127.0.0.1";
  private readonly chunks: Buffer[] = [];

  constructor() {
    super({ autoDestroy: false, emitClose: false });
  }

  override _read(): void {}

  override _write(
    chunk: Buffer | string,
    enc: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc));
    callback();
  }

  extractRawBody(): Buffer {
    const raw = Buffer.concat(this.chunks);
    const delimiter = Buffer.from("\r\n\r\n");
    const headerEnd = raw.indexOf(delimiter);
    return headerEnd >= 0 ? raw.subarray(headerEnd + delimiter.length) : raw;
  }

  extractBody(): string {
    return this.extractRawBody().toString("utf8");
  }
}

export interface InvokeAppOptions {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  browserDefaults?: boolean;
  mockSession?: boolean;
}

/** Membentuk IncomingMessage in-memory beserta payload JSON bila ada. */
function buildIncomingRequest(options: InvokeAppOptions) {
  const reqSocket = new MemorySocket();
  const req = new IncomingMessage(reqSocket as unknown as Socket);
  const payload =
    options.body !== undefined ? Buffer.from(JSON.stringify(options.body)) : null;
  req.method = options.method;
  req.url = options.path;
  req.headers = Object.fromEntries(
    Object.entries(options.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
  );
  if (payload) {
    req.headers["content-type"] = "application/json";
    req.headers["content-length"] = String(payload.byteLength);
  }
  return { req, payload };
}

export interface InvokeAppResult<T = Record<string, unknown>> {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: T;
  rawBuffer: Buffer;
}

/** Menjalankan request ke pipeline Express di memori tanpa membuka soket TCP. */
export function invokeApp<T = Record<string, unknown>>(
  app: Express,
  options: InvokeAppOptions,
): Promise<InvokeAppResult<T>> {
  if (options.mockSession !== false) vi.spyOn(AuthService, "getAccessSession").mockImplementation(async (sessionHash) => {
    const payload = authContext.getStore();
    if (!payload || payload.sid !== sessionHash) throw new ResponseError("AUTHENTICATION_REQUIRED");
    return {
      id: payload.sub,
      role: payload.role,
      username: payload.username,
      name: payload.name,
      jobTitle: payload.jobTitle,
      phone: "",
    };
  });
  const originalHeaders = options.headers;
  if (options.browserDefaults !== false) {
    const headers = { ...options.headers };
    const authKey = Object.keys(headers).find((key) => key.toLowerCase() === "authorization");
    const access = authKey ? headers[authKey]?.replace(/^Bearer /, "") : undefined;
    if (authKey) delete headers[authKey];
    if (access) headers.Cookie = `${headers.Cookie ?? ""}; ${AUTH_COOKIES.access}=${access}`;
    const refresh = (headers.Cookie ?? "").split(";").map((part) => part.trim())
      .find((part) => part.startsWith(`${AUTH_COOKIES.refresh}=`))?.slice(AUTH_COOKIES.refresh.length + 1);
    if (!["GET", "HEAD"].includes(options.method)) {
      const token = issueCsrfToken({ cookie() {}, setHeader() {} } as unknown as Response, refresh);
      headers.Cookie = `${headers.Cookie ?? ""}; ${AUTH_COOKIES.csrf}=${token}`;
      headers["X-CSRF-Token"] ??= token;
      headers.Origin ??= env.CORS_ORIGIN.split(",")[0]!;
    }
    options = { ...options, headers };
  }
  return authContext.run(testAccessPayload(originalHeaders ?? options.headers), () => new Promise((resolve, reject) => {
    const resSocket = new MemorySocket();
    const { req, payload } = buildIncomingRequest(options);
    const res = new ServerResponse(req);
    res.useChunkedEncodingByDefault = false;
    res.assignSocket(resSocket as unknown as Socket);
    res.on("finish", () => {
      const rawBuffer = resSocket.extractRawBody();
      const headers: Record<string, string | string[] | undefined> = Object.fromEntries(
        Object.entries(res.getHeaders()).map(([key, value]) => [
          key.toLowerCase(),
          Array.isArray(value) ? value.map(String) : value === undefined ? undefined : String(value),
        ]),
      );
      let body = {} as T;
      if (rawBuffer.length > 0) {
        try {
          body = JSON.parse(rawBuffer.toString("utf8")) as T;
        } catch {
          body = {} as T;
        }
      }
      resolve({ status: res.statusCode, headers, body, rawBuffer });
    });
    res.on("error", reject);
    (app as unknown as (r: IncomingMessage, s: ServerResponse) => void)(req, res);
    process.nextTick(() => {
      if (payload) req.push(payload);
      req.push(null);
    });
  }));
}
