import { CommsDirection, ExpenseCategory, ProjectStatus, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { CommsRepository, buildCommsOrderBy, buildCommsWhere } from "../src/features/comms/comms.repository.js";
import { ExpenseRepository } from "../src/features/expense/expense.repository.js";
import { buildExpensePrismaWhere, buildSiteManagerExpenseWhereSql } from "../src/features/expense/expense-sql.helper.js";
import { ProjectRepository } from "../src/features/project/project.repository.js";
import { signAccessToken } from "../src/utils/auth/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/configs/prisma-client.config.js", () => ({ prisma: {} }));

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const AREA_ID = "22222222-2222-4222-8222-222222222222";
const FILE_ID = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-12-03T08:00:00.000Z");

function authHeader(role: Role, sub = "user-cr01") {
  return {
    Authorization: `Bearer ${signAccessToken({
      sid: "d".repeat(64), sub, role, username: role.toLowerCase(), name: role, jobTitle: role,
    })}`,
  };
}

function makeProjectMeta() {
  return {
    id: PROJECT_ID,
    code: "PRJ01",
    status: ProjectStatus.BERJALAN,
    archivedAt: null,
    timezone: "Asia/Jakarta",
    startDate: now,
    endDate: null,
  };
}

function makeCommsRow(id: string, withAttachment = true) {
  return {
    id, projectId: PROJECT_ID, direction: CommsDirection.INBOUND, entryDate: now,
    subject: "Koordinasi Klien", note: "Catatan rapat",
    attachmentStoredFileId: withAttachment ? FILE_ID : null,
    attachment: withAttachment
      ? { fileName: "mom.pdf", mimeType: "application/pdf", sizeBytes: 1024, uploadedAt: now }
      : null,
    createdById: "u-owner", updatedById: null,
    createdBy: { id: "u-owner", name: "Owner", role: Role.OWNER },
    updatedBy: null, createdAt: now, updatedAt: now,
  };
}

describe("CR-01 — Expenses (category, search & kompatibilitas /field/expenses)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("menerapkan filter category & search pada Office dan menyusun Prisma + SQL where secara lengkap", async () => {
    const findSpy = vi.spyOn(ExpenseRepository, "findMany").mockResolvedValue([[], 0]);
    const res = await invokeApp(app, {
      method: "GET",
      path: `/api/v1/office/expenses?category=MATERIAL_SUPPLIES&search=%20semen%20&projectId=${PROJECT_ID}&areaId=${AREA_ID}`,
      headers: authHeader(Role.OWNER),
    });

    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        category: ExpenseCategory.MATERIAL_SUPPLIES,
        search: "semen",
        projectId: PROJECT_ID,
        areaId: AREA_ID,
      }),
      0,
      20,
    );

    const prismaWhere = buildExpensePrismaWhere({ category: ExpenseCategory.MEAL, search: "nasi" });
    expect(prismaWhere.category).toBe(ExpenseCategory.MEAL);
    expect(prismaWhere.OR).toHaveLength(6);

    const smSql = buildSiteManagerExpenseWhereSql({
      managerId: "sm-1", category: ExpenseCategory.TRANSPORT_FUEL, search: "bensin",
    });
    expect(smSql.sql).toContain("e.category = 'TRANSPORT_FUEL'");
    expect(smSql.sql).toContain("e.description ILIKE");
    expect(smSql.sql).toContain("u.name ILIKE");
  });

  it("menolak category invalid / dateFrom > dateTo / search > 100 (422) & tetap kompatibel di /field/expenses", async () => {
    const [badCat, badDate, badSearch] = await Promise.all([
      invokeApp(app, { method: "GET", path: "/api/v1/office/expenses?category=INVALID", headers: authHeader(Role.ADMIN) }),
      invokeApp(app, { method: "GET", path: "/api/v1/office/expenses?dateFrom=2026-12-05&dateTo=2026-12-01", headers: authHeader(Role.ADMIN) }),
      invokeApp(app, { method: "GET", path: `/api/v1/office/expenses?search=${"x".repeat(101)}`, headers: authHeader(Role.ADMIN) }),
    ]);
    expect([badCat.status, badDate.status, badSearch.status]).toEqual([422, 422, 422]);

    const smSpy = vi.spyOn(ExpenseRepository, "findManyForSiteManager").mockResolvedValue([[], 0]);
    const smRes = await invokeApp(app, {
      method: "GET",
      path: "/api/v1/field/expenses?category=LODGING&search=hotel",
      headers: authHeader(Role.SITE_MANAGER, "sm-field-1"),
    });
    expect(smRes.status).toBe(200);
    expect(smSpy).toHaveBeenCalledWith(
      expect.objectContaining({ managerId: "sm-field-1", category: ExpenseCategory.LODGING, search: "hotel" }),
      0,
      20,
    );
  });
});

