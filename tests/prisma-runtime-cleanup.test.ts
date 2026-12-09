import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ lease: vi.fn().mockResolvedValue({ count: 1 }), bucket: vi.fn().mockResolvedValue({ count: 0 }), query: vi.fn() }));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  runtimeLease: { deleteMany: mocks.lease }, rateLimitBucket: { deleteMany: mocks.bucket }, $queryRaw: mocks.query,
} }));
vi.unmock("../src/core/http/rate-limit.repository.js");
import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";
import { consumeRateLimitBucket } from "../src/core/http/rate-limit.repository.js";

describe("Prisma untuk cleanup sederhana; SQL tetap untuk operasi atomik", () => {
  it("release lease hanya menghapus kunci dengan token pemilik yang cocok", async () => {
    await RuntimeLeaseRepository.release("upload:key", "owner-token");
    expect(mocks.lease).toHaveBeenCalledWith({ where: { key: "upload:key", token: "owner-token" } });
  });
  it("cleanup bucket memakai tanggal expiry dan counter tetap menghasilkan hit/reset yang sah", async () => {
    const now = new Date("2026-12-09T03:00:00Z");
    const resetAt = new Date("2026-12-09T03:01:00Z");
    mocks.query.mockResolvedValue([{ hits: 1, resetAt }]);
    await expect(consumeRateLimitBucket("test", "spv", now, 60_000)).resolves.toEqual({ hits: 1, resetAt });
    expect(mocks.bucket).toHaveBeenCalledWith({ where: { expiresAt: { lte: now } } });
  });
});
