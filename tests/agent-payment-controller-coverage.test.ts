import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PayeeType, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { AgentPaymentService } from "../src/workspaces/office/agent-payment/agent-payment.service.js";
import { AgentPaymentTxService } from "../src/workspaces/office/agent-payment/agent-payment-tx.service.js";
import { AgentPaymentController, createContractPaymentHandlers } from "../src/workspaces/office/agent-payment/agent-payment.controller.js";

const actor: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const agentId = "8a33ed2e-9f4a-4cf0-ae75-20d47b57ed5d";
const paymentId = "45b8dc8e-0d28-4141-b8b0-c835be68d2b9";
const noteId = "f982bf15-5a31-45e4-a7bc-58a5b609bb4b";
const fileId = "ef4e248d-a8f9-419e-9d0a-aea57379c199";
const key = "ec0b6a22-bc5b-4685-a572-6b6e38f6ef31";
const res = {} as Response;
function request(input: { user?: AuthenticatedUser; params?: Record<string, string>; query?: Record<string, string>; body?: unknown }): Request {
  return {
    user: input.user,
    params: input.params ?? {},
    query: input.query ?? {},
    body: input.body,
    header: vi.fn((name: string) => name.toLowerCase() === "idempotency-key" ? key : undefined),
  } as unknown as Request;
}

afterEach(() => vi.restoreAllMocks());

