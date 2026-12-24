import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentPaymentEntryStatus, PayeeType } from "@prisma/client";
import { AgentPaymentRepository } from "../src/workspaces/office/agent-payment/agent-payment.repository.js";
import { AgentPaymentTxRepository } from "../src/workspaces/office/agent-payment/agent-payment-tx.repository.js";
import {
  buildAgentOrderSql,
  buildPayeeContractCte,
  escapeLike,
  lockAgentContract,
  mapAgentSqlRow,
  queryContractStats,
  type AgentSqlRow,
} from "../src/workspaces/office/agent-payment/agent-payment-sql.helper.js";
import type { RawAgentPaymentRecord } from "../src/workspaces/office/agent-payment/agent-payment.helper.js";

const database = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  paymentFindMany: vi.fn(),
  paymentCount: vi.fn(),
  idempotencyFindUnique: vi.fn(),
  contractFindUnique: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $queryRaw: database.query,
    $transaction: database.transaction,
    agentPayment: { findMany: database.paymentFindMany, count: database.paymentCount },
    agentPaymentIdempotencyRecord: { findUnique: database.idempotencyFindUnique },
    agentContract: { findUnique: database.contractFindUnique },
  },
}));

type TxFixture = {
  $queryRaw: ReturnType<typeof vi.fn>;
  externalPayee: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  agentContract: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  agentPayment: {
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  agentPaymentIdempotencyRecord: { create: ReturnType<typeof vi.fn> };
};

function makeTx(): TxFixture {
  return {
    $queryRaw: vi.fn(),
    externalPayee: { create: vi.fn(), update: vi.fn() },
    agentContract: { create: vi.fn(), update: vi.fn() },
    agentPayment: { count: vi.fn(), create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    agentPaymentIdempotencyRecord: { create: vi.fn() },
  };
}

function useTransaction(tx: TxFixture): void {
  database.transaction.mockImplementation(async (callback) => {
    return await (callback as (client: TxFixture) => Promise<unknown>)(tx);
  });
}

function agentRow(overrides: Partial<AgentSqlRow> = {}): AgentSqlRow {
  return {
    id: "payee-1",
    name: "Ayu",
    phone: null,
    created_at: new Date("2026-01-01T00:00:00.000Z"),
    updated_at: new Date("2026-01-02T00:00:00.000Z"),
    contract_id: "contract-1",
    contract_amount: 1_000n,
    total_paid: 200n,
    active_payment_count: 2,
    total_payment_count: 3,
    latest_paid_at: new Date("2026-01-03T04:00:00.000Z"),
    ...overrides,
  };
}

function paymentRow(overrides: Partial<RawAgentPaymentRecord> = {}): RawAgentPaymentRecord {
  return {
    id: "payment-1",
    contractId: "contract-1",
    amount: 250n,
    paidAt: new Date("2026-02-01T04:00:00.000Z"),
    note: "First payment",
    status: AgentPaymentEntryStatus.ACTIVE,
    voidReason: null,
    voidedAt: null,
    voidedById: null,
    proofStoredFileId: "proof-1",
    proofFile: { fileName: "receipt.jpg", mimeType: "image/jpeg", sizeBytes: 12 },
    createdById: "owner-1",
    createdAt: new Date("2026-02-01T04:00:00.000Z"),
    updatedAt: new Date("2026-02-01T04:00:00.000Z"),
    contract: { payeeId: "payee-1" },
    ...overrides,
  };
}

function sqlText(value: unknown): string {
  return (value as { sql: string }).sql;
}

beforeEach(() => {
  database.query.mockReset().mockResolvedValue([]);
  database.transaction.mockReset();
  database.paymentFindMany.mockReset().mockResolvedValue([]);
  database.paymentCount.mockReset().mockResolvedValue(0);
  database.idempotencyFindUnique.mockReset().mockResolvedValue(null);
  database.contractFindUnique.mockReset().mockResolvedValue(null);
});
afterEach(() => vi.restoreAllMocks());

describe("agent payment SQL helpers", () => {
  it("escapes LIKE metacharacters and maps nullable/paid summary fields", () => {
    expect(escapeLike("50%_off\\sale")).toBe("%50\\%\\_off\\\\sale%");
    expect(mapAgentSqlRow(agentRow())).toMatchObject({
      id: "payee-1",
      phone: null,
      latestPaidAt: "2026-01-03",
      contractStatus: "PARTIALLY_PAID",
      remaining: "800",
      isContractLocked: true,
    });
    expect(mapAgentSqlRow(agentRow({ total_paid: 0n, total_payment_count: 0, latest_paid_at: null })))
      .toMatchObject({ latestPaidAt: null, contractStatus: "UNPAID", isContractLocked: false });
    expect(mapAgentSqlRow(agentRow({ total_paid: 1_000n }))).toMatchObject({ contractStatus: "PAID", remaining: "0" });
  });

  it("builds each supported order direction and the correct payee CTE", () => {
    const cases = [
      ["name", "asc", "LOWER(a.name) ASC"], ["name", "desc", "LOWER(a.name) DESC"],
      ["remaining", "asc", "GREATEST(a.contract_amount - a.total_paid, 0) ASC"],
      ["remaining", "desc", "GREATEST(a.contract_amount - a.total_paid, 0) DESC"],
      ["createdAt", "asc", "a.created_at ASC"], ["createdAt", "desc", "a.created_at DESC"],
    ] as const;
    for (const [sortBy, sortOrder, expected] of cases) {
      expect(sqlText(buildAgentOrderSql(sortBy, sortOrder))).toContain(expected);
    }
    const agentCte = buildPayeeContractCte(PayeeType.AGENT);
    const freelanceCte = buildPayeeContractCte(PayeeType.FREELANCE);
    expect(agentCte.sql).toContain("FILTER (WHERE ap.status = 'ACTIVE')");
    expect(agentCte.values).toContain(PayeeType.AGENT);
    expect(freelanceCte.values).toContain(PayeeType.FREELANCE);
  });

  it("locks a matching contract and returns payment totals with an empty fallback", async () => {
    const tx = makeTx();
    tx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]);
    await expect(lockAgentContract(tx as never, "payee-1", PayeeType.FREELANCE))
      .resolves.toEqual({ id: "contract-1", contract_amount: 1_000n });
    expect(tx.$queryRaw.mock.calls[0]?.[0].values).toContain(PayeeType.FREELANCE);
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(lockAgentContract(tx as never, "missing", PayeeType.AGENT))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    tx.$queryRaw.mockResolvedValueOnce([{ total_paid: 500n, active_count: 2, total_count: 3 }]);
    await expect(queryContractStats(tx as never, "contract-1"))
      .resolves.toEqual({ total_paid: 500n, active_count: 2, total_count: 3 });
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(queryContractStats(tx as never, "contract-empty"))
      .resolves.toEqual({ total_paid: 0n, active_count: 0, total_count: 0 });
  });
});

