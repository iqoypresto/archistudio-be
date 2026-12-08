import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { Request, Response, CookieOptions } from "express";
import { env } from "../config/env.config.js";
import { ResponseError } from "../errors/response-error.util.js";

const production = env.NODE_ENV === "production";
const prefix = production ? "__Host-" : "";
export const AUTH_COOKIES = {
  access: `${prefix}as-access`, refresh: `${prefix}as-refresh`, csrf: `${prefix}as-csrf`,
};
const options: CookieOptions = { secure: production, httpOnly: true, sameSite: "lax", path: "/" };

export function readCookie(req: Request, name: string): string | undefined {
  const values = (req.headers.cookie ?? "").split(";").map((item) => item.trim());
  const found = values.filter((item) => item.startsWith(`${name}=`));
  if (found.length !== 1) return undefined;
  try { return decodeURIComponent(found[0]!.slice(name.length + 1)); } catch { return undefined; }
}

export function requireRefreshCookie(req: Request): string {
  const token = readCookie(req, AUTH_COOKIES.refresh);
  if (!token) throw new ResponseError("REFRESH_TOKEN_INVALID");
  return token;
}

export function writeAuthCookies(res: Response, tokens: { accessToken: string; refreshToken: string }) {
  const payload = jwt.decode(tokens.accessToken);
  const exp = typeof payload === "object" && payload ? payload.exp : undefined;
  res.cookie(AUTH_COOKIES.access, tokens.accessToken, {
    ...options, ...(exp ? { expires: new Date(exp * 1000) } : {}),
  });
  res.cookie(AUTH_COOKIES.refresh, tokens.refreshToken, {
    ...options, maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 86_400_000,
  });
  res.setHeader("Cache-Control", "no-store");
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(AUTH_COOKIES.access, options);
  res.clearCookie(AUTH_COOKIES.refresh, options);
  res.clearCookie(AUTH_COOKIES.csrf, options);
  res.setHeader("Cache-Control", "no-store");
}

function csrfSignature(nonce: string, binding: string): string {
  return crypto.createHmac("sha256", env.JWT_REFRESH_SECRET)
    .update(`csrf:${nonce}:${binding}`).digest("hex");
}

/** Signed double-submit: bound to the refresh cookie, or the anonymous login context. */
export function issueCsrfToken(res: Response, refreshToken = "anonymous"): string {
  const nonce = crypto.randomBytes(32).toString("hex");
  const token = `${nonce}.${csrfSignature(nonce, refreshToken)}`;
  res.cookie(AUTH_COOKIES.csrf, token, options);
  res.setHeader("Cache-Control", "no-store");
  return token;
}

export function verifyCsrfToken(req: Request): boolean {
  const cookie = readCookie(req, AUTH_COOKIES.csrf);
  const header = req.get("X-CSRF-Token");
  if (!cookie || !header || cookie !== header || !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(cookie)) return false;
  const [nonce, signature] = cookie.split(".");
  const expected = csrfSignature(nonce!, readCookie(req, AUTH_COOKIES.refresh) ?? "anonymous");
  return crypto.timingSafeEqual(Buffer.from(signature!, "hex"), Buffer.from(expected, "hex"));
}