describe("AgentPaymentController", () => {
  it("requires authentication for every agent, payment, and owner-note endpoint", async () => {
    for (const handler of [
      AgentPaymentController.listAgents, AgentPaymentController.getAgentById, AgentPaymentController.createAgent,
      AgentPaymentController.updateAgent, AgentPaymentController.listPayments, AgentPaymentController.createPayment,
      AgentPaymentController.cancelPayment, AgentPaymentController.listOwnerNotes, AgentPaymentController.createOwnerNote,
      AgentPaymentController.updateOwnerNote, AgentPaymentController.deleteOwnerNote,
    ]) {
      await expect(handler(request({}), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    }
  });

  it("validates and forwards all Agent endpoints with their response shapes", async () => {
    const listAgents = vi.spyOn(AgentPaymentService, "listAgents").mockResolvedValue({ items: [], meta: {}, summary: {} } as never);
    const getAgent = vi.spyOn(AgentPaymentService, "getAgentById").mockResolvedValue({ id: agentId } as never);
    const createAgent = vi.spyOn(AgentPaymentService, "createAgent").mockResolvedValue({ id: agentId } as never);
    const updateAgent = vi.spyOn(AgentPaymentService, "updateAgent").mockResolvedValue({ id: agentId } as never);
    const listPayments = vi.spyOn(AgentPaymentTxService, "listPayments").mockResolvedValue({ items: [], meta: {} } as never);
    const createPayment = vi.spyOn(AgentPaymentTxService, "createPayment").mockResolvedValue({ id: paymentId } as never);
    const cancelPayment = vi.spyOn(AgentPaymentTxService, "cancelPayment").mockResolvedValue({ id: paymentId } as never);
    const listNotes = vi.spyOn(AgentPaymentService, "listOwnerNotes").mockResolvedValue({ items: [], meta: {} } as never);
    const createNote = vi.spyOn(AgentPaymentService, "createOwnerNote").mockResolvedValue({ id: noteId } as never);
    const updateNote = vi.spyOn(AgentPaymentService, "updateOwnerNote").mockResolvedValue({ id: noteId } as never);
    const deleteNote = vi.spyOn(AgentPaymentService, "deleteOwnerNote").mockResolvedValue(undefined as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(undefined as never);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(undefined as never);
    const paginated = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(undefined as never);

    await AgentPaymentController.listAgents(request({ user: actor, query: { status: "PAID" } }), res);
    await AgentPaymentController.getAgentById(request({ user: actor, params: { agentId } }), res);
    await AgentPaymentController.createAgent(request({ user: actor, body: { name: "Agent", phone: "+62812345678", contractAmount: "100000" } }), res);
    await AgentPaymentController.updateAgent(request({ user: actor, params: { agentId }, body: { name: "Updated" } }), res);
    await AgentPaymentController.listPayments(request({ user: actor, params: { agentId }, query: { includeCancelled: "true" } }), res);
    await AgentPaymentController.createPayment(request({ user: actor, params: { agentId }, body: {
      amount: "25000", paidAt: "2026-12-22", note: "Transfer", proof: { storedFileId: fileId },
    } }), res);
    await AgentPaymentController.cancelPayment(request({ user: actor, params: { agentId, paymentId }, body: { reason: "Duplicate transfer" } }), res);
    await AgentPaymentController.listOwnerNotes(request({ user: actor, params: { agentId } }), res);
    await AgentPaymentController.createOwnerNote(request({ user: actor, params: { agentId }, body: { content: "Follow up" } }), res);
    await AgentPaymentController.updateOwnerNote(request({ user: actor, params: { agentId, noteId }, body: { content: "Updated note" } }), res);
    await AgentPaymentController.deleteOwnerNote(request({ user: actor, params: { agentId, noteId } }), res);

    expect(listAgents).toHaveBeenCalledWith(actor, expect.objectContaining({ status: "PAID" }), PayeeType.AGENT);
    expect(getAgent).toHaveBeenCalledWith(actor, agentId, PayeeType.AGENT);
    expect(createAgent).toHaveBeenCalledWith(actor, expect.objectContaining({ name: "Agent", contractAmount: 100000n }), PayeeType.AGENT);
    expect(updateAgent).toHaveBeenCalledWith(actor, agentId, { name: "Updated" }, PayeeType.AGENT);
    expect(listPayments).toHaveBeenCalledWith(actor, agentId, expect.objectContaining({ includeCancelled: true }), PayeeType.AGENT);
    expect(createPayment).toHaveBeenCalledWith(actor, agentId, expect.objectContaining({ amount: 25000n }), key, PayeeType.AGENT);
    expect(cancelPayment).toHaveBeenCalledWith(actor, agentId, paymentId, { reason: "Duplicate transfer" }, PayeeType.AGENT);
    expect(listNotes).toHaveBeenCalledWith(actor, agentId, expect.anything(), PayeeType.AGENT);
    expect(createNote).toHaveBeenCalledWith(actor, agentId, { content: "Follow up" }, PayeeType.AGENT);
    expect(updateNote).toHaveBeenCalledWith(actor, agentId, noteId, { content: "Updated note" }, PayeeType.AGENT);
    expect(deleteNote).toHaveBeenCalledWith(actor, agentId, noteId, PayeeType.AGENT);
    expect(ok).toHaveBeenCalledTimes(5);
    expect(created).toHaveBeenCalledTimes(3);
    expect(paginated).toHaveBeenCalledTimes(3);
  });

  it("uses freelancer request schemas for nullable phone fields", async () => {
    const create = vi.spyOn(AgentPaymentService, "createAgent").mockResolvedValue({ id: agentId } as never);
    const update = vi.spyOn(AgentPaymentService, "updateAgent").mockResolvedValue({ id: agentId } as never);
    vi.spyOn(ResponseHelper, "created").mockReturnValue(undefined as never);
    vi.spyOn(ResponseHelper, "ok").mockReturnValue(undefined as never);
    const handlers = createContractPaymentHandlers(PayeeType.FREELANCE);

    await handlers.createAgent(request({ user: actor, body: { name: "Freelancer", contractAmount: "9000" } }), res);
    await handlers.updateAgent(request({ user: actor, params: { agentId }, body: { phone: null } }), res);

    expect(create).toHaveBeenCalledWith(actor, { name: "Freelancer", phone: null, contractAmount: 9000n }, PayeeType.FREELANCE);
    expect(update).toHaveBeenCalledWith(actor, agentId, { phone: null }, PayeeType.FREELANCE);
  });
});
