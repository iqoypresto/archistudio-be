import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PayeeType, PaymentStatus, Prisma, Role, StoredFileStatus } from "@prisma/client";
import { PaymentRepository } from "../src/workspaces/office/freelance-payments/payment.repository.js";
import type { RawPayeeRecord, RawPaymentRecord } from "../src/workspaces/office/freelance-payments/payment.helper.js";
import { UserRepository } from "../src/workspaces/office/members/user.repository.js";
import type { RawUserRow } from "../src/workspaces/office/members/user-session.repository.js";

const database = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  payeeFindMany: vi.fn(),
  payeeFindUnique: vi.fn(),
  payeeCreate: vi.fn(),
  paymentFindMany: vi.fn(),
  paymentFindUnique: vi.fn(),
  paymentCreate: vi.fn(),
  paymentUpdate: vi.fn(),
  userFindMany: vi.fn(),
  userCount: vi.fn(),
  userGroupBy: vi.fn(),
  userFindFirst: vi.fn(),
  userCreate: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $queryRaw: database.query,
    $transaction: database.transaction,
    externalPayee: { findMany: database.payeeFindMany, findUnique: database.payeeFindUnique, create: database.payeeCreate },
    paymentRecord: { findMany: database.paymentFindMany, findUnique: database.paymentFindUnique, create: database.paymentCreate, update: database.paymentUpdate },
    storedFile: { updateMany: vi.fn() },
    user: { findMany: database.userFindMany, count: database.userCount, groupBy: database.userGroupBy, findFirst: database.userFindFirst, create: database.userCreate },
  },
}));

type PaymentTx = {
  $executeRaw: ReturnType<typeof vi.fn>;
  paymentRecord: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  storedFile: { updateMany: ReturnType<typeof vi.fn> };
};

function useTransaction(tx: PaymentTx): void {
  database.transaction.mockImplementation(async (callback) => {
    return await (callback as (client: PaymentTx) => Promise<unknown>)(tx);
  });
}

function payee(overrides: Partial<RawPayeeRecord> = {}): RawPayeeRecord {
  return {
    id: "payee-1",
    type: PayeeType.FREELANCE,
    name: "Rani",
    phone: "08123456789",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-02T00:00:00Z"),
    payments: [],
    ...overrides,
  };
}

function paymentRecord(overrides: Partial<RawPaymentRecord> = {}): RawPaymentRecord {
  return {
    id: "record-1",
    payeeId: "payee-1",
    status: PaymentStatus.UNPAID,
    amount: new Prisma.Decimal("250000.50"),
    recordDate: new Date("2026-02-01T00:00:00Z"),
    dueDate: new Date("2026-02-10T00:00:00Z"),
    proofStoredFileId: "proof-1",
    proofFile: { fileName: "proof.pdf", mimeType: "application/pdf", sizeBytes: 25 },
    createdById: "owner-1",
    createdAt: new Date("2026-02-01T00:00:00Z"),
    updatedAt: new Date("2026-02-02T00:00:00Z"),
    ...overrides,
  };
}

function userRow(overrides: Partial<RawUserRow> = {}): RawUserRow {
  return {
    id: "user-1",
    name: "Dewi",
    username: "dewi",
    phone: "0800000000",
    role: Role.SITE_MANAGER,
    jobTitle: "Manager",
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-02T00:00:00Z"),
    _count: { supervisorAssigns: 2 },
    ...overrides,
  };
}

beforeEach(() => {
  database.query.mockReset().mockResolvedValue([]);
  database.transaction.mockReset();
  database.payeeFindMany.mockReset().mockResolvedValue([]);
  database.payeeFindUnique.mockReset().mockResolvedValue(null);
  database.payeeCreate.mockReset().mockResolvedValue(payee());
  database.paymentFindMany.mockReset().mockResolvedValue([]);
  database.paymentFindUnique.mockReset().mockResolvedValue(null);
  database.paymentCreate.mockReset().mockResolvedValue(paymentRecord());
  database.paymentUpdate.mockReset().mockResolvedValue(paymentRecord());
  database.userFindMany.mockReset().mockResolvedValue([]);
  database.userCount.mockReset().mockResolvedValue(0);
  database.userGroupBy.mockReset().mockResolvedValue([]);
  database.userFindFirst.mockReset().mockResolvedValue(null);
  database.userCreate.mockReset().mockResolvedValue(userRow());
});
afterEach(() => vi.restoreAllMocks());

