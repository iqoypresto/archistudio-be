import { readCookie, AUTH_COOKIES } from "../../core/security/cookie.util.js";
import type { Role } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { AuthService } from "./auth.service.js";
import { verifyAccessToken } from "../../core/security/jwt.util.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

export class AuthMiddleware {
  /** Entry session checks can reject anonymous requests without JWT/DB work or a futile refresh. */
  static requireSessionCookie(req: Request, _res: Response, next: NextFunction): void {
    if (!readCookie(req, AUTH_COOKIES.access) && !readCookie(req, AUTH_COOKIES.refresh)) {
      throw new ResponseError("AUTH_SESSION_MISSING");
    }
    next();
  }

  /** Memverifikasi cookie JWT, sesi aktif dan akun terbaru, lalu mengisi req.user. */
  static async authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
    if (req.user) {
      next();
      return;
    }
    const token = readCookie(req, AUTH_COOKIES.access);
    if (!token) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const payload = verifyAccessToken(token);
    const sessionUser = await AuthService.getAccessSession(payload.sid);
    if (sessionUser.id !== payload.sub) throw new ResponseError("AUTHENTICATION_REQUIRED");
    req.user = {
      id: sessionUser.id,
      role: sessionUser.role,
      username: sessionUser.username,
      name: sessionUser.name,
      jobTitle: sessionUser.jobTitle,
      phone: sessionUser.phone,
    };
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
