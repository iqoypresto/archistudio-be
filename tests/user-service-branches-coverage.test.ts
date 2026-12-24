import { beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { UserRepository } from "../src/workspaces/office/members/user.repository.js";
import { UserService } from "../src/workspaces/office/members/user.service.js";

const hash = vi.hoisted(() => ({ password: vi.fn() }));
vi.mock("../src/core/security/bcrypt.util.js", () => ({ hashPassword: hash.password }));

const owner: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const admin: AuthenticatedUser = { id: "admin-1", role: Role.ADMIN, username: "admin", name: "Admin", jobTitle: "Admin" };
const supervisor = {
  id: "user-1", name: "Target", username: "target", phone: "081200000000", role: Role.SUPERVISOR,
  jobTitle: "Supervisor", isActive: true, createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-02"),
};
const conflictNone = { usernameExists: false, phoneExists: false };

beforeEach(() => {
  vi.restoreAllMocks();
  hash.password.mockReset().mockResolvedValue("hashed-password");
});

describe("UserService", () => {
  it("combines filtered users and global summary into one paginated response", async () => {
    const users = [supervisor];
    vi.spyOn(UserRepository, "findManyAndCount").mockResolvedValue([users as never, 31]);
    vi.spyOn(UserRepository, "getGlobalSummary").mockResolvedValue({ total: 33, active: 30, inactive: 3, byRole: {} } as never);
    const query = { page: 2, pageSize: 10, search: "smith", role: Role.SUPERVISOR, isActive: false, sortBy: "name", sortOrder: "asc" } as never;
    const result = await UserService.getUsers(query);
    expect(UserRepository.findManyAndCount).toHaveBeenCalledWith(expect.objectContaining({ skip: 10, take: 10, search: "smith", role: Role.SUPERVISOR, isActive: false }));
    expect(result).toMatchObject({ users, meta: { totalItems: 31, totalPages: 4, page: 2 }, summary: { total: 33 } });
  });

  it("creates allowed roles with normalized usernames, default/custom titles, and conflict checks", async () => {
    vi.spyOn(UserRepository, "findConflict").mockResolvedValue(conflictNone);
    const create = vi.spyOn(UserRepository, "create").mockResolvedValue(supervisor as never);
    await UserService.createUser(admin, { name: "Field", username: "  FIELD.User ", phone: "0812", password: "secret", role: "SUPERVISOR" });
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ username: "field.user", jobTitle: "Supervisor", passwordHash: "hashed-password" }));
    await UserService.createUser(owner, { name: "Manager", username: "manager", phone: "0813", password: "secret", role: "SITE_MANAGER", jobTitle: "  " });
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ jobTitle: "Site Manager" }));
    await UserService.createUser(owner, { name: "Office", username: "office", phone: "0814", password: "secret", role: "ADMIN", jobTitle: " Chief " });
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ jobTitle: "Chief" }));
    await expect(UserService.createUser(admin, { name: "Not allowed", username: "x", phone: "1", password: "s", role: "ADMIN" }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.mocked(UserRepository.findConflict).mockResolvedValueOnce({ usernameExists: true, phoneExists: false });
    await expect(UserService.createUser(owner, { name: "x", username: "x", phone: "1", password: "s", role: "SUPERVISOR" })).rejects.toMatchObject({ code: "CONFLICT" });
    vi.mocked(UserRepository.findConflict).mockResolvedValueOnce({ usernameExists: false, phoneExists: true });
    await expect(UserService.createUser(owner, { name: "x", username: "x", phone: "1", password: "s", role: "SUPERVISOR" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("validates update targets, role changes, field conflicts, and session revocation", async () => {
    const find = vi.spyOn(UserRepository, "findById").mockResolvedValue(supervisor as never);
    const update = vi.spyOn(UserRepository, "update").mockResolvedValue(supervisor as never);
    const conflict = vi.spyOn(UserRepository, "findConflict").mockResolvedValue(conflictNone);
    find.mockResolvedValueOnce(null);
    await expect(UserService.updateUser(owner, "missing", { name: "x" })).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce({ ...supervisor, role: Role.OWNER } as never);
    await expect(UserService.updateUser(admin, "owner-2", { name: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await UserService.updateUser(admin, "user-1", { name: "Admin update" });
    expect(update).toHaveBeenLastCalledWith("user-1", { name: "Admin update" }, false);
    find.mockResolvedValueOnce({ ...supervisor, role: Role.OWNER } as never);
    await expect(UserService.updateUser(owner, "owner-2", { role: Role.ADMIN })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(UserService.updateUser({ ...owner, id: "user-1" }, "user-1", { role: Role.ADMIN })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(UserService.updateUser(admin, "user-1", { role: Role.SITE_MANAGER })).rejects.toMatchObject({ code: "FORBIDDEN" });

    conflict.mockResolvedValueOnce({ usernameExists: true, phoneExists: false });
    await expect(UserService.updateUser(owner, "user-1", { username: "TARGET" })).rejects.toMatchObject({ code: "CONFLICT" });
    conflict.mockResolvedValueOnce({ usernameExists: false, phoneExists: true });
    await expect(UserService.updateUser(owner, "user-1", { phone: "0812" })).rejects.toMatchObject({ code: "CONFLICT" });
    await UserService.updateUser(owner, "user-1", { name: "Changed", username: " NewName ", phone: "0815", role: Role.SITE_MANAGER, jobTitle: "Manager" });
    expect(update).toHaveBeenLastCalledWith("user-1", { name: "Changed", username: "newname", phone: "0815", role: Role.SITE_MANAGER, jobTitle: "Manager" }, true);
    expect(conflict).toHaveBeenCalledWith("newname", "0815", "user-1");
    await UserService.updateUser(owner, "user-1", { jobTitle: undefined });
    expect(update).toHaveBeenLastCalledWith("user-1", {}, false);
  });

  it("resets passwords and toggles status only for existing permitted targets", async () => {
    const find = vi.spyOn(UserRepository, "findById").mockResolvedValue(supervisor as never);
    const reset = vi.spyOn(UserRepository, "resetPasswordAndRevokeTokens").mockResolvedValue(supervisor as never);
    const setStatus = vi.spyOn(UserRepository, "setStatusAndRevokeTokens").mockResolvedValue(supervisor as never);
    find.mockResolvedValueOnce(null);
    await expect(UserService.resetPassword(owner, "missing", { newPassword: "new" })).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce({ ...supervisor, role: Role.OWNER } as never);
    await expect(UserService.resetPassword(admin, "owner-2", { newPassword: "new" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await UserService.resetPassword(owner, "user-1", { newPassword: "new" });
    expect(hash.password).toHaveBeenCalledWith("new");
    expect(reset).toHaveBeenCalledWith("user-1", "hashed-password");
    await expect(UserService.toggleStatus(owner, owner.id, { isActive: false })).rejects.toMatchObject({ code: "FORBIDDEN" });
    find.mockResolvedValueOnce(null);
    await expect(UserService.toggleStatus(owner, "missing", { isActive: false })).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    find.mockResolvedValueOnce({ ...supervisor, role: Role.OWNER } as never);
    await expect(UserService.toggleStatus(admin, "owner-2", { isActive: false })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await UserService.toggleStatus(owner, "user-1", { isActive: false });
    expect(setStatus).toHaveBeenCalledWith("user-1", false);
  });
});
