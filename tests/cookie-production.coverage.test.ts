import { afterEach, describe, expect, it, vi } from "vitest";
import type { Response } from "express";

const ENV_KEYS = ["NODE_ENV", "DATABASE_URL", "DIRECT_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"];
const originalEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.doUnmock("dotenv/config");
  vi.resetModules();
});

describe("production auth cookie coverage", () => {
  it("uses secure host-prefixed cookie names and flags in production", async () => {
    vi.doMock("dotenv/config", () => ({}));
    vi.resetModules();
    for (const key of ENV_KEYS) delete process.env[key];
    Object.assign(process.env, {
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "a".repeat(32),
      JWT_REFRESH_SECRET: "b".repeat(32),
      DATABASE_URL: "postgresql://app:secret@db.internal/app",
      DIRECT_URL: "postgresql://migrate:secret@db.internal/app",
    });

    const cookies = await import("../src/core/security/cookie.util.js");
    const res = { cookie: vi.fn(), clearCookie: vi.fn(), setHeader: vi.fn() } as unknown as Response & {
      cookie: ReturnType<typeof vi.fn>;
      clearCookie: ReturnType<typeof vi.fn>;
      setHeader: ReturnType<typeof vi.fn>;
    };
    const token = cookies.issueCsrfToken(res);
    cookies.writeAuthCookies(res, { accessToken: "opaque", refreshToken: "refresh" });
    cookies.clearAuthCookies(res);

    expect(cookies.AUTH_COOKIES).toEqual({ access: "__Host-as-access", refresh: "__Host-as-refresh", csrf: "__Host-as-csrf" });
    expect(res.cookie).toHaveBeenCalledWith(cookies.AUTH_COOKIES.csrf, token, expect.objectContaining({ secure: true, httpOnly: true, sameSite: "lax" }));
    expect(res.cookie).toHaveBeenCalledWith(cookies.AUTH_COOKIES.access, "opaque", expect.objectContaining({ secure: true }));
    expect(res.clearCookie).toHaveBeenCalledWith(cookies.AUTH_COOKIES.refresh, expect.objectContaining({ secure: true }));
  });
});
