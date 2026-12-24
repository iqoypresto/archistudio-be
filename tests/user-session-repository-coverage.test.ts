import { beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import { queryManagedProjectCounts, UserSessionRepository } from "../src/workspaces/office/members/user-session.repository.js";

const database = vi.hoisted(() => ({
  transaction: vi.fn(),
  queryRaw: vi.fn(),
  userUpdate: vi.fn(),
  refreshTokenUpdateMany: vi.fn(),
}));

vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $transaction: database.transaction,
    $queryRaw: database.queryRaw,
    user: { update: database.userUpdate },
    refreshToken: { updateMany: database.refreshTokenUpdateMany },
  },
}));

const userRow = {
  id: "user-1", name: "Nia", username: "nia", phone: null, role: Role.SUPERVISOR,
  jobTitle: "Supervisor", isActive: true, createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-02"),
  _count: { supervisorAssigns: 2 },
};

beforeEach(() => {
  database.queryRaw.mockReset().mockResolvedValue([]);
  database.userUpdate.mockReset().mockResolvedValue(userRow);
  database.refreshTokenUpdateMany.mockReset().mockResolvedValue({ count: 1 });
  database.transaction.mockReset().mockImplementation(async (callback: unknown) => {
    if (typeof callback !== "function") throw new Error("Expected transaction callback");
    const tx = {
      $queryRaw: database.queryRaw,
      user: { update: database.userUpdate },
      refreshToken: { updateMany: database.refreshTokenUpdateMany },
    };
    return callback(tx);
  });
});

describe("UserSessionRepository", () => {
  it("returns an empty map without querying and maps managed counts for IDs", async () => {
    const tx = { $queryRaw: database.queryRaw } as never;
    await expect(queryManagedProjectCounts(tx, [])).resolves.toEqual(new Map());
    expect(database.queryRaw).not.toHaveBeenCalled();
    database.queryRaw.mockResolvedValueOnce([{ siteManagerId: "user-1", count: 4 }]);
    await expect(queryManagedProjectCounts(tx, ["user-1"])).resolves.toEqual(new Map([["user-1", 4]]));
    expect(database.queryRaw).toHaveBeenCalledOnce();
  });

  it("updates user state and only revokes refresh tokens when requested", async () => {
    database.queryRaw.mockResolvedValueOnce([{ siteManagerId: "user-1", count: 3 }]);
    await expect(UserSessionRepository.update("user-1", { name: "Nia Baru" })).resolves.toMatchObject({
      id: "user-1", activeAreaCount: 2, managedProjectCount: 3,
    });
    expect(database.userUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "user-1" }, data: { name: "Nia Baru" } }));
    expect(database.refreshTokenUpdateMany).not.toHaveBeenCalled();

    await UserSessionRepository.update("user-1", { isActive: true }, true);
    expect(database.refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", revokedAt: null }, data: { revokedAt: expect.any(Date) },
    });
  });

  it("resets passwords and revokes tokens in the same transaction", async () => {
    await UserSessionRepository.resetPasswordAndRevokeTokens("user-1", "hash-v2");
    expect(database.userUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "user-1" }, data: { passwordHash: "hash-v2" } }));
    expect(database.refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", revokedAt: null }, data: { revokedAt: expect.any(Date) },
    });
  });

  it("revokes on deactivation but keeps sessions when reactivating", async () => {
    await UserSessionRepository.setStatusAndRevokeTokens("user-1", true);
    expect(database.refreshTokenUpdateMany).not.toHaveBeenCalled();
    await UserSessionRepository.setStatusAndRevokeTokens("user-1", false);
    expect(database.userUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ data: { isActive: false } }));
    expect(database.refreshTokenUpdateMany).toHaveBeenCalledOnce();
  });
});
