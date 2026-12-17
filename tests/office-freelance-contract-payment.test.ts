import { AgentPaymentEntryStatus, PayeeType, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { ResponseError } from "../src/core/errors/response-error.util.js";
import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { StoredFileService } from "../src/shared/files/stored-file.service.js";
import { AgentOwnerNoteRepository } from "../src/workspaces/office/agent-payment/agent-owner-note.repository.js";
import { AgentPaymentRepository } from "../src/workspaces/office/agent-payment/agent-payment.repository.js";
import { AgentPaymentService } from "../src/workspaces/office/agent-payment/agent-payment.service.js";
import { AgentPaymentTxRepository } from "../src/workspaces/office/agent-payment/agent-payment-tx.repository.js";
import { AgentPaymentTxService } from "../src/workspaces/office/agent-payment/agent-payment-tx.service.js";
import { AgentPaymentValidation } from "../src/workspaces/office/agent-payment/agent-payment.validation.js";
import { buildOwnerOverviewSql } from "../src/workspaces/office/dashboard/dashboard-overview.helper.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

const FREELANCER_ID = "11111111-1111-4111-8111-111111111111";
const CONTRACT_ID = "22222222-2222-4222-8222-222222222222";
const PAYMENT_ID = "33333333-3333-4333-8333-333333333333";
const PROOF_ID = "44444444-4444-4444-8444-444444444444";
const NOTE_ID = "55555555-5555-4555-8555-555555555555";
const IDEMP_KEY = "66666666-6666-4666-8666-666666666666";
const nowIso = "2026-12-10T08:00:00.000Z";

function authHeader(role: Role, sub = "owner-1") {
  return {
    Cookie: `${AUTH_COOKIES.access}=${signAccessToken({
      sid: "d".repeat(64),
      sub,
      role,
      username: sub,
      name: sub,
      jobTitle: role,
    })}`,
  };
}

function makeActor(role: Role, id = "owner-1"): AuthenticatedUser {
  return { id, role, username: id, name: id, jobTitle: role, phone: "" };
}

function makeFreelancer(overrides?: Partial<{ phone: string | null; totalPaid: string; remaining: string; contractStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID"; isContractLocked: boolean }>) {
  return {
    id: FREELANCER_ID,
    name: "Budi Drafter 3D",
    phone: overrides && "phone" in overrides ? (overrides.phone ?? null) : null,
    contractId: CONTRACT_ID,
    contractAmount: "15000000",
    totalPaid: overrides?.totalPaid ?? "0",
    remaining: overrides?.remaining ?? "15000000",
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
    agentId: FREELANCER_ID,
    contractId: CONTRACT_ID,
    amount: "5000000",
    paidAt: "2026-12-10",
    note: "Termin 1 Freelance",
    status,
    cancelReason: status === AgentPaymentEntryStatus.CANCELLED ? "Salah rekening tujuan" : null,
    cancelledAt: status === AgentPaymentEntryStatus.CANCELLED ? nowIso : null,
    cancelledById: status === AgentPaymentEntryStatus.CANCELLED ? "owner-1" : null,
    proofStoredFileId: PROOF_ID,
    proofFileName: "bukti-freelance.jpg",
    proofMimeType: "image/jpeg",
    proofSizeBytes: 98000,
    proofContentPath: `/files/${PROOF_ID}/content`,
    createdById: "owner-1",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

describe("CR-05 — Validasi Freelance Payment Berbasis Kontrak", () => {
  it("menerima phone kosong/omitted/null sebagai null, menerima phone valid, dan menolak phone invalid pada createFreelancer", () => {
    const omitted = AgentPaymentValidation.BODY.createFreelancer.parse({
      name: "Budi Drafter",
      contractAmount: "15000000",
    });
    expect(omitted.phone).toBeNull();
    expect(omitted.contractAmount).toBe(15000000n);

    const emptyStr = AgentPaymentValidation.BODY.createFreelancer.parse({
      name: "Budi Drafter",
      phone: "   ",
      contractAmount: 15000000,
    });
    expect(emptyStr.phone).toBeNull();

    const explicitNull = AgentPaymentValidation.BODY.createFreelancer.parse({
      name: "Budi Drafter",
      phone: null,
      contractAmount: "15000000",
    });
    expect(explicitNull.phone).toBeNull();

    const validPhone = AgentPaymentValidation.BODY.createFreelancer.parse({
      name: "Budi Drafter",
      phone: " 0812-3456-7890 ",
      contractAmount: "15000000",
    });
    expect(validPhone.phone).toBe("0812-3456-7890");

    const invalid = AgentPaymentValidation.BODY.createFreelancer.safeParse({
      name: "Budi Drafter",
      phone: "abc",
      contractAmount: "15000000",
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.message).toBe("Format nomor HP tidak valid.");
    }
  });

  it("menjaga phone undefined saat tidak dikirim, mengizinkan clear phone ke null, dan menolak invalid phone pada updateFreelancer", () => {
    const onlyName = AgentPaymentValidation.BODY.updateFreelancer.parse({ name: "Budi Updated" });
    expect(onlyName.name).toBe("Budi Updated");
    expect(onlyName.phone).toBeUndefined();

    const clearPhone = AgentPaymentValidation.BODY.updateFreelancer.parse({ phone: "" });
    expect(clearPhone.phone).toBeNull();

    const nullPhone = AgentPaymentValidation.BODY.updateFreelancer.parse({ phone: null });
    expect(nullPhone.phone).toBeNull();

    const validPhone = AgentPaymentValidation.BODY.updateFreelancer.parse({ phone: "081399998888" });
    expect(validPhone.phone).toBe("081399998888");

    expect(AgentPaymentValidation.BODY.updateFreelancer.safeParse({ phone: "abc" }).success).toBe(false);
    expect(AgentPaymentValidation.BODY.updateFreelancer.safeParse({}).success).toBe(false);
  });

  it("mewajibkan bukti transfer UUID pada createPayment", () => {
    const missingProof = AgentPaymentValidation.BODY.createPayment.safeParse({
      amount: "5000000",
      paidAt: "2026-12-10",
    });
    expect(missingProof.success).toBe(false);

    const emptyProofId = AgentPaymentValidation.BODY.createPayment.safeParse({
      amount: "5000000",
      paidAt: "2026-12-10",
      proof: { storedFileId: "" },
    });
    expect(emptyProofId.success).toBe(false);
  });
});

describe("CR-05 — Service & HTTP /api/v1/office/hr/freelancers (PayeeType.FREELANCE)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("membuat Freelancer tanpa phone, memfilter list & detail khusus FREELANCE, dan menolak invalid phone 422 via HTTP", async () => {
    const createSpy = vi.spyOn(AgentPaymentRepository, "createAgentWithContract").mockResolvedValue(makeFreelancer());
    const created = await invokeApp<{ message: string; data: { phone: string | null; remaining: string } }>(app, {
      method: "POST",
      path: "/api/v1/office/hr/freelancers",
      headers: authHeader(Role.OWNER),
      body: { name: "Budi Drafter 3D", contractAmount: "15000000" },
    });
    expect(created.status).toBe(201);
    expect(created.body.message).toContain("Freelance");
    expect(created.body.data.phone).toBeNull();
    expect(created.body.data.remaining).toBe("15000000");
    expect(createSpy).toHaveBeenCalledWith({
      name: "Budi Drafter 3D",
      phone: null,
      contractAmount: 15000000n,
      createdById: "owner-1",
      payeeType: PayeeType.FREELANCE,
    });

    const badPhone = await invokeApp(app, {
      method: "POST",
      path: "/api/v1/office/hr/freelancers",
      headers: authHeader(Role.OWNER),
      body: { name: "Salah HP", phone: "abc", contractAmount: "15000000" },
    });
    expect(badPhone.status).toBe(422);

    const listSpy = vi.spyOn(AgentPaymentRepository, "findAgentsPaginated").mockResolvedValue({
      items: [makeFreelancer()],
      totalItems: 1,
      summary: {
        totalAgents: 1,
        totalContractAmount: "15000000",
        totalPaidAmount: "0",
        totalRemainingAmount: "15000000",
        unpaidCount: 1,
        partiallyPaidCount: 0,
        paidCount: 0,
      },
    });
    const listRes = await invokeApp<{ message: string; data: Array<{ id: string }> }>(app, {
      method: "GET",
      path: "/api/v1/office/hr/freelancers",
      headers: authHeader(Role.OWNER),
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.message).toContain("Freelance");
    expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ payeeType: PayeeType.FREELANCE }));

    // Isolasi dari AGENT: jika detail FREELANCE tidak ditemukan -> 404 pesan Freelance
    const detailSpy = vi.spyOn(AgentPaymentRepository, "findAgentDetailById").mockResolvedValue(null);
    const notFoundRes = await invokeApp<{ error: { message: string } }>(app, {
      method: "GET",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}`,
      headers: authHeader(Role.OWNER),
    });
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.message).toBe("Data Freelance tidak ditemukan.");
    expect(detailSpy).toHaveBeenCalledWith(FREELANCER_ID, PayeeType.FREELANCE);
  });

  it("mencatat cicilan Freelance dengan bukti wajib, idempotency, anti-overpay, dan void-only (tanpa PATCH/PUT)", async () => {
    // Bukti kosong -> 422
    const noProofRes = await invokeApp(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/payments`,
      headers: { ...authHeader(Role.OWNER), "Idempotency-Key": IDEMP_KEY },
      body: { amount: "5000000", paidAt: "2026-12-10", proof: { storedFileId: "" } },
    });
    expect(noProofRes.status).toBe(422);

    vi.spyOn(AgentPaymentRepository, "findAgentDetailById").mockResolvedValue(makeFreelancer());
    const attachSpy = vi.spyOn(StoredFileService, "assertAttachable").mockResolvedValue();
    vi.spyOn(AgentPaymentTxRepository, "findIdempotentPayment").mockResolvedValueOnce(null);
    const createTxSpy = vi.spyOn(AgentPaymentTxRepository, "createPaymentAtomic").mockImplementation(async (input) => ({
      requestHash: input.requestHash,
      result: {
        payment: makePaymentItem(),
        contract: {
          contractId: CONTRACT_ID,
          contractAmount: "15000000",
          totalPaid: "5000000",
          remaining: "10000000",
          contractStatus: "PARTIALLY_PAID",
          activePaymentCount: 1,
          totalPaymentCount: 1,
          isContractLocked: true,
        },
      },
    }));

    const paid = await invokeApp<{ data: { contract: { remaining: string; contractStatus: string } } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/payments`,
      headers: { ...authHeader(Role.OWNER), "Idempotency-Key": IDEMP_KEY },
      body: { amount: "5000000", paidAt: "2026-12-10", note: "Termin 1 Freelance", proof: { storedFileId: PROOF_ID } },
    });
    expect(paid.status).toBe(201);
    expect(paid.body.data.contract.remaining).toBe("10000000");
    expect(attachSpy).toHaveBeenCalledWith(expect.objectContaining({ storedFileId: PROOF_ID, targetId: FREELANCER_ID }));
    expect(createTxSpy).toHaveBeenCalledWith(expect.objectContaining({ payeeType: PayeeType.FREELANCE }));

    // Idempotency key conflict -> 409 IDEMPOTENCY_KEY_REUSED
    vi.spyOn(AgentPaymentTxRepository, "findIdempotentPayment").mockResolvedValueOnce({
      requestHash: "mismatch-hash",
      result: { payment: makePaymentItem(), contract: makeFreelancer() },
    });
    const reused = await invokeApp<{ error: { code: string } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/payments`,
      headers: { ...authHeader(Role.OWNER), "Idempotency-Key": IDEMP_KEY },
      body: { amount: "6000000", paidAt: "2026-12-10", proof: { storedFileId: PROOF_ID } },
    });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");

    // Overpay -> 409 CONTRACT_AMOUNT_EXCEEDED
    vi.spyOn(AgentPaymentTxRepository, "findIdempotentPayment").mockResolvedValueOnce(null);
    vi.spyOn(AgentPaymentTxRepository, "createPaymentAtomic").mockRejectedValueOnce(
      new ResponseError("CONTRACT_AMOUNT_EXCEEDED"),
    );
    const overpay = await invokeApp<{ error: { code: string } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/payments`,
      headers: { ...authHeader(Role.OWNER), "Idempotency-Key": "77777777-7777-4777-8777-777777777777" },
      body: { amount: "20000000", paidAt: "2026-12-10", proof: { storedFileId: PROOF_ID } },
    });
    expect(overpay.status).toBe(409);
    expect(overpay.body.error.code).toBe("CONTRACT_AMOUNT_EXCEEDED");

    // Batal pembayaran -> 200 & meneruskan PayeeType.FREELANCE
    const cancelSpy = vi.spyOn(AgentPaymentTxRepository, "cancelPaymentAtomic").mockResolvedValueOnce({
      payment: makePaymentItem(AgentPaymentEntryStatus.CANCELLED),
      contract: makeFreelancer({ isContractLocked: true }),
    });
    const cancelled = await invokeApp<{ data: { payment: { status: string } } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/payments/${PAYMENT_ID}/cancel`,
      headers: authHeader(Role.OWNER),
      body: { reason: "Salah rekening tujuan" },
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.payment.status).toBe("CANCELLED");
    expect(cancelSpy).toHaveBeenCalledWith(expect.objectContaining({ payeeType: PayeeType.FREELANCE }));

    // Void-only: tidak ada PATCH atau PUT pembayaran
    const [patchPay, putPay] = await Promise.all([
      invokeApp(app, {
        method: "PATCH",
        path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/payments/${PAYMENT_ID}`,
        headers: authHeader(Role.OWNER),
        body: { amount: "4000000" },
      }),
      invokeApp(app, {
        method: "PUT",
        path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/payments/${PAYMENT_ID}`,
        headers: authHeader(Role.OWNER),
        body: { amount: "4000000" },
      }),
    ]);
    expect(patchPay.status).toBe(404);
    expect(putPay.status).toBe(404);
  });

  it("mendukung CRUD catatan pribadi Owner pada Freelance dan menolak ADMIN 403 di HTTP maupun Service", async () => {
    const [adminList, adminCreate, adminNotes] = await Promise.all([
      invokeApp(app, { method: "GET", path: "/api/v1/office/hr/freelancers", headers: authHeader(Role.ADMIN, "admin-1") }),
      invokeApp(app, {
        method: "POST",
        path: "/api/v1/office/hr/freelancers",
        headers: authHeader(Role.ADMIN, "admin-1"),
        body: { name: "Ditolak", contractAmount: "1000000" },
      }),
      invokeApp(app, {
        method: "GET",
        path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/notes`,
        headers: authHeader(Role.ADMIN, "admin-1"),
      }),
    ]);
    expect(adminList.status).toBe(403);
    expect(adminCreate.status).toBe(403);
    expect(adminNotes.status).toBe(403);

    await expect(
      AgentPaymentService.listAgents(
        makeActor(Role.ADMIN, "admin-1"),
        { page: 1, pageSize: 20, search: undefined, sortBy: "createdAt", sortOrder: "desc" },
        PayeeType.FREELANCE,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    await expect(
      AgentPaymentTxService.cancelPayment(
        makeActor(Role.ADMIN, "admin-1"),
        FREELANCER_ID,
        PAYMENT_ID,
        { reason: "Ditolak admin" },
        PayeeType.FREELANCE,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

    // Owner Notes CRUD pada Freelance
    const noteRow = {
      id: NOTE_ID,
      payeeId: FREELANCER_ID,
      ownerId: "owner-1",
      content: "Kualitas render bagus",
      createdAt: new Date(nowIso),
      updatedAt: new Date(nowIso),
    };
    const detailSpy = vi.spyOn(AgentPaymentRepository, "findAgentDetailById").mockResolvedValue(makeFreelancer());
    vi.spyOn(AgentOwnerNoteRepository, "findPaginated").mockResolvedValue([[noteRow], 1]);
    vi.spyOn(AgentOwnerNoteRepository, "create").mockResolvedValue(noteRow);
    vi.spyOn(AgentOwnerNoteRepository, "updateOwned").mockResolvedValue({ ...noteRow, content: "Revisi cepat" });
    vi.spyOn(AgentOwnerNoteRepository, "deleteOwned").mockResolvedValue(true);

    const listNotes = await invokeApp<{ data: Array<{ content: string }> }>(app, {
      method: "GET",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/notes`,
      headers: authHeader(Role.OWNER),
    });
    expect(listNotes.status).toBe(200);
    expect(listNotes.body.data[0]?.content).toBe("Kualitas render bagus");

    const createNote = await invokeApp<{ data: { id: string } }>(app, {
      method: "POST",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/notes`,
      headers: authHeader(Role.OWNER),
      body: { content: "Kualitas render bagus" },
    });
    expect(createNote.status).toBe(201);

    const updateNote = await invokeApp<{ data: { content: string } }>(app, {
      method: "PATCH",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/notes/${NOTE_ID}`,
      headers: authHeader(Role.OWNER),
      body: { content: "Revisi cepat" },
    });
    expect(updateNote.status).toBe(200);
    expect(updateNote.body.data.content).toBe("Revisi cepat");

    const deleteNote = await invokeApp<{ data: { deleted: boolean } }>(app, {
      method: "DELETE",
      path: `/api/v1/office/hr/freelancers/${FREELANCER_ID}/notes/${NOTE_ID}`,
      headers: authHeader(Role.OWNER),
    });
    expect(deleteNote.status).toBe(200);
    expect(deleteNote.body.data.deleted).toBe(true);
    expect(detailSpy).toHaveBeenCalledWith(FREELANCER_ID, PayeeType.FREELANCE);
  });

  it("menggabungkan kontrak FREELANCE aktif dan legacy payment_records pada SQL Dashboard Overview", () => {
    const { payJoin } = buildOwnerOverviewSql(true, new Date(nowIso), new Date("2026-12-10T00:00:00.000Z"));
    const sqlText = payJoin.strings.join("?");
    expect(sqlText).toContain("FROM payment_records pr");
    expect(sqlText).toContain("WHERE ep.type = 'FREELANCE' AND pr.status = 'UNPAID'");
    expect(sqlText).toContain("FROM agent_contracts ac");
    expect(sqlText).toContain("WHERE ep.type = 'FREELANCE'");
    expect(sqlText).toContain("WHERE ep.type = 'AGENT'");
    expect(sqlText).toContain("fl.freelance_unpaid_count + flc.freelance_unpaid_count");
    expect(sqlText).toContain("fl.freelance_unpaid_amount + flc.freelance_remaining_amount + ag.agent_remaining_amount");
  });
});
