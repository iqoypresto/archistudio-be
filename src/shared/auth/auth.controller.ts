import { clearAuthCookies, issueCsrfToken, readCookie, AUTH_COOKIES, requireRefreshCookie, writeAuthCookies } from "../../core/security/cookie.util.js";
import type { Request, Response } from "express";
import { AUTH_MESSAGES } from "../../core/http/message.constant.js";
import { ResponseHelper } from "../../core/http/response.helper.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { validate } from "../../core/http/validate.js";
import { AuthService } from "./auth.service.js";
import { AuthValidation } from "./auth.validation.js";

export class AuthController {
  static csrf(req: Request, res: Response): void {
    const csrfToken = issueCsrfToken(res, readCookie(req, AUTH_COOKIES.refresh));
    ResponseHelper.ok(res, "Verifikasi keamanan siap.", { csrfToken });
  }

  /** Memproses login username/no HP dan password (US-01). */
  static async login(req: Request, res: Response): Promise<void> {
    const body = validate(AuthValidation.BODY.login, req.body);
    const result = await AuthService.login(body);
    writeAuthCookies(res, result);
    const csrfToken = issueCsrfToken(res, result.refreshToken);
    ResponseHelper.ok(res, AUTH_MESSAGES.LOGIN_SUCCESS, { user: result.user, csrfToken });
  }

  /** Memproses pembaruan dan rotasi refresh token. */
  static async refresh(req: Request, res: Response): Promise<void> {
    const body = validate(AuthValidation.BODY.refresh, { refreshToken: requireRefreshCookie(req) });
    const result = await AuthService.refresh(body);
    writeAuthCookies(res, result);
    const csrfToken = issueCsrfToken(res, result.refreshToken);
    ResponseHelper.ok(res, AUTH_MESSAGES.REFRESH_SUCCESS, { refreshed: true, csrfToken });
  }

  /** Mencabut sesi refresh token user saat logout. */
  static async logout(req: Request, res: Response): Promise<void> {
    const refreshToken = readCookie(req, AUTH_COOKIES.refresh);
    clearAuthCookies(res);
    const result = refreshToken ? await AuthService.logoutRefreshSession(refreshToken) : { loggedOut: true };
    ResponseHelper.ok(res, AUTH_MESSAGES.LOGOUT_SUCCESS, result);
  }

  /** Mengembalikan profil akun pengguna yang sedang login. */
  static async getMe(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const profile = { ...req.user, isActive: true };
    res.setHeader("Cache-Control", "no-store");
    ResponseHelper.ok(res, AUTH_MESSAGES.PROFILE_FETCHED, profile);
  }
}
