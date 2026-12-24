import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PayeeType, PaymentStatus, Prisma, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import type { CreatePaymentRecordDTO } from "../src/workspaces/office/freelance-payments/payment.type.js";
import { DriveStorageCleanupService } from "../src/shared/uploads/drive-storage-cleanup.service.js";
import { PaymentRepository } from "../src/workspaces/office/freelance-payments/payment.repository.js";
import { PaymentService } from "../src/workspaces/office/freelance-payments/payment.service.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const owner: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const personId = "payee-1";
const dto: CreatePaymentRecordDTO = {
  status: PaymentStatus.PAID,
  amount: 125_000,
  recordDate: "2026-12-23",
  dueDate: "2026-12-24",
};

function rawRecord() {
  const now = new Date("2026-12-23T00:00:00.000Z");
  return {
    id: "record-1",
    payeeId: personId,
    status: PaymentStatus.PAID,
    amount: new Prisma.Decimal("125000"),
    recordDate: new Date("2026-12-23T00:00:00.000Z"),
    dueDate: new Date("2026-12-24T00:00:00.000Z"),
    proofStoredFileId: null,
    proofFile: null,
    createdById: owner.id,
    createdAt: now,
    updatedAt: now,
  };
}

function requestHash(value: CreatePaymentRecordDTO): string {
  return createHash("sha256").update(JSON.stringify({
    personId,
    status: value.status,
    amount: value.amount,
    recordDate: value.recordDate,
    dueDate: value.dueDate ?? null,
    proofStoredFileId: value.proof?.storedFileId ?? null,
  })).digest("hex");
}

afterEach(() => vi.restoreAllMocks());

describe("PaymentService edge behavior", () => {
  it("rejects missing people and Agent people when reading freelance payment records", async () => {
    vi.spyOn(PaymentRepository, "findPersonById").mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: personId,
      type: PayeeType.AGENT,
    } as never);

    await expect(PaymentService.getRecordsByPerson(owner, personId, {}))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(PaymentService.getRecordsByPerson(owner, personId, {}))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("rejects missing or Agent recipients before creating a record", async () => {
    vi.spyOn(PaymentRepository, "findIdempotentRecord").mockResolvedValue(null);
    vi.spyOn(PaymentRepository, "findPersonById").mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: personId,
      type: PayeeType.AGENT,
    } as never);
    const create = vi.spyOn(PaymentRepository, "createRecordIdempotently");

    await expect(PaymentService.createRecord(owner, personId, dto, "key-missing"))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(PaymentService.createRecord(owner, personId, dto, "key-agent"))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(create).not.toHaveBeenCalled();
  });

  it("keeps Agent creation in the agent-payment module", async () => {
    const create = vi.spyOn(PaymentRepository, "createPerson");
    await expect(PaymentService.createPerson(owner, { type: PayeeType.AGENT, name: "Agent One" }))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(create).not.toHaveBeenCalled();
  });

  it("creates an unpaid record without a due date or proof", async () => {
    const noDueDate: CreatePaymentRecordDTO = {
      status: PaymentStatus.UNPAID,
      amount: 75_000,
      recordDate: "2026-12-23",
    };
    vi.spyOn(PaymentRepository, "findIdempotentRecord").mockResolvedValue(null);
    vi.spyOn(PaymentRepository, "findPersonById").mockResolvedValue({ id: personId, type: PayeeType.FREELANCE } as never);
    const create = vi.spyOn(PaymentRepository, "createRecordIdempotently").mockImplementation(async (_data, _actorId, _key, hash) => ({
      requestHash: hash,
      record: rawRecord(),
    }));

    await expect(PaymentService.createRecord(owner, personId, noDueDate, "no-proof-key"))
      .resolves.toMatchObject({ payeeId: personId });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ dueDate: null, proofStoredFileId: null }), owner.id, "no-proof-key", expect.any(String));
  });

  it("replays a matching idempotency key and rejects reuse with a different request", async () => {
    const originalHash = requestHash(dto);
    const record = rawRecord();
    const lookup = vi.spyOn(PaymentRepository, "findIdempotentRecord")
      .mockResolvedValue({ requestHash: originalHash, record } as never);
    const create = vi.spyOn(PaymentRepository, "createRecordIdempotently");

    await expect(PaymentService.createRecord(owner, personId, dto, "same-key"))
      .resolves.toMatchObject({ id: record.id, payeeId: personId, amount: 125_000 });
    await expect(PaymentService.createRecord(owner, personId, { ...dto, amount: 126_000 }, "same-key"))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns not found when updating a payment record that does not exist", async () => {
    vi.spyOn(PaymentRepository, "findRecordById").mockResolvedValue(null);

    await expect(PaymentService.updateRecord(owner, "missing-record", { status: PaymentStatus.PAID }))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
  });

  it("clears an existing proof while applying every optional payment update field", async () => {
    vi.spyOn(PaymentRepository, "findRecordById").mockResolvedValue({
      ...rawRecord(),
      proofStoredFileId: "old-proof",
      payee: { type: PayeeType.FREELANCE },
    } as never);
    const update = vi.spyOn(PaymentRepository, "updateRecord").mockResolvedValue(rawRecord());
    const cleanup = vi.spyOn(DriveStorageCleanupService, "cleanupStoredFile").mockResolvedValue(true);

    await expect(PaymentService.updateRecord(owner, "record-1", {
      status: PaymentStatus.UNPAID,
      amount: 250_000,
      recordDate: "2026-12-22",
      dueDate: null,
      proof: null,
    })).resolves.toMatchObject({ id: "record-1", proofStoredFileId: null });
    expect(update).toHaveBeenCalledWith("record-1", {
      status: PaymentStatus.UNPAID,
      amount: 250_000,
      recordDate: new Date("2026-12-22T00:00:00.000Z"),
      dueDate: null,
      proofStoredFileId: null,
    }, "old-proof");
    expect(cleanup).toHaveBeenCalledWith("old-proof", { timeoutMs: 5_000 });

    vi.restoreAllMocks();
    vi.spyOn(PaymentRepository, "findRecordById").mockResolvedValue({
      ...rawRecord(),
      proofStoredFileId: null,
      payee: { type: PayeeType.FREELANCE },
    } as never);
    const scheduleUpdate = vi.spyOn(PaymentRepository, "updateRecord").mockResolvedValue(rawRecord());
    await PaymentService.updateRecord(owner, "record-2", { dueDate: "2026-12-24" });
    expect(scheduleUpdate).toHaveBeenCalledWith("record-2", { dueDate: new Date("2026-12-24T00:00:00.000Z") });
  });
});
