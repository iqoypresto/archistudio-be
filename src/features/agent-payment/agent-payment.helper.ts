import { createHash } from "node:crypto";
import { Prisma, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../../types/express.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import type {
  AgentContractStatus,
  AgentContractSummaryFields,
  AgentOwnerNoteItem,
  AgentPaymentItem,
  CreateAgentPaymentDTO,
} from "./agent-payment.type.js";

export const AGENT_PAYMENT_MESSAGES = {
  AGENTS_FETCHED: "Daftar pembayaran Agent berhasil diambil.",
  AGENT_FETCHED: "Detail Agent berhasil diambil.",
  AGENT_CREATED: "Data Agent dan kontrak berhasil ditambahkan.",
  AGENT_UPDATED: "Data Agent berhasil diperbarui.",
  PAYMENTS_FETCHED: "Riwayat cicilan Agent berhasil diambil.",
  PAYMENT_CREATED: "Pembayaran cicilan Agent berhasil dicatat.",
  PAYMENT_VOIDED: "Transaksi pembayaran Agent berhasil dibatalkan.",
  NOTES_FETCHED: "Catatan pribadi Owner berhasil diambil.",
  NOTE_CREATED: "Catatan pribadi berhasil ditambahkan.",
  NOTE_UPDATED: "Catatan pribadi berhasil diperbarui.",
  NOTE_DELETED: "Catatan pribadi berhasil dihapus.",
} as const;

export const agentPaymentSelect = Prisma.validator<Prisma.AgentPaymentSelect>()({
  id: true,
  contractId: true,
  amount: true,
  paidAt: true,
  note: true,
  status: true,
  voidReason: true,
  voidedAt: true,
  voidedById: true,
  proofStoredFileId: true,
  proofFile: { select: { fileName: true, mimeType: true, sizeBytes: true } },
  createdById: true,
  createdAt: true,
  updatedAt: true,
  contract: { select: { payeeId: true } },
});

export type RawAgentPaymentRecord = Prisma.AgentPaymentGetPayload<{
  select: typeof agentPaymentSelect;
}>;

export function assertOwnerOnlyAccess(actor: AuthenticatedUser): void {
  if (actor.role !== Role.OWNER) {
    throw new ResponseError("FORBIDDEN", "Modul Pembayaran Agent hanya dapat diakses oleh Owner.");
  }
}

export function computeContractStatus(contractAmount: bigint, totalPaid: bigint): AgentContractStatus {
  if (totalPaid <= 0n) return "UNPAID";
  if (totalPaid >= contractAmount) return "PAID";
  return "PARTIALLY_PAID";
}

export function buildContractSummaryFields(input: {
  contractId: string;
  contractAmount: bigint;
  totalPaid: bigint;
  activePaymentCount: number;
  totalPaymentCount: number;
}): AgentContractSummaryFields {
  const remaining = input.contractAmount > input.totalPaid ? input.contractAmount - input.totalPaid : 0n;
  return {
    contractId: input.contractId,
    contractAmount: input.contractAmount.toString(),
    totalPaid: input.totalPaid.toString(),
    remaining: remaining.toString(),
    contractStatus: computeContractStatus(input.contractAmount, input.totalPaid),
    activePaymentCount: input.activePaymentCount,
    totalPaymentCount: input.totalPaymentCount,
    isContractLocked: input.totalPaymentCount > 0,
  };
}

export function formatAgentPaymentItem(raw: RawAgentPaymentRecord): AgentPaymentItem {
  return {
    id: raw.id,
    agentId: raw.contract.payeeId,
    contractId: raw.contractId,
    amount: raw.amount.toString(),
    paidAt: raw.paidAt.toISOString().slice(0, 10),
    note: raw.note,
    status: raw.status,
    voidReason: raw.voidReason,
    voidedAt: raw.voidedAt ? raw.voidedAt.toISOString() : null,
    voidedById: raw.voidedById,
    proofStoredFileId: raw.proofStoredFileId,
    proofFileName: raw.proofFile?.fileName ?? null,
    proofMimeType: raw.proofFile?.mimeType ?? null,
    proofSizeBytes: raw.proofFile?.sizeBytes ?? null,
    proofContentPath: `/files/${raw.proofStoredFileId}/content`,
    createdById: raw.createdById,
    createdAt: raw.createdAt.toISOString(),
    updatedAt: raw.updatedAt.toISOString(),
  };
}

export function formatAgentOwnerNote(row: {
  id: string;
  payeeId: string;
  ownerId: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}): AgentOwnerNoteItem {
  return {
    id: row.id,
    agentId: row.payeeId,
    ownerId: row.ownerId,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function hashAgentPaymentRequest(agentId: string, dto: CreateAgentPaymentDTO): string {
  const canonical = JSON.stringify({
    agentId,
    amount: dto.amount.toString(),
    paidAt: dto.paidAt,
    note: dto.note ?? null,
    proofStoredFileId: dto.proof.storedFileId,
  });
  return createHash("sha256").update(canonical).digest("hex");
}
