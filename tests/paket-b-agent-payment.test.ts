import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { AgentPaymentEntryStatus, Role, StoredFileStatus } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { AgentOwnerNoteRepository } from "../src/workspaces/office/agent-payment/agent-owner-note.repository.js";
import { AgentPaymentRepository } from "../src/workspaces/office/agent-payment/agent-payment.repository.js";
import { AgentPaymentTxRepository } from "../src/workspaces/office/agent-payment/agent-payment-tx.repository.js";
import { FileRepository } from "../src/shared/files/file.repository.js";
import { StoredFileService } from "../src/shared/files/stored-file.service.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const AGENT_ID = "11111111-1111-4111-8111-111111111111";
const CONTRACT_ID = "22222222-2222-4222-8222-222222222222";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";
const PROOF_ID = "44444444-4444-4444-8444-444444444444";
const NOTE_ID = "55555555-5555-4555-8555-555555555555";
const IDEMP_KEY = "66666666-6666-4666-8666-666666666666";
const nowIso = "2026-12-01T08:00:00.000Z";

function authHeader(role: Role, sub = "owner-1") {
  return {
    Cookie: `${AUTH_COOKIES.access}=${signAccessToken({
      sid: "c".repeat(64),
      sub,
      role,
      username: sub,
      name: sub,
      jobTitle: role,
    })}`,
  };
}

