import type { AgentPaymentEntryStatus } from "@prisma/client";
import type { z } from "zod";
import type { AgentPaymentValidation } from "./agent-payment.validation.js";

export type AgentContractStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID";

export type ListAgentsQuery = z.infer<typeof AgentPaymentValidation.QUERY.listAgents>;
export type ListAgentPaymentsQuery = z.infer<typeof AgentPaymentValidation.QUERY.listPayments>;
export type ListAgentNotesQuery = z.infer<typeof AgentPaymentValidation.QUERY.listNotes>;
export type CreateAgentDTO = z.infer<typeof AgentPaymentValidation.BODY.createAgent>;
export type UpdateAgentDTO = z.infer<typeof AgentPaymentValidation.BODY.updateAgent>;
export type CreateFreelancerDTO = z.infer<typeof AgentPaymentValidation.BODY.createFreelancer>;
export type UpdateFreelancerDTO = z.infer<typeof AgentPaymentValidation.BODY.updateFreelancer>;
export type CreateContractPayeeDTO = { name: string; phone: string | null; contractAmount: bigint };
export type UpdateContractPayeeDTO = { name?: string; phone?: string | null; contractAmount?: bigint };
export type CreateAgentPaymentDTO = z.infer<typeof AgentPaymentValidation.BODY.createPayment>;
export type CancelAgentPaymentDTO = z.infer<typeof AgentPaymentValidation.BODY.cancelPayment>;
export type UpsertAgentNoteDTO = z.infer<typeof AgentPaymentValidation.BODY.upsertNote>;

export interface AgentContractSummaryFields {
  contractId: string;
  contractAmount: string;
  totalPaid: string;
  remaining: string;
  contractStatus: AgentContractStatus;
  activePaymentCount: number;
  totalPaymentCount: number;
  isContractLocked: boolean;
}

export interface AgentListItem extends AgentContractSummaryFields {
  id: string;
  name: string;
  phone: string | null;
  latestPaidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentGlobalSummary {
  totalAgents: number;
  totalContractAmount: string;
  totalPaidAmount: string;
  totalRemainingAmount: string;
  unpaidCount: number;
  partiallyPaidCount: number;
  paidCount: number;
}

export interface AgentPaymentItem {
  id: string;
  agentId: string;
  contractId: string;
  amount: string;
  paidAt: string;
  note: string | null;
  status: AgentPaymentEntryStatus;
  cancelReason: string | null;
  cancelledAt: string | null;
  cancelledById: string | null;
  proofStoredFileId: string;
  proofFileName: string | null;
  proofMimeType: string | null;
  proofSizeBytes: number | null;
  proofContentPath: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentPaymentMutationResult {
  payment: AgentPaymentItem;
  contract: AgentContractSummaryFields;
}

export interface AgentOwnerNoteItem {
  id: string;
  agentId: string;
  ownerId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}
