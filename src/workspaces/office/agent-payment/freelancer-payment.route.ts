import { PayeeType, Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { createContractPaymentHandlers } from "./agent-payment.controller.js";

/** Router Pembayaran Freelance berbasis kontrak khusus OWNER (/api/v1/office/hr/freelancers). */
export const freelancerPaymentRouter = Router();
const handlers = createContractPaymentHandlers(PayeeType.FREELANCE);

freelancerPaymentRouter.use(AuthMiddleware.authenticate);
freelancerPaymentRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER));

freelancerPaymentRouter.get("/", handlers.listAgents);
freelancerPaymentRouter.post("/", handlers.createAgent);
freelancerPaymentRouter.get("/:agentId", handlers.getAgentById);
freelancerPaymentRouter.patch("/:agentId", handlers.updateAgent);

freelancerPaymentRouter.get("/:agentId/payments", handlers.listPayments);
freelancerPaymentRouter.post("/:agentId/payments", handlers.createPayment);
freelancerPaymentRouter.post("/:agentId/payments/:paymentId/cancel", handlers.cancelPayment);

freelancerPaymentRouter.get("/:agentId/notes", handlers.listOwnerNotes);
freelancerPaymentRouter.post("/:agentId/notes", handlers.createOwnerNote);
freelancerPaymentRouter.patch("/:agentId/notes/:noteId", handlers.updateOwnerNote);
freelancerPaymentRouter.delete("/:agentId/notes/:noteId", handlers.deleteOwnerNote);
