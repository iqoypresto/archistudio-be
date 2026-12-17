import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { AgentPaymentEntryStatus, PayeeType, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { formatAgentPaymentItem } from "../src/workspaces/office/agent-payment/agent-payment.helper.js";
import { AgentPaymentRepository } from "../src/workspaces/office/agent-payment/agent-payment.repository.js";
import { AgentPaymentTxRepository } from "../src/workspaces/office/agent-payment/agent-payment-tx.repository.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const AGENT_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ID = "22222222-2222-4222-8222-222222222222";
const CONTRACT_ID = "33333333-3333-4333-8333-333333333333";
const FILE_ID = "44444444-4444-4444-8444-444444444444";

interface ApiEnvelope<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  error?: { code: string; message: string };
}

function makeHeader(role: Role) {
  const token = signAccessToken({
    sid: "a".repeat(64),
    sub: role === Role.OWNER ? "owner-1" : "admin-1",
    role,
    username: role.toLowerCase(),
    name: role,
    jobTitle: role,
  });
  return { Cookie: `${AUTH_COOKIES.access}=${token}` };
}

function makeCancelResult() {
  const cancelledAt = "2026-12-17T06:00:00.000Z";
  return {
    payment: {
      id: PAYMENT_ID,
      agentId: AGENT_ID,
      contractId: CONTRACT_ID,
      amount: "5000000",
      paidAt: "2026-12-17",
      note: "Termin 1",
      status: AgentPaymentEntryStatus.CANCELLED,
      cancelReason: "Nominal salah input",
      cancelledAt,
      cancelledById: "owner-1",
      proofStoredFileId: FILE_ID,
      proofFileName: "BP-AGT-BUDI-SANTOSO-20261217-A1B2C3.jpg",
      proofMimeType: "image/jpeg",
      proofSizeBytes: 120_000,
      proofContentPath: `/files/${FILE_ID}/content`,
      createdById: "owner-1",
      createdAt: "2026-12-17T05:00:00.000Z",
      updatedAt: cancelledAt,
    },
    contract: {
      contractId: CONTRACT_ID,
      contractAmount: "20000000",
      totalPaid: "0",
      remaining: "20000000",
      contractStatus: "UNPAID" as const,
      activePaymentCount: 0,
      totalPaymentCount: 1,
      isContractLocked: true,
    },
  };
}

