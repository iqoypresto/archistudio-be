import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { AuthRepository } from "../src/shared/auth/auth.repository.js";
import { assertSupervisorAvailable, lockAreaAssignment } from "../src/shared/guards/area-assignment.guard.js";

const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  user: { findFirst: vi.fn() },
  refreshToken: { updateMany: vi.fn(), create: vi.fn() },
  areaAssignment: { findFirst: vi.fn() },
}));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
} }));
const rotation = { oldTokenId: "stable-session", oldTokenHash: "old", userId: "u",
  newTokenHash: "new", newExpiresAt: new Date("2027-01-01"), now: new Date("2026-12-08") };

describe("Session revocation and assignment transaction safeguards", () => {
  beforeEach(() => vi.resetAllMocks());
  it("rotates only the matching token hash and preserves the session ID", async () => {
    tx.user.findFirst.mockResolvedValue({ id: "u" });
    tx.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    expect(await AuthRepository.rotateRefreshToken(rotation)).toBe(true);
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.user.findFirst.mock.invocationCallOrder[0]!);
    expect(tx.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: "stable-session", userId: "u", tokenHash: "old", revokedAt: null,
        expiresAt: { gt: rotation.now } },
      data: { tokenHash: "new", expiresAt: rotation.newExpiresAt },
    });
    expect(tx.refreshToken.create).not.toHaveBeenCalled();
  });
  it("cannot rotate or create a session after account disable wins the user-row lock", async () => {
    tx.user.findFirst.mockResolvedValue(null);
    expect(await AuthRepository.rotateRefreshToken(rotation)).toBe(false);
    await expect(AuthRepository.createRefreshToken({ id: "s", userId: "u", tokenHash: "t",
      expiresAt: rotation.newExpiresAt })).rejects.toMatchObject({ code: "ACCOUNT_INACTIVE" });
    expect(tx.refreshToken.updateMany).not.toHaveBeenCalled();
    expect(tx.refreshToken.create).not.toHaveBeenCalled();
  });
  it("rejects a refresh token already rotated by another request", async () => {
    tx.user.findFirst.mockResolvedValue({ id: "u" });
    tx.refreshToken.updateMany.mockResolvedValue({ count: 0 });
    expect(await AuthRepository.rotateRefreshToken(rotation)).toBe(false);
  });
  it("locks the supervisor before checking overlapping assignment, including future dates", async () => {
    tx.areaAssignment.findFirst.mockResolvedValue({ id: "existing" });
    await expect(assertSupervisorAvailable(tx as unknown as Prisma.TransactionClient, "spv", rotation.now))
      .rejects.toMatchObject({
        code: "CONFLICT",
        message: "Supervisor sudah ditugaskan pada area lain di project aktif. Pilih supervisor lain.",
      });
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.areaAssignment.findFirst.mock.invocationCallOrder[0]!);
    expect(tx.areaAssignment.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: {
      supervisorId: "spv",
      area: { deletedAt: null, project: { deletedAt: null, status: { not: "SELESAI" } } },
      OR: [{ endDate: null }, { endDate: { gte: rotation.now } }],
    } }));
  });
  it("rejects area replacement based on an assignment changed by another request", async () => {
    tx.areaAssignment.findFirst.mockResolvedValue({ id: "new-assignment" });
    await expect(lockAreaAssignment(tx as unknown as Prisma.TransactionClient, "area", "stale-assignment"))
      .rejects.toMatchObject({ code: "CONFLICT" });
  });
});
