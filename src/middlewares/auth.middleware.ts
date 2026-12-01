import type { Role } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { AuthService } from "../features/auth/auth.service.js";
import { verifyAccessToken } from "../utils/auth/jwt.util.js";
import { ResponseError } from "../utils/errors/response-error.util.js";

/** Mengekstrak token Bearer dari header Authorization (ADR-01). */
function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new ResponseError("AUTHENTICATION_REQUIRED");
  }
  const token = header.slice(7).trim();
  if (!token) {
    throw new ResponseError("AUTHENTICATION_REQUIRED");
  }
  return token;
}

export class AuthMiddleware {
  /** Memverifikasi JWT access token pada header Authorization dan mengisi req.user. */
  static async authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
    if (req.user && req.authProfile && req.authSessionHash) {
      next();
      return;
    }
    const token = extractBearerToken(req);
    const payload = verifyAccessToken(token);
    const sessionUser = await AuthService.getAccessSession(payload.sid);
    req.user = {
      id: sessionUser.id,
      role: sessionUser.role,
      username: sessionUser.username,
      name: sessionUser.name,
      jobTitle: sessionUser.jobTitle,
    };
    req.authProfile = sessionUser;
    req.authSessionHash = payload.sid;
    next();
  }

  /** Membatasi akses endpoint hanya untuk daftar role yang diizinkan (RBAC). */
  static authorizeRoles(...roles: Role[]) {
    return (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.user) {
        throw new ResponseError("AUTHENTICATION_REQUIRED");
      }
      if (!roles.includes(req.user.role)) {
        throw new ResponseError("FORBIDDEN");
      }
      next();
    };
  }
}
