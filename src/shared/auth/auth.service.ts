import { env } from "../../core/config/env.config.js";
import { comparePassword, hashTokenSha256 } from "../../core/security/bcrypt.util.js";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../../core/security/jwt.util.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { AuthRepository } from "./auth.repository.js";
import type { AuthUserProfile, LoginBody, LoginResult, LogoutBody, MeProfile, RefreshResult, RefreshTokenBody } from "./auth.type.js";

/** Menghitung tanggal kedaluwarsa refresh token dari konfigurasi hari. */
function buildRefreshExpiryDate(): Date {
  const msPerDay = 86_400_000;
  return new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * msPerDay);
}

/** Membentuk pasangan accessToken dan refreshToken untuk user terverifikasi. */
function issueTokenPair(user: AuthUserProfile, sessionId?: string) {
  const refreshToken = signRefreshToken(user.id, sessionId);
  const accessToken = signAccessToken({
    sub: user.id,
    sid: verifyRefreshToken(refreshToken).sid,
    role: user.role,
    username: user.username,
    name: user.name,
    jobTitle: user.jobTitle,
  });
  return { accessToken, refreshToken };
}

export class AuthService {
  /** Login dengan username/no HP & password, memblokir akun nonaktif (BR-04, BR-05). */
  static async login(body: LoginBody): Promise<LoginResult> {
    const user = await AuthRepository.findUserByIdentifier(body.identifier);
    if (!user) throw new ResponseError("INVALID_CREDENTIALS");
    const isMatch = await comparePassword(body.password, user.passwordHash);
    if (!isMatch) throw new ResponseError("INVALID_CREDENTIALS");
    if (!user.isActive || user.deletedAt !== null) {
      throw new ResponseError("ACCOUNT_INACTIVE");
    }
    const profile: AuthUserProfile = {
      id: user.id,
      name: user.name,
      username: user.username,
      phone: user.phone,
      role: user.role,
      jobTitle: user.jobTitle,
    };
    const tokens = issueTokenPair(profile);
    await AuthRepository.createRefreshToken({
      id: verifyRefreshToken(tokens.refreshToken).sid,
      userId: user.id,
      tokenHash: hashTokenSha256(tokens.refreshToken),
      expiresAt: buildRefreshExpiryDate(),
    });
    return { ...tokens, user: profile };
  }

  /** Memperbarui pasangan token dengan rotasi refresh token dan cek status aktif (BR-05). */
  static async refresh(body: RefreshTokenBody): Promise<RefreshResult> {
    verifyRefreshToken(body.refreshToken);
    const oldHash = hashTokenSha256(body.refreshToken);
    const stored = await AuthRepository.findRefreshTokenByHash(oldHash);
    const now = new Date();
    if (!stored || stored.revokedAt !== null || stored.expiresAt <= now) {
      throw new ResponseError("REFRESH_TOKEN_INVALID");
    }
    const { user } = stored;
    if (!user.isActive || user.deletedAt !== null) {
      throw new ResponseError("ACCOUNT_INACTIVE");
    }
    const tokens = issueTokenPair(user, stored.id);
    const rotated = await AuthRepository.rotateRefreshToken({
      oldTokenId: stored.id,
      oldTokenHash: oldHash,
      userId: user.id,
      newTokenHash: hashTokenSha256(tokens.refreshToken),
      newExpiresAt: buildRefreshExpiryDate(),
      now,
    });
    if (!rotated) throw new ResponseError("REFRESH_TOKEN_INVALID");
    return tokens;
  }

  static async logoutRefreshSession(refreshToken: string) {
    const payload = verifyRefreshToken(refreshToken);
    await AuthRepository.revokeRefreshToken(hashTokenSha256(refreshToken), payload.sub, new Date());
    return { loggedOut: true };
  }

  /** Mencabut refresh token saat user logout. */
  static async logout(body: LogoutBody, userId: string, sessionHash?: string) {
    const tokenHash = hashTokenSha256(body.refreshToken);
    if (!sessionHash || verifyRefreshToken(body.refreshToken).sid !== sessionHash) {
      throw new ResponseError("AUTHENTICATION_REQUIRED");
    }
    await AuthRepository.revokeRefreshToken(tokenHash, userId, new Date());
    return { loggedOut: true };
  }

  /** Memastikan sesi access aktif dan mengambil role terbaru dari database. */
  static async getAccessSession(sessionHash: string): Promise<AuthUserProfile> {
    const session = await AuthRepository.findActiveAccessSession(sessionHash, new Date());
    const user = session?.user;
    if (!user || !user.isActive || user.deletedAt !== null) {
      throw new ResponseError("AUTHENTICATION_REQUIRED");
    }
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      phone: user.phone,
      role: user.role,
      jobTitle: user.jobTitle,
    };
  }

  /** Mengambil profil user aktif saat ini (BR-05). */
  static async getMe(userId: string): Promise<MeProfile> {
    const user = await AuthRepository.findUserById(userId);
    if (!user || !user.isActive || user.deletedAt !== null) {
      throw new ResponseError("ACCOUNT_INACTIVE");
    }
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      phone: user.phone,
      role: user.role,
      jobTitle: user.jobTitle,
      isActive: user.isActive,
    };
  }
}
