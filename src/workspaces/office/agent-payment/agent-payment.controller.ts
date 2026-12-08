import type { Request, Response } from "express";
import { ResponseHelper } from "../../../core/http/response.helper.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { validate } from "../../../core/http/validate.js";
import { AGENT_PAYMENT_MESSAGES } from "./agent-payment.helper.js";
import { AgentPaymentService } from "./agent-payment.service.js";
import { AgentPaymentTxService } from "./agent-payment-tx.service.js";
import { AgentPaymentValidation } from "./agent-payment.validation.js";

export class AgentPaymentController {
  static async listAgents(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const query = validate(AgentPaymentValidation.QUERY.listAgents, req.query);
    const { items, meta, summary } = await AgentPaymentService.listAgents(req.user, query);
    ResponseHelper.paginated(res, AGENT_PAYMENT_MESSAGES.AGENTS_FETCHED, items, meta, { summary });
  }

  static async getAgentById(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
    const agent = await AgentPaymentService.getAgentById(req.user, agentId);
    ResponseHelper.ok(res, AGENT_PAYMENT_MESSAGES.AGENT_FETCHED, agent);
  }

  static async createAgent(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const body = validate(AgentPaymentValidation.BODY.createAgent, req.body);
    const agent = await AgentPaymentService.createAgent(req.user, body);
    ResponseHelper.created(res, AGENT_PAYMENT_MESSAGES.AGENT_CREATED, agent);
  }

  static async updateAgent(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
    const body = validate(AgentPaymentValidation.BODY.updateAgent, req.body);
    const agent = await AgentPaymentService.updateAgent(req.user, agentId, body);
    ResponseHelper.ok(res, AGENT_PAYMENT_MESSAGES.AGENT_UPDATED, agent);
  }

  static async listPayments(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
    const query = validate(AgentPaymentValidation.QUERY.listPayments, req.query);
    const { items, meta } = await AgentPaymentTxService.listPayments(req.user, agentId, query);
    ResponseHelper.paginated(res, AGENT_PAYMENT_MESSAGES.PAYMENTS_FETCHED, items, meta);
  }

  static async createPayment(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
    const body = validate(AgentPaymentValidation.BODY.createPayment, req.body);
    const idempotencyKey = validate(
      AgentPaymentValidation.HEADER.idempotencyKey,
      req.header("Idempotency-Key"),
    );
    const result = await AgentPaymentTxService.createPayment(req.user, agentId, body, idempotencyKey);
    ResponseHelper.created(res, AGENT_PAYMENT_MESSAGES.PAYMENT_CREATED, result);
  }

  static async voidPayment(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId, paymentId } = validate(AgentPaymentValidation.PARAMS.paymentId, req.params);
    const body = validate(AgentPaymentValidation.BODY.voidPayment, req.body);
    const result = await AgentPaymentTxService.voidPayment(req.user, agentId, paymentId, body);
    ResponseHelper.ok(res, AGENT_PAYMENT_MESSAGES.PAYMENT_VOIDED, result);
  }

  static async listOwnerNotes(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
    const query = validate(AgentPaymentValidation.QUERY.listNotes, req.query);
    const { items, meta } = await AgentPaymentService.listOwnerNotes(req.user, agentId, query);
    ResponseHelper.paginated(res, AGENT_PAYMENT_MESSAGES.NOTES_FETCHED, items, meta);
  }

  static async createOwnerNote(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId } = validate(AgentPaymentValidation.PARAMS.agentId, req.params);
    const body = validate(AgentPaymentValidation.BODY.upsertNote, req.body);
    const note = await AgentPaymentService.createOwnerNote(req.user, agentId, body);
    ResponseHelper.created(res, AGENT_PAYMENT_MESSAGES.NOTE_CREATED, note);
  }

  static async updateOwnerNote(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId, noteId } = validate(AgentPaymentValidation.PARAMS.noteId, req.params);
    const body = validate(AgentPaymentValidation.BODY.upsertNote, req.body);
    const note = await AgentPaymentService.updateOwnerNote(req.user, agentId, noteId, body);
    ResponseHelper.ok(res, AGENT_PAYMENT_MESSAGES.NOTE_UPDATED, note);
  }

  static async deleteOwnerNote(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { agentId, noteId } = validate(AgentPaymentValidation.PARAMS.noteId, req.params);
    await AgentPaymentService.deleteOwnerNote(req.user, agentId, noteId);
    ResponseHelper.ok(res, AGENT_PAYMENT_MESSAGES.NOTE_DELETED, { deleted: true });
  }
}