describe("freelance payment repository", () => {
  it("finds people with optional filters and creates/reads payees", async () => {
    database.payeeFindMany.mockResolvedValueOnce([payee()]);
    await expect(PaymentRepository.findPeople({ type: PayeeType.FREELANCE, search: "rani" })).resolves.toEqual([payee()]);
    expect(database.payeeFindMany.mock.calls[0]?.[0].where).toEqual({
      type: PayeeType.FREELANCE,
      OR: [
        { name: { contains: "rani", mode: "insensitive" } },
        { phone: { contains: "rani", mode: "insensitive" } },
      ],
    });
    await PaymentRepository.findPeople({});
    expect(database.payeeFindMany.mock.calls[1]?.[0].where).toEqual({});
    expect(database.payeeFindMany.mock.calls[0]?.[0].orderBy).toEqual([{ name: "asc" }, { createdAt: "desc" }]);

    database.payeeFindUnique.mockResolvedValueOnce({ id: "payee-1", type: PayeeType.FREELANCE });
    await expect(PaymentRepository.findPersonById("payee-1")).resolves.toEqual({ id: "payee-1", type: PayeeType.FREELANCE });
    database.payeeFindUnique.mockResolvedValueOnce(null);
    await expect(PaymentRepository.findPersonById("missing")).resolves.toBeNull();
    database.payeeCreate.mockResolvedValueOnce(payee());
    await expect(PaymentRepository.createPerson({ type: PayeeType.FREELANCE, name: "Rani", phone: "08123456789" })).resolves.toEqual(payee());
    database.payeeCreate.mockRejectedValueOnce(new Error("create payee failed"));
    await expect(PaymentRepository.createPerson({ type: PayeeType.AGENT, name: "Bima", phone: null })).rejects.toThrow("create payee failed");
  });

  it("finds and creates payment records with optional status and propagates repository errors", async () => {
    database.paymentFindMany.mockResolvedValueOnce([paymentRecord()]);
    await expect(PaymentRepository.findRecordsByPersonId("payee-1", PaymentStatus.UNPAID)).resolves.toEqual([paymentRecord()]);
    expect(database.paymentFindMany.mock.calls[0]?.[0].where).toEqual({ payeeId: "payee-1", status: PaymentStatus.UNPAID });
    await PaymentRepository.findRecordsByPersonId("payee-1");
    expect(database.paymentFindMany.mock.calls[1]?.[0].where).toEqual({ payeeId: "payee-1" });
    await expect(PaymentRepository.findRecordById("record-1")).resolves.toBeNull();
    database.paymentFindUnique.mockResolvedValueOnce({ ...paymentRecord(), payee: { type: PayeeType.FREELANCE } });
    await expect(PaymentRepository.findRecordById("record-1")).resolves.toMatchObject({ id: "record-1", payee: { type: PayeeType.FREELANCE } });
    database.paymentCreate.mockResolvedValueOnce(paymentRecord());
    await expect(PaymentRepository.createRecord({ payeeId: "payee-1", status: PaymentStatus.UNPAID, amount: 10, recordDate: new Date(), dueDate: null, proofStoredFileId: null, createdById: "owner-1" }))
      .resolves.toEqual(paymentRecord());
    database.paymentFindMany.mockRejectedValueOnce(new Error("database unavailable"));
    await expect(PaymentRepository.findRecordsByPersonId("payee-1")).rejects.toThrow("database unavailable");
  });

  it("resolves idempotent records and returns null for absent/deleted records", async () => {
    database.query.mockResolvedValueOnce([]);
    await expect(PaymentRepository.findIdempotentRecord("owner-1", "key")).resolves.toBeNull();
    database.query.mockResolvedValueOnce([{ requestHash: "hash", paymentRecordId: "missing" }]);
    database.paymentFindUnique.mockResolvedValueOnce(null);
    await expect(PaymentRepository.findIdempotentRecord("owner-1", "key")).resolves.toBeNull();
    database.query.mockResolvedValueOnce([{ requestHash: " hash ", paymentRecordId: "record-1" }]);
    database.paymentFindUnique.mockResolvedValueOnce(paymentRecord());
    await expect(PaymentRepository.findIdempotentRecord("owner-1", "key"))
      .resolves.toMatchObject({ requestHash: "hash", record: { id: "record-1" } });
  });

  it("creates records transactionally and recovers idempotent success after failures", async () => {
    const tx: PaymentTx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      paymentRecord: { create: vi.fn().mockResolvedValue(paymentRecord()), update: vi.fn() },
      storedFile: { updateMany: vi.fn() },
    };
    useTransaction(tx);
    const input = { payeeId: "payee-1", status: PaymentStatus.UNPAID, amount: 10, recordDate: new Date(), dueDate: null, proofStoredFileId: null, createdById: "owner-1" } satisfies Prisma.PaymentRecordUncheckedCreateInput;
    await expect(PaymentRepository.createRecordIdempotently(input, "owner-1", "key", "new-hash"))
      .resolves.toEqual({ requestHash: "new-hash", record: paymentRecord() });
    expect(tx.$executeRaw).toHaveBeenCalledOnce();

    const originalError = new Error("duplicate idempotency key");
    database.transaction.mockRejectedValueOnce(originalError);
    database.query.mockResolvedValueOnce([{ requestHash: "existing-hash", paymentRecordId: "record-1" }]);
    database.paymentFindUnique.mockResolvedValueOnce(paymentRecord());
    await expect(PaymentRepository.createRecordIdempotently(input, "owner-1", "key", "new-hash"))
      .resolves.toMatchObject({ requestHash: "existing-hash" });

    database.transaction.mockRejectedValueOnce(originalError);
    database.query.mockResolvedValueOnce([]);
    await expect(PaymentRepository.createRecordIdempotently(input, "owner-1", "other-key", "new-hash")).rejects.toBe(originalError);
    database.transaction.mockRejectedValueOnce(originalError);
    database.query.mockRejectedValueOnce(new Error("idempotency table unavailable"));
    await expect(PaymentRepository.createRecordIdempotently(input, "owner-1", "third-key", "new-hash")).rejects.toBe(originalError);
  });

  it("updates records directly or marks the previous proof DELETE_PENDING in the transaction", async () => {
    await expect(PaymentRepository.updateRecord("record-1", { amount: 25 })).resolves.toEqual(paymentRecord());
    expect(database.paymentUpdate.mock.calls[0]?.[0].where).toEqual({ id: "record-1" });

    const tx: PaymentTx = {
      $executeRaw: vi.fn(),
      paymentRecord: { create: vi.fn(), update: vi.fn().mockResolvedValue(paymentRecord()) },
      storedFile: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    useTransaction(tx);
    await expect(PaymentRepository.updateRecord("record-1", { amount: 30 }, "old-proof"))
      .resolves.toEqual(paymentRecord());
    expect(tx.storedFile.updateMany).toHaveBeenCalledWith({
      where: { id: "old-proof", status: StoredFileStatus.READY },
      data: { status: StoredFileStatus.DELETE_PENDING },
    });
  });
});

