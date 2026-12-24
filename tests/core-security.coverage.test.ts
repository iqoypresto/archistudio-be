import { describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../src/core/config/env.config.js";
import {
  AUTH_COOKIES,
  clearAuthCookies,
  issueCsrfToken,
  readCookie,
  requireRefreshCookie,
  verifyCsrfToken,
  writeAuthCookies,
} from "../src/core/security/cookie.util.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from "../src/core/security/jwt.util.js";

const payload = {
  sub: "user-1", sid: "a".repeat(64), role: Role.OWNER,
  username: "owner", name: "Owner", jobTitle: "Owner",
};

function responseStub() {
  return {
    cookie: vi.fn(),
    clearCookie: vi.fn(),
    setHeader: vi.fn(),
  } as unknown as Response & {
    cookie: ReturnType<typeof vi.fn>;
    clearCookie: ReturnType<typeof vi.fn>;
    setHeader: ReturnType<typeof vi.fn>;
  };
}

function requestStub(cookie?: string, csrfHeader?: string) {
  return {
    headers: { cookie },
    get: vi.fn(() => csrfHeader),
  } as unknown as Request;
}

describe("JWT validation coverage", () => {
  it("signs and verifies access and refresh tokens, including generated refresh session IDs", () => {
    const access = signAccessToken(payload);
    expect(verifyAccessToken(access)).toMatchObject(payload);

    const refresh = signRefreshToken(payload.sub);
    const decoded = verifyRefreshToken(refresh);
    expect(decoded).toMatchObject({ sub: payload.sub, sid: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(decoded.jti).toMatch(/^[0-9a-f-]{36}$/);

    expect(verifyRefreshToken(signRefreshToken(payload.sub, payload.sid))).toMatchObject({
      sub: payload.sub, sid: payload.sid,
    });
  });

  it("maps expired, malformed, string, and wrongly signed access tokens", () => {
    const expired = jwt.sign(payload, env.JWT_ACCESS_SECRET, { algorithm: "HS256", expiresIn: -1 });
    const stringPayload = jwt.sign("not-an-object", env.JWT_ACCESS_SECRET, { algorithm: "HS256" });
    const badSid = jwt.sign({ ...payload, sid: "too-short" }, env.JWT_ACCESS_SECRET, { algorithm: "HS256" });

    expect(() => verifyAccessToken(expired)).toThrow(expect.objectContaining({ code: "ACCESS_TOKEN_EXPIRED" }));
    expect(() => verifyAccessToken("not-a-jwt")).toThrow(expect.objectContaining({ code: "AUTHENTICATION_REQUIRED" }));
    expect(() => verifyAccessToken(stringPayload)).toThrow(expect.objectContaining({ code: "AUTHENTICATION_REQUIRED" }));
    expect(() => verifyAccessToken(badSid)).toThrow(expect.objectContaining({ code: "AUTHENTICATION_REQUIRED" }));
    expect(() => verifyAccessToken(jwt.sign(payload, "another secret", { algorithm: "HS256" })))
      .toThrow(expect.objectContaining({ code: "AUTHENTICATION_REQUIRED" }));
  });

  it("rejects malformed refresh claims and accepts access session IDs case-insensitively", () => {
    const upperSid = jwt.sign({ ...payload, sid: "A".repeat(64) }, env.JWT_ACCESS_SECRET, { algorithm: "HS256" });
    const malformedRefresh = jwt.sign({ sub: "u", jti: "j", sid: "A".repeat(64) }, env.JWT_REFRESH_SECRET, { algorithm: "HS256" });
    const stringRefresh = jwt.sign("not-an-object", env.JWT_REFRESH_SECRET, { algorithm: "HS256" });

    expect(verifyAccessToken(upperSid).sid).toBe("A".repeat(64));
    expect(() => verifyRefreshToken("bad-token")).toThrow(expect.objectContaining({ code: "REFRESH_TOKEN_INVALID" }));
    expect(() => verifyRefreshToken(malformedRefresh)).toThrow(expect.objectContaining({ code: "REFRESH_TOKEN_INVALID" }));
    expect(() => verifyRefreshToken(stringRefresh)).toThrow(expect.objectContaining({ code: "REFRESH_TOKEN_INVALID" }));
  });
});

describe("auth cookie coverage", () => {
  it("decodes exactly one cookie and rejects duplicate or malformed values", () => {
    expect(readCookie(requestStub(`${AUTH_COOKIES.refresh}=a%20b`), AUTH_COOKIES.refresh)).toBe("a b");
    expect(readCookie(requestStub(`${AUTH_COOKIES.refresh}=first; ${AUTH_COOKIES.refresh}=second`), AUTH_COOKIES.refresh)).toBeUndefined();
    expect(readCookie(requestStub(`${AUTH_COOKIES.refresh}=%E0%A4%A`), AUTH_COOKIES.refresh)).toBeUndefined();
    expect(readCookie(requestStub("access-token=wrong"), "access")).toBeUndefined();
    expect(readCookie(requestStub(undefined), AUTH_COOKIES.refresh)).toBeUndefined();
    expect(() => requireRefreshCookie(requestStub(undefined))).toThrow(
      expect.objectContaining({ code: "REFRESH_TOKEN_INVALID" }),
    );
  });

  it("writes expiry only for decodable access JWTs and clears all auth cookies", () => {
    const res = responseStub();
    const accessToken = signAccessToken(payload);
    writeAuthCookies(res, { accessToken, refreshToken: "refresh" });

    expect(res.cookie).toHaveBeenCalledWith(AUTH_COOKIES.access, accessToken, expect.objectContaining({ expires: expect.any(Date), httpOnly: true }));
    expect(res.cookie).toHaveBeenCalledWith(AUTH_COOKIES.refresh, "refresh", expect.objectContaining({ maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 86_400_000 }));
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");

    const opaqueRes = responseStub();
    writeAuthCookies(opaqueRes, { accessToken: "opaque", refreshToken: "refresh" });
    expect(opaqueRes.cookie).toHaveBeenCalledWith(AUTH_COOKIES.access, "opaque", expect.not.objectContaining({ expires: expect.anything() }));

    clearAuthCookies(res);
    expect(res.clearCookie).toHaveBeenCalledTimes(3);
    expect(res.clearCookie).toHaveBeenCalledWith(AUTH_COOKIES.csrf, expect.objectContaining({ path: "/" }));
  });

  it("binds CSRF tokens to the refresh cookie and rejects mismatches", () => {
    const res = responseStub();
    const refresh = "session-refresh-token";
    const token = issueCsrfToken(res, refresh);
    const validReq = requestStub(`${AUTH_COOKIES.csrf}=${token}; ${AUTH_COOKIES.refresh}=${refresh}`, token);

    expect(token).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{64}$/);
    expect(res.cookie).toHaveBeenCalledWith(AUTH_COOKIES.csrf, token, expect.objectContaining({ httpOnly: true }));
    expect(verifyCsrfToken(validReq)).toBe(true);
    expect(verifyCsrfToken(requestStub(`${AUTH_COOKIES.csrf}=${token}`, `${token}x`))).toBe(false);
    expect(verifyCsrfToken(requestStub(`${AUTH_COOKIES.csrf}=${token}; ${AUTH_COOKIES.refresh}=other`, token))).toBe(false);
    expect(verifyCsrfToken(requestStub(`${AUTH_COOKIES.csrf}=bad`, "bad"))).toBe(false);
    expect(verifyCsrfToken(requestStub(undefined, undefined))).toBe(false);
  });

  it("issues an anonymous CSRF token when no refresh context is supplied", () => {
    const res = responseStub();
    const token = issueCsrfToken(res);
    expect(verifyCsrfToken(requestStub(`${AUTH_COOKIES.csrf}=${token}`, token))).toBe(true);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
  });
});