function makeAgent(overrides?: Partial<{ totalPaid: string; remaining: string; contractStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID"; isContractLocked: boolean }>) {
  return {
    id: AGENT_ID,
    name: "PT Material Jaya",
    phone: "081200001001",
    contractId: CONTRACT_ID,
    contractAmount: "20000000",
    totalPaid: overrides?.totalPaid ?? "0",
    remaining: overrides?.remaining ?? "20000000",
    contractStatus: overrides?.contractStatus ?? "UNPAID",
    activePaymentCount: overrides?.totalPaid && overrides.totalPaid !== "0" ? 1 : 0,
    totalPaymentCount: overrides?.isContractLocked ? 1 : 0,
    isContractLocked: overrides?.isContractLocked ?? false,
    latestPaidAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function makePaymentItem(status: AgentPaymentEntryStatus = AgentPaymentEntryStatus.ACTIVE) {
  return {
    id: PAYMENT_ID,
    agentId: AGENT_ID,
    contractId: CONTRACT_ID,
    amount: "8000000",
    paidAt: "2026-12-01",
    note: "Termin 1",
    status,
    cancelReason: status === AgentPaymentEntryStatus.CANCELLED ? "Salah nominal" : null,
    cancelledAt: status === AgentPaymentEntryStatus.CANCELLED ? nowIso : null,
    cancelledById: status === AgentPaymentEntryStatus.CANCELLED ? "owner-1" : null,
    proofStoredFileId: PROOF_ID,
    proofFileName: "bukti.jpg",
    proofMimeType: "image/jpeg",
    proofSizeBytes: 120000,
    proofContentPath: `/files/${PROOF_ID}/content`,
    createdById: "owner-1",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

describe("Paket B — Pembayaran Agent Khusus Owner (E2E-13, E2E-14, E2E-15)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("[E2E-13] membuat Agent baru menjaga nol awal HP, mewajibkan kontrak positif, dan menolak kontrak terkunci", async () => {
    vi.spyOn(AgentPaymentRepository, "createAgentWithContract").mockResolvedValue(makeAgent());
    const created = await invokeApp<{ data: { phone: string; remaining: string; contractStatus: string } }>(app, {
      method: "POST",
      path: "/api/v1/office/hr/agents",
      headers: authHeader(Role.OWNER),
      body: { name: "PT Material Jaya", phone: "081200001001", contractAmount: "20000000" },
    });
    expect(created.status).toBe(201);
    expect(created.body.data.phone).toBe("081200001001");
    expect(created.body.data.remaining).toBe("20000000");
    expect(created.body.data.contractStatus).toBe("UNPAID");

    const badValidation = await invokeApp(app, {
      method: "POST",
      path: "/api/v1/office/hr/agents",
      headers: authHeader(Role.OWNER),
      body: { name: "Tanpa HP", phone: "", contractAmount: "0" },
    });
    expect(badValidation.status).toBe(422);

    vi.spyOn(AgentPaymentRepository, "updateAgentWithLock").mockRejectedValue(
      new ResponseError("AGENT_CONTRACT_LOCKED"),
    );
    const lockedRes = await invokeApp<{ error: { code: string } }>(app, {
      method: "PATCH",
      path: `/api/v1/office/hr/agents/${AGENT_ID}`,
      headers: authHeader(Role.OWNER),
      body: { contractAmount: "25000000" },
    });
    expect(lockedRes.status).toBe(409);
    expect(lockedRes.body.error.code).toBe("AGENT_CONTRACT_LOCKED");
  });

  it("[E2E-14] mencatat cicilan + bukti wajib + idempotency replay/conflict + tolak overpay + void", async () => {
    vi.spyOn(AgentPaymentRepository, "findAgentDetailById").mockResolvedValue(makeAgent());
    vi.spyOn(StoredFileService, "assertAttachable").mockResolvedValue();
    vi.spyOn(AgentPaymentTxRepository, "findIdempotentPayment").mockResolvedValueOnce(null);
    vi.spyOn(AgentPaymentTxRepository, "createPaymentAtomic").mockImplementation(async (input) => ({
      requestHash: input.requestHash,
      result: {
        payment: makePaymentItem(),
        contract: {
          contractId: CONTRACT_ID,
          contractAmount: "20000000",
          totalPaid: "8000000",
          remaining: "12000000",
          contractStatus: "PARTIALLY_PAID",
          activePaymentCount: 1,
          totalPaymentCount: 1,
          isContractLocked: true,
        },
      },
    }));

    const paid = await invokeApp<{ data: { contract: { contractStatus: string; remaining: string } } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/payments`,
      headers: { ...authHeader(Role.OWNER), "Idempotency-Key": IDEMP_KEY },
      body: { amount: "8000000", paidAt: "2026-12-01", note: "Termin 1", proof: { storedFileId: PROOF_ID } },
    });
    expect(paid.status).toBe(201);
    expect(paid.body.data.contract.contractStatus).toBe("PARTIALLY_PAID");
    expect(paid.body.data.contract.remaining).toBe("12000000");

    // Replay key sama dengan payload berbeda -> 409 IDEMPOTENCY_KEY_REUSED
    vi.spyOn(AgentPaymentTxRepository, "findIdempotentPayment").mockResolvedValueOnce({
      requestHash: "different-hash",
      result: { payment: makePaymentItem(), contract: makeAgent() },
    });
    const reused = await invokeApp<{ error: { code: string } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/payments`,
      headers: { ...authHeader(Role.OWNER), "Idempotency-Key": IDEMP_KEY },
      body: { amount: "9000000", paidAt: "2026-12-01", proof: { storedFileId: PROOF_ID } },
    });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");

    // Overpayment -> 409 CONTRACT_AMOUNT_EXCEEDED
    vi.spyOn(AgentPaymentTxRepository, "findIdempotentPayment").mockResolvedValueOnce(null);
    vi.spyOn(AgentPaymentTxRepository, "createPaymentAtomic").mockRejectedValueOnce(
      new ResponseError("CONTRACT_AMOUNT_EXCEEDED"),
    );
    const overpay = await invokeApp<{ error: { code: string } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/payments`,
      headers: { ...authHeader(Role.OWNER), "Idempotency-Key": "77777777-7777-4777-8777-777777777777" },
      body: { amount: "25000000", paidAt: "2026-12-01", proof: { storedFileId: PROOF_ID } },
    });
    expect(overpay.status).toBe(409);
    expect(overpay.body.error.code).toBe("CONTRACT_AMOUNT_EXCEEDED");

    // Batal cicilan -> status CANCELLED & saldo kembali
    vi.spyOn(AgentPaymentTxRepository, "cancelPaymentAtomic").mockResolvedValueOnce({
      payment: makePaymentItem(AgentPaymentEntryStatus.CANCELLED),
      contract: {
        contractId: CONTRACT_ID,
        contractAmount: "20000000",
        totalPaid: "0",
        remaining: "20000000",
        contractStatus: "UNPAID",
        activePaymentCount: 0,
        totalPaymentCount: 1,
        isContractLocked: true,
      },
    });
    const cancelled = await invokeApp<{ data: { payment: { status: string }; contract: { remaining: string } } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/payments/${PAYMENT_ID}/cancel`,
      headers: authHeader(Role.OWNER),
      body: { reason: "Salah nominal transfer" },
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.payment.status).toBe("CANCELLED");
    expect(cancelled.body.data.contract.remaining).toBe("20000000");
  });

  it("[E2E-15] mengisolasi catatan pribadi per ownerId, menolak ADMIN 403, dan menolak AGENT di endpoint Freelance", async () => {
    const [adminAgents, adminNotes] = await Promise.all([
      invokeApp(app, { method: "GET", path: "/api/v1/office/hr/agents", headers: authHeader(Role.ADMIN, "admin-1") }),
      invokeApp(app, { method: "GET", path: `/api/v1/office/hr/agents/${AGENT_ID}/notes`, headers: authHeader(Role.ADMIN, "admin-1") }),
    ]);
    expect(adminAgents.status).toBe(403);
    expect(adminNotes.status).toBe(403);

    // Owner B mencoba mengubah catatan milik Owner A -> updateOwned return null -> 404
    const updateSpy = vi.spyOn(AgentOwnerNoteRepository, "updateOwned").mockResolvedValue(null);
    const crossOwnerEdit = await invokeApp(app, {
      method: "PATCH",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/notes/${NOTE_ID}`,
      headers: authHeader(Role.OWNER, "owner-2"),
      body: { content: "Coba ubah catatan owner lain" },
    });
    expect(crossOwnerEdit.status).toBe(404);
    expect(updateSpy).toHaveBeenCalledWith("owner-2", AGENT_ID, NOTE_ID, "Coba ubah catatan owner lain");

    // ADMIN mengakses file bukti AgentPayment -> 403
    vi.spyOn(FileRepository, "findById").mockResolvedValue({
      id: PROOF_ID,
      driveFileId: "drive-agent-1",
      fileName: "bukti.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 120000,
      status: StoredFileStatus.READY,
      reportPhoto: null,
      paymentRecord: null,
      agentPayment: { id: PAYMENT_ID },
      drawing: null,
      projectDocument: null,
      commsEntry: null,
      siteManagerReportPhoto: null,
      expenseProof: null,
    } as never);
    const adminFileRes = await invokeApp(app, {
      method: "GET",
      path: `/api/v1/files/${PROOF_ID}/content`,
      headers: authHeader(Role.ADMIN, "admin-1"),
    });
    expect(adminFileRes.status).toBe(403);

    // Endpoint Freelance lama menolak pembuatan tipe AGENT (isolasi domain)
    const legacyAgentCreate = await invokeApp(app, {
      method: "POST",
      path: "/api/v1/office/payments/people",
      headers: authHeader(Role.OWNER),
      body: { type: "AGENT", name: "Coba Jalur Lama" },
    });
    expect(legacyAgentCreate.status).toBe(422);
  });
});
