import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { AgentPaymentController } from "./agent-payment.controller.js";

/** Router Pembayaran Agent khusus OWNER (/api/v1/office/hr/agents). */
export const agentPaymentRouter = Router();

agentPaymentRouter.use(AuthMiddleware.authenticate);
agentPaymentRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER));

agentPaymentRouter.get("/", AgentPaymentController.listAgents);
agentPaymentRouter.post("/", AgentPaymentController.createAgent);
agentPaymentRouter.get("/:agentId", AgentPaymentController.getAgentById);
agentPaymentRouter.patch("/:agentId", AgentPaymentController.updateAgent);

agentPaymentRouter.get("/:agentId/payments", AgentPaymentController.listPayments);
agentPaymentRouter.post("/:agentId/payments", AgentPaymentController.createPayment);
agentPaymentRouter.post("/:agentId/payments/:paymentId/cancel", AgentPaymentController.cancelPayment);

agentPaymentRouter.get("/:agentId/notes", AgentPaymentController.listOwnerNotes);
agentPaymentRouter.post("/:agentId/notes", AgentPaymentController.createOwnerNote);
agentPaymentRouter.patch("/:agentId/notes/:noteId", AgentPaymentController.updateOwnerNote);
agentPaymentRouter.delete("/:agentId/notes/:noteId", AgentPaymentController.deleteOwnerNote);
