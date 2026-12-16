import { beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";

const mocks = vi.hoisted(() => ({ tx: {
  $queryRaw: vi.fn(), reportUploadSessionPhoto: { findMany: vi.fn() },
  storedFile: { findMany: vi.fn() }, expense: { findUnique: vi.fn(), create: vi.fn() },
}, read: vi.fn() }));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: (callback: (tx: unknown) => unknown) => callback(mocks.tx), expense: { findUniqueOrThrow: mocks.read } } }));
vi.mock("../src/shared/finance/expense-write.guard.js", () => ({ assertExpenseWriteScope: vi.fn() }));
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";
import { ExpenseValidation } from "../src/shared/finance/expense.validation.js";
import { hasAnyDomainReference, buildExpiredStoredFileWhere } from "../src/shared/uploads/upload-session.helper.js";
import { FileRepository } from "../src/shared/files/file.repository.js";
import { FileService } from "../src/shared/files/file.service.js";

const ids = Array.from({ length: 11 }, (_, index) => `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`);
const input = { id: "expense", supervisorId: "spv", projectId: "project", areaId: "area", category: "MEAL" as const,
  expenseDate: new Date("2026-01-01"), amount: 60000n, description: "Konsumsi", proofStoredFileId: ids[0]!, proofStoredFileIds: ids.slice(0, 10) };

describe("1–10 bukti pengeluaran, commit, retry, akses dan cleanup", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); vi.clearAllMocks();
    mocks.tx.$queryRaw.mockResolvedValue(input.proofStoredFileIds.map(id => ({ id })));
    mocks.tx.reportUploadSessionPhoto.findMany.mockResolvedValue([]);
    mocks.tx.expense.findUnique.mockResolvedValue(null);
    mocks.tx.storedFile.findMany.mockResolvedValue(input.proofStoredFileIds.map(id => ({ id })));
    mocks.tx.expense.create.mockResolvedValue({ ...input, proofs: [] });
    mocks.read.mockResolvedValue({ ...input, proofs: input.proofStoredFileIds.map((storedFileId, sortOrder) => ({ storedFileId, sortOrder })) });
  });
  it("menyimpan 10 relasi urut dalam transaksi setelah semua file READY dan scope cocok", async () => {
    await ExpenseRepository.create(input);
    const query = mocks.tx.$queryRaw.mock.calls[0]![0];
    expect(query.sql).toContain("status = 'READY' AND purpose = 'EXPENSE_PROOF'");
    expect(query.sql).toContain("target_type = 'EXPENSE'");
    expect(query.sql).toContain("ORDER BY id FOR UPDATE");
    expect(query.values).toEqual([...input.proofStoredFileIds].sort().concat([input.id, input.areaId, input.supervisorId]));
    expect(mocks.tx.expense.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      proofs: { createMany: { data: input.proofStoredFileIds.map((storedFileId, sortOrder) => ({ storedFileId, sortOrder })) } },
    }) }));
  });
  it("satu file tidak sesuai ownership/area/status membatalkan seluruh catatan", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([{ id: ids[0]! }]);
    expect(await ExpenseRepository.create(input)).toBeNull();
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });
  it("batas 10 dan duplikasi dicegah di repository dan schema API", async () => {
    const validBody = { expenseId: ids[0]!, category: "MEAL", amount: 60000, description: "Konsumsi",
      expenseDate: "2026-01-01", proofStoredFileId: ids[0]!, proofStoredFileIds: input.proofStoredFileIds };
    expect(ExpenseValidation.BODY.create.safeParse(validBody).success).toBe(true);
    for (const proofStoredFileIds of [ids, [ids[0]!, ids[0]!], []]) {
      await expect(ExpenseRepository.create({ ...input, proofStoredFileIds })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
      expect(ExpenseValidation.BODY.create.safeParse({ ...validBody, proofStoredFileIds }).success).toBe(false);
    }
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });
  it("retry identik mengembalikan satu catatan dan perubahan kumpulan bukti menghasilkan konflik", async () => {
    const existing = { ...input, proofs: input.proofStoredFileIds.map((storedFileId, sortOrder) => ({ storedFileId, sortOrder })) };
    mocks.tx.expense.findUnique.mockResolvedValue(existing);
    expect(await ExpenseRepository.create(input)).toEqual(existing);
    await expect(ExpenseRepository.create({ ...input, proofStoredFileIds: [ids[0]!, ids[1]!] })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.tx.expense.create).not.toHaveBeenCalled();
  });
  it("relasi foto tambahan melindungi file dari cleanup", () => {
    expect(hasAnyDomainReference({ expensePhoto: { id: "proof" } } as never)).toBe(true);
    expect(buildExpiredStoredFileWhere(new Date())).toMatchObject({ expensePhoto: null });
  });
  it("foto tambahan memakai izin expense yang sama, bukan izin uploader saja", async () => {
    vi.spyOn(FileRepository, "findById").mockResolvedValue({ id: ids[1]!, status: "READY", driveFileId: "drive",
      mimeType: "image/jpeg", expensePhoto: { expense: { supervisorId: "spv", expenseDate: new Date("2026-01-01"),
        area: { siteManagerAssignments: [{ siteManagerId: "sm", startDate: new Date("2026-01-01"), endDate: null }] } } },
    } as never);
    const user = (id: string, role: Role) => ({ id, role }) as AuthenticatedUser;
    await expect(FileService.openContent(ids[1]!, user("other", Role.SUPERVISOR))).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    await expect(FileService.openContent(ids[1]!, user("spv", Role.SUPERVISOR), { ifNoneMatch: `"${ids[1]!}-full"` })).resolves.toMatchObject({ notModified: true });
    await expect(FileService.openContent(ids[1]!, user("sm", Role.SITE_MANAGER), { ifNoneMatch: `"${ids[1]!}-full"` })).resolves.toMatchObject({ notModified: true });
  });
});
