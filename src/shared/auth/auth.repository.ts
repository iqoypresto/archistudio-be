import { ResponseError } from "../../core/errors/response-error.util.js";
import { Prisma } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";

const userAuthSelect = Prisma.validator<Prisma.UserSelect>()({
  id: true,
  name: true,
  username: true,
  phone: true,
  passwordHash: true,
  role: true,
  jobTitle: true,
  isActive: true,
  deletedAt: true,
});

const { passwordHash: _passwordHash, ...userSessionSelect } = userAuthSelect;
void _passwordHash;

const refreshTokenWithUserInclude = Prisma.validator<Prisma.RefreshTokenInclude>()({
  user: { select: userSessionSelect },
});

export class AuthRepository {
  /** Mencari user aktif/nonaktif (belum di-soft-delete) berdasarkan username atau nomor HP. */
  static async findUserByIdentifier(identifier: string) {
    return prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ username: identifier }, { phone: identifier }],
      },
      select: userAuthSelect,
    });
  }

  /** Mengambil profil user berdasarkan ID. */
  static async findUserById(userId: string) {
    return prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: userAuthSelect,
    });
  }

  /** Menyimpan hash refresh token baru untuk user. */
  static async createRefreshToken(data: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id = ${data.userId} FOR UPDATE`);
      const user = await tx.user.findFirst({ where: { id: data.userId, isActive: true, deletedAt: null }, select: { id: true } });
      if (!user) throw new ResponseError("ACCOUNT_INACTIVE");
      return tx.refreshToken.create({ data });
    });
  }

  /** Mencari refresh token beserta data user terkait. */
  static async findRefreshTokenByHash(tokenHash: string) {
    return prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: refreshTokenWithUserInclude,
    });
  }

  /** Memastikan access token masih terikat ke refresh session yang aktif. */
  static async findActiveAccessSession(sessionId: string, now: Date) {
    return prisma.refreshToken.findFirst({
      where: { id: sessionId, revokedAt: null, expiresAt: { gt: now } },
      include: refreshTokenWithUserInclude,
    });
  }

  /** Merotasi hash refresh token secara atomik dengan ID sesi tetap. */
  static async rotateRefreshToken(params: {
    oldTokenId: string;
    oldTokenHash: string;
    userId: string;
    newTokenHash: string;
    newExpiresAt: Date;
    now: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id = ${params.userId} FOR UPDATE`);
      const user = await tx.user.findFirst({ where: { id: params.userId, isActive: true, deletedAt: null }, select: { id: true } });
      if (!user) return false;
      const rotated = await tx.refreshToken.updateMany({
        where: { id: params.oldTokenId, userId: params.userId, tokenHash: params.oldTokenHash,
          revokedAt: null, expiresAt: { gt: params.now } },
        data: { tokenHash: params.newTokenHash, expiresAt: params.newExpiresAt },
      });
      return rotated.count === 1;
    });
  }

  /** Mencabut refresh token tertentu milik user saat logout. */
  static async revokeRefreshToken(tokenHash: string, userId: string, now: Date) {
    return prisma.refreshToken.updateMany({
      where: { tokenHash, userId, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}
