import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { ExpenseCategory, Role } from "@prisma/client";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { ManagerExpenseController } from "../src/workspaces/fields/site-manager/finance/manager-expense.controller.js";
import { ManagerExpenseService } from "../src/workspaces/fields/site-manager/finance/manager-expense.service.js";
import { ManagerExportService } from "../src/workspaces/fields/site-manager/finance/manager-export.service.js";
import { ExpensePeriodController } from "../src/workspaces/fields/supervisor/finance/expense-period.controller.js";
import { ExpensePeriodService } from "../src/workspaces/fields/supervisor/finance/expense-period.service.js";
import { UserController } from "../src/workspaces/office/members/user.controller.js";
import { UserService } from "../src/workspaces/office/members/user.service.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const projectId = "11111111-1111-4111-8111-111111111111";
const areaId = "22222222-2222-4222-8222-222222222222";
const user = { id: "actor-1", role: Role.SITE_MANAGER } as AuthenticatedUser;
const owner = { id: "owner-1", role: Role.OWNER } as AuthenticatedUser;
function response() {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis() } as unknown as Response;
}
function request(query: Record<string, unknown> = {}, currentUser?: AuthenticatedUser, body: Record<string, unknown> = {}, params: Record<string, unknown> = {}) {
  return { query, user: currentUser, body, params } as unknown as Request;
}

afterEach(() => vi.restoreAllMocks());

describe("Site Manager expense controller", () => {
  it("returns context and summary results with the authenticated actor and parsed filters", async () => {
    const context = { projects: [{ id: projectId }], areas: [{ id: areaId }] };
    vi.spyOn(ManagerExpenseService, "context").mockResolvedValue(context as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(response() as never);
    await expect(ManagerExpenseController.context(request({ weekStart: "2026-12-21" }, user), response())).resolves.toBeUndefined();
    expect(ManagerExpenseService.context).toHaveBeenCalledWith(user, "2026-12-21");
    expect(ok).toHaveBeenCalledWith(expect.anything(), "Konteks keuangan SM.", context);

    const summary = { projectId, totalAmount: 250_000 };
    vi.spyOn(ManagerExpenseService, "summary").mockResolvedValue(summary as never);
    await expect(ManagerExpenseController.summary(request({ projectId, areaId, weekStart: "2026-12-21", category: ExpenseCategory.MEAL }, user), response())).resolves.toBeUndefined();
    expect(ManagerExpenseService.summary).toHaveBeenCalledWith(user, projectId, "2026-12-21", areaId, ExpenseCategory.MEAL);
    expect(ok).toHaveBeenCalledWith(expect.anything(), "Ringkasan keuangan SM.", summary);
  });

  it("validates dates/category, requires an actor, and forwards service errors", async () => {
    await expect(ManagerExpenseController.context(request({ weekStart: "bad" }, user), response())).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ManagerExpenseController.summary(request({ projectId, weekStart: "2026-12-22", category: "NOPE" }, user), response())).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ManagerExpenseController.summary(request({ projectId, weekStart: "2026-12-21" }), response())).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    vi.spyOn(ManagerExpenseService, "summary").mockRejectedValue(new Error("summary failed"));
    await expect(ManagerExpenseController.summary(request({ projectId, weekStart: "2026-12-21" }, user), response())).rejects.toThrow("summary failed");
  });

  it("sends the exported workbook with private download headers and rejects invalid/authless requests", async () => {
    const buffer = Buffer.from("xlsx");
    const exportService = vi.spyOn(ManagerExportService, "export").mockResolvedValue(buffer);
    const res = response();
    await expect(ManagerExpenseController.export(request({ projectId, weekStart: "2026-12-21", category: ExpenseCategory.MATERIAL_SUPPLIES }, user), res)).resolves.toBeUndefined();
    expect(exportService).toHaveBeenCalledWith(user, expect.objectContaining({ projectId, weekStart: "2026-12-21", category: ExpenseCategory.MATERIAL_SUPPLIES }));
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="pengeluaran-sm-2026-12-21.xlsx"');
    expect(res.send).toHaveBeenCalledWith(buffer);
    await expect(ManagerExpenseController.export(request({ projectId, weekStart: "not-date" }, user), response())).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(ManagerExpenseController.export(request({ projectId, weekStart: "2026-12-21" }), response())).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    exportService.mockRejectedValueOnce(new Error("export failed"));
    await expect(ManagerExpenseController.export(request({ projectId, weekStart: "2026-12-21" }, user), response())).rejects.toThrow("export failed");
  });
});