describe("agent contract repository", () => {
  it("lists agents with search/status/order and maps the exact count/global summary", async () => {
    database.query
      .mockResolvedValueOnce([agentRow()])
      .mockResolvedValueOnce([{ total: 7 }])
      .mockResolvedValueOnce([{ total_agents: 7, total_contract_amount: "7000", total_paid_amount: "1000", total_remaining_amount: "6000", unpaid_count: 3, partially_paid_count: 2, paid_count: 2 }]);
    const result = await AgentPaymentRepository.findAgentsPaginated({
      search: "A_%", status: "PARTIALLY_PAID", sortBy: "remaining", sortOrder: "asc", skip: 10, take: 5,
    });
    expect(result.items[0]).toMatchObject({ id: "payee-1", contractStatus: "PARTIALLY_PAID" });
    expect(result.totalItems).toBe(7);
    expect(result.summary).toEqual({ totalAgents: 7, totalContractAmount: "7000", totalPaidAmount: "1000", totalRemainingAmount: "6000", unpaidCount: 3, partiallyPaidCount: 2, paidCount: 2 });
    expect(database.query).toHaveBeenCalledTimes(3);
    expect(sqlText(database.query.mock.calls[0]?.[0])).toContain("ILIKE");
    expect(sqlText(database.query.mock.calls[0]?.[0])).toContain("a.total_paid > 0 AND a.total_paid < a.contract_amount");
    expect(database.query.mock.calls[0]?.[0].values).toContain("%A\\_\\%%");
    expect(sqlText(database.query.mock.calls[0]?.[0])).toContain("ORDER BY GREATEST(a.contract_amount - a.total_paid, 0) ASC");
    expect(database.query.mock.calls[0]?.[0].values).toContain(5);
    expect(database.query.mock.calls[0]?.[0].values).toContain(10);
  });

  it("handles every payment status and empty results/default summary", async () => {
    for (const [status, clause] of [["UNPAID", "a.total_paid <= 0"], ["PAID", "a.total_paid >= a.contract_amount"]] as const) {
      database.query.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      const result = await AgentPaymentRepository.findAgentsPaginated({ status, sortBy: "name", sortOrder: "desc", skip: 0, take: 10, payeeType: PayeeType.FREELANCE });
      expect(result).toEqual({ items: [], totalItems: 0, summary: { totalAgents: 0, totalContractAmount: "0", totalPaidAmount: "0", totalRemainingAmount: "0", unpaidCount: 0, partiallyPaidCount: 0, paidCount: 0 } });
      expect(sqlText(database.query.mock.calls[0]?.[0])).toContain(clause);
      expect(database.query.mock.calls[0]?.[0].values).toContain(PayeeType.FREELANCE);
    }
    database.query.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await AgentPaymentRepository.findAgentsPaginated({ sortBy: "createdAt", sortOrder: "asc", skip: 0, take: 1 });
    expect(sqlText(database.query.mock.calls[0]?.[0])).not.toContain("ILIKE");
    expect(sqlText(database.query.mock.calls[0]?.[0])).not.toContain("a.total_paid <= 0");
  });

  it("reads optional details, creates payees/contracts, and updates profile and unlocked contract", async () => {
    database.query.mockResolvedValueOnce([agentRow()]);
    await expect(AgentPaymentRepository.findAgentDetailById("payee-1")).resolves.toMatchObject({ id: "payee-1" });
    database.query.mockResolvedValueOnce([]);
    await expect(AgentPaymentRepository.findAgentDetailById("missing", PayeeType.FREELANCE)).resolves.toBeNull();

    const createTx = makeTx();
    createTx.externalPayee.create.mockResolvedValue({ id: "new-payee", name: "Dita", phone: null, createdAt: new Date("2026-03-01T00:00:00Z"), updatedAt: new Date("2026-03-02T00:00:00Z") });
    createTx.agentContract.create.mockResolvedValue({ id: "new-contract", contractAmount: 1_000n });
    useTransaction(createTx);
    await expect(AgentPaymentRepository.createAgentWithContract({ name: "Dita", phone: null, contractAmount: 1_000n, createdById: "owner-1", payeeType: PayeeType.FREELANCE }))
      .resolves.toMatchObject({ id: "new-payee", contractId: "new-contract", contractStatus: "UNPAID", phone: null });
    expect(createTx.externalPayee.create.mock.calls[0]?.[0].data.type).toBe(PayeeType.FREELANCE);

    const updateTx = makeTx();
    updateTx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]);
    updateTx.agentPayment.count.mockResolvedValue(0);
    useTransaction(updateTx);
    database.query.mockResolvedValueOnce([agentRow({ name: "Dita", contract_amount: 2_000n })]);
    await expect(AgentPaymentRepository.updateAgentWithLock("payee-1", { name: "Dita", phone: "123", contractAmount: 2_000n }))
      .resolves.toMatchObject({ name: "Dita" });
    expect(updateTx.agentPayment.count).toHaveBeenCalledWith({ where: { contractId: "contract-1" } });
    expect(updateTx.agentContract.update).toHaveBeenCalledWith({ where: { id: "contract-1" }, data: { contractAmount: 2_000n } });
    expect(updateTx.externalPayee.update).toHaveBeenCalledWith({ where: { id: "payee-1" }, data: { name: "Dita", phone: "123" } });
  });

  it("skips unchanged writes, blocks contract edits after payment, and reports missing payees", async () => {
    const tx = makeTx();
    tx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]);
    tx.agentPayment.count.mockResolvedValue(1);
    useTransaction(tx);
    await expect(AgentPaymentRepository.updateAgentWithLock("payee-1", { contractAmount: 2_000n }))
      .rejects.toMatchObject({ code: "AGENT_CONTRACT_LOCKED" });
    expect(tx.agentContract.update).not.toHaveBeenCalled();
    expect(tx.externalPayee.update).not.toHaveBeenCalled();

    const unchangedTx = makeTx();
    unchangedTx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]);
    useTransaction(unchangedTx);
    database.query.mockResolvedValueOnce([]);
    await expect(AgentPaymentRepository.updateAgentWithLock("missing", { contractAmount: 1_000n }, PayeeType.FREELANCE))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    expect(unchangedTx.agentPayment.count).not.toHaveBeenCalled();
    expect(unchangedTx.agentContract.update).not.toHaveBeenCalled();
    expect(unchangedTx.externalPayee.update).not.toHaveBeenCalled();
  });
});

