import { beforeEach, describe, expect, it, vi } from "vitest";

const prisma = {
  rateLimitBucket: { deleteMany: vi.fn() },
  $queryRaw: vi.fn(),
};

async function loadRepository() {
  vi.doUnmock("../src/core/http/rate-limit.repository.js");
  vi.resetModules();
  vi.doMock("../src/core/config/prisma.client.js", () => ({ prisma }));
  return await import("../src/core/http/rate-limit.repository.js");
}

describe("rate-limit repository coverage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("atomically queries a normalized bucket with fixed window boundaries", async () => {
    prisma.rateLimitBucket.deleteMany.mockResolvedValue({ count: 0 });
    prisma.$queryRaw.mockResolvedValue([{ hits: 2, resetAt: new Date(180_000) }]);
    const repository = await loadRepository();
    const now = new Date(123_456);

    await expect(repository.consumeRateLimitBucket("Login", " USER ", now, 60_000)).resolves.toEqual({
      hits: 2, resetAt: new Date(180_000),
    });

    const sql = prisma.$queryRaw.mock.calls[0]?.[0] as { values: unknown[] };
    expect(sql.values[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(sql.values[1]).toEqual(new Date(120_000));
    expect(sql.values[2]).toEqual(new Date(180_000));
    expect(prisma.rateLimitBucket.deleteMany).toHaveBeenCalledWith({ where: { expiresAt: { lte: now } } });
  });

  it("hashes equivalent case/space variants to the same bucket", async () => {
    prisma.rateLimitBucket.deleteMany.mockResolvedValue({ count: 0 });
    prisma.$queryRaw.mockResolvedValue([{ hits: 1, resetAt: new Date(60_000) }]);
    const repository = await loadRepository();

    await repository.consumeRateLimitBucket("login", "  User ", new Date(60_000), 60_000);
    await repository.consumeRateLimitBucket("login", "user", new Date(60_200), 60_000);

    const first = (prisma.$queryRaw.mock.calls[0]?.[0] as { values: unknown[] }).values[0];
    const second = (prisma.$queryRaw.mock.calls[1]?.[0] as { values: unknown[] }).values[0];
    expect(first).toBe(second);
    expect(prisma.rateLimitBucket.deleteMany).toHaveBeenCalledTimes(1);
  });

  it("cleans expired buckets again after a minute and rejects empty upsert results", async () => {
    prisma.rateLimitBucket.deleteMany.mockResolvedValue({ count: 0 });
    prisma.$queryRaw.mockResolvedValueOnce([{ hits: 1, resetAt: new Date(60_000) }])
      .mockResolvedValueOnce([{ hits: 2, resetAt: new Date(60_000) }])
      .mockResolvedValueOnce([]);
    const repository = await loadRepository();

    await repository.consumeRateLimitBucket("upload", "a", new Date(60_000), 60_000);
    await repository.consumeRateLimitBucket("upload", "a", new Date(90_000), 60_000);
    expect(prisma.rateLimitBucket.deleteMany).toHaveBeenCalledTimes(1);

    await expect(repository.consumeRateLimitBucket("upload", "a", new Date(120_000), 60_000))
      .rejects.toThrow("Rate limit counter did not return a row.");
    expect(prisma.rateLimitBucket.deleteMany).toHaveBeenCalledTimes(2);
  });
});
