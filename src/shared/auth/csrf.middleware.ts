import type { NextFunction, Request, Response } from "express";
import { env } from "../../core/config/env.config.js";
import { verifyCsrfToken } from "../../core/security/cookie.util.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

const allowedOrigins = new Set(env.CORS_ORIGIN.split(",").map((origin) => origin.trim()));

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) { next(); return; }
  // Only this exact server-to-server endpoint uses its own cleanup-secret middleware.
  if (req.path === "/uploads/cleanup") { next(); return; }
  const origin = req.get("Origin");
  if (!origin || !allowedOrigins.has(origin) || !verifyCsrfToken(req)) {
    throw new ResponseError("CSRF_INVALID");
  }
  next();
}
