import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  runtimeLease: { deleteMany: vi.fn() },
}));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: database }));

import { RuntimeLeaseRepository } from "../src/core/database/runtime-lease.repository.js";

beforeEach(() => vi.clearAllMocks());

describe("RuntimeLeaseRepository", () => {
  it("returns a token when a lease is claimed, or null when another lease is active", async () => {
    database.$queryRaw.mockResolvedValueOnce([{ token: "lease-token" }]).mockResolvedValueOnce([]);

    await expect(RuntimeLeaseRepository.claim("pdf:key", 120_000)).resolves.toBe("lease-token");
    await expect(RuntimeLeaseRepository.claim("pdf:key", 120_000)).resolves.toBeNull();
    expect(database.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("releases only the matching key and token", async () => {
    await RuntimeLeaseRepository.release("pdf:key", "lease-token");

    expect(database.runtimeLease.deleteMany).toHaveBeenCalledWith({
      where: { key: "pdf:key", token: "lease-token" },
    });
  });

  it("reports whether lease renewal updated exactly one row", async () => {
    database.$executeRaw.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(RuntimeLeaseRepository.renew("pdf:key", "token", 30_000)).resolves.toBe(true);
    await expect(RuntimeLeaseRepository.renew("pdf:key", "token", 30_000)).resolves.toBe(false);
  });
});
