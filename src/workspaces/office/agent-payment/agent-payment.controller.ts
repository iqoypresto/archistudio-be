import { PayeeType } from "@prisma/client";
import type { Request, Response } from "express";
import { ResponseHelper } from "../../../core/http/response.helper.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { validate } from "../../../core/http/validate.js";
import { getPaymentMessages } from "./agent-payment.helper.js";
import { AgentPaymentService } from "./agent-payment.service.js";
import { AgentPaymentTxService } from "./agent-payment-tx.service.js";
import type { CreateContractPayeeDTO, UpdateContractPayeeDTO } from "./agent-payment.type.js";
import { AgentPaymentValidation } from "./agent-payment.validation.js";

/** Factory handler HTTP untuk modul pembayaran kontrak khusus OWNER (AGENT & FREELANCE). */
export function createContractPaymentHandlers(payeeType: PayeeType) {
  const messages = getPaymentMessages(payeeType);

  return {
    async listAgents(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const query = validate(AgentPaymentValidation.QUERY.listAgents, req.query);
      const { items, meta, summary } = await AgentPaymentService.listAgents(req.user, query, payeeType);
      ResponseHelper.paginated(res, messages.AGENTS_FETCHED, items, meta, { summary });
    },

    async getAgentById(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
      const agent = await AgentPaymentService.getAgentById(req.user, agentId, payeeType);
      ResponseHelper.ok(res, messages.AGENT_FETCHED, agent);
    },

    async createAgent(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const body: CreateContractPayeeDTO =
        payeeType === PayeeType.FREELANCE
          ? validate(AgentPaymentValidation.BODY.createFreelancer, req.body)
          : validate(AgentPaymentValidation.BODY.createAgent, req.body);
      const agent = await AgentPaymentService.createAgent(req.user, body, payeeType);
      ResponseHelper.created(res, messages.AGENT_CREATED, agent);
    },

    async updateAgent(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
      const body: UpdateContractPayeeDTO =
        payeeType === PayeeType.FREELANCE
          ? validate(AgentPaymentValidation.BODY.updateFreelancer, req.body)
          : validate(AgentPaymentValidation.BODY.updateAgent, req.body);
      const agent = await AgentPaymentService.updateAgent(req.user, agentId, body, payeeType);
      ResponseHelper.ok(res, messages.AGENT_UPDATED, agent);
    },

    async listPayments(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
      const query = validate(AgentPaymentValidation.QUERY.listPayments, req.query);
      const { items, meta } = await AgentPaymentTxService.listPayments(req.user, agentId, query, payeeType);
      ResponseHelper.paginated(res, messages.PAYMENTS_FETCHED, items, meta);
    },

    async createPayment(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
      const body = validate(AgentPaymentValidation.BODY.createPayment, req.body);
      const idempotencyKey = validate(
        AgentPaymentValidation.HEADER.idempotencyKey,
        req.header("Idempotency-Key"),
      );
      const result = await AgentPaymentTxService.createPayment(req.user, agentId, body, idempotencyKey, payeeType);
      ResponseHelper.created(res, messages.PAYMENT_CREATED, result);
    },

    async cancelPayment(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId, paymentId } = validate(AgentPaymentValidation.PARAMS.paymentId, req.params);
      const body = validate(AgentPaymentValidation.BODY.cancelPayment, req.body);
      const result = await AgentPaymentTxService.cancelPayment(req.user, agentId, paymentId, body, payeeType);
      ResponseHelper.ok(res, messages.PAYMENT_CANCELLED, result);
    },

    async listOwnerNotes(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
      const query = validate(AgentPaymentValidation.QUERY.listNotes, req.query);
      const { items, meta } = await AgentPaymentService.listOwnerNotes(req.user, agentId, query, payeeType);
      ResponseHelper.paginated(res, messages.NOTES_FETCHED, items, meta);
    },

    async createOwnerNote(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
      const body = validate(AgentPaymentValidation.BODY.upsertNote, req.body);
      const note = await AgentPaymentService.createOwnerNote(req.user, agentId, body, payeeType);
      ResponseHelper.created(res, messages.NOTE_CREATED, note);
    },

    async updateOwnerNote(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId, noteId } = validate(AgentPaymentValidation.PARAMS.noteId, req.params);
      const body = validate(AgentPaymentValidation.BODY.upsertNote, req.body);
      const note = await AgentPaymentService.updateOwnerNote(req.user, agentId, noteId, body, payeeType);
      ResponseHelper.ok(res, messages.NOTE_UPDATED, note);
    },

    async deleteOwnerNote(req: Request, res: Response): Promise<void> {
      if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
      const { agentId, noteId } = validate(AgentPaymentValidation.PARAMS.noteId, req.params);
      await AgentPaymentService.deleteOwnerNote(req.user, agentId, noteId, payeeType);
      ResponseHelper.ok(res, messages.NOTE_DELETED, { deleted: true });
    },
  };
}

const agentHandlers = createContractPaymentHandlers(PayeeType.AGENT);

export class AgentPaymentController {
  static readonly listAgents = agentHandlers.listAgents;
  static readonly getAgentById = agentHandlers.getAgentById;
  static readonly createAgent = agentHandlers.createAgent;
  static readonly updateAgent = agentHandlers.updateAgent;
  static readonly listPayments = agentHandlers.listPayments;
  static readonly createPayment = agentHandlers.createPayment;
  static readonly cancelPayment = agentHandlers.cancelPayment;
  static readonly listOwnerNotes = agentHandlers.listOwnerNotes;
  static readonly createOwnerNote = agentHandlers.createOwnerNote;
  static readonly updateOwnerNote = agentHandlers.updateOwnerNote;
  static readonly deleteOwnerNote = agentHandlers.deleteOwnerNote;
}