describe("Supervisor expense period controller", () => {
  it("validates/coerces range pagination, forwards the supervisor, and returns page metadata", async () => {
    const result = { data: [{ weekStart: "2026-12-21", totalAmount: "500" }], earliestWeek: "2026-01-05", meta: { page: 2, pageSize: 4, totalItems: 8, totalPages: 2, hasNextPage: false, hasPreviousPage: true } };
    const list = vi.spyOn(ExpensePeriodService, "list").mockResolvedValue(result as never);
    const res = response();
    const ok = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(res as never);
    await expect(ExpensePeriodController.list(request({ projectId, areaId, page: "2", pageSize: "4", month: "2026-12" }, user), res)).resolves.toBeUndefined();
    expect(list).toHaveBeenCalledWith(user, { projectId, areaId, page: 2, pageSize: 4, month: "2026-12" });
    expect(ok).toHaveBeenCalledWith(res, "Periode pengeluaran berhasil diambil.", result.data, result.meta, { earliestWeek: result.earliestWeek });
  });

  it("rejects unauthenticated/invalid requests and passes service failures through", async () => {
    await expect(ExpensePeriodController.list(request({ projectId, areaId }), response())).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(ExpensePeriodController.list(request({ projectId, areaId, page: "0" }, user), response())).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    vi.spyOn(ExpensePeriodService, "list").mockRejectedValue(new Error("period lookup failed"));
    await expect(ExpensePeriodController.list(request({ projectId, areaId }, user), response())).rejects.toThrow("period lookup failed");
  });
});

describe("Office user controller", () => {
  it("returns paginated users and validates query filters", async () => {
    const result = { users: [{ id: "user-1" }], meta: { page: 1, pageSize: 10, totalItems: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false }, summary: { total: 1 } };
    vi.spyOn(UserService, "getUsers").mockResolvedValue(result as never);
    const res = response();
    const paginated = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(res as never);
    await expect(UserController.getUsers(request({ page: "1", pageSize: "10", isActive: "false", role: Role.SUPERVISOR }), res)).resolves.toBeUndefined();
    expect(UserService.getUsers).toHaveBeenCalledWith({ page: 1, pageSize: 10, isActive: false, role: Role.SUPERVISOR, sortBy: "createdAt", sortOrder: "desc" });
    expect(paginated).toHaveBeenCalledWith(res, expect.any(String), result.users, result.meta, { summary: result.summary });
    await expect(UserController.getUsers(request({ pageSize: "101" }), res)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("creates, updates, resets, and toggles users with correct response helpers and actor forwarding", async () => {
    const res = response();
    const created = { id: "user-2", username: "new.user" };
    vi.spyOn(UserService, "createUser").mockResolvedValue(created as never);
    const createdResponse = vi.spyOn(ResponseHelper, "created").mockReturnValue(res as never);
    const body = { name: " New User ", username: "new.user", phone: "12345678", password: "secret1", role: "SUPERVISOR" };
    await expect(UserController.createUser(request({}, owner, body), res)).resolves.toBeUndefined();
    expect(UserService.createUser).toHaveBeenCalledWith(owner, { ...body, name: "New User" });
    expect(createdResponse).toHaveBeenCalledWith(res, expect.any(String), created);

    const updated = { id: "user-2", name: "Updated" };
    vi.spyOn(UserService, "updateUser").mockResolvedValue(updated as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res as never);
    await expect(UserController.updateUser(request({}, owner, { name: "Updated" }, { id: "user-2" }), res)).resolves.toBeUndefined();
    expect(UserService.updateUser).toHaveBeenCalledWith(owner, "user-2", { name: "Updated" });
    expect(ok).toHaveBeenCalledWith(res, expect.any(String), updated);

    const reset = { id: "user-2", username: "new.user" };
    vi.spyOn(UserService, "resetPassword").mockResolvedValue(reset as never);
    await expect(UserController.resetPassword(request({}, owner, { newPassword: "new-secret" }, { id: "user-2" }), res)).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledWith(res, expect.any(String), { id: "user-2", username: "new.user" });

    const toggled = { id: "user-2", isActive: false };
    vi.spyOn(UserService, "toggleStatus").mockResolvedValue(toggled as never);
    await expect(UserController.toggleStatus(request({}, owner, { isActive: false }, { id: "user-2" }), res)).resolves.toBeUndefined();
    expect(UserService.toggleStatus).toHaveBeenCalledWith(owner, "user-2", { isActive: false });
    expect(ok).toHaveBeenCalledWith(res, expect.any(String), { id: "user-2", isActive: false });
  });

  it("rejects missing actors and malformed params/bodies and forwards service errors", async () => {
    const res = response();
    await expect(UserController.createUser(request({}, undefined, { name: "New User" }), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(UserController.createUser(request({}, owner, { name: "" }), res)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(UserController.updateUser(request({}, owner, { name: "Updated" }, {}), res)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(UserController.resetPassword(request({}, owner, { newPassword: "x" }, { id: "user-1" }), res)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(UserController.toggleStatus(request({}, owner, { isActive: "false" }, { id: "user-1" }), res)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(UserController.toggleStatus(request({}, undefined, { isActive: true }, { id: "user-1" }), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });

    vi.spyOn(UserService, "updateUser").mockRejectedValue(new Error("user update failed"));
    await expect(UserController.updateUser(request({}, owner, { name: "Updated" }, { id: "user-1" }), res)).rejects.toThrow("user update failed");
  });
});