describe("CR-01 — Comms Dual-Mode Pagination, sortOrder, hasAttachment & Kompatibilitas /field/*", () => {
  afterEach(() => vi.restoreAllMocks());

  it("mode non-paginasi (/field/* & tanpa page/pageSize) tetap mengembalikan array utuh tanpa meta", async () => {
    vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(makeProjectMeta());
    const listSpy = vi.spyOn(CommsRepository, "findManyByProject").mockResolvedValue([makeCommsRow("c-1")]);
    const pagSpy = vi.spyOn(CommsRepository, "findPaginatedByProject");

    const fieldRes = await invokeApp<{ success: boolean; data: unknown[]; meta?: unknown }>(app, {
      method: "GET",
      path: `/api/v1/field/projects/${PROJECT_ID}/comms?direction=INBOUND`,
      headers: authHeader(Role.SUPERVISOR, "sup-1"),
    });

    expect(fieldRes.status).toBe(200);
    expect(Array.isArray(fieldRes.body.data)).toBe(true);
    expect("meta" in fieldRes.body).toBe(false);
    expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ projectId: PROJECT_ID, sortOrder: "desc" }));
    expect(pagSpy).not.toHaveBeenCalled();
  });

  it("mode paginasi Office aktif saat page atau pageSize dikirim, mendukung sortOrder & hasAttachment", async () => {
    vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(makeProjectMeta());
    const pagSpy = vi.spyOn(CommsRepository, "findPaginatedByProject").mockResolvedValue([[makeCommsRow("c-2", false)], 25]);

    const onlyPage = await invokeApp<{ success: boolean; data: unknown[]; meta: { page: number; pageSize: number; totalItems: number; totalPages: number } }>(app, {
      method: "GET",
      path: `/api/v1/office/projects/${PROJECT_ID}/comms?page=2&sortOrder=asc&hasAttachment=false`,
      headers: authHeader(Role.OWNER),
    });
    expect(onlyPage.status).toBe(200);
    expect(onlyPage.body.meta).toEqual({
      page: 2, pageSize: 20, totalItems: 25, totalPages: 2, hasNextPage: false, hasPreviousPage: true,
    });
    expect(pagSpy).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: PROJECT_ID, hasAttachment: false, sortOrder: "asc", skip: 20, take: 20 }),
    );

    const onlyPageSize = await invokeApp<{ meta: { page: number; pageSize: number } }>(app, {
      method: "GET",
      path: `/api/v1/office/projects/${PROJECT_ID}/comms?pageSize=10&hasAttachment=true`,
      headers: authHeader(Role.ADMIN),
    });
    expect(onlyPageSize.status).toBe(200);
    expect(onlyPageSize.body.meta.page).toBe(1);
    expect(onlyPageSize.body.meta.pageSize).toBe(10);

    expect(buildCommsWhere({ projectId: PROJECT_ID, hasAttachment: true }).attachmentStoredFileId).toEqual({ not: null });
    expect(buildCommsWhere({ projectId: PROJECT_ID, hasAttachment: false }).attachmentStoredFileId).toBeNull();
    expect(buildCommsOrderBy("asc")).toEqual([{ entryDate: "asc" }, { createdAt: "asc" }, { id: "asc" }]);
    expect(buildCommsOrderBy("desc")).toEqual([{ entryDate: "desc" }, { createdAt: "desc" }, { id: "desc" }]);
  });

  it("menolak query Comms invalid dengan 422 VALIDATION_ERROR", async () => {
    const headers = authHeader(Role.OWNER);
    const [badAttach, badPage, badSize, badSort, badRange] = await Promise.all([
      invokeApp(app, { method: "GET", path: `/api/v1/office/projects/${PROJECT_ID}/comms?hasAttachment=yes`, headers }),
      invokeApp(app, { method: "GET", path: `/api/v1/office/projects/${PROJECT_ID}/comms?page=0`, headers }),
      invokeApp(app, { method: "GET", path: `/api/v1/office/projects/${PROJECT_ID}/comms?pageSize=101`, headers }),
      invokeApp(app, { method: "GET", path: `/api/v1/office/projects/${PROJECT_ID}/comms?sortOrder=random`, headers }),
      invokeApp(app, { method: "GET", path: `/api/v1/office/projects/${PROJECT_ID}/comms?dateFrom=2026-12-10&dateTo=2026-12-01`, headers }),
    ]);
    expect([badAttach.status, badPage.status, badSize.status, badSort.status, badRange.status]).toEqual([422, 422, 422, 422, 422]);
  });
});