describe("CR-06.1 — Batal Pembayaran HR (Agent & Freelance)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("route /void lama untuk Agent & Freelance dihapus (404)", async () => {
    const headers = makeHeader(Role.OWNER);
    const [agentVoid, freelanceVoid] = await Promise.all([
      invokeApp<ApiEnvelope>(app, {
        method: "POST",
        path: `/api/v1/office/hr/agents/${AGENT_ID}/payments/${PAYMENT_ID}/void`,
        headers,
        body: { reason: "Salah nominal" },
      }),
      invokeApp<ApiEnvelope>(app, {
        method: "POST",
        path: `/api/v1/office/hr/freelancers/${AGENT_ID}/payments/${PAYMENT_ID}/void`,
        headers,
        body: { reason: "Salah nominal" },
      }),
    ]);
    expect(agentVoid.status).toBe(404);
    expect(freelanceVoid.status).toBe(404);
  });

  it("POST /cancel membatalkan pembayaran Agent & Freelance dengan DTO cancelReason/cancelledAt/cancelledById", async () => {
    const cancelSpy = vi.spyOn(AgentPaymentTxRepository, "cancelPaymentAtomic").mockResolvedValue(makeCancelResult());
    const headers = makeHeader(Role.OWNER);

    const agentRes = await invokeApp<ApiEnvelope<ReturnType<typeof makeCancelResult>>>(app, {
      method: "POST",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/payments/${PAYMENT_ID}/cancel`,
      headers,
      body: { reason: "Nominal salah input" },
    });
    expect(agentRes.status).toBe(200);
    expect(agentRes.body.message).toBe("Transaksi pembayaran Agent berhasil dibatalkan.");
    expect(agentRes.body.data?.payment.status).toBe("CANCELLED");
    expect(agentRes.body.data?.payment.cancelReason).toBe("Nominal salah input");
    expect("voidReason" in (agentRes.body.data?.payment ?? {})).toBe(false);
    expect(cancelSpy).toHaveBeenCalledWith(expect.objectContaining({ payeeType: PayeeType.AGENT }));

    const freelanceRes = await invokeApp<ApiEnvelope<ReturnType<typeof makeCancelResult>>>(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${AGENT_ID}/payments/${PAYMENT_ID}/cancel`,
      headers,
      body: { reason: "Nominal salah input" },
    });
    expect(freelanceRes.status).toBe(200);
    expect(freelanceRes.body.message).toBe("Transaksi pembayaran Freelance berhasil dibatalkan.");
    expect(cancelSpy).toHaveBeenCalledWith(expect.objectContaining({ payeeType: PayeeType.FREELANCE }));
  });

  it("mengembalikan 409 AGENT_PAYMENT_ALREADY_CANCELLED jika transaksi sudah dibatalkan", async () => {
    vi.spyOn(AgentPaymentTxRepository, "cancelPaymentAtomic").mockRejectedValue(
      new ResponseError("AGENT_PAYMENT_ALREADY_CANCELLED"),
    );
    const res = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/payments/${PAYMENT_ID}/cancel`,
      headers: makeHeader(Role.OWNER),
      body: { reason: "Dobel klik" },
    });
    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe("AGENT_PAYMENT_ALREADY_CANCELLED");
    expect(res.body.error?.message).toBe("Transaksi pembayaran ini sudah dibatalkan sebelumnya.");
  });

  it("GET /payments meneruskan includeCancelled (default false) & menolak ADMIN (403)", async () => {
    vi.spyOn(AgentPaymentRepository, "findAgentDetailById").mockResolvedValue({
      id: AGENT_ID,
      name: "Budi",
      phone: "0812345678",
      latestPaidAt: null,
      createdAt: "2026-12-17T00:00:00.000Z",
      updatedAt: "2026-12-17T00:00:00.000Z",
      contractId: CONTRACT_ID,
      contractAmount: "10000000",
      totalPaid: "0",
      remaining: "10000000",
      contractStatus: "UNPAID",
      activePaymentCount: 0,
      totalPaymentCount: 0,
      isContractLocked: false,
    });
    const listSpy = vi.spyOn(AgentPaymentTxRepository, "findPaymentsPaginated").mockResolvedValue([[], 0]);

    await invokeApp(app, {
      method: "GET",
      path: `/api/v1/office/hr/agents/${AGENT_ID}/payments?includeCancelled=true`,
      headers: makeHeader(Role.OWNER),
    });
    expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ includeCancelled: true }));

    const adminRes = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${AGENT_ID}/payments/${PAYMENT_ID}/cancel`,
      headers: makeHeader(Role.ADMIN),
      body: { reason: "Tidak berizin" },
    });
    expect(adminRes.status).toBe(403);
  });

  it("formatAgentPaymentItem memetakan kolom DB void_* ke cancelReason/cancelledAt/cancelledById", () => {
    const now = new Date("2026-12-17T06:00:00.000Z");
    const item = formatAgentPaymentItem({
      id: PAYMENT_ID,
      contractId: CONTRACT_ID,
      amount: 2_500_000n,
      paidAt: new Date("2026-12-17T00:00:00.000Z"),
      note: null,
      status: AgentPaymentEntryStatus.CANCELLED,
      voidReason: "Salah transfer",
      voidedAt: now,
      voidedById: "owner-1",
      proofStoredFileId: FILE_ID,
      proofFile: { fileName: "BP-FRL-RINA-20261217-AABBCC.jpg", mimeType: "image/jpeg", sizeBytes: 50_000 },
      createdById: "owner-1",
      createdAt: now,
      updatedAt: now,
      contract: { payeeId: AGENT_ID },
    });
    expect(item.cancelReason).toBe("Salah transfer");
    expect(item.cancelledAt).toBe(now.toISOString());
    expect(item.cancelledById).toBe("owner-1");
    expect(Object.keys(item)).not.toContain("voidReason");
    expect(Object.keys(item)).not.toContain("voidedAt");
    expect(Object.keys(item)).not.toContain("voidedById");
  });
});