describe("office user repository", () => {
  it("lists users with all filters, sorting, and assignment/project counts", async () => {
    database.userFindMany.mockResolvedValueOnce([userRow()]);
    database.userCount.mockResolvedValueOnce(4);
    database.query.mockResolvedValueOnce([{ supervisorId: "user-1", count: 3 }]).mockResolvedValueOnce([{ siteManagerId: "user-1", count: 2 }]);
    const result = await UserRepository.findManyAndCount({ skip: 5, take: 10, search: "dewi", role: Role.SITE_MANAGER, isActive: false, sortBy: "username", sortOrder: "asc" });
    expect(result[1]).toBe(4);
    expect(result[0][0]).toMatchObject({ id: "user-1", activeAreaCount: 3, managedProjectCount: 2 });
    expect(database.userFindMany.mock.calls[0]?.[0]).toMatchObject({
      where: {
        deletedAt: null,
        role: Role.SITE_MANAGER,
        isActive: false,
        OR: [
          { name: { contains: "dewi", mode: "insensitive" } },
          { username: { contains: "dewi", mode: "insensitive" } },
          { phone: { contains: "dewi" } },
        ],
      },
      orderBy: { username: "asc" }, skip: 5, take: 10,
    });
    expect(database.query).toHaveBeenCalledTimes(2);
  });

  it("skips assignment reads for empty pages and propagates count failures", async () => {
    database.userFindMany.mockResolvedValueOnce([]);
    database.userCount.mockResolvedValueOnce(0);
    await expect(UserRepository.findManyAndCount({ skip: 0, take: 10 })).resolves.toEqual([[], 0]);
    expect(database.query).not.toHaveBeenCalled();
    expect(database.userFindMany.mock.calls[0]?.[0].orderBy).toEqual({ createdAt: "desc" });

    database.userFindMany.mockResolvedValueOnce([]);
    database.userCount.mockResolvedValueOnce(0);
    await UserRepository.findManyAndCount({
      skip: 0, take: 10, role: Role.SUPERVISOR, isActive: true, unassignedOnly: true, availableFrom: "2026-12-28",
    });
    expect(database.userFindMany.mock.calls.at(-1)?.[0]).toMatchObject({
      where: expect.objectContaining({
        role: Role.SUPERVISOR,
        isActive: true,
        NOT: {
          supervisorAssigns: {
            some: {
              area: { deletedAt: null, project: { deletedAt: null, status: { not: "SELESAI" } } },
              OR: [{ endDate: null }, { endDate: { gte: new Date("2026-12-28T00:00:00.000Z") } }],
            },
          },
        },
      }),
    });

    database.userFindMany.mockResolvedValueOnce([]);
    database.userCount.mockRejectedValueOnce(new Error("count failed"));
    await expect(UserRepository.findManyAndCount({ skip: 0, take: 10 })).rejects.toThrow("count failed");
  });

  it("summarizes user counts by active state and role, including empty groups", async () => {
    database.userGroupBy.mockResolvedValueOnce([
      { role: Role.OWNER, isActive: true, _count: { _all: 1 } },
      { role: Role.ADMIN, isActive: false, _count: { _all: 2 } },
      { role: Role.SITE_MANAGER, isActive: true, _count: { _all: 3 } },
      { role: Role.SUPERVISOR, isActive: false, _count: { _all: 4 } },
    ]);
    await expect(UserRepository.getGlobalSummary()).resolves.toEqual({
      total: 10, active: 4, inactive: 6,
      byRole: { OWNER: 1, ADMIN: 2, SITE_MANAGER: 3, SUPERVISOR: 4 },
    });
    database.userGroupBy.mockResolvedValueOnce([]);
    await expect(UserRepository.getGlobalSummary()).resolves.toEqual({
      total: 0, active: 0, inactive: 0,
      byRole: { OWNER: 0, ADMIN: 0, SITE_MANAGER: 0, SUPERVISOR: 0 },
    });
  });

  it("reads users and resolves managed counts or an absent user", async () => {
    database.userFindFirst.mockResolvedValueOnce(null);
    await expect(UserRepository.findById("missing")).resolves.toBeNull();
    expect(database.query).not.toHaveBeenCalled();
    database.userFindFirst.mockResolvedValueOnce(userRow());
    database.query.mockResolvedValueOnce([{ siteManagerId: "user-1", count: 6 }]);
    await expect(UserRepository.findById("user-1")).resolves.toMatchObject({ id: "user-1", activeAreaCount: 2, managedProjectCount: 6 });
    database.userFindFirst.mockResolvedValueOnce(userRow());
    database.query.mockResolvedValueOnce([]);
    await expect(UserRepository.findById("user-1")).resolves.toMatchObject({ managedProjectCount: 0 });
  });

  it("normalizes username conflicts, handles phone-only/empty queries, and creates users", async () => {
    await expect(UserRepository.findConflict("  DEWI ")).resolves.toEqual({ usernameExists: false, phoneExists: false });
    expect(database.userFindMany.mock.calls[0]?.[0].where.OR).toEqual([
      { username: { equals: "dewi", mode: "insensitive" } },
    ]);
    await expect(UserRepository.findConflict("   ")).resolves.toEqual({ usernameExists: false, phoneExists: false });
    expect(database.userFindMany).toHaveBeenCalledOnce();
    database.userFindMany.mockResolvedValueOnce([{ username: "dewi", phone: "0800000000" }]);
    await expect(UserRepository.findConflict(" DEWI ", "0800000000", "user-2"))
      .resolves.toEqual({ usernameExists: true, phoneExists: true });
    expect(database.userFindMany.mock.calls[1]?.[0].where).toEqual({
      deletedAt: null,
      id: { not: "user-2" },
      OR: [
        { username: { equals: "dewi", mode: "insensitive" } },
        { phone: "0800000000" },
      ],
    });
    database.userFindMany.mockResolvedValueOnce([{ username: "other", phone: null }]);
    await expect(UserRepository.findConflict(undefined, "0800000000")).resolves.toEqual({ usernameExists: false, phoneExists: false });

    database.userCreate.mockResolvedValueOnce(userRow({ role: Role.OWNER, isActive: true }));
    await expect(UserRepository.create({ name: "Dewi", username: "dewi", phone: "0800000000", passwordHash: "hash", role: Role.OWNER, jobTitle: "Owner" }))
      .resolves.toMatchObject({ role: Role.OWNER, isActive: true, activeAreaCount: 2, managedProjectCount: 0 });
    expect(database.userCreate.mock.calls[0]?.[0].data).toMatchObject({ isActive: true, passwordHash: "hash" });
    database.userCreate.mockRejectedValueOnce(new Error("create failed"));
    await expect(UserRepository.create({ name: "Dewi", username: "dewi", phone: "0800000000", passwordHash: "hash", role: Role.OWNER, jobTitle: "Owner" }))
      .rejects.toThrow("create failed");
  });
});