describe("agent payment transaction repository", () => {
  it("filters cancelled payments only when requested and resolves idempotency lookup fallbacks", async () => {
    const record = paymentRow();
    database.paymentFindMany.mockResolvedValueOnce([record]);
    database.paymentCount.mockResolvedValueOnce(1);
    await expect(AgentPaymentTxRepository.findPaymentsPaginated({ contractId: "contract-1", includeCancelled: false, skip: 0, take: 10 }))
      .resolves.toEqual([[record], 1]);
    expect(database.paymentFindMany.mock.calls[0]?.[0].where).toEqual({ contractId: "contract-1", status: AgentPaymentEntryStatus.ACTIVE });
    database.paymentFindMany.mockResolvedValueOnce([]);
    database.paymentCount.mockResolvedValueOnce(0);
    await AgentPaymentTxRepository.findPaymentsPaginated({ contractId: "contract-1", includeCancelled: true, skip: 0, take: 10 });
    expect(database.paymentFindMany.mock.calls[1]?.[0].where).toEqual({ contractId: "contract-1" });

    database.idempotencyFindUnique.mockResolvedValueOnce(null);
    await expect(AgentPaymentTxRepository.findIdempotentPayment("owner-1", "key")).resolves.toBeNull();
    database.idempotencyFindUnique.mockResolvedValueOnce({ requestHash: "hash", agentPayment: record });
    database.contractFindUnique.mockResolvedValueOnce(null);
    await expect(AgentPaymentTxRepository.findIdempotentPayment("owner-1", "key")).resolves.toBeNull();
    database.idempotencyFindUnique.mockResolvedValueOnce({ requestHash: " hash ", agentPayment: record });
    database.contractFindUnique.mockResolvedValueOnce({ id: "contract-1", contractAmount: 1_000n });
    database.query.mockResolvedValueOnce([{ total_paid: 250n, active_count: 1, total_count: 1 }]);
    const idempotent = await AgentPaymentTxRepository.findIdempotentPayment("owner-1", "key");
    expect(idempotent?.requestHash).toBe("hash");
    expect(idempotent?.result.payment).toMatchObject({ id: "payment-1", agentId: "payee-1", proofFileName: "receipt.jpg" });
    expect(idempotent?.result.contract).toMatchObject({ totalPaid: "250", remaining: "750", contractStatus: "PARTIALLY_PAID" });
  });

  it("creates payments atomically, rejects overpayment, and reuses idempotent success after a transaction error", async () => {
    const createTx = makeTx();
    createTx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]).mockResolvedValueOnce([{ total_paid: 250n, active_count: 1, total_count: 1 }]);
    createTx.agentPayment.create.mockResolvedValue(paymentRow({ amount: 100n }));
    createTx.agentPaymentIdempotencyRecord.create.mockResolvedValue({ id: "idem-1" });
    useTransaction(createTx);
    const input = { agentId: "payee-1", amount: 100n, paidAt: new Date("2026-02-02T00:00:00Z"), note: null, proofStoredFileId: "proof-2", actorId: "owner-1", idempotencyKey: "key", requestHash: "request-hash" };
    const created = await AgentPaymentTxRepository.createPaymentAtomic(input);
    expect(created.requestHash).toBe("request-hash");
    expect(created.result.contract).toMatchObject({ totalPaid: "350", remaining: "650", activePaymentCount: 2, totalPaymentCount: 2 });
    expect(createTx.agentPaymentIdempotencyRecord.create.mock.calls[0]?.[0].data).toMatchObject({ actorId: "owner-1", idempotencyKey: "key", requestHash: "request-hash" });

    const overpayTx = makeTx();
    overpayTx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 300n }]).mockResolvedValueOnce([{ total_paid: 250n, active_count: 1, total_count: 1 }]);
    useTransaction(overpayTx);
    database.idempotencyFindUnique.mockResolvedValueOnce(null);
    await expect(AgentPaymentTxRepository.createPaymentAtomic({ ...input, amount: 100n }))
      .rejects.toMatchObject({ code: "CONTRACT_AMOUNT_EXCEEDED" });
    expect(overpayTx.agentPayment.create).not.toHaveBeenCalled();

    const transactionFailure = new Error("idempotency conflict");
    database.transaction.mockRejectedValueOnce(transactionFailure);
    database.idempotencyFindUnique.mockResolvedValueOnce({ requestHash: "existing-hash", agentPayment: paymentRow() });
    database.contractFindUnique.mockResolvedValueOnce({ id: "contract-1", contractAmount: 1_000n });
    database.query.mockResolvedValueOnce([{ total_paid: 250n, active_count: 1, total_count: 1 }]);
    await expect(AgentPaymentTxRepository.createPaymentAtomic(input)).resolves.toMatchObject({ requestHash: "existing-hash" });

    const originalError = new Error("transaction failed");
    database.transaction.mockRejectedValueOnce(originalError);
    database.idempotencyFindUnique.mockRejectedValueOnce(new Error("lookup unavailable"));
    await expect(AgentPaymentTxRepository.createPaymentAtomic(input)).rejects.toBe(originalError);
  });

  it("cancels payments with an explicit timestamp and rejects missing/already cancelled records", async () => {
    const missingTx = makeTx();
    missingTx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]);
    missingTx.agentPayment.findFirst.mockResolvedValue(null);
    useTransaction(missingTx);
    await expect(AgentPaymentTxRepository.cancelPaymentAtomic({ agentId: "payee-1", paymentId: "missing", actorId: "owner-1", reason: "duplicate", now: new Date("2026-03-01T00:00:00Z") }))
      .rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });

    const cancelledTx = makeTx();
    cancelledTx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]);
    cancelledTx.agentPayment.findFirst.mockResolvedValue({ id: "payment-1", status: AgentPaymentEntryStatus.CANCELLED });
    useTransaction(cancelledTx);
    await expect(AgentPaymentTxRepository.cancelPaymentAtomic({ agentId: "payee-1", paymentId: "payment-1", actorId: "owner-1", reason: "duplicate" }))
      .rejects.toMatchObject({ code: "AGENT_PAYMENT_ALREADY_CANCELLED" });

    const activeTx = makeTx();
    activeTx.$queryRaw.mockResolvedValueOnce([{ id: "contract-1", contract_amount: 1_000n }]).mockResolvedValueOnce([{ total_paid: 0n, active_count: 0, total_count: 1 }]);
    activeTx.agentPayment.findFirst.mockResolvedValue({ id: "payment-1", status: AgentPaymentEntryStatus.ACTIVE });
    activeTx.agentPayment.update.mockResolvedValue(paymentRow({ status: AgentPaymentEntryStatus.CANCELLED, voidReason: "duplicate", voidedAt: new Date("2026-03-01T00:00:00Z"), voidedById: "owner-1", proofFile: undefined }));
    useTransaction(activeTx);
    const cancelled = await AgentPaymentTxRepository.cancelPaymentAtomic({ agentId: "payee-1", paymentId: "payment-1", actorId: "owner-1", reason: "duplicate", now: new Date("2026-03-01T00:00:00Z") });
    expect(cancelled.payment).toMatchObject({ status: AgentPaymentEntryStatus.CANCELLED, cancelReason: "duplicate", cancelledById: "owner-1", proofFileName: null, proofMimeType: null, proofSizeBytes: null, cancelledAt: "2026-03-01T00:00:00.000Z" });
    expect(activeTx.agentPayment.update.mock.calls[0]?.[0].data).toMatchObject({ status: AgentPaymentEntryStatus.CANCELLED, voidReason: "duplicate", voidedById: "owner-1" });
    expect(cancelled.contract).toMatchObject({ contractStatus: "UNPAID", totalPaymentCount: 1 });
  });
});
