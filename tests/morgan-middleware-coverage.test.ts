import { afterEach, describe, expect, it, vi } from "vitest";
import { morganMiddleware } from "../src/core/http/morgan.middleware.js";

const http = vi.hoisted(() => ({
  format: undefined as unknown,
  skip: undefined as unknown,
  middleware: vi.fn(),
  nodeEnv: "test",
  log: vi.fn(),
}));

vi.mock("morgan", () => ({
  default: (format: unknown, options: { skip: unknown }) => {
    http.format = format;
    http.skip = options.skip;
    return http.middleware;
  },
}));
vi.mock("../src/core/config/env.config.js", () => ({ env: { get NODE_ENV() { return http.nodeEnv; } } }));
vi.mock("../src/core/config/logger.config.js", () => ({ logger: { log: http.log } }));

type TokenFn = (req: unknown, res: unknown, ...args: string[]) => string | null | undefined;
type MorganTokens = {
  method?: TokenFn;
  url?: TokenFn;
  status?: TokenFn;
  "response-time"?: TokenFn;
  res?: TokenFn;
};
type Format = (tokens: MorganTokens, req: unknown, res: { statusCode: number }) => undefined;

afterEach(() => {
  http.nodeEnv = "test";
  http.log.mockClear();
});

describe("morgan HTTP middleware", () => {
  it("exposes Morgan's middleware and skips request logging in tests only", () => {
    expect(morganMiddleware).toBe(http.middleware);
    const skip = http.skip as (req: unknown, res: unknown) => boolean;
    expect(skip({}, {})).toBe(true);
    http.nodeEnv = "development";
    expect(skip({}, {})).toBe(false);
  });

  it("formats request metadata and chooses error, warning, HTTP, and info levels", () => {
    const format = http.format as Format;
    const levels = [
      [503, "error"], [404, "warn"], [302, "http"], [204, "info"],
    ] as const;
    for (const [statusCode, level] of levels) {
      format({
        method: () => "GET",
        url: () => "/reports?cursor=secret",
        status: () => String(statusCode),
        "response-time": () => "12.34",
        res: (_req, _res, header) => header === "content-length" ? "42" : null,
      }, {}, { statusCode });
      expect(http.log).toHaveBeenLastCalledWith(expect.objectContaining({
        level,
        message: `GET /reports ${statusCode} 12.3 ms 42 B`,
        event: "http_request",
        method: "GET",
        path: "/reports",
        statusCode,
        durationMs: 12.3,
        responseBytes: 42,
      }));
    }
  });

  it("uses safe defaults and marks nonnumeric content lengths unknown", () => {
    const format = http.format as Format;
    format({
      method: () => null,
      url: () => "?cursor=hidden",
      res: () => "unknown",
    }, {}, { statusCode: 201 });
    expect(http.log).toHaveBeenLastCalledWith(expect.objectContaining({
      level: "info", message: "UNKNOWN / 201 0.0 ms size unknown", method: "UNKNOWN",
      path: "/", statusCode: 201, durationMs: 0, responseBytes: null,
    }));
    format({ url: () => undefined, res: () => undefined }, {}, { statusCode: 401 });
    expect(http.log).toHaveBeenLastCalledWith(expect.objectContaining({
      level: "warn", message: "UNKNOWN / 401 0.0 ms size unknown", method: "UNKNOWN",
      path: "/", statusCode: 401, durationMs: 0, responseBytes: null,
    }));
  });
});
